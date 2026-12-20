import {
  Component,
  ChangeDetectionStrategy,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal,
  viewChild
} from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from './auth.service';
import {
  BlogApiService,
  BlogPost,
  BlogRevision,
  BlogRevisionSummary,
  postedDayDiffers
} from '../blog/blog-api.service';
import { environment } from '../../environments/environment';
import { imageLayout } from '../blog/blog-config';
import { categoryError, categoryLabelList, normalizeCategory } from '../blog/category';
import { clampParentIndex, compareReadingOrder, orderChildrenLatestFirst, placeParent, readingSortOptions, type ReadingSort } from '../blog/child-order';
import { SelectMenuComponent } from '../select-menu.component';
import { AdminSettingsService } from './admin-settings.service';
import { RichTextEditorComponent } from './rich-text-editor.component';
import { Subscription } from 'rxjs';

type ReadingPiece =
  | { kind: 'self'; key: 'self'; eventDate: string; createdAt: string; html: SafeHtml | ''; readingIndex: number }
  | {
      kind: 'child';
      key: string;
      id: string;
      eventDate: string;
      createdAt: string;
      child: BlogPost;
      childIndex: number;
      readingIndex: number;
    };

@Component({
  standalone: true,
  selector: 'app-admin',
  imports: [FormsModule, RouterLink, DatePipe, NgTemplateOutlet, RichTextEditorComponent, SelectMenuComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-6xl mx-auto px-4 py-10 space-y-10">
      <div class="flex items-start justify-between gap-4">
        <div>
          <h1 class="text-3xl font-semibold tracking-tight">Blog Admin</h1>
          <p class="text-sm text-gray-600 mt-1">Signed in as {{ auth.email() }}</p>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          @if (editorMode() === 'list') {
            <a
              routerLink="/admin/new"
              class="rounded-md bg-black px-3 py-1.5 text-sm text-white hover:bg-gray-800"
              >New post</a
            >
          } @else {
            @for (parent of parentsOf(viewing()); track parent.id) {
              <a
                class="text-sm text-gray-600 hover:text-black"
                [routerLink]="['/admin', parent.id]"
                >Back to {{ parent.title }}</a
              >
            }
            <a routerLink="/admin" class="text-sm text-gray-600 hover:text-black">Back to posts</a>
          }
          @if (siteHomeUrl) {
            <a [href]="siteHomeUrl" class="text-sm text-gray-600 hover:text-black">{{ siteHomeLabel }}</a>
          }
          <a routerLink="/admin/settings" class="text-sm text-gray-600 hover:text-black">Settings</a>
          <a routerLink="/" class="text-sm text-gray-600 hover:text-black">View blog</a>
          <button type="button" class="text-sm text-gray-600 hover:text-black" (click)="auth.logout()">
            Sign out
          </button>
        </div>
      </div>

      @if (editorMode() === 'settings') {
        <section class="space-y-4 border-t pt-8">
          <h2 class="text-xl font-medium">Settings</h2>
          <div class="flex flex-col gap-3 rounded-md border border-gray-200 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p class="text-sm font-medium text-gray-900">Always auto publish</p>
              <p class="mt-0.5 text-sm text-gray-600">
                New child posts are published when you save them.
              </p>
            </div>
            <button
              type="button"
              class="shrink-0 rounded-md border px-4 py-2 text-sm"
              [class]="
                settings.autoPublish()
                  ? 'border-sky-700 bg-sky-800 text-white hover:bg-sky-900'
                  : 'border-gray-300 bg-white text-gray-800 hover:bg-gray-50'
              "
              [attr.aria-pressed]="settings.autoPublish()"
              (click)="toggleAutoPublish()"
            >
              {{ settings.autoPublish() ? 'On' : 'Off' }}
            </button>
          </div>
        </section>
      }

      @if (editorMode() === 'new' || editorMode() === 'edit' || editorMode() === 'add') {
      <section
        id="post-editor"
        class="space-y-4 border-t pt-8"
        [class.edit-mode]="!!editingId() || !!addingTo()"
      >
        @if (addingTo(); as parent) {
          <div
            class="flex flex-col gap-2 rounded-md border border-sky-300 bg-sky-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p class="text-sm font-semibold text-sky-950">Add child post to “{{ parent.title }}”</p>
              <p class="text-xs text-sky-900/80 mt-0.5">
                Write a new post. Saving puts it under that post, and the parent keeps this post’s text.
              </p>
            </div>
            <button
              type="button"
              class="shrink-0 rounded-md border border-sky-400 bg-white px-3 py-1.5 text-sm text-sky-950 hover:bg-sky-100"
              (click)="cancelEdit()"
            >
              Cancel
            </button>
          </div>
        } @else if (editingId()) {
          <div
            class="flex flex-col gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p class="text-sm font-semibold text-amber-950">Editing existing post</p>
              <p class="text-xs text-amber-900/80 mt-0.5">
                @if (omitSubject()) {
                  Changes update this post. A header in the text is the heading.
                } @else {
                  Changes update “{{ editingTitle() }}” — not a new blog entry.
                }
              </p>
            </div>
            <button
              type="button"
              class="shrink-0 rounded-md border border-amber-400 bg-white px-3 py-1.5 text-sm text-amber-950 hover:bg-amber-100"
              (click)="cancelEdit()"
            >
              Back to posts
            </button>
          </div>
        } @else {
          <div class="rounded-md border border-sky-200 bg-sky-50 px-4 py-3">
            <p class="text-sm font-semibold text-sky-950">New post</p>
            <p class="text-xs text-sky-900/80 mt-0.5">This creates a new post.</p>
          </div>
        }

        <div class="flex items-center justify-between gap-3">
          <h2 class="text-xl font-medium">
            @if (addingTo(); as parent) {
              Add child post
            } @else if (editingId()) {
              Edit post
            } @else {
              Write a new post
            }
          </h2>
        </div>

        <div
          class="grid gap-3 rounded-md p-1"
          [class.ring-2]="!!editingId() || !!addingTo()"
          [class.ring-amber-300]="!!editingId()"
          [class.ring-sky-300]="!!addingTo()"
          [class.ring-offset-2]="!!editingId() || !!addingTo()"
        >
          @if (!omitSubject()) {
            <input
              class="border rounded px-3 py-2"
              placeholder="Subject"
              [(ngModel)]="title"
              name="title"
            />
          }

          <label class="grid gap-1 text-sm text-gray-600">
            <span>Event date</span>
            <input
              class="border rounded px-3 py-2 text-gray-900"
              type="date"
              [(ngModel)]="eventDate"
              name="eventDate"
            />
            <span class="text-xs text-gray-500">When it happened (can differ from publish day).</span>
          </label>

          @if (!omitSubject()) {
            <label class="grid gap-1 text-sm text-gray-600">
              <span>Category</span>
              <input
                class="border rounded px-3 py-2 text-gray-900"
                list="blog-categories"
                placeholder="Daily"
                [(ngModel)]="category"
                name="category"
              />
              <datalist id="blog-categories">
                @for (name of categoryChoices(); track name) {
                  <option [value]="name"></option>
                }
              </datalist>
            </label>
          }

          <app-rich-text-editor (contentChange)="bodyHtml = $event" />

          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm text-gray-800 hover:bg-gray-50"
              (click)="openPostPreview()"
            >
              Preview post
            </button>
            <button
              type="button"
              class="rounded-md px-4 py-2 text-sm text-white"
              [class]="
                editingId()
                  ? 'bg-amber-700 hover:bg-amber-800'
                  : addingTo()
                    ? 'bg-sky-800 hover:bg-sky-900'
                    : 'bg-black hover:bg-gray-800'
              "
              [disabled]="saving()"
              (click)="savePost()"
            >
              @if (saving()) {
                Saving…
              } @else if (editingId()) {
                Save changes
              } @else if (addingTo()) {
                {{ settings.autoPublish() ? 'Add and publish' : 'Add child post' }}
              } @else {
                Save new draft
              }
            </button>
            <button
              type="button"
              class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
              (click)="cancelEdit()"
            >
              Cancel
            </button>
          </div>
        </div>
      </section>
      }

      @if (editorMode() === 'list') {
        @if (loading()) {
          <p class="text-sm text-gray-500">Loading…</p>
        } @else if (!posts().length) {
          <p class="text-sm text-gray-500">No posts yet.</p>
        } @else {
          @if (postGroups().posts.length) {
            <section class="space-y-4">
              <h2 class="text-xl font-medium">Posts</h2>
              <ul class="divide-y border rounded">
                @for (post of postGroups().posts; track post.id) {
                  <li class="p-4">
                    <ng-container *ngTemplateOutlet="postRow; context: { $implicit: post }" />
                  </li>
                }
              </ul>
            </section>
          }
          @if (postGroups().scheduled.length) {
            <section class="space-y-4">
              <h2 class="text-xl font-medium">Scheduled</h2>
              <ul class="divide-y border rounded">
                @for (post of postGroups().scheduled; track post.id) {
                  <li class="p-4">
                    <ng-container *ngTemplateOutlet="postRow; context: { $implicit: post }" />
                  </li>
                }
              </ul>
            </section>
          }
          <ng-template #postRow let-post>
            <a
              class="block rounded-md px-1 py-0.5 text-left hover:bg-gray-50"
              [routerLink]="['/admin', post.id]"
            >
              <div class="font-medium">
                {{ post.title }}
                @if (childrenOf(post).length) {
                  <span class="ml-2 text-xs font-normal text-gray-500">
                    {{ childLabel(childrenOf(post).length) }}
                  </span>
                }
              </div>
              <div class="mt-1 text-xs text-gray-500">
                {{ statusLabel(post.status) }}
                @if (post.category) {
                  · {{ post.category }}
                }
                · {{ post.eventDate | date: 'mediumDate' }}
                @if (post.status === 'scheduled' && post.scheduledFor) {
                  · Goes live {{ post.scheduledFor | date: 'medium' }}
                }
                @if (post.status === 'published' && postedDiffers(post)) {
                  · Posted {{ post.publishedAt | date: 'mediumDate' }}
                }
              </div>
            </a>
          </ng-template>
        }
      }

      @if (editorMode() === 'view') {
        @if (loadingEdit()) {
          <p class="text-sm text-gray-500">Loading…</p>
        } @else if (viewing(); as post) {
          <div class="grid items-start gap-8 border-t pt-8 lg:grid-cols-[minmax(0,1fr)_11rem]">
            <article class="min-w-0 space-y-6">
              <header class="space-y-2">
                @for (parent of parentsOf(post); track parent.id) {
                  <a
                    class="inline-block text-sm text-gray-600 hover:text-black"
                    [routerLink]="['/admin', parent.id]"
                    >← {{ parent.title }}</a
                  >
                }
                <div class="flex flex-wrap items-end justify-between gap-3">
                  <h2 class="text-3xl font-semibold tracking-tight">{{ post.title }}</h2>
                  @if (childrenOf(post).length) {
                    <label class="flex items-center gap-2 text-sm text-gray-600">
                      <span>Sort</span>
                      <app-select-menu
                        [options]="readingSortOptions"
                        [value]="contentSort()"
                        (valueChange)="setContentSort($event)"
                      />
                    </label>
                  }
                </div>
                <p class="text-sm text-gray-500">
                  <span [class]="post.status === 'draft' ? 'font-medium text-amber-800' : ''">{{
                    statusLabel(post.status)
                  }}</span>
                  @if (post.category && !parentsOf(post).length) {
                    · {{ post.category }}
                  }
                  @if (!childrenOf(post).length) {
                    · {{ post.eventDate | date: 'MMMM d, y' }}
                  }
                  @if (post.status === 'scheduled' && post.scheduledFor) {
                    · Goes live {{ post.scheduledFor | date: 'medium' }}
                  }
                </p>
              </header>
              @if (!childrenOf(post).length && viewingHtml()) {
                <div
                  class="prose prose-neutral max-w-none blog-body"
                  [class.image-layout-column]="layout === 'column'"
                  [class.image-layout-inline]="layout === 'inline'"
                  [class.rounded-md]="post.status === 'draft'"
                  [class.bg-amber-50]="post.status === 'draft'"
                  [class.px-4]="post.status === 'draft'"
                  [class.py-3]="post.status === 'draft'"
                  [innerHTML]="viewingHtml()"
                ></div>
              }
              @for (piece of childrenOf(post).length ? readingPieces(post) : []; track piece.key; let first = $first) {
                @if (piece.kind === 'self') {
                  <section
                    class="border-gray-200"
                    [class.border-t]="!first"
                    [class.pt-6]="!first"
                  >
                    <div class="flex items-start justify-between gap-3">
                      <div
                        class="min-w-0 flex-1 space-y-3 px-3 py-3"
                        [class.rounded-md]="post.status === 'draft'"
                        [class.bg-amber-50]="post.status === 'draft'"
                      >
                        <p class="text-sm" [class.text-gray-600]="post.status !== 'draft'" [class.text-amber-900]="post.status === 'draft'">
                          <span class="mr-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-600">Parent</span>
                          <span class="font-medium text-gray-900" [class.text-amber-900]="post.status === 'draft'">{{ post.title }}</span>
                          <span> · </span>
                          <span [class.font-medium]="post.status === 'draft'" [class.text-amber-800]="post.status === 'draft'">{{
                            statusLabel(post.status)
                          }}</span>
                          <span> · </span>
                          {{ post.eventDate | date: 'MMMM d, y' }}
                        </p>
                        <div
                          class="prose prose-neutral max-w-none blog-body"
                          [class.image-layout-column]="layout === 'column'"
                          [class.image-layout-inline]="layout === 'inline'"
                          [innerHTML]="piece.html"
                        ></div>
                      </div>
                      @if (contentSort() === 'arranged' && storedChildren(post).length) {
                        <div class="flex shrink-0 flex-col gap-2">
                          <div class="flex flex-wrap gap-2">
                            <button
                              type="button"
                              class="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-800 hover:bg-gray-50 disabled:opacity-40"
                              [disabled]="piece.readingIndex === 0 || movingChildren()"
                              (click)="movePiece(post, piece.readingIndex, -1)"
                            >
                              Up
                            </button>
                            <button
                              type="button"
                              class="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-800 hover:bg-gray-50 disabled:opacity-40"
                              [disabled]="piece.readingIndex === readingPieces(post).length - 1 || movingChildren()"
                              (click)="movePiece(post, piece.readingIndex, 1)"
                            >
                              Down
                            </button>
                          </div>
                        </div>
                      }
                    </div>
                  </section>
                } @else {
                  <section
                    class="border-gray-200"
                    [class.border-t]="!first"
                    [class.pt-6]="!first"
                  >
                    <div class="flex items-start justify-between gap-3">
                      <a
                        class="block min-w-0 flex-1 space-y-3 rounded-md px-3 py-3 hover:bg-gray-50"
                        [class.bg-amber-50]="piece.child.status === 'draft'"
                        [class.hover:bg-amber-100]="piece.child.status === 'draft'"
                        [routerLink]="['/admin', piece.child.id]"
                      >
                        <p class="font-medium text-gray-900">{{ piece.child.title }}</p>
                        <p
                          class="text-sm text-gray-500"
                          [class.text-amber-900]="piece.child.status === 'draft'"
                        >
                          <span class="mr-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-600">Child</span>
                          In {{ post.title }}
                          ·
                          <span [class.font-medium]="piece.child.status === 'draft'" [class.text-amber-800]="piece.child.status === 'draft'">{{
                            statusLabel(piece.child.status)
                          }}</span>
                          · {{ piece.child.eventDate | date: 'MMMM d, y' }}
                          @if (childrenOf(piece.child).length) {
                            · {{ childLabel(childrenOf(piece.child).length) }}
                          }
                        </p>
                        @if (bodyOf(piece.child); as html) {
                          <div
                            class="prose prose-neutral max-w-none blog-body"
                            [class.image-layout-column]="layout === 'column'"
                            [class.image-layout-inline]="layout === 'inline'"
                            [innerHTML]="html"
                          ></div>
                        }
                      </a>
                      <div class="flex shrink-0 flex-col gap-2">
                        @if (contentSort() === 'arranged' && storedChildren(post).length) {
                          <div class="flex flex-wrap gap-2">
                            <button
                              type="button"
                              class="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-800 hover:bg-gray-50 disabled:opacity-40"
                              [disabled]="piece.readingIndex === 0 || movingChildren()"
                              (click)="movePiece(post, piece.readingIndex, -1)"
                            >
                              Up
                            </button>
                            <button
                              type="button"
                              class="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-800 hover:bg-gray-50 disabled:opacity-40"
                              [disabled]="piece.readingIndex === readingPieces(post).length - 1 || movingChildren()"
                              (click)="movePiece(post, piece.readingIndex, 1)"
                            >
                              Down
                            </button>
                          </div>
                        }
                        <button
                          type="button"
                          class="rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-800 hover:bg-gray-50 disabled:opacity-40"
                          [disabled]="movingChildren()"
                          (click)="askMakeParent(post, piece.child)"
                        >
                          Make parent
                        </button>
                      </div>
                    </div>
                  </section>
                }
              }

              @if (historyAvailable()) {
              <section class="border-t border-gray-200 pt-4">
                <button
                  type="button"
                  class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-800 hover:bg-gray-50"
                  [attr.aria-expanded]="historyOpen()"
                  (click)="toggleHistory(post)"
                >
                  {{ historyOpen() ? 'Hide history' : 'Show history' }}
                </button>
                @if (historyOpen()) {
                  <div class="mt-4 grid gap-0 overflow-hidden rounded-md border border-gray-200 md:grid-cols-[minmax(0,16rem)_1fr]">
                    <div class="max-h-80 overflow-y-auto border-b border-gray-200 md:border-b-0 md:border-r">
                      @if (historyLoading()) {
                        <p class="p-4 text-sm text-gray-500">Loading…</p>
                      } @else if (!revisions().length) {
                        <p class="p-4 text-sm text-gray-500">
                          No history yet. Edits and status changes will show up here.
                        </p>
                      } @else {
                        <ul class="divide-y">
                          @for (rev of revisions(); track rev.revisionId) {
                            <li>
                              <button
                                type="button"
                                class="w-full px-4 py-3 text-left hover:bg-gray-50"
                                [class.bg-sky-50]="selectedRevisionId() === rev.revisionId"
                                (click)="selectRevision(rev)"
                              >
                                <div class="text-sm font-medium text-gray-900">{{ actionLabel(rev.action) }}</div>
                                <div class="mt-0.5 text-xs text-gray-500">{{ rev.createdAt | date: 'medium' }}</div>
                                @if (rev.editedBy) {
                                  <div class="text-xs text-gray-500">{{ rev.editedBy }}</div>
                                }
                              </button>
                            </li>
                          }
                        </ul>
                      }
                    </div>
                    <div class="min-h-40 p-4">
                      @if (revisionLoading()) {
                        <p class="text-sm text-gray-500">Loading revision…</p>
                      } @else if (selectedRevision(); as rev) {
                        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
                          <p class="text-sm text-gray-600">Snapshot from {{ rev.createdAt | date: 'medium' }}</p>
                          <button
                            type="button"
                            class="rounded-md bg-amber-700 px-3 py-1.5 text-sm text-white hover:bg-amber-800"
                            (click)="askRestore(rev)"
                          >
                            Restore this version
                          </button>
                        </div>
                        <h4 class="text-2xl font-semibold tracking-tight">{{ rev.title }}</h4>
                        <p class="mt-1 text-sm text-gray-500">
                          @if (rev.category) {
                            {{ rev.category }} ·
                          }
                          {{ rev.eventDate | date: 'MMMM d, y' }}
                          · {{ statusLabel(rev.status) }}
                        </p>
                        @if (revisionBodyHtml()) {
                          <div
                            class="prose prose-neutral mt-4 max-w-none post-preview-body"
                            [class.image-layout-column]="layout === 'column'"
                            [class.image-layout-inline]="layout === 'inline'"
                            [innerHTML]="revisionBodyHtml()"
                          ></div>
                        } @else {
                          <p class="mt-4 text-sm text-gray-500">No body in this snapshot.</p>
                        }
                      } @else {
                        <p class="text-sm text-gray-500">Select a revision to preview.</p>
                      }
                    </div>
                  </div>
                }
              </section>
              }

              <div class="flex flex-wrap items-center gap-2 border-t border-gray-200 pt-6">
                @if (post.status === 'draft' || post.status === 'scheduled') {
                  <button
                    type="button"
                    class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-800 hover:bg-gray-50"
                    (click)="askPublish(post)"
                  >
                    Publish
                  </button>
                  <button
                    type="button"
                    class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-800 hover:bg-gray-50"
                    (click)="askSchedule(post)"
                  >
                    {{ post.status === 'scheduled' ? 'Reschedule' : 'Schedule' }}
                  </button>
                }
                @if (post.status === 'scheduled') {
                  <button
                    type="button"
                    class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-800 hover:bg-gray-50"
                    (click)="unschedule(post)"
                  >
                    Unschedule
                  </button>
                }
                @if (post.status === 'published') {
                  <button
                    type="button"
                    class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-800 hover:bg-gray-50"
                    (click)="unpublish(post)"
                  >
                    Unpublish
                  </button>
                  <a
                    class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-800 hover:bg-gray-50"
                    [routerLink]="['/', post.slug]"
                    >View on blog</a
                  >
                }
              </div>
              <div class="pt-10">
                <button
                  type="button"
                  class="rounded-md border border-red-200 px-3 py-2 text-sm text-red-700 hover:bg-red-50"
                  (click)="askDelete(post)"
                >
                  Delete
                </button>
              </div>
            </article>
            <aside class="flex flex-col gap-2 lg:sticky lg:top-6">
              <a
                class="rounded-md border border-gray-300 px-3 py-2 text-center text-sm text-gray-800 hover:bg-gray-50"
                [routerLink]="['/admin', post.id, 'edit']"
                [queryParams]="parentsOf(post).length ? { untitled: 1 } : {}"
                >Edit</a
              >
              @if (canAddChild(post)) {
                <a
                  class="rounded-md border border-gray-300 px-3 py-2 text-center text-sm text-gray-800 hover:bg-gray-50"
                  [routerLink]="['/admin', post.id, 'add']"
                  >Add child post</a
                >
              }
            </aside>
          </div>
        }
      }
    </div>

    @if (toast()) {
      <div
        class="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex justify-center px-4 pb-6"
        role="status"
        aria-live="polite"
      >
        <div
          class="pointer-events-auto max-w-md rounded-md border px-4 py-3 text-sm shadow-lg"
          [class]="toastClass()"
        >
          {{ toast() }}
        </div>
      </div>
    }

    @if (confirmModal(); as modal) {
      <div
        class="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4"
        (click)="closeConfirm()"
        role="presentation"
      >
        <div
          class="w-full max-w-md rounded-lg border border-gray-200 bg-white shadow-xl"
          role="dialog"
          aria-modal="true"
          [attr.aria-labelledby]="'confirm-title'"
          (click)="$event.stopPropagation()"
        >
          <div class="border-b border-gray-200 px-5 py-4">
            <h3 id="confirm-title" class="text-base font-medium text-gray-900">{{ modal.title }}</h3>
            <p class="mt-1 text-sm text-gray-600">{{ modal.message }}</p>
          </div>

          @if (modal.kind === 'schedule') {
            <div class="px-5 pt-4">
              <label class="grid gap-1 text-sm text-gray-600">
                <span>Publish at</span>
                <input
                  class="border rounded px-3 py-2 text-gray-900"
                  type="datetime-local"
                  [ngModel]="scheduleLocal()"
                  (ngModelChange)="scheduleLocal.set($event)"
                  name="scheduleLocalModal"
                />
              </label>
            </div>
          }

          <div class="flex justify-end gap-2 px-5 py-4">
            <button
              type="button"
              class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
              (click)="closeConfirm()"
            >
              Cancel
            </button>
            <button
              type="button"
              class="rounded-md px-4 py-2 text-sm text-white"
              [class]="
                modal.kind === 'delete' || modal.kind === 'restore'
                  ? modal.kind === 'delete'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-amber-700 hover:bg-amber-800'
                  : 'bg-black hover:bg-gray-800'
              "
              [disabled]="confirmBusy()"
              (click)="runConfirm()"
            >
              {{ confirmBusy() ? 'Working…' : modal.confirmLabel }}
            </button>
          </div>
        </div>
      </div>
    }

    @if (previewOpen()) {
      <div
        class="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8"
        (click)="closePostPreview()"
        role="presentation"
      >
        <div
          class="my-6 w-full max-w-3xl rounded-lg border border-gray-200 bg-white shadow-xl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="post-preview-title"
          (click)="$event.stopPropagation()"
        >
          <div class="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-3">
            <h3 id="post-preview-title" class="text-sm font-medium text-gray-600">
              {{ editingId() ? 'Edit preview' : 'New draft preview' }}
            </h3>
            <button
              type="button"
              class="rounded-md px-2 py-1 text-sm text-gray-600 hover:bg-gray-100"
              (click)="closePostPreview()"
            >
              Close
            </button>
          </div>

          <article class="space-y-6 px-6 py-8 sm:px-10">
            <header class="space-y-2">
              @if (!omitSubject()) {
                <h1 class="text-3xl font-semibold tracking-tight text-gray-900">
                  {{ previewTitle() || 'Untitled' }}
                </h1>
              }
              <p class="text-sm text-gray-500">
                @if (!omitSubject() && previewCategory()) {
                  {{ previewCategory() }} ·
                }
                {{ previewEventDate() | date: 'MMMM d, y' }}
                <span class="opacity-70">
                  · {{ editingId() ? 'edit preview' : 'new draft preview' }}
                </span>
              </p>
            </header>

            @if (previewBody()) {
              <div
                class="prose prose-neutral max-w-none post-preview-body"
                [class.image-layout-column]="layout === 'column'"
                [class.image-layout-inline]="layout === 'inline'"
                [innerHTML]="previewBody()"
              ></div>
            } @else {
              <p class="text-sm text-gray-500">Nothing to preview yet — add a subject and some text.</p>
            }
          </article>
        </div>
      </div>
    }
  `,
  styles: [
    `
      :host ::ng-deep .post-preview-body.image-layout-column .blog-figure,
      :host ::ng-deep .blog-body.image-layout-column .blog-figure,
      :host ::ng-deep .post-preview-body.image-layout-column figure,
      :host ::ng-deep .blog-body.image-layout-column figure {
        display: block;
        margin: 0.25rem 0;
        max-width: 100%;
        text-align: center;
      }
      :host ::ng-deep .post-preview-body.image-layout-column .blog-figure img,
      :host ::ng-deep .blog-body.image-layout-column .blog-figure img,
      :host ::ng-deep .post-preview-body.image-layout-column figure img,
      :host ::ng-deep .blog-body.image-layout-column figure img,
      :host ::ng-deep .post-preview-body.image-layout-column img,
      :host ::ng-deep .blog-body.image-layout-column img {
        display: block;
        width: auto;
        max-width: 100%;
        height: auto;
        margin: 0 auto;
        border-radius: 0.375rem;
      }
      :host ::ng-deep .post-preview-body .blog-image-row,
      :host ::ng-deep .blog-body .blog-image-row {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        margin: 0.25rem -0.125rem;
      }
      :host ::ng-deep .post-preview-body.image-layout-column .blog-image-row figure,
      :host ::ng-deep .blog-body.image-layout-column .blog-image-row figure,
      :host ::ng-deep .post-preview-body.image-layout-inline .blog-image-row figure,
      :host ::ng-deep .blog-body.image-layout-inline .blog-image-row figure {
        margin: 0 !important;
        min-width: 0;
        padding: 0 0.125rem;
        box-sizing: border-box;
      }
      :host ::ng-deep .post-preview-body .blog-image-row > p,
      :host ::ng-deep .blog-body .blog-image-row > p {
        flex: 0 0 auto;
        width: max-content;
        max-width: 100%;
        margin: 0.15rem 0.35rem;
      }
      :host ::ng-deep .post-preview-body .blog-image-row > p[data-side='before'],
      :host ::ng-deep .blog-body .blog-image-row > p[data-side='before'] {
        order: -1;
      }
      :host ::ng-deep .post-preview-body.image-layout-column figcaption,
      :host ::ng-deep .blog-body.image-layout-column figcaption {
        margin-top: 0.35rem;
        font-size: 0.9375rem;
        line-height: 1.45;
        color: #57606a;
        text-align: center;
      }
      :host ::ng-deep .post-preview-body.image-layout-inline .blog-figure,
      :host ::ng-deep .blog-body.image-layout-inline .blog-figure,
      :host ::ng-deep .post-preview-body.image-layout-inline figure,
      :host ::ng-deep .blog-body.image-layout-inline figure {
        display: inline-block;
        margin: 0.5rem 1rem 0.5rem 0;
        max-width: 100%;
        vertical-align: top;
        text-align: left;
      }
      :host ::ng-deep .post-preview-body.image-layout-inline .blog-figure img,
      :host ::ng-deep .blog-body.image-layout-inline .blog-figure img,
      :host ::ng-deep .post-preview-body.image-layout-inline figure img,
      :host ::ng-deep .blog-body.image-layout-inline figure img,
      :host ::ng-deep .post-preview-body.image-layout-inline img,
      :host ::ng-deep .blog-body.image-layout-inline img {
        display: block;
        max-width: 100%;
        height: auto;
        border-radius: 0.375rem;
      }
      :host ::ng-deep .post-preview-body.image-layout-inline figcaption,
      :host ::ng-deep .blog-body.image-layout-inline figcaption {
        margin-top: 0.4rem;
        font-size: 0.875rem;
        line-height: 1.4;
        color: #57606a;
      }
    `
  ]
})
export class AdminComponent implements OnInit, OnDestroy {
  readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(BlogApiService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly editor = viewChild(RichTextEditorComponent);

  readonly layout = imageLayout();
  readonly siteHomeUrl = environment.siteHomeUrl;
  readonly siteHomeLabel = environment.siteHomeLabel || 'Home';

  readonly editorMode = signal<'list' | 'new' | 'edit' | 'add' | 'view' | 'settings'>('list');
  readonly settings = inject(AdminSettingsService);
  readonly viewing = signal<BlogPost | null>(null);
  readonly viewingHtml = signal<SafeHtml | ''>('');
  readonly posts = signal<BlogPost[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly loadingEdit = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly editingTitle = signal('');
  readonly addingTo = signal<BlogPost | null>(null);
  readonly movingChildren = signal(false);
  readonly readingSortOptions = readingSortOptions;
  readonly contentSort = signal<ReadingSort>('latest');
  readonly postGroups = computed(() => {
    const nested = new Set(this.posts().flatMap((post) => post.childIds || []));
    const top = this.posts().filter((post) => !nested.has(post.id));
    return {
      posts: top.filter((post) => post.status !== 'scheduled'),
      scheduled: top.filter((post) => post.status === 'scheduled')
    };
  });
  readonly scheduleLocal = signal('');
  readonly confirmModal = signal<{
    kind: 'publish' | 'schedule' | 'delete' | 'restore' | 'parent';
    post: BlogPost;
    parent?: BlogPost;
    title: string;
    message: string;
    confirmLabel: string;
    revisionId?: string;
  } | null>(null);
  readonly confirmBusy = signal(false);
  readonly toast = signal<string | null>(null);
  readonly toastClass = signal('border-gray-200 bg-gray-900 text-white');
  readonly previewOpen = signal(false);
  readonly previewTitle = signal('');
  readonly previewEventDate = signal('');
  readonly previewCategory = signal<string | null>(null);
  readonly previewBody = signal<SafeHtml | string>('');
  readonly categoryChoices = computed(() =>
    categoryLabelList([
      ...(environment.categories ?? []),
      ...this.posts().map((post) => post.category)
    ])
  );

  readonly historyOpen = signal(false);
  readonly historyAvailable = signal(false);
  readonly historyPost = signal<BlogPost | null>(null);
  readonly historyLoading = signal(false);
  readonly revisions = signal<BlogRevisionSummary[]>([]);
  readonly selectedRevisionId = signal<string | null>(null);
  readonly selectedRevision = signal<BlogRevision | null>(null);
  readonly revisionLoading = signal(false);
  readonly revisionBodyHtml = signal<SafeHtml | string>('');

  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private routeSub: Subscription | null = null;

  title = '';
  eventDate = new Date().toISOString().slice(0, 10);
  category = '';
  bodyHtml = '';

  ngOnInit(): void {
    this.routeSub = this.route.paramMap.subscribe(() => this.openFromRoute());
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  private openFromRoute(): void {
    const mode = this.route.snapshot.data['editor'] as
      | 'new'
      | 'edit'
      | 'add'
      | 'view'
      | 'settings'
      | undefined;
    const id = this.route.snapshot.paramMap.get('id');
    this.closeHistory();
    this.contentSort.set('latest');
    if (mode === 'settings') {
      this.editorMode.set('settings');
      this.viewing.set(null);
    } else if (mode === 'new') {
      this.editorMode.set('new');
      this.viewing.set(null);
    } else if (mode === 'edit' && id) {
      this.editorMode.set('edit');
      this.viewing.set(null);
      this.startEdit(id);
    } else if (mode === 'add' && id) {
      this.editorMode.set('add');
      this.viewing.set(null);
      this.startAddTo(id);
    } else if (mode === 'view' && id) {
      this.editorMode.set('view');
      this.loadView(id);
    } else {
      this.editorMode.set('list');
      this.viewing.set(null);
    }
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.api.adminList().subscribe({
      next: (res) => {
        this.posts.set(res.posts);
        this.leaveAddIfChild();
        const current = this.viewing();
        if (current) {
          const fresh = res.posts.find((post) => post.id === current.id);
          if (fresh) {
            this.viewing.set(fresh);
            this.viewingHtml.set(this.visibleHtml(this.htmlFromBody(fresh.body)));
          }
        }
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.flash(`Failed to load posts: ${err?.error?.error || err.message}`, true);
      }
    });
  }

  openPostPreview(): void {
    const html = this.bodyHtml.trim();
    this.previewTitle.set(this.title.trim());
    this.previewEventDate.set(this.eventDate);
    this.previewCategory.set(normalizeCategory(this.category));
    this.previewBody.set(this.visibleHtml(html));
    this.previewOpen.set(true);
  }

  closePostPreview(): void {
    this.previewOpen.set(false);
  }

  startAddTo(id: string): void {
    this.editingId.set(null);
    this.editingTitle.set('');
    this.loadingEdit.set(true);
    this.api.adminGet(id).subscribe({
      next: (res) => {
        const post = res.post;
        this.addingTo.set(post);
        this.leaveAddIfChild();
        if (this.editorMode() !== 'add') return;
        this.title = '';
        this.eventDate = new Date().toISOString().slice(0, 10);
        this.category = '';
        this.bodyHtml = '';
        this.loadingEdit.set(false);
        queueMicrotask(() => this.editor()?.setHtml(''));
      },
      error: (err) => {
        this.loadingEdit.set(false);
        this.flash(`Could not load post: ${err?.error?.error || err.message}`, true);
      }
    });
  }

  startEdit(id: string): void {
    this.addingTo.set(null);
    this.loadingEdit.set(true);
    this.api.adminGet(id).subscribe({
      next: (res) => {
        const p = res.post;
        const html = this.htmlFromBody(p.body);
        this.editingId.set(p.id);
        this.editingTitle.set(p.title);
        this.title = p.title;
        this.eventDate = p.eventDate;
        this.category = p.category || '';
        this.bodyHtml = html;
        this.loadingEdit.set(false);
        queueMicrotask(() => this.editor()?.setHtml(html));
      },
      error: (err) => {
        this.loadingEdit.set(false);
        this.flash(`Could not load post: ${err?.error?.error || err.message}`, true);
      }
    });
  }

  cancelEdit(): void {
    void this.router.navigate(['/admin']);
  }

  toggleAutoPublish(): void {
    const on = !this.settings.autoPublish();
    this.settings.setAutoPublish(on);
    this.flash(on ? 'Always auto publish is on.' : 'Always auto publish is off.');
  }

  omitSubject(): boolean {
    if (this.addingTo() || this.route.snapshot.queryParamMap.get('untitled') === '1') return true;
    const id = this.editingId();
    return !!id && this.parentsOf({ id } as BlogPost).length > 0;
  }

  savePost(): void {
    const html = this.bodyHtml.trim();
    const childPost = this.omitSubject();
    if (!childPost && !this.title.trim()) {
      this.flash('Subject is required', true);
      return;
    }
    if (!childPost) {
      const invalidCategory = categoryError(this.category);
      if (invalidCategory) {
        this.flash(invalidCategory, true);
        return;
      }
    }
    if (!this.hasBody(html)) {
      this.flash('Write a paragraph before saving', true);
      return;
    }

    const payload = {
      title: childPost ? this.childLabelFromHtml(html) : this.title.trim(),
      ...(childPost && !this.editingId() ? { slug: `child-${Date.now()}` } : {}),
      eventDate: this.eventDate,
      category: childPost ? null : normalizeCategory(this.category),
      excerpt: this.excerptFromHtml(html),
      body: { format: 'html', html }
    };

    const id = this.editingId();
    const parent = this.addingTo();
    this.saving.set(true);

    if (parent && this.isChildPost(parent)) {
      this.saving.set(false);
      this.addingTo.set(null);
      this.editorMode.set('view');
      this.loadView(parent.id);
      void this.router.navigate(['/admin', parent.id]);
      return;
    }

    if (parent) {
      const publishChild = this.settings.autoPublish();
      this.api.createDraft(payload).subscribe({
        next: (created) => {
          const finish = (message: string, error = false) => {
            this.saving.set(false);
            this.flash(message, error);
            if (error) {
              this.cancelEdit();
              this.reload();
              return;
            }
            void this.router.navigate(['/admin', parent.id]);
          };
          const attach = (done: () => void) => {
            this.api.adminGet(parent.id).subscribe({
              next: (res) => {
                const manual = res.post.childOrder === 'manual';
                const childIds = [...(res.post.childIds || [])];
                const parentIndex = clampParentIndex(res.post.parentIndex, childIds.length);
                if (!childIds.includes(created.post.id)) {
                  if (manual) childIds.splice(parentIndex, 0, created.post.id);
                  else childIds.push(created.post.id);
                }
                this.api
                  .updatePost(parent.id, {
                    childIds,
                    childOrder: manual ? 'manual' : 'created',
                    parentIndex: manual ? parentIndex : 0
                  })
                  .subscribe({
                    next: () => done(),
                    error: (err) => {
                      finish(
                        `“${created.post.title}” was saved, but adding it to “${parent.title}” failed: ${err?.error?.error || err.message}`,
                        true
                      );
                    }
                  });
              },
              error: (err) => {
                finish(
                  `“${created.post.title}” was saved, but “${parent.title}” could not be loaded: ${err?.error?.error || err.message}`,
                  true
                );
              }
            });
          };
          attach(() => {
            if (!publishChild) {
              finish(`Added a post under “${parent.title}”.`);
              return;
            }
            this.api.publish(created.post.id).subscribe({
              next: () => finish(`Added and published a post under “${parent.title}”.`),
              error: (err) => {
                finish(
                  `Added a draft under “${parent.title}”. Publish failed: ${err?.error?.error || err.message}`,
                  true
                );
              }
            });
          });
        },
        error: (err) => {
          this.saving.set(false);
          this.flash(`Save failed: ${err?.error?.error || err.message}`, true);
        }
      });
      return;
    }

    if (id) {
      this.api.updatePost(id, payload).subscribe({
        next: () => {
          this.saving.set(false);
          this.flash('Changes saved');
          void this.router.navigate(['/admin', id]);
        },
        error: (err) => {
          this.saving.set(false);
          this.flash(`Save failed: ${err?.error?.error || err.message}`, true);
        }
      });
      return;
    }

    this.api.createDraft(payload).subscribe({
      next: () => {
        this.saving.set(false);
        this.title = '';
        this.bodyHtml = '';
        this.editor()?.setHtml('');
        this.flash('New draft saved');
        this.reload();
      },
      error: (err) => {
        this.saving.set(false);
        this.flash(`Save failed: ${err?.error?.error || err.message}`, true);
      }
    });
  }

  private childLabelFromHtml(html: string): string {
    const heading = html.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
    const raw = heading?.[1] || html.replace(/<[^>]+>/g, ' ');
    const text = raw
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/\s+/g, ' ')
      .trim();
    return text.slice(0, 120) || this.eventDate || 'Post';
  }

  parentsOf(post: BlogPost | null): BlogPost[] {
    if (!post) return [];
    return this.posts().filter((item) => (item.childIds || []).includes(post.id));
  }

  /** One child level only. A post that is already inside another cannot take children. */
  canAddChild(post: BlogPost): boolean {
    return this.posts().some((item) => item.id === post.id) && !this.parentsOf(post).length;
  }

  private isChildPost(post: BlogPost): boolean {
    return this.posts().some((item) => item.id === post.id) && this.parentsOf(post).length > 0;
  }

  private leaveAddIfChild(): void {
    if (this.editorMode() !== 'add') return;
    const id = this.addingTo()?.id || this.route.snapshot.paramMap.get('id');
    if (!id || !this.isChildPost({ id } as BlogPost)) return;
    this.addingTo.set(null);
    this.editorMode.set('view');
    this.loadView(id);
    if (this.route.snapshot.url.some((segment) => segment.path === 'add')) {
      void this.router.navigate(['/admin', id]);
    }
  }

  setContentSort(value: string): void {
    const next = value === 'oldest' || value === 'arranged' ? value : 'latest';
    this.contentSort.set(next);
    const post = this.viewing();
    if (!post || this.editorMode() !== 'view' || !(post.childIds || []).length) return;
    const wantManual = next === 'arranged';
    if (wantManual === (post.childOrder === 'manual')) return;
    this.api
      .updatePost(post.id, {
        childIds: post.childIds || [],
        childOrder: wantManual ? 'manual' : 'created',
        parentIndex: clampParentIndex(post.parentIndex, (post.childIds || []).length)
      })
      .subscribe({
        next: (res) => {
          const updated = { ...res.post };
          this.posts.update((list) => list.map((item) => (item.id === updated.id ? updated : item)));
          if (this.viewing()?.id === updated.id) this.viewing.set(updated);
          this.flash(wantManual ? 'This post will open in custom order.' : 'This post will open in date order.');
        },
        error: (err) => {
          this.contentSort.set(post.childOrder === 'manual' ? 'arranged' : 'latest');
          this.flash(`Could not save the order: ${err?.error?.error || err.message}`, true);
        }
      });
  }

  childrenOf(post: BlogPost): BlogPost[] {
    const ids = post.childIds || [];
    const members = this.storedChildren(post);
    if (post.childOrder === 'manual') return members;
    return orderChildrenLatestFirst(ids, members);
  }

  /** Child posts in the saved sequence, before date sorting. */
  storedChildren(post: BlogPost): BlogPost[] {
    const byId = new Map(this.posts().map((item) => [item.id, item]));
    return (post.childIds || []).map((id) => byId.get(id)).filter((item): item is BlogPost => !!item);
  }

  /** Parent text and child posts. Latest and oldest sort the parent in by event date. */
  readingPieces(post: BlogPost): ReadingPiece[] {
    const children = this.contentSort() === 'arranged' ? this.storedChildren(post) : this.childrenOf(post);
    if (!children.length) return [];
    const html = this.viewing()?.id === post.id ? this.viewingHtml() : '';
    const self: ReadingPiece | null = html
      ? { kind: 'self', key: 'self', eventDate: post.eventDate, createdAt: post.createdAt || '', html, readingIndex: 0 }
      : null;
    const childPieces = children.map((child, childIndex) => ({
      kind: 'child' as const,
      key: child.id,
      id: child.id,
      eventDate: child.eventDate,
      createdAt: child.createdAt || '',
      child,
      childIndex,
      readingIndex: childIndex
    }));
    if (!self) return this.contentSort() === 'latest' || this.contentSort() === 'oldest'
      ? [...childPieces].sort((a, b) => compareReadingOrder(a, b, this.contentSort() === 'latest', post.childIds || []))
      : childPieces;
    if (this.contentSort() === 'arranged') {
      const parentIndex = clampParentIndex(post.parentIndex, childPieces.length);
      return placeParent(self, childPieces, parentIndex).map((piece, readingIndex) => ({ ...piece, readingIndex }));
    }
    const latest = this.contentSort() === 'latest';
    return [self, ...childPieces]
      .sort((a, b) => compareReadingOrder(a, b, latest, post.childIds || []))
      .map((piece, readingIndex) => ({ ...piece, readingIndex }));
  }

  childLabel(count: number): string {
    return count === 1 ? '1 child post' : `${count} child posts`;
  }

  movePiece(post: BlogPost, index: number, delta: -1 | 1): void {
    const children = this.storedChildren(post);
    const parentIndex = clampParentIndex(post.parentIndex, children.length);
    const sequence = children.map((child) => child.id);
    sequence.splice(parentIndex, 0, post.id);
    const next = index + delta;
    if (next < 0 || next >= sequence.length || this.movingChildren()) return;
    const [moved] = sequence.splice(index, 1);
    sequence.splice(next, 0, moved);
    const nextParentIndex = sequence.indexOf(post.id);
    const ids = sequence.filter((id) => id !== post.id);
    this.movingChildren.set(true);
    this.api.updatePost(post.id, { childIds: ids, childOrder: 'manual', parentIndex: nextParentIndex }).subscribe({
      next: (res) => {
        this.movingChildren.set(false);
        const updated = { ...res.post };
        this.posts.update((list) => list.map((item) => (item.id === updated.id ? updated : item)));
        if (this.viewing()?.id === updated.id) this.viewing.set(updated);
      },
      error: (err) => {
        this.movingChildren.set(false);
        this.flash(`Could not reorder posts: ${err?.error?.error || err.message}`, true);
      }
    });
  }

  askMakeParent(parent: BlogPost, child: BlogPost): void {
    if (this.movingChildren()) return;
    this.confirmModal.set({
      kind: 'parent',
      post: child,
      parent,
      title: 'Make parent?',
      message: `“${child.title}” will become the parent. “${parent.title}” will become one of its posts.`,
      confirmLabel: 'Make parent'
    });
  }

  /** The child becomes the container. The current parent takes that child's place. */
  makeParent(parent: BlogPost, child: BlogPost): void {
    if (this.movingChildren()) return;
    const stored = [...(parent.childIds || [])];
    const index = stored.indexOf(child.id);
    if (index < 0) {
      this.confirmBusy.set(false);
      this.confirmModal.set(null);
      return;
    }
    const keepManual = parent.childOrder === 'manual';
    const parentIndex = clampParentIndex(parent.parentIndex, stored.length);
    const sequence = stored.slice();
    sequence.splice(parentIndex, 0, parent.id);
    const nextParentIndex = Math.max(0, sequence.indexOf(child.id));
    const nextIds = sequence.filter((id) => id !== child.id);
    this.movingChildren.set(true);
    this.api.updatePost(parent.id, { childIds: [], childOrder: 'created', parentIndex: 0, category: null }).subscribe({
      next: () => {
        this.api
          .updatePost(child.id, {
            childIds: nextIds,
            childOrder: keepManual ? 'manual' : 'created',
            parentIndex: keepManual ? nextParentIndex : 0,
            category: child.category || parent.category || null
          })
          .subscribe({
            next: () => {
              this.movingChildren.set(false);
              this.confirmBusy.set(false);
              this.confirmModal.set(null);
              this.flash(`${child.title} is now the parent.`);
              void this.router.navigate(['/admin', child.id]);
            },
            error: (err) => {
              this.movingChildren.set(false);
              this.confirmBusy.set(false);
              this.confirmModal.set(null);
              this.flash(
                `“${child.title}” could not become the parent: ${err?.error?.error || err.message}`,
                true
              );
              this.reload();
            }
          });
      },
      error: (err) => {
        this.movingChildren.set(false);
        this.confirmBusy.set(false);
        this.confirmModal.set(null);
        this.flash(`Could not move “${parent.title}”: ${err?.error?.error || err.message}`, true);
      }
    });
  }

  loadView(id: string): void {
    this.loadingEdit.set(true);
    this.historyAvailable.set(false);
    this.api.adminGet(id).subscribe({
      next: (res) => {
        this.viewing.set(res.post);
        this.contentSort.set(res.post.childOrder === 'manual' ? 'arranged' : 'latest');
        this.viewingHtml.set(this.visibleHtml(this.htmlFromBody(res.post.body)));
        this.closeHistory();
        this.loadingEdit.set(false);
        this.loadHistoryAvailability(id);
      },
      error: (err) => {
        this.loadingEdit.set(false);
        this.flash(`Could not load post: ${err?.error?.error || err.message}`, true);
      }
    });
  }

  bodyOf(post: BlogPost): SafeHtml | '' {
    return this.visibleHtml(this.htmlFromBody(post.body));
  }

  private loadHistoryAvailability(id: string): void {
    this.api.listRevisions(id).subscribe({
      next: (res) => {
        if (this.viewing()?.id === id) this.historyAvailable.set(res.revisions.length > 0);
      }
    });
  }

  toggleHistory(post: BlogPost): void {
    if (this.historyOpen() && this.historyPost()?.id === post.id) {
      this.historyOpen.set(false);
      return;
    }
    this.openHistory(post);
  }

  openHistory(post: BlogPost): void {
    this.historyPost.set(post);
    this.historyOpen.set(true);
    this.revisions.set([]);
    this.selectedRevision.set(null);
    this.selectedRevisionId.set(null);
    this.revisionBodyHtml.set('');
    this.historyLoading.set(true);
    this.api.listRevisions(post.id).subscribe({
      next: (res) => {
        this.revisions.set(res.revisions);
        this.historyLoading.set(false);
        if (res.revisions[0]) {
          this.selectRevision(res.revisions[0]);
        }
      },
      error: (err) => {
        this.historyLoading.set(false);
        this.flash(`Could not load history: ${err?.error?.error || err.message}`, true);
      }
    });
  }

  closeHistory(): void {
    this.historyOpen.set(false);
    this.historyPost.set(null);
    this.selectedRevision.set(null);
    this.selectedRevisionId.set(null);
  }

  selectRevision(rev: BlogRevisionSummary): void {
    const post = this.historyPost();
    if (!post) return;
    this.selectedRevisionId.set(rev.revisionId);
    this.revisionLoading.set(true);
    this.api.getRevision(post.id, rev.revisionId).subscribe({
      next: (res) => {
        this.selectedRevision.set(res.revision);
        const html = this.htmlFromBody(res.revision.body);
        this.revisionBodyHtml.set(html ? this.sanitizer.bypassSecurityTrustHtml(html) : '');
        this.revisionLoading.set(false);
      },
      error: (err) => {
        this.revisionLoading.set(false);
        this.flash(`Could not load revision: ${err?.error?.error || err.message}`, true);
      }
    });
  }

  askRestore(rev: BlogRevision): void {
    const post = this.historyPost();
    if (!post) return;
    this.confirmModal.set({
      kind: 'restore',
      post,
      revisionId: rev.revisionId,
      title: 'Restore this version?',
      message: `Replace the live post “${post.title}” with the snapshot from ${new Date(rev.createdAt).toLocaleString()}? Current content is saved to history first.`,
      confirmLabel: 'Restore'
    });
  }

  actionLabel(action: string): string {
    const labels: Record<string, string> = {
      create: 'Created',
      update: 'Edited',
      publish: 'Published',
      unpublish: 'Unpublished',
      schedule: 'Scheduled',
      unschedule: 'Unscheduled',
      restore: 'Restored'
    };
    return labels[action] || action;
  }

  private htmlFromBody(body: unknown): string {
    if (!body) return '';
    if (typeof body === 'string') return body;
    if (typeof body === 'object') {
      const obj = body as { format?: string; html?: string };
      if (typeof obj.html === 'string') return obj.html;
    }
    return '';
  }

  askPublish(post: BlogPost): void {
    this.confirmModal.set({
      kind: 'publish',
      post,
      title: 'Publish?',
      message: `Publish “${post.title}” immediately?`,
      confirmLabel: 'Publish'
    });
  }

  askSchedule(post: BlogPost): void {
    this.scheduleLocal.set(this.toLocalInput(post.scheduledFor));
    this.confirmModal.set({
      kind: 'schedule',
      post,
      title: post.status === 'scheduled' ? 'Reschedule post?' : 'Schedule post?',
      message: `Choose when “${post.title}” should go live.`,
      confirmLabel: post.status === 'scheduled' ? 'Reschedule' : 'Schedule'
    });
  }

  askDelete(post: BlogPost): void {
    this.confirmModal.set({
      kind: 'delete',
      post,
      title: 'Delete post?',
      message: `Delete “${post.title}”? This can’t be undone.`,
      confirmLabel: 'Delete'
    });
  }

  closeConfirm(): void {
    if (this.confirmBusy()) return;
    this.confirmModal.set(null);
  }

  runConfirm(): void {
    const modal = this.confirmModal();
    if (!modal) return;

    if (modal.kind === 'parent') {
      if (!modal.parent) return;
      this.confirmBusy.set(true);
      this.makeParent(modal.parent, modal.post);
      return;
    }

    if (modal.kind === 'publish') {
      this.confirmBusy.set(true);
      this.api.publish(modal.post.id).subscribe({
        next: () => {
          this.confirmBusy.set(false);
          this.confirmModal.set(null);
          this.flash(`Published “${modal.post.title}”`);
          this.reload();
        },
        error: (err) => {
          this.confirmBusy.set(false);
          this.flash(`Publish failed: ${err?.error?.error || err.message}`, true);
        }
      });
      return;
    }

    if (modal.kind === 'schedule') {
      const local = this.scheduleLocal().trim();
      if (!local) {
        this.flash('Pick a date and time', true);
        return;
      }
      const iso = new Date(local).toISOString();
      if (Number.isNaN(Date.parse(iso))) {
        this.flash('Invalid date/time', true);
        return;
      }
      if (Date.parse(iso) <= Date.now()) {
        this.flash('Schedule time must be in the future', true);
        return;
      }

      this.confirmBusy.set(true);
      this.api.schedule(modal.post.id, iso).subscribe({
        next: () => {
          this.confirmBusy.set(false);
          this.confirmModal.set(null);
          this.flash(`Scheduled “${modal.post.title}”`);
          this.reload();
        },
        error: (err) => {
          this.confirmBusy.set(false);
          this.flash(`Schedule failed: ${err?.error?.error || err.message}`, true);
        }
      });
      return;
    }

    if (modal.kind === 'restore') {
      if (!modal.revisionId) return;
      this.confirmBusy.set(true);
      this.api.restoreRevision(modal.post.id, modal.revisionId).subscribe({
        next: () => {
          this.confirmBusy.set(false);
          this.confirmModal.set(null);
          if (this.editingId() === modal.post.id) {
            this.cancelEdit();
          }
          this.flash(`Restored “${modal.post.title}”`);
          this.closeHistory();
          this.reload();
        },
        error: (err) => {
          this.confirmBusy.set(false);
          this.flash(`Restore failed: ${err?.error?.error || err.message}`, true);
        }
      });
      return;
    }

    this.confirmBusy.set(true);
    this.api.deletePost(modal.post.id).subscribe({
      next: () => {
        this.confirmBusy.set(false);
        this.confirmModal.set(null);
        if (this.editingId() === modal.post.id || this.viewing()?.id === modal.post.id) {
          this.cancelEdit();
        }
        if (this.historyPost()?.id === modal.post.id) {
          this.closeHistory();
        }
        this.flash(`Deleted “${modal.post.title}”`);
        this.reload();
      },
      error: (err) => {
        this.confirmBusy.set(false);
        this.flash(`Delete failed: ${err?.error?.error || err.message}`, true);
      }
    });
  }

  unschedule(post: BlogPost): void {
    this.api.unschedule(post.id).subscribe({
      next: () => {
        this.flash(`Unscheduled “${post.title}”`);
        this.reload();
      },
      error: (err) => this.flash(`Unschedule failed: ${err?.error?.error || err.message}`, true)
    });
  }

  unpublish(post: BlogPost): void {
    this.api.unpublish(post.id).subscribe({
      next: () => {
        this.flash(`Unpublished “${post.title}”`);
        this.reload();
      },
      error: (err) => this.flash(`Unpublish failed: ${err?.error?.error || err.message}`, true)
    });
  }

  statusLabel(status?: string): string {
    if (!status) return '';
    return status.charAt(0).toUpperCase() + status.slice(1);
  }

  postedDiffers(post: BlogPost): boolean {
    return postedDayDiffers(post.eventDate, post.publishedAt);
  }

  private toLocalInput(iso?: string | null): string {
    const d = iso ? new Date(iso) : new Date(Date.now() + 60 * 60 * 1000);
    if (Number.isNaN(d.getTime())) {
      const fallback = new Date(Date.now() + 60 * 60 * 1000);
      return this.formatLocal(fallback);
    }
    return this.formatLocal(d);
  }

  private formatLocal(d: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  private hasBody(html: string): boolean {
    const text = html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
    return text.length > 0 || /<img\b/i.test(html);
  }

  private visibleHtml(html: string): SafeHtml | '' {
    return this.hasBody(html) ? this.sanitizer.bypassSecurityTrustHtml(html) : '';
  }

  private excerptFromHtml(html: string): string {
    const text = html
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return text.length > 180 ? `${text.slice(0, 177)}…` : text;
  }

  private flash(text: string, isError = false): void {
    this.toast.set(text);
    this.toastClass.set(
      isError
        ? 'border-red-200 bg-red-600 text-white'
        : 'border-gray-700 bg-gray-900 text-white'
    );
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), 3200);
  }
}
