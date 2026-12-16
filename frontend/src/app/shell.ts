import { NgTemplateOutlet } from '@angular/common';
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
  private readonly viewport = globalThis.matchMedia?.('(max-width: 720px)');
  @ViewChild('menuButton') private menuButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('navigationMenu') private navigationMenu?: ElementRef<HTMLElement>;
  @ViewChild('sidebar') private sidebar?: ElementRef<HTMLElement>;
  @ViewChild('settingsPanel') private settingsPanel?: ElementRef<HTMLElement>;
  @ViewChild('settingsHeading') private settingsHeading?: ElementRef<HTMLElement>;
  @ViewChild('settingsTrigger') private settingsTrigger?: ElementRef<HTMLButtonElement>;
  protected readonly native = inject(NativeClient);
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(ThemePreference);
  protected readonly menuOpen = signal(false);
  protected readonly settingsOpen = signal(false);

  constructor() {
    const destroy = inject(DestroyRef);
    const navigation = inject(Router).events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.menuOpen.set(false);
        this.settingsOpen.set(false);
      }
    });
    const resetOnDesktop = (event: MediaQueryListEvent) => {
      if (!event.matches) this.menuOpen.set(false);
    };
    this.viewport?.addEventListener('change', resetOnDesktop);
    destroy.onDestroy(() => {
      navigation.unsubscribe();
      this.viewport?.removeEventListener('change', resetOnDesktop);
    });
  }

  protected toggleSettings(): void {
    if (this.settingsOpen()) {
      this.closeMenu();
      this.closeSettings();
      return;
    }

    this.menuOpen.set(false);
    this.settingsOpen.set(true);
    afterNextRender(() => this.settingsHeading?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected closeSettings(): void {
    this.settingsOpen.set(false);
    afterNextRender(
      () => {
        const trigger = this.viewport?.matches ? this.menuButton : this.settingsTrigger;
        trigger?.nativeElement.focus();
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
      this.closeSettings();
    }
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
