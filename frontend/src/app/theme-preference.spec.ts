import { TestBed } from '@angular/core/testing';
import { ThemePreference } from './theme-preference';

describe('ThemePreference', () => {
  const keys = ['vault.theme', 'vault.palette', 'vault.language', 'vault.catalog.layout'];
  const root = document.documentElement;
  let storage: Map<string, string | null>;
  let query: EventTarget;

  beforeEach(() => {
    storage = new Map(keys.map((key) => [key, localStorage.getItem(key)]));
    for (const key of keys) localStorage.removeItem(key);
    query = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal('matchMedia', () => query);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete root.dataset['theme'];
    delete root.dataset['palette'];
    for (const [key, value] of storage) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
  });

  function changeSystem(matches: boolean): void {
    query.dispatchEvent(Object.assign(new Event('change'), { matches }));
  }

  it('retains the saved mode and palette across service instances', () => {
    localStorage.setItem('vault.theme', 'dark');
    const preference = TestBed.inject(ThemePreference);
    expect(preference.mode()).toBe('dark');
    expect(preference.palette()).toBe('indigo');
    preference.setPalette('forest');
    TestBed.resetTestingModule();
    const restarted = TestBed.inject(ThemePreference);
    expect(restarted.current()).toBe('dark');
    expect(restarted.palette()).toBe('forest');
    expect(root.dataset['palette']).toBe('forest');
  });

  it('follows live system changes until the quick toggle selects the opposite mode', () => {
    const preference = TestBed.inject(ThemePreference);
    preference.setPalette('plum');
    expect(preference.mode()).toBe('system');
    changeSystem(true);
    expect(preference.current()).toBe('dark');
    preference.toggle();
    expect(preference.current()).toBe('light');
    expect(localStorage.getItem('vault.theme')).toBe('light');
    expect(preference.palette()).toBe('plum');
    preference.setMode('system');
    expect(preference.current()).toBe('dark');
    expect(localStorage.getItem('vault.theme')).toBeNull();
    expect(root.dataset['theme']).toBeUndefined();
  });

  it('resets appearance alone and ignores unknown saved values', () => {
    localStorage.setItem('vault.theme', 'invalid');
    localStorage.setItem('vault.palette', 'invalid');
    localStorage.setItem('vault.language', 'fr');
    localStorage.setItem('vault.catalog.layout', 'list');
    const preference = TestBed.inject(ThemePreference);
    expect(preference.mode()).toBe('system');
    expect(preference.palette()).toBe('indigo');
    preference.setMode('dark');
    preference.setPalette('ocean');
    preference.reset();
    expect(root.dataset['theme']).toBeUndefined();
    expect(root.dataset['palette']).toBe('indigo');
    expect(localStorage.getItem('vault.theme')).toBeNull();
    expect(localStorage.getItem('vault.palette')).toBeNull();
    expect(localStorage.getItem('vault.language')).toBe('fr');
    expect(localStorage.getItem('vault.catalog.layout')).toBe('list');
  });

  it('applies choices immediately when the WebView denies access to storage', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Storage unavailable', 'SecurityError');
    });
    const preference = TestBed.inject(ThemePreference);
    preference.setMode('dark');
    preference.setPalette('ocean');
    expect(root.dataset['theme']).toBe('dark');
    expect(root.dataset['palette']).toBe('ocean');
    preference.reset();
    expect(root.dataset['theme']).toBeUndefined();
    expect(root.dataset['palette']).toBe('indigo');
  });
});
