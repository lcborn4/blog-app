import type { ChildOrder } from './blog.types';

/** Keep in sync with parseChildIds / orderChildItems in api/blog/src/index.js. */

export const MAX_MASTER_CHILDREN = 100;

const CHILD_ID = /^[A-Za-z0-9_-]{1,80}$/;

export function normalizeChildIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    const id = String(raw ?? '').trim();
    if (!CHILD_ID.test(id) || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= MAX_MASTER_CHILDREN) break;
  }
  return ids;
}

export function isMasterPost(post: { childIds?: string[] | null }): boolean {
  return normalizeChildIds(post.childIds).length > 0;
}

export function masterCount(post: { childIds?: string[] | null }): number {
  return normalizeChildIds(post.childIds).length;
}

type ChildLike = { id: string; createdAt?: string | null; eventDate?: string };

/** Members in the order a reader should see them. Unknown ids are dropped. */
export function orderChildPosts<T extends ChildLike>(
  childIds: string[] | null | undefined,
  posts: T[],
  order: ChildOrder | null | undefined
): T[] {
  const ids = normalizeChildIds(childIds);
  const byId = new Map(posts.map((post) => [post.id, post]));
  const members = ids.map((id) => byId.get(id)).filter((post): post is T => !!post);
  if (order === 'manual') return members;
  return [...members].sort((a, b) => {
    const aKey = a.createdAt || a.eventDate || '';
    const bKey = b.createdAt || b.eventDate || '';
    if (aKey === bKey) return ids.indexOf(a.id) - ids.indexOf(b.id);
    return aKey < bKey ? -1 : 1;
  });
}

/** Editor list: created order, with ids we cannot find kept at the end. Manual keeps stored order. */
export function displayChildIds(
  childIds: string[] | null | undefined,
  posts: ChildLike[],
  order: ChildOrder | null | undefined
): string[] {
  const ids = normalizeChildIds(childIds);
  if (order === 'manual') return ids;
  const ordered = orderChildPosts(ids, posts, 'created').map((post) => post.id);
  const known = new Set(ordered);
  return [...ordered, ...ids.filter((id) => !known.has(id))];
}
