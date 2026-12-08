import { TestBed } from '@angular/core/testing';

import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  const storageKey = 'vault.theme';
  const initialTheme = document.documentElement.dataset.bsTheme;
  const initialMatchMedia = window.matchMedia;
  let systemPreference: MediaQueryList;

  function setSystemDark(matches: boolean): void {
    Object.defineProperty(systemPreference, 'matches', { value: matches, configurable: true });
    systemPreference.dispatchEvent(Object.assign(new Event('change'), { matches }));
  }

  beforeEach(() => {
    localStorage.removeItem(storageKey);
    systemPreference = Object.assign(new EventTarget(), {
      matches: false,
      media: '(prefers-color-scheme: dark)',
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
    });
    window.matchMedia = jest.fn().mockReturnValue(systemPreference);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    jest.restoreAllMocks();
    localStorage.removeItem(storageKey);
    window.matchMedia = initialMatchMedia;
    if (initialTheme === undefined) {
      delete document.documentElement.dataset.bsTheme;
    } else {
      document.documentElement.dataset.bsTheme = initialTheme;
    }
  });

  it('follows operating system changes when using the default preference', () => {
    const service = TestBed.inject(ThemeService);

    expect(service.preference()).toBe('system');
    expect(window.matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
    expect(service.resolvedTheme()).toBe('light');
    expect(document.documentElement.dataset.bsTheme).toBe('light');

    setSystemDark(true);

    expect(service.resolvedTheme()).toBe('dark');
    expect(document.documentElement.dataset.bsTheme).toBe('dark');
  });

  it('persists an explicit choice and applies system changes after switching back', () => {
    const service = TestBed.inject(ThemeService);

    service.setPreference('light');
    setSystemDark(true);

    expect(service.preference()).toBe('light');
    expect(service.resolvedTheme()).toBe('light');
    expect(document.documentElement.dataset.bsTheme).toBe('light');
    expect(localStorage.getItem(storageKey)).toBe('light');

    service.setPreference('system');

    expect(service.resolvedTheme()).toBe('dark');
    expect(document.documentElement.dataset.bsTheme).toBe('dark');
    expect(localStorage.getItem(storageKey)).toBe('system');
  });

  it('restores a saved appearance when starting with the opposite system preference', () => {
    localStorage.setItem(storageKey, 'dark');

    const service = TestBed.inject(ThemeService);

    expect(service.preference()).toBe('dark');
    expect(service.resolvedTheme()).toBe('dark');
    expect(document.documentElement.dataset.bsTheme).toBe('dark');
  });

  it('falls back to the system appearance for an unsupported saved value', () => {
    localStorage.setItem(storageKey, 'unsupported');
    setSystemDark(true);

    const service = TestBed.inject(ThemeService);

    expect(service.preference()).toBe('system');
    expect(service.resolvedTheme()).toBe('dark');
    expect(document.documentElement.dataset.bsTheme).toBe('dark');
  });

  it('applies the selected appearance when the browser blocks storage', () => {
    const storageError = new DOMException('Storage is unavailable', 'SecurityError');
    jest.spyOn(Storage.prototype, 'getItem').mockImplementationOnce(() => {
      throw storageError;
    });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw storageError;
    });

    const service = TestBed.inject(ThemeService);
    expect(service.preference()).toBe('system');

    service.setPreference('dark');
    expect(service.preference()).toBe('dark');
    expect(document.documentElement.dataset.bsTheme).toBe('dark');
  });
});
