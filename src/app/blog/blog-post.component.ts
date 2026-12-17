import { Component, ChangeDetectionStrategy, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { environment } from '../../environments/environment';
import { imageLayout } from './blog-config';
import { BlogApiService, BlogPost } from './blog-api.service';
import { categorySlug as toCategorySlug, normalizeCategory } from './category';

@Component({
  standalone: true,
  selector: 'app-blog-post',
  imports: [RouterLink, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="max-w-3xl mx-auto px-4 py-10 space-y-6">
      <div class="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
        @if (siteHomeUrl) {
          <a [href]="siteHomeUrl" class="hover:text-black">← {{ siteHomeLabel }}</a>
        }
        <a routerLink="/" class="hover:text-black">{{ siteName }}</a>
      </div>

      @if (loading()) {
        <p class="text-sm text-gray-500">Loading…</p>
      } @else if (error()) {
        <p class="text-sm text-red-600">{{ error() }}</p>
      } @else if (post(); as p) {
        <header class="space-y-2">
          <h1 class="text-3xl font-semibold tracking-tight">{{ p.title }}</h1>
          <p class="text-sm text-gray-500">
            @if (categoryLabel(p); as label) {
              <a
                class="hover:text-black"
                [routerLink]="['/']"
                [queryParams]="{ category: categorySlug(label) }"
                >{{ label }}</a
              >
              <span> · </span>
            }
            {{ p.eventDate | date: 'MMMM d, y' }}
          </p>
        </header>

        @if (bodyHtml()) {
          <div
            class="prose prose-neutral max-w-none blog-body"
            [class.image-layout-column]="layout === 'column'"
            [class.image-layout-inline]="layout === 'inline'"
            [innerHTML]="bodyHtml()"
          ></div>
        }

        @for (section of sections(); track section.id) {
          <section class="space-y-3 border-t border-gray-200 pt-8">
            <h2 class="text-2xl font-semibold tracking-tight">{{ section.title }}</h2>
            <p class="text-sm text-gray-500">{{ section.eventDate | date: 'MMMM d, y' }}</p>
            @if (section.html) {
              <div
                class="prose prose-neutral max-w-none blog-body"
                [class.image-layout-column]="layout === 'column'"
                [class.image-layout-inline]="layout === 'inline'"
                [innerHTML]="section.html"
              ></div>
            }
          </section>
        }
      }
    </article>
  `,
  styles: [
    `
      :host ::ng-deep .blog-body.image-layout-column .blog-figure,
      :host ::ng-deep .blog-body.image-layout-column figure {
        display: block;
        margin: 1.75rem auto;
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
        margin-left: auto;
        margin-right: auto;
        border-radius: 0.375rem;
      }
      :host ::ng-deep .blog-body.image-layout-column figcaption {
        margin-top: 0.6rem;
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
  readonly siteHomeUrl = environment.siteHomeUrl;
  readonly siteHomeLabel = environment.siteHomeLabel || 'Home';

  readonly post = signal<BlogPost | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly bodyHtml = signal<SafeHtml | ''>('');
  readonly sections = signal<{ id: string; title: string; eventDate: string; html: SafeHtml | '' }[]>(
    []
  );

  ngOnInit(): void {
    const slug = this.route.snapshot.paramMap.get('slug') || '';
    this.api.getPublished(slug).subscribe({
      next: (res) => {
        this.post.set(res.post);
        const intro = this.htmlFromBody(res.post.body);
        this.bodyHtml.set(this.visibleHtml(intro));
        this.sections.set(
          (res.post.sections || []).map((section) => ({
            id: section.id,
            title: section.title,
            eventDate: section.eventDate,
            html: this.visibleHtml(this.htmlFromBody(section.body))
          }))
        );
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
