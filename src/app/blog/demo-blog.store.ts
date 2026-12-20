import { clampParentIndex, orderChildrenLatestFirst } from './child-order';
import { normalizeCategory } from './category';
import type { BlogPost, BlogPostInput, BlogRevision, BlogRevisionSummary, BlogSection } from './blog.types';
import { EXAMPLE_POSTS } from './example-posts';

function clonePosts(): BlogPost[] {
  return structuredClone(EXAMPLE_POSTS);
}

function slugify(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80) || 'post';
}

/** In-memory store used when environment.useDemoData is true. */
export class DemoBlogStore {
  private posts: BlogPost[] = clonePosts();
  private revisions = new Map<string, BlogRevision[]>();

  reset(): void {
    this.posts = clonePosts();
    this.revisions.clear();
  }

  listPublished(): BlogPost[] {
    const hidden = this.nestedIds(true);
    return this.posts.filter((p) => p.status === 'published' && !hidden.has(p.id));
  }

  getPublished(slug: string): BlogPost | undefined {
    const post = this.posts.find((p) => p.slug === slug && p.status === 'published');
    if (!post) return undefined;
    const sections = this.sectionsFor(post);
    const view = sections.length ? { ...post, sections } : { ...post };
    const parent = this.posts.find(
      (item) => item.status === 'published' && (item.childIds || []).includes(post.id)
    );
    if (parent) {
      view.category = null;
      view.parent = { title: parent.title, slug: parent.slug };
    }
    return view;
  }

  listAdmin(): BlogPost[] {
    return [...this.posts].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }

  getAdmin(id: string): BlogPost | undefined {
    return this.posts.find((p) => p.id === id);
  }

  createDraft(input: BlogPostInput): BlogPost {
    const now = new Date().toISOString();
    const post: BlogPost = {
      id: `demo-${Date.now()}`,
      slug: input.slug || slugify(input.title),
      title: input.title,
      excerpt: input.excerpt || '',
      body: input.body ?? { format: 'html', html: '' },
      status: 'draft',
      eventDate: input.eventDate,
      publishedAt: null,
      updatedAt: now,
      createdAt: now,
      coverImage: input.coverImage ?? null,
      images: input.images || [],
      category: normalizeCategory(input.category)
    };
    this.posts.unshift(post);
    this.pushRevision(post, 'create');
    return post;
  }

  updatePost(id: string, input: Partial<BlogPostInput>): BlogPost {
    const post = this.require(id);
    const next: Partial<BlogPostInput> = { ...input };
    if ('category' in input) {
      next.category = normalizeCategory(input.category);
    }
    Object.assign(post, {
      ...next,
      updatedAt: new Date().toISOString()
    });
    this.pushRevision(post, 'update');
    return post;
  }

  publish(id: string): BlogPost {
    const post = this.require(id);
    post.status = 'published';
    post.publishedAt = new Date().toISOString();
    post.scheduledFor = null;
    post.updatedAt = post.publishedAt;
    this.pushRevision(post, 'publish');
    return post;
  }

  schedule(id: string, scheduledFor: string): BlogPost {
    const post = this.require(id);
    post.status = 'scheduled';
    post.scheduledFor = scheduledFor;
    post.updatedAt = new Date().toISOString();
    this.pushRevision(post, 'schedule');
    return post;
  }

  unschedule(id: string): BlogPost {
    const post = this.require(id);
    post.status = 'draft';
    post.scheduledFor = null;
    post.updatedAt = new Date().toISOString();
    this.pushRevision(post, 'unschedule');
    return post;
  }

  unpublish(id: string): BlogPost {
    const post = this.require(id);
    post.status = 'draft';
    post.publishedAt = null;
    post.updatedAt = new Date().toISOString();
    this.pushRevision(post, 'unpublish');
    return post;
  }

