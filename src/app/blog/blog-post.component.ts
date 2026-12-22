import { Component, ChangeDetectionStrategy, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SelectMenuComponent } from '../select-menu.component';
import { environment } from '../../environments/environment';
import { imageLayout } from './blog-config';
import { BlogApiService, BlogPost } from './blog-api.service';
import type { BlogSection } from './blog.types';
import { categorySlug as toCategorySlug, normalizeCategory } from './category';
import { clampParentIndex, compareReadingOrder, placeParent, readingSortOptions, type ReadingSort } from './child-order';

type ViewSection = {
  id: string;
  title: string;
  eventDate: string;
  createdAt: string;
  html: SafeHtml | '';
  sections: ViewSection[];
};

type ContentPart =
  | { kind: 'body'; key: string; eventDate: string; createdAt: string; html: SafeHtml | '' }
  | { kind: 'section'; key: string; eventDate: string; createdAt: string; section: ViewSection };

@Component({
  standalone: true,
  selector: 'app-blog-post',
  imports: [RouterLink, DatePipe, NgTemplateOutlet, SelectMenuComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="max-w-6xl mx-auto px-4 py-10 space-y-6">
      <div class="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
        <a routerLink="/" class="hover:text-black">← {{ siteName }}</a>
      </div>

      @if (loading()) {
        <p class="text-sm text-gray-500">Loading…</p>
      } @else if (error()) {
        <p class="text-sm text-red-600">{{ error() }}</p>
      } @else if (post(); as p) {
        <header class="space-y-2">
          @if (p.parent; as parent) {
            <a class="inline-block text-sm text-gray-600 hover:text-black" [routerLink]="['/', parent.slug]">← {{ parent.title }}</a>
          }
          <div class="flex flex-wrap items-end justify-between gap-3">
            <h1 class="text-3xl font-semibold tracking-tight">{{ p.title }}</h1>
            @if (sections().length) {
              <label class="flex items-center gap-2 text-sm text-gray-600">
                <span>Sort</span>
                <app-select-menu
                  [options]="readingSortOptions()"
                  [value]="contentSort()"
                  (valueChange)="setContentSort($event)"
                />
              </label>
            }
          </div>
          @if (categoryLabel(p) || !sections().length) {
            <p class="text-sm text-gray-500">
              @if (categoryLabel(p); as label) {
                <a
                  class="hover:text-black"
                  [routerLink]="['/']"
                  [queryParams]="{ category: categorySlug(label) }"
                  >{{ label }}</a
                >
              }
              @if (!sections().length) {
                @if (categoryLabel(p)) {
                  <span> · </span>
                }
                {{ p.eventDate | date: 'MMMM d, y' }}
              }
            </p>
          }
        </header>

        @if (!sections().length && bodyHtml()) {
          <div
            class="prose prose-neutral max-w-none blog-body"
            [class.image-layout-column]="layout === 'column'"
            [class.image-layout-inline]="layout === 'inline'"
            [innerHTML]="bodyHtml()"
          ></div>
        }

        @for (
          part of sections().length
            ? orderedParts(p.eventDate, p.createdAt || '', bodyHtml(), sections(), p.id, p.parentIndex)
            : [];
          track part.key;
          let first = $first
        ) {
          @if (part.kind === 'body') {
            <section class="space-y-3" [class.border-t]="!first" [class.border-gray-200]="!first" [class.pt-8]="!first">
              <p class="text-sm text-gray-500">{{ part.eventDate | date: 'MMMM d, y' }}</p>
              <div
                class="prose prose-neutral max-w-none blog-body"
                [class.image-layout-column]="layout === 'column'"
                [class.image-layout-inline]="layout === 'inline'"
                [innerHTML]="part.html"
              ></div>
            </section>
          } @else {
            <ng-container *ngTemplateOutlet="sectionTree; context: { $implicit: part.section, depth: 0, first: first }" />
          }
        }
        <ng-template #sectionTree let-section let-depth="depth" let-first="first">
          <section
            class="space-y-3 border-gray-200"
            [class.border-t]="depth > 0 || !first"
            [class.pt-8]="depth > 0 || !first"
            [class.pl-6]="depth > 0"
          >
            @if (section.sections.length) {
              @for (
                part of orderedParts(section.eventDate, section.createdAt, section.html, section.sections, section.id);
                track part.key
              ) {
                @if (part.kind === 'body') {
                  <div class="space-y-3 border-t border-gray-200 pt-6">
                    <p class="text-sm text-gray-500">{{ part.eventDate | date: 'MMMM d, y' }}</p>
                    <div
                      class="prose prose-neutral max-w-none blog-body"
                      [class.image-layout-column]="layout === 'column'"
                      [class.image-layout-inline]="layout === 'inline'"
                      [innerHTML]="part.html"
                    ></div>
                  </div>
                } @else {
                  <ng-container
                    *ngTemplateOutlet="sectionTree; context: { $implicit: part.section, depth: depth + 1, first: false }"
                  />
                }
              }
            } @else {
              <h2 class="text-xl font-medium tracking-tight">{{ section.title }}</h2>
              <p class="text-sm text-gray-500">{{ section.eventDate | date: 'MMMM d, y' }}</p>
              @if (section.html) {
                <div
                  class="prose prose-neutral max-w-none blog-body"
                  [class.image-layout-column]="layout === 'column'"
                  [class.image-layout-inline]="layout === 'inline'"
                  [innerHTML]="section.html"
                ></div>
              }
            }
          </section>
        </ng-template>
      }
    </article>
  `,
  styles: [
    `
      :host ::ng-deep .blog-body.image-layout-column .blog-figure,
      :host ::ng-deep .blog-body.image-layout-column figure {
        display: block;
        margin-top: 0.25rem;
        margin-bottom: 0.25rem;
        margin-left: auto;
        margin-right: auto;
        max-width: 100%;
        text-align: center;
      }
      :host ::ng-deep .blog-body.image-layout-column .blog-figure img,
      :host ::ng-deep .blog-body.image-layout-column figure img,
      :host ::ng-deep .blog-body.image-layout-column img.blog-image,
      :host ::ng-deep .blog-body.image-layout-column img {
        display: block;
        width: auto;
        max-width: 100%;
        height: auto;
        margin: 0 auto;
        border-radius: 0.375rem;
      }
      :host ::ng-deep .blog-body .blog-image-row {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        margin: 0.25rem -0.125rem;
      }
      :host ::ng-deep .blog-body.image-layout-column .blog-image-row figure,
      :host ::ng-deep .blog-body.image-layout-inline .blog-image-row figure {
        margin: 0 !important;
        min-width: 0;
        padding: 0 0.125rem;
        box-sizing: border-box;
      }
      :host ::ng-deep .blog-body .blog-image-row > p {
        flex: 1 1 0;
        width: auto;
        max-width: 100%;
        min-width: 0;
        margin: 0.15rem 0.35rem;
      }
      :host ::ng-deep .blog-body .blog-image-row > p[data-side='before'] {
        order: -1;
      }
      :host ::ng-deep .blog-body.image-layout-column figcaption {
        margin-top: 0.35rem;
        font-size: 0.9375rem;
        line-height: 1.45;
        color: #57606a;
        text-align: center;
      }
      :host ::ng-deep .blog-body.image-layout-inline .blog-figure,
      :host ::ng-deep .blog-body.image-layout-inline figure {
        display: inline-block;
        margin: 0.5rem 1rem 0.5rem 0;
        max-width: 100%;
        vertical-align: top;
        text-align: left;
      }
      :host ::ng-deep .blog-body.image-layout-inline .blog-figure img,
      :host ::ng-deep .blog-body.image-layout-inline figure img,
      :host ::ng-deep .blog-body.image-layout-inline img {
        display: block;
        max-width: 100%;
        height: auto;
        border-radius: 0.375rem;
      }
      :host ::ng-deep .blog-body.image-layout-inline figcaption {
        margin-top: 0.4rem;
        font-size: 0.875rem;
        line-height: 1.4;
        color: #57606a;
      }
    `
  ]
})
export class BlogPostComponent implements OnInit {
  private readonly api = inject(BlogApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly sanitizer = inject(DomSanitizer);

  readonly layout = imageLayout();
  readonly siteName = environment.siteName;

  readonly post = signal<BlogPost | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly bodyHtml = signal<SafeHtml | ''>('');
  readonly sections = signal<ViewSection[]>([]);
  readonly contentSort = signal<ReadingSort>('latest');
  readonly readingSortOptions = computed(() =>
    this.post()?.childOrder === 'manual'
      ? readingSortOptions
      : readingSortOptions.filter((option) => option.value !== 'arranged')
  );

  setContentSort(value: string): void {
    if (value === 'arranged' && this.post()?.childOrder !== 'manual') {
      this.contentSort.set('latest');
      return;
    }
    this.contentSort.set(value === 'oldest' || value === 'arranged' ? value : 'latest');
  }

  /** Parent text and child posts in the selected order. Latest and oldest include the parent by event date. */
  orderedParts(
    eventDate: string,
    createdAt: string,
    html: SafeHtml | '',
    sections: ViewSection[],
    scope: string,
    parentIndex = 0
  ): ContentPart[] {
    const body: ContentPart | null = html
      ? { kind: 'body', key: `body:${scope}`, eventDate, createdAt, html }
      : null;
    const sectionParts: ContentPart[] = sections.map((section) => ({
      kind: 'section',
      key: section.id,
      eventDate: section.eventDate,
      createdAt: section.createdAt,
      section
    }));
    if (this.contentSort() === 'arranged') {
      if (!body) return sectionParts;
      return placeParent(body, sectionParts, clampParentIndex(parentIndex, sectionParts.length));
    }
    const latest = this.contentSort() === 'latest';
    return [...(body ? [body] : []), ...sectionParts].sort((a, b) => compareReadingOrder(a, b, latest));
  }

  ngOnInit(): void {
    const slug = this.route.snapshot.paramMap.get('slug') || '';
    this.api.getPublished(slug).subscribe({
      next: (res) => {
        this.post.set(res.post);
        this.contentSort.set(res.post.childOrder === 'manual' ? 'arranged' : 'latest');
        this.bodyHtml.set(this.visibleHtml(this.htmlFromBody(res.post.body)));
        this.sections.set((res.post.sections || []).map((section) => this.viewSection(section)));
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.error || 'Post not found');
        this.loading.set(false);
      }
    });
  }

  categoryLabel(post: BlogPost): string | null {
    return normalizeCategory(post.category);
  }

  categorySlug(label: string): string {
    return toCategorySlug(label);
  }

  private viewSection(section: BlogSection): ViewSection {
    return {
      id: section.id,
      title: section.title,
      eventDate: section.eventDate,
      createdAt: section.createdAt || '',
      html: this.visibleHtml(this.htmlFromBody(section.body)),
      sections: (section.sections || []).map((child) => this.viewSection(child))
    };
  }

  private visibleHtml(html: string): SafeHtml | '' {
    const text = html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
    if (!text && !/<img\b/i.test(html)) return '';
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }

  private htmlFromBody(body: unknown): string {
    if (!body) return '';
    if (typeof body === 'string') return body;
    if (typeof body === 'object') {
      const obj = body as { format?: string; html?: string; content?: unknown[] };
      if (obj.format === 'html' && typeof obj.html === 'string') return obj.html;
      // Legacy TipTap-ish JSON: concatenate paragraph text
      if (Array.isArray(obj.content)) {
        return obj.content
          .map((node) => {
            const n = node as { type?: string; content?: Array<{ text?: string }> };
            if (n.type === 'paragraph') {
              const text = (n.content || []).map((t) => t.text || '').join('');
              return text ? `<p>${escapeHtml(text)}</p>` : '';
            }
            return '';
          })
          .join('');
      }
    }
    return '';
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
