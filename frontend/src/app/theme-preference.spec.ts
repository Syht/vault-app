import { TestBed } from '@angular/core/testing';
import { AppearanceSettings } from './appearance-settings';
import { ThemePreference } from './theme-preference';

describe('ThemePreference', () => {
  const keys = [
    'vault.illustrations',
    'vault.theme',
    'vault.palette',
    'vault.language',
    'vault.catalog.layout',
  ];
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
    root.removeAttribute('data-panoramas');
    root.removeAttribute('data-engravings');
    root.style.removeProperty('--panorama-intensity');
    root.style.removeProperty('--engraving-intensity');
    delete root.dataset['theme'];
    delete root.dataset['palette'];
    for (const [key, value] of storage) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
  });

  it.each([
    ['{}', 100, 50],
    ['invalid', 100, 50],
    ['{"panoramas":0}', 0, 50],
    ['{"panoramas":101,"engravings":0}', 100, 0],
    ['{"panoramas":-1,"engravings":100}', 100, 100],
    ['{"panoramas":"40","engravings":10.5}', 100, 50],
  ])('restores valid illustration values independently from %s', (raw, panoramas, engravings) => {
    localStorage.setItem('vault.illustrations', raw);
    expect(TestBed.inject(ThemePreference).illustrations()).toEqual({ panoramas, engravings });
  });

  it('previews without writing, retains zeros across restarts and resets only artwork', () => {
    const theme = TestBed.inject(ThemePreference);
    expect(theme.illustrations()).toEqual({ panoramas: 100, engravings: 50 });
    theme.setMode('dark');
    theme.setPalette('forest');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    for (const value of [80, 35, 0]) theme.previewIntensity('panoramas', value);
    expect(root.style.getPropertyValue('--panorama-intensity')).toBe('0');
    expect(root.hasAttribute('data-panoramas')).toBe(false);
    expect(theme.illustrations().engravings).toBe(50);
    expect(write).not.toHaveBeenCalled();
    theme.saveIllustrations();
    expect(write).toHaveBeenCalledTimes(1);
    theme.previewIntensity('engravings', 0);
    theme.saveIllustrations();
    theme.toggle();
    TestBed.resetTestingModule();
    const restarted = TestBed.inject(ThemePreference);
    expect(restarted.illustrations()).toEqual({ panoramas: 0, engravings: 0 });
    expect(root.hasAttribute('data-engravings')).toBe(false);
    restarted.resetIllustrations();
    TestBed.resetTestingModule();
    const reset = TestBed.inject(ThemePreference);
    expect(reset.illustrations()).toEqual({ panoramas: 100, engravings: 50 });
    expect(reset.palette()).toBe('forest');
    expect(reset.mode()).toBe('light');
  });

  it('restores both sliders on failure, allows retry and discards interrupted input', () => {
    const fixture = TestBed.createComponent(AppearanceSettings);
    fixture.detectChanges();
    const theme = TestBed.inject(ThemePreference);
    const view: HTMLElement = fixture.nativeElement;
    const slider = view.querySelector<HTMLInputElement>('input[type=range]')!;
    const move = () => {
      slider.value = '24';
      slider.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(slider.getAttribute('aria-valuetext')).toBe('24 %');
    };
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Denied');
    });
    // A keyboard step dispatches both events before Angular can render the preview.
    slider.value = '99';
    slider.dispatchEvent(new Event('input'));
    slider.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(slider.value).toBe('100');
    expect(view.querySelector('[role=alert]')).toBeTruthy();
    move();
    slider.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(view.querySelector('[role=alert]')).toBeNull();
    theme.previewIntensity('engravings', 90);
    fixture.destroy();
    expect(theme.illustrations()).toEqual({ panoramas: 24, engravings: 50 });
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