  deletePost(id: string): void {
    this.posts = this.posts
      .filter((p) => p.id !== id)
      .map((p) => {
        const before = p.childIds || [];
        const removedAt = before.indexOf(id);
        const childIds = before.filter((childId) => childId !== id);
        let parentIndex = clampParentIndex(p.parentIndex, before.length);
        if (removedAt >= 0 && removedAt < parentIndex) parentIndex -= 1;
        return {
          ...p,
          childIds,
          parentIndex: childIds.length ? Math.min(parentIndex, childIds.length) : 0
        };
      });
    this.revisions.delete(id);
  }

  listRevisions(id: string): BlogRevisionSummary[] {
    return this.revisions.get(id) || [];
  }

  getRevision(id: string, revisionId: string): BlogRevision | undefined {
    const revision = (this.revisions.get(id) || []).find((item) => item.revisionId === revisionId);
    return revision ? structuredClone(revision) : undefined;
  }

  restoreRevision(id: string, revisionId: string): BlogPost {
    const revision = this.getRevision(id, revisionId);
    if (!revision) throw new Error('Revision not found');
    const post = this.require(id);
    Object.assign(post, {
      title: revision.title,
      excerpt: revision.excerpt,
      body: structuredClone(revision.body),
      eventDate: revision.eventDate,
      status: revision.status,
      slug: revision.slug,
      coverImage: revision.coverImage,
      images: structuredClone(revision.images),
      publishedAt: revision.publishedAt,
      scheduledFor: revision.scheduledFor,
      category: revision.category ?? null,
      childIds: [...(revision.childIds || [])],
      childOrder: revision.childOrder,
      parentIndex: clampParentIndex(revision.parentIndex, (revision.childIds || []).length),
      updatedAt: new Date().toISOString()
    });
    this.pushRevision(post, 'restore');
    return post;
  }

  private nestedIds(publishedParentsOnly: boolean): Set<string> {
    const ids = new Set<string>();
    for (const post of this.posts) {
      if (publishedParentsOnly && post.status !== 'published') continue;
      for (const id of post.childIds || []) ids.add(id);
    }
    return ids;
  }

  private sectionsFor(post: BlogPost, seen = new Set<string>()): BlogSection[] {
    if (seen.has(post.id)) return [];
    seen.add(post.id);
    const members = (post.childIds || [])
      .map((id) => this.posts.find((item) => item.id === id))
      .filter((item): item is BlogPost => !!item);
    const ids = post.childIds || [];
    const ordered = post.childOrder === 'manual' ? members : orderChildrenLatestFirst(ids, members);
    return ordered.map((child) => {
      const sections = this.sectionsFor(child, seen);
      return {
        id: child.id,
        slug: child.slug,
        title: child.title,
        eventDate: child.eventDate,
        body: child.body,
        createdAt: child.createdAt ?? null,
        ...(sections.length ? { sections } : {})
      };
    });
  }

  private require(id: string): BlogPost {
    const post = this.getAdmin(id);
    if (!post) throw new Error('Post not found');
    return post;
  }

  private pushRevision(post: BlogPost, action: BlogRevisionSummary['action']): void {
    const list = this.revisions.get(post.id) || [];
    list.unshift({
      revisionId: `rev-${Date.now()}-${list.length}`,
      postId: post.id,
      action,
      editedBy: 'author@example.com',
      createdAt: new Date().toISOString(),
      changedFields: ['title', 'body', 'status'],
      title: post.title,
      status: post.status || 'draft',
      eventDate: post.eventDate,
      excerpt: post.excerpt,
      body: structuredClone(post.body),
      slug: post.slug,
      coverImage: post.coverImage,
      images: structuredClone(post.images || []),
      publishedAt: post.publishedAt,
      scheduledFor: post.scheduledFor ?? null,
      category: post.category ?? null,
      childIds: [...(post.childIds || [])],
      childOrder: post.childOrder,
      parentIndex: clampParentIndex(post.parentIndex, (post.childIds || []).length)
    });
    this.revisions.set(post.id, list);
  }
}

export const demoBlogStore = new DemoBlogStore();
