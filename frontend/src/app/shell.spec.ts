import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationStart, Router, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { NativeClient } from './native/native-client';
import { Shell } from './shell';
import { ThemePreference } from './theme-preference';

@Component({ template: '<input id="draft" />' })
class DraftPage {}

describe('application navigation', () => {
  beforeEach(() => localStorage.setItem('vault.language', 'en'));
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem('vault.language');
    document.documentElement.lang = 'en';
  });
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
    const profileLink = view.querySelector<HTMLAnchorElement>('.profile-link')!;
    expect(profileLink.textContent).toContain('Alice');
    expect(profileLink.getAttribute('aria-label')).toBe('Active profile: Alice. Manage profiles');
    expect(profileLink.getAttribute('href')).toBe('/profiles');
    expect(profileLink.querySelector('.profile-chevron')).toBeTruthy();
    expect(
      Array.from(view.querySelectorAll('.shell-brand'), (link) => link.getAttribute('href')),
    ).toEqual(['/dashboard', '/dashboard']);
    const links = Array.from(view.querySelectorAll('.sidebar nav a')).map((link) =>
      link.textContent?.trim(),
    );
    expect(links).toEqual(['Dashboard', 'My library', 'Collections', 'Catalog']);
    await fixture.whenStable();
    const button = view.querySelector<HTMLButtonElement>('.menu-toggle')!;
    button.closest('header')!.style.display = 'flex';
    const focusSpy = vi.spyOn(button, 'focus');
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    await fixture.whenStable();
    expect(document.activeElement).toBe(view.querySelector('.sidebar nav a'));
    expect(view.querySelector('.mobile-header')?.hasAttribute('inert')).toBe(true);
    expect(view.querySelector('.sidebar-heading .menu-close')).toBeNull();
    view.querySelector<HTMLButtonElement>('.menu-backdrop')!.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(view.querySelector('.mobile-header')?.hasAttribute('inert')).toBe(false);
    await fixture.whenStable();
    expect(focusSpy).toHaveBeenCalled();
    expect(document.activeElement).toBe(button);

    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    button.click();
    fixture.detectChanges();
    profileLink.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(navigate.mock.calls[0]?.[0].toString()).toBe('/profiles');
  });
  it('switches the same global theme from the desktop and mobile headers', () => {
    const root = document.documentElement;
    const originalTheme = root.getAttribute('data-theme');
    const originalChoice = localStorage.getItem('vault.theme');
    const originalArt = localStorage.getItem('vault.illustrations');
    localStorage.setItem('vault.illustrations', '{"panoramas":0,"engravings":72}');
    root.dataset['theme'] = 'light';
    localStorage.setItem('vault.theme', 'light');
    try {
      const activeProfile = signal({ id: 'a', name: 'Alice', created_at: '' });
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: NativeClient, useValue: { activeProfile, profilePending: signal(false) } },
        ],
      });
      const fixture = TestBed.createComponent(Shell);
      fixture.detectChanges();
      const view = fixture.nativeElement as HTMLElement;
      const desktop = view.querySelector<HTMLButtonElement>('.sidebar-heading .theme-action')!;
      const mobile = view.querySelector<HTMLButtonElement>('.mobile-header .theme-action')!;
      for (const control of [desktop, mobile]) {
        expect(control.getAttribute('aria-label')).toBe('Switch to dark theme');
        expect(control.title).toBe('Switch to dark theme');
        expect(control.textContent?.trim()).toBe('');
      }

      const toggle = vi.spyOn(TestBed.inject(ThemePreference), 'toggle');
      desktop.click();
      expect(toggle).toHaveBeenCalledTimes(1);
      activeProfile.set({ id: 'b', name: 'Bob', created_at: '' });
      fixture.detectChanges();
      expect(root.dataset['theme']).toBe('dark');
      expect(TestBed.inject(ThemePreference).illustrations()).toEqual({
        panoramas: 0,
        engravings: 72,
      });
      expect(view.querySelector('.profile-link')?.textContent).toContain('Bob');
      expect(localStorage.getItem('vault.theme')).toBe('dark');
      expect(mobile.getAttribute('aria-label')).toBe('Switch to light theme');
      expect(mobile.title).toBe('Switch to light theme');

      mobile.click();
      expect(toggle).toHaveBeenCalledTimes(2);
      fixture.detectChanges();
      expect(root.dataset['theme']).toBe('light');
      expect(localStorage.getItem('vault.theme')).toBe('light');
      expect(desktop.getAttribute('aria-label')).toBe('Switch to dark theme');
    } finally {
      if (originalTheme === null) root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', originalTheme);
      if (originalArt === null) localStorage.removeItem('vault.illustrations');
      else localStorage.setItem('vault.illustrations', originalArt);
      if (originalChoice === null) localStorage.removeItem('vault.theme');
      else localStorage.setItem('vault.theme', originalChoice);
    }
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

  it.each([false, true])(
    'preserves the current page and restores focus after resizing (%s)',
    async (resizeToMobile) => {
      const viewport = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
      vi.stubGlobal('matchMedia', () => viewport);
      const native = {
        activeProfile: signal({ id: 'a', name: 'Alice', created_at: '' }),
        profilePending: signal(false),
      };
      TestBed.configureTestingModule({
        providers: [
          provideRouter([{ path: 'draft', component: DraftPage }]),
          { provide: NativeClient, useValue: native },
        ],
      });
      const fixture = TestBed.createComponent(Shell);
      fixture.detectChanges();
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/draft');
      await fixture.whenStable();
      const view = fixture.nativeElement as HTMLElement;
      const draft = view.querySelector<HTMLInputElement>('#draft')!;
      draft.value = 'Unsaved text';

      const trigger = view.querySelector<HTMLButtonElement>('.desktop-settings-trigger')!;
      trigger.click();
      await fixture.whenStable();
      const settings = view.querySelector('.settings-workspace')!;
      expect(document.activeElement).toBe(settings.querySelector('h1'));
      expect(draft.closest('.shell-content')?.hasAttribute('hidden')).toBe(true);
      settings.querySelector<HTMLButtonElement>('.language-trigger')!.click();
      await fixture.whenStable();
      settings.querySelector<HTMLButtonElement>('[role="menuitemradio"][lang="fr"]')!.click();
      await fixture.whenStable();
      expect(settings.textContent).toContain('Paramètres');
      expect(settings.textContent).toContain('Général');
      expect(view.querySelector('.sidebar nav')?.textContent).toContain('Tableau de bord');
      expect(view.querySelector('#draft')).toBe(draft);
      expect(draft.value).toBe('Unsaved text');
      expect(router.url).toBe('/draft');

      settings.querySelector<HTMLButtonElement>('[data-category="general"]')!.click();
      await fixture.whenStable();
      expect(settings.querySelector('h2')?.textContent?.trim()).toBe('Général');
      expect(
        [...settings.querySelectorAll('.general-section > h3')].map((heading) =>
          heading.textContent?.trim(),
        ),
      ).toEqual(['Langue de l’interface', 'Apparence']);
      expect(settings.querySelector('.appearance-preview figcaption')?.textContent?.trim()).toBe(
        'Aperçu',
      );

      const mobileTrigger = view.querySelector<HTMLButtonElement>('.mobile-header .menu-toggle')!;
      if (resizeToMobile) {
        viewport.matches = true;
        mobileTrigger.closest('header')!.style.display = 'flex';
      }

      settings.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await fixture.whenStable();
      expect(view.querySelector('.settings-workspace')).toBeNull();
      expect(draft.closest('.shell-content')?.hasAttribute('hidden')).toBe(false);
      expect(document.activeElement).toBe(resizeToMobile ? mobileTrigger : trigger);
    },
  );

  it('updates and resets appearance controls independently from language and the draft', async () => {
    const root = document.documentElement;
    const originalTheme = root.getAttribute('data-theme');
    const originalPalette = root.getAttribute('data-palette');
    const originalChoice = localStorage.getItem('vault.theme');
    const originalPaletteChoice = localStorage.getItem('vault.palette');
    try {
      localStorage.setItem('vault.theme', 'light');
      localStorage.setItem('vault.palette', 'indigo');
      vi.stubGlobal('matchMedia', (media: string) => ({
        matches: media === '(prefers-color-scheme: dark)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));
      const native = {
        activeProfile: signal({ id: 'a', name: 'Alice', created_at: '' }),
        profilePending: signal(false),
      };
      TestBed.configureTestingModule({
        providers: [
          provideRouter([{ path: 'draft', component: DraftPage }]),
          { provide: NativeClient, useValue: native },
        ],
      });
      const fixture = TestBed.createComponent(Shell);
      fixture.detectChanges();
      await TestBed.inject(Router).navigateByUrl('/draft');
      await fixture.whenStable();
      const view = fixture.nativeElement as HTMLElement;
      const draft = view.querySelector<HTMLInputElement>('#draft')!;
      draft.value = 'Unsaved text';

      view.querySelector<HTMLButtonElement>('.desktop-settings-trigger')!.click();
      await fixture.whenStable();
      const category = view.querySelector<HTMLButtonElement>('[data-category="general"]')!;
      category.click();
      await fixture.whenStable();
      expect(category.getAttribute('aria-current')).toBe('true');
      const mode = (value: string) =>
        view.querySelector<HTMLInputElement>(`[name="appearance-mode"][value="${value}"]`)!;
      const palette = (value: string) =>
        view.querySelector<HTMLInputElement>(`[name="appearance-palette"][value="${value}"]`)!;
      expect(mode('light').checked).toBe(true);
      expect(palette('indigo').checked).toBe(true);
      expect(view.querySelectorAll('[name="appearance-palette"]')).toHaveLength(10);

      palette('forest').click();
      mode('dark').click();
      await fixture.whenStable();
      expect(mode('dark').checked).toBe(true);
      expect(palette('forest').checked).toBe(true);
      expect(root.dataset['theme']).toBe('dark');
      expect(root.dataset['palette']).toBe('forest');

      view.querySelector<HTMLButtonElement>('.appearance-reset')!.click();
      await fixture.whenStable();
      expect(mode('system').checked).toBe(true);
      expect(palette('indigo').checked).toBe(true);
      expect(localStorage.getItem('vault.language')).toBe('en');
      expect(view.querySelector('#draft')).toBe(draft);
      expect(draft.value).toBe('Unsaved text');
    } finally {
      if (originalTheme === null) root.removeAttribute('data-theme');
      else root.setAttribute('data-theme', originalTheme);
      if (originalPalette === null) root.removeAttribute('data-palette');
      else root.setAttribute('data-palette', originalPalette);
      if (originalChoice === null) localStorage.removeItem('vault.theme');
      else localStorage.setItem('vault.theme', originalChoice);
      if (originalPaletteChoice === null) localStorage.removeItem('vault.palette');
      else localStorage.setItem('vault.palette', originalPaletteChoice);
    }
  });

  it('unwinds Android settings history without navigating away from the draft', async () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Android');
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const push = vi.spyOn(history, 'pushState').mockImplementation(() => undefined);
    const native = {
      available: true,
      activeProfile: signal({ id: 'a', name: 'Alice', created_at: '' }),
      profilePending: signal(false),
    };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: NativeClient, useValue: native }],
    });
    const fixture = TestBed.createComponent(Shell);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    view.querySelector<HTMLButtonElement>('.menu-toggle')!.click();
    fixture.detectChanges();
    view.querySelector<HTMLButtonElement>('.desktop-settings-trigger')!.click();
    fixture.detectChanges();
    view.querySelector<HTMLButtonElement>('[data-category="general"]')!.click();
    await fixture.whenStable();
    expect(view.querySelector('app-appearance-settings')).not.toBeNull();
    expect(document.activeElement).toBe(view.querySelector('.settings-content h2'));
    expect(push.mock.calls.map(([state]) => state.vaultSettingsDepth)).toEqual([1, 2]);
    window.dispatchEvent(new PopStateEvent('popstate', { state: { vaultSettingsDepth: 1 } }));
    await fixture.whenStable();
    expect(view.querySelector('app-appearance-settings')).toBeNull();
    expect(document.activeElement).toBe(view.querySelector('[data-category="general"]'));
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    await fixture.whenStable();
    expect(view.querySelector('.settings-workspace')).toBeNull();
  });
});
