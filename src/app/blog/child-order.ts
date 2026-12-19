export type ReadingSort = 'latest' | 'oldest' | 'arranged';

export const readingSortOptions: { value: ReadingSort; label: string }[] = [
  { value: 'latest', label: 'Latest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'arranged', label: 'Custom order' }
];

type OrderedChild = {
  id?: string;
  eventDate?: string;
  createdAt?: string | null;
};

/** Negative when `a` should be read before `b`. Latest uses the newest event date, then the newest created time. */
export function compareReadingOrder(a: OrderedChild, b: OrderedChild, latest: boolean, childIds: string[] = []): number {
  const dir = latest ? -1 : 1;
  const byDate = (a.eventDate || '').localeCompare(b.eventDate || '');
  if (byDate) return byDate * dir;
  const byCreated = (a.createdAt || '').localeCompare(b.createdAt || '');
  if (byCreated) return byCreated * dir;
  const aIndex = a.id ? childIds.indexOf(a.id) : -1;
  const bIndex = b.id ? childIds.indexOf(b.id) : -1;
  return (aIndex - bIndex) * dir;
}

/** Latest event date first, then latest created. Same-date ties keep the later childIds entry first. */
export function orderChildrenLatestFirst<T extends OrderedChild & { id: string }>(childIds: string[], members: T[]): T[] {
  return [...members].sort((a, b) => compareReadingOrder(a, b, true, childIds));
}

/** Where the parent text sits in a custom order. Missing or out of range means first. */
export function clampParentIndex(parentIndex: number | undefined, childCount: number): number {
  if (!Number.isInteger(parentIndex) || parentIndex! < 0) return 0;
  return Math.min(parentIndex!, childCount);
}

/** Custom order: children before the parent, the parent, then the rest. */
export function placeParent<P, C>(parent: P, children: C[], parentIndex: number | undefined): Array<P | C> {
  const index = clampParentIndex(parentIndex, children.length);
  return [...children.slice(0, index), parent, ...children.slice(index)];
}
