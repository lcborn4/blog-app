/** Keep in sync with parseCategory / categorySlug in api/blog/src/index.js. */

export const CATEGORY_MAX_LENGTH = 48;

export interface CategoryNavItem {
  slug: string;
  label: string;
  count: number;
}

/** Trimmed display name, or null when the post has no shelf. */
export function normalizeCategory(value: unknown): string | null {
  const text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CATEGORY_MAX_LENGTH);
  if (!text) return null;
  return text;
}

/** Stable filter key. "⛳️ Golf" and "golf" share a shelf. */
export function categorySlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, CATEGORY_MAX_LENGTH);
}

/** Null when the value is a valid category (including blank). */
export function categoryError(value: unknown): string | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const label = normalizeCategory(value);
  if (!label || !categorySlug(label)) {
    return 'Category needs a letter or number';
  }
  return null;
}

/** First spelling wins, matched by slug. */
export function categoryLabelList(names: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const name of names) {
    const label = normalizeCategory(name);
    if (!label) continue;
    const slug = categorySlug(label);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    labels.push(label);
  }
  return labels;
}

export function categoryNav(
  configured: Array<string | null | undefined>,
  used: Array<string | null | undefined>
): CategoryNavItem[] {
  const counts = new Map<string, number>();
  for (const name of used) {
    const label = normalizeCategory(name);
    if (!label) continue;
    const slug = categorySlug(label);
    if (!slug) continue;
    counts.set(slug, (counts.get(slug) || 0) + 1);
  }

  return categoryLabelList([...configured, ...used]).map((label) => {
    const slug = categorySlug(label);
    return { slug, label, count: counts.get(slug) || 0 };
  });
}
