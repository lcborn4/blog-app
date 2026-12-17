import {
  Component,
  ChangeDetectionStrategy,
  computed,
  inject,
  OnInit,
  signal
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { environment } from '../../environments/environment';
import { BlogApiService, BlogPost } from './blog-api.service';
import { categoryNav, categorySlug, CategoryNavItem, normalizeCategory } from './category';
import { masterCount as countMasterPosts } from './master-post';

export type BlogSort = 'event-desc' | 'event-asc' | 'published-desc' | 'published-asc';

export interface ArchiveMonth {
  key: string; // YYYY-MM
  label: string;
  count: number;
}

export interface ArchiveYear {
  year: string;
  count: number;
  months: ArchiveMonth[];
}

export interface PostGroup {
  key: string; // YYYY or YYYY-MM
  label: string;
  posts: BlogPost[];
}

const MONTH_LABELS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

@Component({
  standalone: true,
  selector: 'app-blog',
  imports: [RouterLink, DatePipe],
  templateUrl: './blog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./blog.component.css']
})
export class BlogComponent implements OnInit {
  private readonly api = inject(BlogApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly siteName = environment.siteName;
  readonly siteHomeUrl = environment.siteHomeUrl;
  readonly siteHomeLabel = environment.siteHomeLabel || 'Home';

  readonly posts = signal<BlogPost[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly sort = signal<BlogSort>('event-desc');
  readonly rangeFrom = signal('');
  readonly rangeTo = signal('');
  readonly filtersOpen = signal(false);
  /** Selected archive nav: '' = all, '2025', or '2025-07' */
  readonly archiveFocus = signal('');
  /** Category slug from ?category=, or '' for every shelf. */
  readonly categoryFocus = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('category') || '')),
    { initialValue: this.route.snapshot.queryParamMap.get('category') || '' }
  );

  readonly sortOptions: { value: BlogSort; label: string }[] = [
    { value: 'event-desc', label: 'Event date · newest' },
    { value: 'event-asc', label: 'Event date · oldest' },
    { value: 'published-desc', label: 'Published · newest' },
    { value: 'published-asc', label: 'Published · oldest' }
  ];

  readonly hasRange = computed(() => !!(this.rangeFrom() || this.rangeTo()));

  readonly filtersActive = computed(
    () => this.hasRange() || this.sort() !== 'event-desc'
  );

  toggleFilters(): void {
    this.filtersOpen.update((open) => !open);
  }

  readonly categories = computed((): CategoryNavItem[] =>
    categoryNav(
      environment.categories ?? [],
      this.posts().map((post) => post.category)
    )
  );

  readonly activeCategory = computed(
    () => this.categories().find((item) => item.slug === this.categoryFocus()) ?? null
  );

  /** Posts on the selected shelf, before date filters. */
  readonly categoryPosts = computed(() => {
    const focus = this.categoryFocus();
    if (!focus) return this.posts();
    return this.posts().filter((post) => this.categorySlugOf(post) === focus);
  });

  /** Years/months for the current shelf, like GitHub's year rail */
  readonly archive = computed((): ArchiveYear[] => {
    const counts = new Map<string, number>();
    for (const post of this.categoryPosts()) {
      const date = post.eventDate || '';
      if (!/^\d{4}-\d{2}/.test(date)) continue;
      const year = date.slice(0, 4);
      const month = date.slice(0, 7);
      counts.set(year, (counts.get(year) || 0) + 1);
      counts.set(month, (counts.get(month) || 0) + 1);
    }

    const years = [...counts.keys()]
      .filter((k) => /^\d{4}$/.test(k))
      .sort((a, b) => b.localeCompare(a));

    return years.map((year) => {
      const months = [...counts.keys()]
        .filter((k) => k.startsWith(`${year}-`))
        .sort((a, b) => b.localeCompare(a))
        .map((key) => {
          const monthIndex = Number(key.slice(5, 7)) - 1;
          return {
            key,
            label: MONTH_LABELS[monthIndex] || key.slice(5),
            count: counts.get(key) || 0
          };
        });
      return {
        year,
        count: counts.get(year) || 0,
        months
      };
    });
  });

  readonly filteredPosts = computed(() => {
    const mode = this.sort();
    const from = this.rangeFrom();
    const to = this.rangeTo();
    const focus = this.archiveFocus();

    const list = this.categoryPosts().filter((p) => {
      const date = p.eventDate || '';
      if (from && date < from) return false;
      if (to && date > to) return false;
      if (focus) {
        if (focus.length === 4 && !date.startsWith(focus)) return false;
        if (focus.length === 7 && !date.startsWith(focus)) return false;
      }
      return true;
    });

    const key = (p: BlogPost): string => {
      if (mode.startsWith('published')) {
        return p.publishedAt || p.eventDate || '';
      }
      return p.eventDate || '';
    };

    return [...list].sort((a, b) => {
      const cmp = key(a).localeCompare(key(b));
      return mode.endsWith('-desc') ? -cmp : cmp;
    });
  });

  /** Group filtered posts by month for timeline headings */
  readonly groupedPosts = computed((): PostGroup[] => {
    const mode = this.sort();
    const ascending = mode.endsWith('-asc');
    const groups = new Map<string, BlogPost[]>();

    for (const post of this.filteredPosts()) {
      const date = post.eventDate || '';
      const key = /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : 'unknown';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(post);
    }

    const keys = [...groups.keys()].sort((a, b) =>
      ascending ? a.localeCompare(b) : b.localeCompare(a)
    );

    return keys.map((key) => {
      if (key === 'unknown') {
        return { key, label: 'Undated', posts: groups.get(key)! };
      }
      const year = key.slice(0, 4);
      const monthIndex = Number(key.slice(5, 7)) - 1;
      return {
        key,
        label: `${MONTH_LABELS[monthIndex] || key.slice(5)} ${year}`,
        posts: groups.get(key)!
      };
    });
  });

  ngOnInit(): void {
    this.api.listPublished().subscribe({
      next: (res) => {
        this.posts.set(res.posts);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.error || 'Could not load posts');
        this.loading.set(false);
      }
    });
  }

  setSort(value: BlogSort): void {
    this.sort.set(value);
  }

  setRangeFrom(value: string): void {
    this.rangeFrom.set(value);
  }

  setRangeTo(value: string): void {
    this.rangeTo.set(value);
  }

  clearRange(): void {
    this.rangeFrom.set('');
    this.rangeTo.set('');
  }

  selectCategory(slug: string): void {
    this.archiveFocus.set('');
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { category: slug || null },
      queryParamsHandling: 'merge'
    });
  }

  selectAll(): void {
    this.archiveFocus.set('');
  }

  selectYear(year: string): void {
    this.archiveFocus.set(year);
    this.scrollToArchive(year);
  }

  selectMonth(monthKey: string): void {
    this.archiveFocus.set(monthKey);
    this.scrollToArchive(monthKey);
  }

  isYearActive(year: string): boolean {
    const focus = this.archiveFocus();
    return focus === year || focus.startsWith(`${year}-`);
  }

  isMonthActive(monthKey: string): boolean {
    return this.archiveFocus() === monthKey;
  }

  categoryLabel(post: BlogPost): string | null {
    return normalizeCategory(post.category);
  }

  isMaster(post: BlogPost): boolean {
    return countMasterPosts(post) > 0;
  }

  /** Published members that are on this index. Drafts are not in the list. */
  masterCount(post: BlogPost): number {
    const visible = new Set(this.posts().map((item) => item.id));
    return (post.childIds || []).filter((id) => visible.has(id)).length;
  }

  private categorySlugOf(post: BlogPost): string {
    const label = normalizeCategory(post.category);
    return label ? categorySlug(label) : '';
  }

  private scrollToArchive(key: string): void {
    // Defer until filtered groups render
    queueMicrotask(() => {
      const el =
        key.length === 4
          ? document.querySelector<HTMLElement>(`[data-archive-year="${key}"]`)
          : document.getElementById(`archive-${key}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
}
