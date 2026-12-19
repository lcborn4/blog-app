import { Injectable, signal } from '@angular/core';

const AUTO_PUBLISH_KEY = 'blog-admin-auto-publish';

function readAutoPublish(): boolean {
  try {
    return localStorage.getItem(AUTO_PUBLISH_KEY) === '1';
  } catch {
    return false;
  }
}

@Injectable({ providedIn: 'root' })
export class AdminSettingsService {
  readonly autoPublish = signal(readAutoPublish());

  setAutoPublish(on: boolean): void {
    this.autoPublish.set(on);
    try {
      localStorage.setItem(AUTO_PUBLISH_KEY, on ? '1' : '0');
    } catch {
      // The choice still applies for this visit when storage is blocked.
    }
  }
}
