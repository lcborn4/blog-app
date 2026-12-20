export type BlogStatus = 'draft' | 'scheduled' | 'published';

/** created = latest event date first. manual = the saved custom order, including the parent. */
export type ChildOrder = 'created' | 'manual';

export interface BlogImage {
  url: string;
  alt?: string;
  caption?: string;
  key?: string;
}

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: unknown;
  status?: BlogStatus;
  eventDate: string;
  publishedAt: string | null;
  scheduledFor?: string | null;
  updatedAt: string;
  createdAt?: string;
  coverImage: string | null;
  images: BlogImage[];
  /** Shelf on the index, such as Daily or Golf. Null when unset. */
  category?: string | null;
  /** Member posts, in stored order. Empty unless this post is a parent post. */
  childIds?: string[];
  /** created sorts by event date. manual is the saved custom order. */
  childOrder?: ChildOrder;
  /** In custom order, how many children come before the parent text. */
  parentIndex?: number;
  /** Published members in read order. Present on the single public post. */
  sections?: BlogSection[];
  /** The published post this one belongs to, when it is opened on its own. */
  parent?: { title: string; slug: string };
}

export interface BlogSection {
  id: string;
  slug: string;
  title: string;
  eventDate: string;
  body: unknown;
  createdAt?: string | null;
  /** This member's own child posts, in read order. */
  sections?: BlogSection[];
}

export interface BlogPostInput {
  title: string;
  eventDate: string;
  excerpt?: string;
  slug?: string;
  body?: unknown;
  coverImage?: string | null;
  images?: BlogImage[];
  category?: string | null;
  childIds?: string[];
  childOrder?: ChildOrder;
  parentIndex?: number;
}

export type BlogRevisionAction =
  | 'create'
  | 'update'
  | 'publish'
  | 'unpublish'
  | 'schedule'
  | 'unschedule'
  | 'restore';

export interface BlogRevisionSummary {
  revisionId: string;
  postId: string;
  action: BlogRevisionAction;
  editedBy: string | null;
  createdAt: string;
  changedFields: string[];
  title: string;
  status: BlogStatus;
  eventDate: string;
}

export interface BlogRevision extends BlogRevisionSummary {
  excerpt: string;
  body: unknown;
  slug: string;
  coverImage: string | null;
  images: BlogImage[];
  publishedAt: string | null;
  scheduledFor: string | null;
  category?: string | null;
  childIds?: string[];
  childOrder?: ChildOrder;
  parentIndex?: number;
}
