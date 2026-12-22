import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  HostListener,
  computed,
  inject,
  input,
  output,
  signal
} from '@angular/core';

export type SelectMenuOption = { value: string; label: string };

@Component({
  standalone: true,
  selector: 'app-select-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative">
      <button
        type="button"
        class="inline-flex items-center justify-between gap-2 text-left"
        [class]="buttonClass()"
        [attr.aria-label]="ariaLabel() || null"
        [attr.title]="tooltip() || null"
        [attr.aria-expanded]="open()"
        aria-haspopup="listbox"
        (click)="toggle()"
      >
        <span>{{ currentLabel() }}</span>
        <span class="text-[0.65rem] leading-none text-gray-500" aria-hidden="true">{{ open() ? '▴' : '▾' }}</span>
      </button>
      @if (open()) {
        <ul
          class="absolute left-0 z-30 mt-1 max-h-64 w-max min-w-full overflow-auto rounded-md border border-gray-200 bg-white py-1 shadow-lg"
          role="listbox"
        >
          @for (opt of options(); track opt.value) {
            <li role="presentation">
              <button
                type="button"
                class="block w-full px-3 py-1.5 text-left text-sm text-gray-800 hover:bg-gray-50"
                [class.bg-gray-100]="opt.value === value()"
                [class.font-medium]="opt.value === value()"
                role="option"
                [attr.aria-selected]="opt.value === value()"
                (click)="choose(opt.value)"
              >
                {{ opt.label }}
              </button>
            </li>
          }
        </ul>
      }
    </div>
  `
})
export class SelectMenuComponent {
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly options = input.required<readonly SelectMenuOption[]>();
  readonly value = input.required<string>();
  readonly ariaLabel = input('');
  readonly tooltip = input('');
  readonly compact = input(false);
  readonly valueChange = output<string>();

  readonly open = signal(false);

  readonly currentLabel = computed(() => this.options().find((opt) => opt.value === this.value())?.label ?? '');

  readonly buttonClass = computed(() =>
    this.compact()
      ? 'rte-size min-w-[2.75rem]'
      : 'min-w-[9rem] border border-gray-300 rounded-md bg-white px-2.5 py-1.5 text-sm text-gray-900'
  );

  toggle(): void {
    this.open.update((open) => !open);
  }

  choose(value: string): void {
    this.valueChange.emit(value);
    this.open.set(false);
  }

  @HostListener('document:click', ['$event'])
  closeOnOutside(event: MouseEvent): void {
    if (!this.open()) return;
    const target = event.target;
    if (target instanceof Node && this.host.nativeElement.contains(target)) return;
    this.open.set(false);
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    this.open.set(false);
  }
}
