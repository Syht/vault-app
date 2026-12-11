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

@Component({
  selector: 'app-root',
  imports: [NgTemplateOutlet, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
  host: { '(document:keydown.escape)': 'closeMenu()' },
})
export class Shell {
  private readonly injector = inject(Injector);
  @ViewChild('menuButton') private menuButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('navigationMenu') private navigationMenu?: ElementRef<HTMLElement>;
  @ViewChild('sidebar') private sidebar?: ElementRef<HTMLElement>;
  protected readonly native = inject(NativeClient);
  protected readonly theme = inject(ThemePreference);
  protected readonly menuOpen = signal(false);

  constructor() {
    const destroy = inject(DestroyRef);
    const navigation = inject(Router).events.subscribe((event) => {
      if (event instanceof NavigationStart) this.menuOpen.set(false);
    });
    const viewport = globalThis.matchMedia?.('(max-width: 720px)');
    const resetOnDesktop = (event: MediaQueryListEvent) => {
      if (!event.matches) this.menuOpen.set(false);
    };
    viewport?.addEventListener('change', resetOnDesktop);
    destroy.onDestroy(() => {
      navigation.unsubscribe();
      viewport?.removeEventListener('change', resetOnDesktop);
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
