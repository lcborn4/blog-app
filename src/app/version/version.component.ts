import { Component, ChangeDetectionStrategy } from '@angular/core';
import packageJson from '../../../package.json';

@Component({
  standalone: true,
  selector: 'app-version',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<pre>{{ body }}</pre>`,
  styles: `
    pre {
      margin: 0;
      white-space: pre-wrap;
    }
  `
})
export class VersionComponent {
  readonly body = JSON.stringify({ version: packageJson.version }, null, 2);
}
