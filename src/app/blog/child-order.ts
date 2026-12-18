export type ReadingSort = 'latest' | 'oldest' | 'arranged';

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
