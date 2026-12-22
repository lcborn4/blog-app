import type { BlogImage, BlogPost } from './blog.types';

function photo(seed: string, width: number, height: number): string {
  return `https://picsum.photos/seed/${seed}/${width}/${height}`;
}

function figure(src: string, alt: string, width: string, caption?: string): string {
  const cap = caption ? `<figcaption>${caption}</figcaption>` : '';
  const title = caption || alt;
  return `<figure class="blog-figure" data-width="${width}" data-align="center" style="width: ${width}; max-width: 100%; display: block; margin-left: auto; margin-right: auto;"><img class="blog-image" src="${src}" alt="${alt}" title="${title}" style="width: 100%; height: auto; max-width: 100%;">${cap}</figure>`;
}

function imageRow(figures: string[]): string {
  return `<div class="blog-image-row">${figures.join('')}</div>`;
}

function listed(items: Array<{ src: string; alt: string; caption?: string }>): BlogImage[] {
  return items.map((item) => ({ url: item.src, alt: item.alt, caption: item.caption }));
}

/** Sample posts for local demo mode and README captures. */
export const EXAMPLE_POSTS: BlogPost[] = [
  {
    id: 'demo-two-across',
    slug: 'two-across',
    title: 'Two across',
    excerpt: 'Two half-width photos on one line.',
    body: {
      format: 'html',
      html: `
        <p>Each photo takes half the line, with a caption under it.</p>
        ${imageRow([
          figure(photo('quay', 1400, 900), 'Morning along the quay', '50%', 'Morning along the quay'),
          figure(photo('station', 1400, 900), 'The street behind the station', '50%', 'The street behind the station')
        ])}
      `
    },
    status: 'published',
    eventDate: '2026-12-17',
    publishedAt: '2026-12-17T15:00:00.000Z',
    updatedAt: '2026-12-17T15:00:00.000Z',
    createdAt: '2026-12-17T15:00:00.000Z',
    coverImage: null,
    images: listed([
      { src: photo('quay', 1400, 900), alt: 'Morning along the quay', caption: 'Morning along the quay' },
      { src: photo('station', 1400, 900), alt: 'The street behind the station', caption: 'The street behind the station' }
    ]),
    category: 'Daily'
  },
  {
    id: 'demo-three-across',
    slug: 'three-across',
    title: 'Three across',
    excerpt: 'Three photos sharing one line, without captions.',
    body: {
      format: 'html',
      html: `
        <p>Three photos, each a third of the line. No captions, so the row stays tight.</p>
        ${imageRow([
          figure(photo('bridge', 900, 900), 'Bridge', '33%'),
          figure(photo('market', 900, 900), 'Market', '33%'),
          figure(photo('roof', 900, 900), 'Rooftops', '33%')
        ])}
      `
    },
    status: 'published',
    eventDate: '2026-12-16',
    publishedAt: '2026-12-16T15:00:00.000Z',
    updatedAt: '2026-12-16T15:00:00.000Z',
    createdAt: '2026-12-16T15:00:00.000Z',
    coverImage: null,
    images: listed([
      { src: photo('bridge', 900, 900), alt: 'Bridge' },
      { src: photo('market', 900, 900), alt: 'Market' },
      { src: photo('roof', 900, 900), alt: 'Rooftops' }
    ]),
    category: 'Daily'
  },
  {
    id: 'demo-mixed-sizes',
    slug: 'mixed-sizes',
    title: 'Mixed sizes',
    excerpt: 'A small photo, a full-width photo, then a wide one beside a narrow one.',
    body: {
      format: 'html',
      html: `
        <p>A small photo, then a full-width one, then a wide photo beside a narrow one.</p>
        ${figure(photo('cafe', 800, 1100), 'Cafe window', '33%', 'Small')}
        ${figure(photo('river', 1600, 900), 'River at dusk', '100%', 'Full width')}
        ${imageRow([
          figure(photo('night', 1400, 800), 'Night street', '66%', 'Wide'),
          figure(photo('lane', 800, 1100), 'Narrow lane', '33%', 'Narrow')
        ])}
      `
    },
    status: 'published',
    eventDate: '2026-12-15',
    publishedAt: '2026-12-15T15:00:00.000Z',
    updatedAt: '2026-12-15T15:00:00.000Z',
    createdAt: '2026-12-15T15:00:00.000Z',
    coverImage: null,
    images: listed([
      { src: photo('cafe', 800, 1100), alt: 'Cafe window', caption: 'Small' },
      { src: photo('river', 1600, 900), alt: 'River at dusk', caption: 'Full width' },
      { src: photo('night', 1400, 800), alt: 'Night street', caption: 'Wide' },
      { src: photo('lane', 800, 1100), alt: 'Narrow lane', caption: 'Narrow' }
    ]),
    category: 'Daily'
  },
  {
    id: 'demo-1',
    slug: 'hello-from-demo-mode',
    title: 'Hello from demo mode',
    excerpt: 'Ship a portable blog with Cognito admin and a SAM API — no backend running locally.',
    body: {
      format: 'html',
      html: `
        <p>This post is local <strong>demo data</strong>. Flip <code>useDemoData</code> off and point
        <code>blogApiUrl</code> at your deployed API when you are ready for real posts.</p>
        <p>The public index groups by event date, with a GitHub-style year/month rail on the side.</p>
      `
    },
    status: 'published',
    eventDate: '2026-11-18',
    publishedAt: '2026-11-18T15:00:00.000Z',
    updatedAt: '2026-11-18T15:00:00.000Z',
    createdAt: '2026-11-17T12:00:00.000Z',
    coverImage: null,
    images: [],
    category: 'Notes'
  },
  {
    id: 'demo-2',
    slug: 'weekend-trail-notes',
    title: 'Weekend trail notes',
    excerpt: 'Event date can differ from the day you hit publish.',
    body: {
      format: 'html',
      html: `
        <p>Hiked the ridge before the weather turned. Notes for later:</p>
        <ul>
          <li>Start earlier next time</li>
          <li>Pack a second water bottle</li>
          <li>Phone photos still count as field notes</li>
        </ul>
        <p>Published a few days after the hike — the index still sorts by the event date.</p>
      `
    },
    status: 'published',
    eventDate: '2026-10-12',
    publishedAt: '2026-10-15T18:30:00.000Z',
    updatedAt: '2026-10-15T18:30:00.000Z',
    createdAt: '2026-10-15T17:00:00.000Z',
    coverImage: null,
    images: [],
    category: 'Daily'
  },
  {
    id: 'demo-3',
    slug: 'shipping-the-admin',
    title: 'Shipping the admin',
    excerpt: 'Drafts, TipTap, schedule, and revision history live behind Google + Cognito.',
    body: {
      format: 'html',
      html: `
        <p>Authors sign in with Google through Cognito Hosted UI (PKCE). An email allowlist keeps the
        editor private while the public blog stays open.</p>
        <p>From admin you can save drafts, publish now, schedule for later, or restore an older revision.</p>
      `
    },
    status: 'published',
    eventDate: '2026-07-04',
    publishedAt: '2026-07-04T12:00:00.000Z',
    updatedAt: '2026-07-04T12:00:00.000Z',
    createdAt: '2026-07-01T09:00:00.000Z',
    coverImage: null,
    images: [],
    category: 'Notes'
  },
  {
    id: 'demo-4',
    slug: 'spring-reading-list',
    title: 'Spring reading list',
    excerpt: 'A short list from earlier in the year for archive navigation demos.',
    body: {
      format: 'html',
      html: `
        <p>Three books that stuck:</p>
        <ol>
          <li><em>The Design of Everyday Things</em></li>
          <li><em>Staff Engineer</em></li>
          <li><em>Working in Public</em></li>
        </ol>
      `
    },
    status: 'published',
    eventDate: '2025-03-22',
    publishedAt: '2025-03-22T10:00:00.000Z',
    updatedAt: '2025-03-22T10:00:00.000Z',
    createdAt: '2025-03-20T10:00:00.000Z',
    coverImage: null,
    images: [],
    category: 'Daily'
  },
  {
    id: 'demo-paris',
    slug: 'paris',
    title: 'Paris',
    excerpt: 'First stop.',
    body: {
      format: 'html',
      html: '<p>Walked the river and wrote this down the day we arrived.</p>'
    },
    status: 'published',
    eventDate: '2026-06-01',
    publishedAt: '2026-06-01T18:00:00.000Z',
    updatedAt: '2026-06-01T18:00:00.000Z',
    createdAt: '2026-06-01T08:00:00.000Z',
    coverImage: null,
    images: [],
    category: 'Daily'
  },
  {
    id: 'demo-lyon',
    slug: 'lyon',
    title: 'Lyon',
    excerpt: 'Second stop.',
    body: {
      format: 'html',
      html: '<p>Markets in the morning, then a long lunch.</p>'
    },
    status: 'published',
    eventDate: '2026-06-03',
    publishedAt: '2026-06-03T18:00:00.000Z',
    updatedAt: '2026-06-03T18:00:00.000Z',
    createdAt: '2026-06-03T08:00:00.000Z',
    coverImage: null,
    images: [],
    category: 'Daily'
  },
  {
    id: 'demo-nice',
    slug: 'nice',
    title: 'Nice',
    excerpt: 'Third stop.',
    body: {
      format: 'html',
      html: '<p>The promenade after the train from Lyon.</p>'
    },
    status: 'published',
    eventDate: '2026-06-05',
    publishedAt: '2026-06-05T18:00:00.000Z',
    updatedAt: '2026-06-05T18:00:00.000Z',
    createdAt: '2026-06-05T08:00:00.000Z',
    coverImage: null,
    images: [],
    category: 'Daily'
  },
  {
    id: 'demo-france',
    slug: 'france',
    title: 'France',
    excerpt: 'Notes from the trip.',
    body: {
      format: 'html',
      html: '<p>Notes from the trip, kept in one post.</p>'
    },
    status: 'published',
    eventDate: '2026-06-08',
    publishedAt: '2026-06-08T12:00:00.000Z',
    updatedAt: '2026-06-08T12:00:00.000Z',
    createdAt: '2026-06-08T12:00:00.000Z',
    coverImage: null,
    images: [],
    category: 'Daily'
  },
  ...Array.from({ length: 11 }, (_, index) => {
    const n = index + 1;
    const day = String(n).padStart(2, '0');
    return {
      id: `demo-stop-${n}`,
      slug: `stop-${n}`,
      title: `Stop ${n}`,
      excerpt: `Child post ${n} of 11.`,
      body: {
        format: 'html',
        html: `<p>Child post ${n}. This is one of eleven posts under the test parent.</p>`
      },
      status: 'published' as const,
      eventDate: `2026-12-${day}`,
      publishedAt: `2026-12-${day}T15:00:00.000Z`,
      updatedAt: `2026-12-${day}T15:00:00.000Z`,
      createdAt: `2026-12-${day}T08:00:00.000Z`,
      coverImage: null,
      images: [],
      category: null
    };
  }),
  {
    id: 'demo-eleven',
    slug: 'eleven-stops',
    title: 'Eleven stops',
    excerpt: 'A test parent with eleven child posts.',
    body: {
      format: 'html',
      html: '<p>Parent text for the eleven-stop test.</p>'
    },
    status: 'published',
    eventDate: '2026-12-18',
    publishedAt: '2026-12-18T18:00:00.000Z',
    updatedAt: '2026-12-18T18:00:00.000Z',
    createdAt: '2026-12-18T12:00:00.000Z',
    coverImage: null,
    images: [],
    category: 'Daily',
    childIds: Array.from({ length: 11 }, (_, index) => `demo-stop-${index + 1}`),
    childOrder: 'manual',
    parentIndex: 0
  },
  {
    id: 'demo-draft',
    slug: 'draft-ideas-for-next-week',
    title: 'Draft: ideas for next week',
    excerpt: 'Only visible in admin while still a draft.',
    body: {
      format: 'html',
      html: `<p>Rough notes — not on the public blog until you publish.</p>`
    },
    status: 'draft',
    category: 'Daily',
    eventDate: '2026-11-20',
    publishedAt: null,
    updatedAt: '2026-11-18T16:00:00.000Z',
    createdAt: '2026-11-18T16:00:00.000Z',
    coverImage: null,
    images: []
  },
  {
    id: 'demo-scheduled',
    slug: 'scheduled-release-notes',
    title: 'Scheduled: release notes',
    excerpt: 'Queued to go live later.',
    body: {
      format: 'html',
      html: `<p>This post is scheduled. Public readers will not see it until the cron/API publishes it.</p>`
    },
    status: 'scheduled',
    category: 'Notes',
    eventDate: '2026-11-25',
    publishedAt: null,
    scheduledFor: '2026-11-25T14:00:00.000Z',
    updatedAt: '2026-11-18T16:30:00.000Z',
    createdAt: '2026-11-18T16:30:00.000Z',
    coverImage: null,
    images: []
  }
];

export function examplePublishedPosts(): BlogPost[] {
  return EXAMPLE_POSTS.filter((p) => p.status === 'published');
}

export function examplePostBySlug(slug: string): BlogPost | undefined {
  return examplePublishedPosts().find((p) => p.slug === slug);
}

export function examplePostById(id: string): BlogPost | undefined {
  return EXAMPLE_POSTS.find((p) => p.id === id);
}
