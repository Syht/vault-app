import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { I18n, type Language } from './i18n/i18n';

const languageChoices = {
  en: { language: 'en', name: 'English', flag: 'flag-uk.svg' },
  fr: { language: 'fr', name: 'Français', flag: 'flag-fr.svg' },
} as const;
let nextMenuId = 0;

@Component({
  selector: 'app-language-selector',
  host: {
    '(document:pointerdown)': 'dismissOutside($event)',
    '(focusout)': 'dismissOnBlur($event)',
  },
  template: `
    <button
      #trigger
      type="button"
      class="language-trigger"
      aria-haspopup="menu"
      [attr.aria-label]="i18n.t('settings.languageSelection', { name: active().name })"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="open() ? menuId : null"
      (click)="toggle()"
      (keydown)="handleTriggerKey($event)"
    >
      <img [src]="active().flag" alt="" />
      <span>{{ active().language.toUpperCase() }}</span>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
        <path d="m4 6 4 4 4-4" />
      </svg>
    </button>
    @if (open()) {
      <div
        class="language-menu"
        role="menu"
        [id]="menuId"
        [attr.aria-label]="i18n.t('settings.language')"
      >
        @for (choice of choices; track choice.language) {
          <button
            #option
            type="button"
            role="menuitemradio"
            tabindex="-1"
            [attr.lang]="choice.language"
            [attr.aria-checked]="choice.language === i18n.language()"
            (click)="choose(choice.language)"
            (keydown)="handleMenuKey($event)"
          >
            <img [src]="choice.flag" alt="" />
            <span>{{ choice.name }}</span>
            @if (choice.language === i18n.language()) {
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
                <path d="m3 8 3 3 7-7" />
              </svg>
            }
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: inline-block;
      flex: none;
    }
    button {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      min-height: 44px;
      color: var(--text);
      font: inherit;
      cursor: pointer;
    }
    button:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    .language-trigger {
      padding-inline: 0.5rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      font-size: 0.8rem;
      font-weight: 700;
    }
    .language-trigger:hover,
    .language-trigger[aria-expanded='true'],
    .language-menu button:hover,
    .language-menu button:focus-visible {
      background: var(--hover-surface);
    }
    .language-menu {
      position: absolute;
      z-index: 1;
      inset-block-start: calc(100% + 0.35rem);
      inset-inline-end: 0;
      min-inline-size: 9.5rem;
      padding: 0.2rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    .language-menu button {
      inline-size: 100%;
      padding-inline: 0.55rem;
      border: 0;
      border-radius: var(--radius);
      background: transparent;
      text-align: start;
    }
    .language-menu button[aria-checked='true'] {
      font-weight: 700;
    }
    .language-menu button:focus-visible {
      outline-offset: -2px;
    }
    img {
      inline-size: 1.15rem;
      block-size: 0.8rem;
      flex: none;
      border: 1px solid var(--border);
      border-radius: 2px;
      object-fit: cover;
    }
    svg {
      inline-size: 0.85rem;
      block-size: 0.85rem;
      margin-inline-start: auto;
      flex: none;
      stroke-width: 1.6;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
})
export class LanguageSelector {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly options = viewChildren<ElementRef<HTMLButtonElement>>('option');
  protected readonly i18n = inject(I18n);
  protected readonly choices = Object.values(languageChoices);
  protected readonly active = computed(() => languageChoices[this.i18n.language()]);
  protected readonly open = signal(false);
  protected readonly menuId = `vault-language-menu-${++nextMenuId}`;

  protected toggle(): void {
    if (this.open()) {
      this.dismiss(true);
    } else {
      this.openMenu(this.choices.indexOf(this.active()));
    }
  }

  protected choose(language: Language): void {
    this.i18n.setLanguage(language);
    this.dismiss(true);
  }

  protected handleTriggerKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.open()) {
      this.preventDismissalOfParent(event);
      this.dismiss(true);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.openMenu(event.key === 'ArrowDown' ? 0 : this.choices.length - 1);
    }
  }

  protected handleMenuKey(event: KeyboardEvent): void {
    const options = this.options();
    const current = options.findIndex((option) => option.nativeElement === event.target);
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        options[(current + 1) % options.length]?.nativeElement.focus();
        break;
      case 'ArrowUp':
        event.preventDefault();
        options[(current - 1 + options.length) % options.length]?.nativeElement.focus();
        break;
      case 'Home':
        event.preventDefault();
        options[0]?.nativeElement.focus();
        break;
      case 'End':
        event.preventDefault();
        options.at(-1)?.nativeElement.focus();
        break;
      case 'Escape':
        this.preventDismissalOfParent(event);
        this.dismiss(true);
        break;
      case 'Tab':
        this.dismiss(true);
        break;
    }
  }

  protected dismissOutside(event: PointerEvent): void {
    if (this.open() && !event.composedPath().includes(this.host.nativeElement)) {
      this.dismiss(false);
    }
  }

  protected dismissOnBlur(event: FocusEvent): void {
    if (
      this.open() &&
      !(
        event.relatedTarget instanceof Node && this.host.nativeElement.contains(event.relatedTarget)
      )
    ) {
      this.dismiss(false);
    }
  }

  private openMenu(index: number): void {
    this.open.set(true);
    afterNextRender(
      () => {
        if (this.open()) this.options()[index]?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  private dismiss(restoreFocus: boolean): void {
    this.open.set(false);
    if (restoreFocus) this.trigger().nativeElement.focus();
  }

  private preventDismissalOfParent(event: KeyboardEvent): void {
    event.preventDefault();
    event.stopPropagation();
  }
}
