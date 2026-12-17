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
