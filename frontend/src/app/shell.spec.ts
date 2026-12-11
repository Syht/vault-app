import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationStart, Router, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { NativeClient } from './native/native-client';
import { Shell } from './shell';

describe('application navigation', () => {
  it('reveals only implemented destinations for an active profile and closes the mobile menu', async () => {
    const activeProfile = signal<{ id: string; name: string; created_at: string } | null>(null);
    const native = { available: false, activeProfile, profilePending: signal(false) };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: NativeClient, useValue: native }],
    });
    const fixture = TestBed.createComponent(Shell);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    expect(view.querySelector('.sidebar')).toBeNull();
    activeProfile.set({ id: 'a', name: 'Alice', created_at: '' });
    fixture.detectChanges();
    expect(view.querySelector('.profile-link')?.textContent).toContain('Alice');
    expect(view.querySelector('.theme-action')?.getAttribute('aria-label')).toMatch(
      /Switch to (light|dark) theme/,
    );
    const links = Array.from(view.querySelectorAll('.sidebar nav a')).map((link) =>
      link.textContent?.trim(),
    );
    expect(links).toEqual(['Catalog', 'Profiles']);
    await fixture.whenStable();
    const button = view.querySelector<HTMLButtonElement>('.menu-toggle')!;
    button.closest('header')!.style.display = 'flex';
    const focusSpy = vi.spyOn(button, 'focus');
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    await fixture.whenStable();
    expect(document.activeElement).toBe(view.querySelector('.sidebar nav a'));
    view
      .querySelector<HTMLElement>('.sidebar')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    await fixture.whenStable();
    expect(focusSpy).toHaveBeenCalled();
    expect(document.activeElement).toBe(button);
  });
  it('closes the drawer on desktop resize and on navigation', () => {
    let viewportChange!: (event: MediaQueryListEvent) => void;
    vi.stubGlobal('matchMedia', () => ({
      addEventListener: (_name: string, handler: (event: MediaQueryListEvent) => void) => {
        viewportChange = handler;
      },
      removeEventListener: vi.fn(),
    }));
    try {
      const native = {
        activeProfile: signal({ id: 'a', name: 'Alice', created_at: '' }),
        profilePending: signal(false),
      };
      TestBed.configureTestingModule({
        providers: [provideRouter([]), { provide: NativeClient, useValue: native }],
      });
      const fixture = TestBed.createComponent(Shell);
      fixture.detectChanges();
      const view = fixture.nativeElement as HTMLElement;
      const button = view.querySelector<HTMLButtonElement>('.menu-toggle')!;
      button.click();
      fixture.detectChanges();
      expect(view.querySelector('.shell-content')?.hasAttribute('inert')).toBe(true);
      viewportChange({ matches: false } as MediaQueryListEvent);
      fixture.detectChanges();
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(view.querySelector('.shell-content')?.hasAttribute('inert')).toBe(false);
      button.click();
      fixture.detectChanges();
      (TestBed.inject(Router).events as Subject<unknown>).next(
        new NavigationStart(1, '/profiles', 'popstate'),
      );
      fixture.detectChanges();
      expect(button.getAttribute('aria-expanded')).toBe('false');
      fixture.destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('closes the menu with Escape during a pending profile operation', async () => {
    const native = {
      activeProfile: signal({ id: 'a', name: 'Alice', created_at: '' }),
      profilePending: signal(true),
    };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: NativeClient, useValue: native }],
    });
    const fixture = TestBed.createComponent(Shell);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    const button = view.querySelector<HTMLButtonElement>('.menu-toggle')!;
    button.closest('header')!.style.display = 'flex';
    button.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(view.querySelector('.sidebar'));
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });
  it('prevents profile navigation while a profile operation is pending', () => {
    const pending = signal(true);
    const native = {
      activeProfile: signal({ id: 'a', name: 'Alice', created_at: '' }),
      profilePending: pending,
    };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: NativeClient, useValue: native }],
    });
    const fixture = TestBed.createComponent(Shell);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    expect(view.querySelector('.sidebar nav')?.hasAttribute('inert')).toBe(true);
    expect(
      Array.from(view.querySelectorAll('.shell-brand')).every((link) => link.hasAttribute('inert')),
    ).toBe(true);
    expect(view.querySelector('.profile-link')?.hasAttribute('inert')).toBe(true);
    pending.set(false);
    fixture.detectChanges();
    expect(view.querySelector('.sidebar nav')?.hasAttribute('inert')).toBe(false);
  });
});
