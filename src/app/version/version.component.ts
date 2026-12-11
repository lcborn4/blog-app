import { Component, ChangeDetectionStrategy } from '@angular/core';
import packageJson from '../../../package.json';

@Component({
  standalone: true,
  selector: 'app-version',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-5xl mx-auto px-4 py-10">
      <p class="text-sm text-gray-700 font-mono">{{ version }}</p>
    </div>
  `
})
export class VersionComponent {
  readonly version = packageJson.version;
}
