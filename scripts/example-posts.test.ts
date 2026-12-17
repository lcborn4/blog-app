import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  EXAMPLE_POSTS,
  examplePostBySlug,
  examplePublishedPosts
} from '../src/app/blog/example-posts.ts';
import { callbackRedirect } from '../src/app/admin/callback-redirect.ts';
import { postedDayDiffers } from '../src/app/blog/posted-day.ts';
import { DemoBlogStore } from '../src/app/blog/demo-blog.store.ts';
import {
  categoryError,
  categoryNav,
  categorySlug,
  normalizeCategory
} from '../src/app/blog/category.ts';
import { displayChildIds, orderChildPosts } from '../src/app/blog/master-post.ts';

describe('example posts', () => {
  it('includes published posts with unique slugs', () => {
    const published = examplePublishedPosts();
    assert.ok(published.length >= 3);
    const slugs = published.map((p) => p.slug);
    assert.equal(new Set(slugs).size, slugs.length);
  });

  it('keeps drafts and scheduled posts out of the public list', () => {
    const publicSlugs = new Set(examplePublishedPosts().map((p) => p.slug));
    for (const post of EXAMPLE_POSTS) {
      if (post.status !== 'published') {
        assert.equal(publicSlugs.has(post.slug), false);
      }
    }
  });

  it('looks up a post by slug', () => {
    const post = examplePostBySlug('weekend-trail-notes');
    assert.ok(post);
    assert.equal(post.title, 'Weekend trail notes');
  });

  it('flags when publish day differs from event day', () => {
    const post = examplePostBySlug('weekend-trail-notes')!;
    assert.equal(postedDayDiffers(post.eventDate, post.publishedAt), true);
    const sameDay = examplePostBySlug('hello-from-demo-mode')!;
    assert.equal(postedDayDiffers(sameDay.eventDate, sameDay.publishedAt), false);
  });
});

describe('DemoBlogStore', () => {
  it('publishes a draft into the public list', () => {
    const store = new DemoBlogStore();
    const draft = store.listAdmin().find((p) => p.status === 'draft');
    assert.ok(draft);
    const before = store.listPublished().length;
    store.publish(draft.id);
    assert.equal(store.listPublished().length, before + 1);
    assert.ok(store.getPublished(draft.slug));
  });

  it('creates a new draft from input', () => {
    const store = new DemoBlogStore();
    const created = store.createDraft({
      title: 'Fresh idea',
      eventDate: '2026-12-01',
      excerpt: 'Scratch pad',
      category: '  Golf  '
    });
    assert.equal(created.status, 'draft');
    assert.equal(store.getAdmin(created.id)?.title, 'Fresh idea');
    assert.equal(created.category, 'Golf');
  });

  it('stitches a master post oldest-first and leaves drafts out', () => {
    const store = new DemoBlogStore();
    const france = store.getPublished('france');
    assert.ok(france);
    assert.deepEqual(
      france.sections?.map((section) => section.title),
      ['Paris', 'Lyon', 'Nice']
    );
  });

  it('keeps a manual order and drops a deleted member', () => {
    const store = new DemoBlogStore();
    const france = store.getAdmin('demo-france');
    assert.ok(france);
    store.updatePost(france.id, {
      childIds: ['demo-nice', 'demo-paris', 'demo-lyon'],
      childOrder: 'manual'
    });
    assert.deepEqual(
      store.getPublished('france')?.sections?.map((section) => section.title),
      ['Nice', 'Paris', 'Lyon']
    );
    store.deletePost('demo-paris');
    assert.deepEqual(store.getAdmin('demo-france')?.childIds, ['demo-nice', 'demo-lyon']);
  });

  it('refuses to nest a master or to master a post that already belongs to one', () => {
    const store = new DemoBlogStore();
    assert.throws(
      () => store.updatePost('demo-paris', { childIds: ['demo-lyon'], childOrder: 'manual' }),
      /already inside/
    );
    assert.throws(
      () => store.updatePost('demo-france', { childIds: ['demo-france'] }),
      /cannot include itself|cannot be nested|no longer exists/
    );
  });

  it('moves a post to another category and can clear it', () => {
    const store = new DemoBlogStore();
    const post = store.listPublished()[0];
    assert.ok(post);
    store.updatePost(post.id, { category: 'golf' });
    assert.equal(store.getAdmin(post.id)?.category, 'golf');
    store.updatePost(post.id, { category: '   ' });
    assert.equal(store.getAdmin(post.id)?.category, null);
  });
});

describe('oauth callback', () => {
  it('sends a finished sign-in back to admin without an error', () => {
    assert.deepEqual(callbackRedirect({ ok: true, returnPath: '/admin' }, true), {
      path: '/admin'
    });
  });

  it('treats a reused code as already signed in', () => {
    assert.deepEqual(callbackRedirect({ ok: false, error: 'missing_pkce' }, true), {
      path: '/admin'
    });
    assert.deepEqual(callbackRedirect({ ok: false, error: 'missing_pkce' }, false), {
      path: '/admin/login'
    });
  });
});

describe('master post order', () => {
  const posts = [
    { id: 'a', createdAt: '2026-06-03T00:00:00.000Z', eventDate: '2026-06-03' },
    { id: 'b', createdAt: '2026-06-01T00:00:00.000Z', eventDate: '2026-06-01' },
    { id: 'c', createdAt: '2026-06-02T00:00:00.000Z', eventDate: '2026-06-02' }
  ];

  it('sorts by created time unless the order is manual', () => {
    assert.deepEqual(
      orderChildPosts(['a', 'b', 'c'], posts, 'created').map((post) => post.id),
      ['b', 'c', 'a']
    );
    assert.deepEqual(
      orderChildPosts(['a', 'b', 'c'], posts, 'manual').map((post) => post.id),
      ['a', 'b', 'c']
    );
    assert.deepEqual(displayChildIds(['a', 'missing', 'b'], posts, 'created'), ['b', 'a', 'missing']);
  });
});

describe('categories', () => {
  it('files Golf and an emoji label on the same shelf', () => {
    assert.equal(categorySlug('Golf'), 'golf');
    assert.equal(categorySlug('⛳️ Golf'), 'golf');
    assert.equal(normalizeCategory('  Daily  '), 'Daily');
    assert.equal(categoryError('⛳️'), 'Category needs a letter or number');
    assert.equal(categoryError(''), null);
  });

  it('counts published shelves and keeps configured names first', () => {
    const nav = categoryNav(
      ['Daily', 'Golf'],
      examplePublishedPosts().map((post) => post.category)
    );
    assert.deepEqual(
      nav.map((item) => item.label),
      ['Daily', 'Golf', 'Notes']
    );
    const daily = nav.find((item) => item.slug === 'daily');
    const golf = nav.find((item) => item.slug === 'golf');
    assert.equal(daily?.count, 6);
    assert.equal(golf?.count, 0);
  });
});
