import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  ViewChild,
} from '@angular/core';
import {
  NavigationStart,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { NativeClient } from './native/native-client';
import { ThemePreference } from './theme-preference';
import { I18n } from './i18n/i18n';
import { LanguageSelector } from './language-selector';

@Component({
  selector: 'app-root',
  imports: [LanguageSelector, NgTemplateOutlet, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
  host: { '(document:keydown.escape)': 'dismissOverlay($event)' },
})
export class Shell {
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly viewport = globalThis.matchMedia?.('(max-width: 720px)');
  @ViewChild('menuButton') private menuButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('navigationMenu') private navigationMenu?: ElementRef<HTMLElement>;
  @ViewChild('sidebar') private sidebar?: ElementRef<HTMLElement>;
  @ViewChild('settingsPanel') private settingsPanel?: ElementRef<HTMLElement>;
  @ViewChild('settingsHeading') private settingsHeading?: ElementRef<HTMLElement>;
  @ViewChild('desktopSettingsTrigger')
  private desktopSettingsTrigger?: ElementRef<HTMLButtonElement>;
  @ViewChild('mobileSettingsTrigger') private mobileSettingsTrigger?: ElementRef<HTMLButtonElement>;
  @ViewChild('settingsCategory') private settingsCategory?: ElementRef<HTMLButtonElement>;
  @ViewChild('categoryHeading') private categoryHeading?: ElementRef<HTMLElement>;
  private pageScroll: { left: number; top: number } | null = null;
  protected readonly native = inject(NativeClient);
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(ThemePreference);
  protected readonly menuOpen = signal(false);
  protected readonly settingsOpen = signal(false);
  protected readonly compact = signal(this.viewport?.matches ?? false);
  protected readonly categoryOpen = signal(false);

  constructor() {
    const destroy = inject(DestroyRef);
    const navigation = inject(Router).events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.menuOpen.set(false);
        this.settingsOpen.set(false);
        this.pageScroll = null;
      }
    });
    const updateViewport = (event: MediaQueryListEvent) => {
      this.compact.set(event.matches);
      if (!event.matches) this.menuOpen.set(false);
      if (this.settingsOpen()) {
        this.categoryOpen.set(false);
        this.focusSettings(() => this.settingsHeading);
      }
    };
    this.viewport?.addEventListener('change', updateViewport);
    destroy.onDestroy(() => {
      navigation.unsubscribe();
      this.viewport?.removeEventListener('change', updateViewport);
    });
  }

  protected openSettings(): void {
    if (this.settingsOpen()) return;
    const scroller = this.document.scrollingElement ?? this.document.documentElement;
    this.pageScroll = { left: scroller.scrollLeft, top: scroller.scrollTop };
    this.menuOpen.set(false);
    this.categoryOpen.set(false);
    this.settingsOpen.set(true);
    afterNextRender(
      () => {
        if (!this.settingsOpen()) return;
        scroller.scrollTop = 0;
        scroller.scrollLeft = 0;
        this.settingsHeading?.nativeElement.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  protected openCategory(): void {
    if (!this.compact()) return;
    this.categoryOpen.set(true);
    this.focusSettings(() => this.categoryHeading);
  }

  protected closeCategory(): void {
    this.categoryOpen.set(false);
    this.focusSettings(() => this.settingsCategory);
  }

  protected closeSettings(): void {
    this.settingsOpen.set(false);
    const scroll = this.pageScroll;
    this.pageScroll = null;
    afterNextRender(
      () => {
        if (this.settingsOpen()) return;
        const trigger = this.viewport?.matches
          ? this.mobileSettingsTrigger
          : this.desktopSettingsTrigger;
        trigger?.nativeElement.focus({ preventScroll: true });
        if (scroll) {
          const scroller = this.document.scrollingElement ?? this.document.documentElement;
          scroller.scrollLeft = scroll.left;
          scroller.scrollTop = scroll.top;
        }
      },
      { injector: this.injector },
    );
  }

  protected dismissOverlay(event: Event): void {
    if (this.menuOpen()) {
      this.closeMenu();
    } else if (
      event.target instanceof Node &&
      this.settingsPanel?.nativeElement.contains(event.target)
    ) {
      if (this.compact() && this.categoryOpen()) this.closeCategory();
      else this.closeSettings();
    }
  }

  private focusSettings(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => target()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  protected toggleMenu(): void {
    this.menuOpen.update((open) => !open);
    if (this.menuOpen()) {
      afterNextRender(
        () => {
          if (this.menuOpen())
            (this.native.profilePending()
              ? this.sidebar?.nativeElement
              : this.navigationMenu?.nativeElement.querySelector<HTMLElement>('a')
            )?.focus();
        },
        { injector: this.injector },
      );
    }
  }

  protected closeMenu(): void {
    const wasOpen = this.menuOpen();
    this.menuOpen.set(false);
    if (wasOpen) {
      afterNextRender(() => this.menuButton?.nativeElement.focus(), {
        injector: this.injector,
      });
    }
  }
}
