import { provideRouter, Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { I18n } from './i18n/i18n';
import { NativeClient } from './native/native-client';
import type { ProfileState } from './native/generated/contracts';

const alice = { id: 'alice', name: 'Alice', created_at: '2026-01-01T00:00:00Z' };
const bob = { id: 'bob', name: 'Bob', created_at: '2026-01-02T00:00:00Z' };
const aliceContext = { profile_id: 'alice', generation: '1' };
const initial: ProfileState = { profiles: [alice, bob], active: aliceContext };

describe('profile management', () => {
  const native = {
    available: true,
    getProfileState: vi.fn(),
    createProfile: vi.fn(),
    selectProfile: vi.fn(),
    deleteProfile: vi.fn(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    delete document.documentElement.dataset['theme'];
    localStorage.removeItem('vault.theme');
    localStorage.setItem('vault.language', 'en');
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    });
    native.getProfileState.mockResolvedValue(initial);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: NativeClient, useValue: native }],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete document.documentElement.dataset['theme'];
    localStorage.removeItem('vault.theme');
    localStorage.removeItem('vault.language');
    document.documentElement.lang = 'en';
  });

  async function render(): Promise<{
    fixture: ReturnType<typeof TestBed.createComponent<App>>;
    view: HTMLElement;
  }> {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    return { fixture, view: fixture.nativeElement as HTMLElement };
  }

  function button(view: HTMLElement, label: string): HTMLButtonElement {
    return view.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
  }

  function fillAndSubmit(form: HTMLFormElement, name: string): void {
    const input = form.querySelector('input')!;
    input.value = name;
    input.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit', { cancelable: true }));
  }

  it('creates the first profile directly from Welcome', async () => {
    native.getProfileState.mockResolvedValue({ profiles: [], active: null });
    native.createProfile.mockResolvedValue(initial);
    const navigate = TestBed.inject(Router).navigate;
    const { fixture, view } = await render();
    expect(view.querySelector('h1')?.textContent).toContain('Welcome to Vault');
    expect(view.querySelector('.profile-list')).toBeNull();
    const form = view.querySelector<HTMLFormElement>('main form')!;
    expect(form.querySelector('button[type="submit"]')?.textContent.trim()).toBe(
      'Create my profile',
    );
    fillAndSubmit(form, ' New ');
    await fixture.whenStable();
    expect(native.createProfile).toHaveBeenCalledWith('New', null);
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
    expect(view.querySelector('h1')?.textContent?.trim()).toBe('Profiles');
  });

  it('switches language before the first profile and keeps the draft and visible error', async () => {
    native.getProfileState.mockResolvedValue({ profiles: [], active: null });
    const { fixture, view } = await render();
    const form = view.querySelector<HTMLFormElement>('main form')!;
    fillAndSubmit(form, '');
    await fixture.whenStable();
    expect(view.querySelector('[role="alert"]')?.textContent).toContain('Enter a profile name.');
    const input = form.querySelector('input')!;
    input.value = 'Élodie';
    input.dispatchEvent(new Event('input'));
    view.querySelector<HTMLButtonElement>('.header-inner .language-trigger')!.click();
    await fixture.whenStable();
    view.querySelector<HTMLButtonElement>('[role="menuitemradio"][lang="fr"]')!.click();
    await fixture.whenStable();
    expect(view.querySelector('h1')?.textContent).toContain('Bienvenue dans Vault');
    expect(view.querySelector('[role="alert"]')?.textContent).toContain(
      'Saisissez un nom de profil.',
    );
    expect(view.querySelector('main form input')).toBe(input);
    expect(input.value).toBe('Élodie');
    expect(document.documentElement.lang).toBe('fr');
    expect(native.createProfile).not.toHaveBeenCalled();
  });

  it('preserves stale-context recovery while changing the displayed error language', async () => {
    native.selectProfile.mockRejectedValue({ code: 'stale_context' });
    const { fixture, view } = await render();
    view.querySelectorAll<HTMLButtonElement>('.profile-select')[1].click();
    await fixture.whenStable();
    expect(view.querySelector('[role="alert"]')?.textContent).toContain('Reload');
    TestBed.inject(I18n).setLanguage('fr');
    await fixture.whenStable();
    const alert = view.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain('Le profil actif a changé.');
    expect(alert.querySelector('button')?.textContent?.trim()).toBe('Recharger');
  });

  it.each(['missing_profile', 'invalid_profile_id'])(
    'offers to reload a populated profile list for %s',
    async (code) => {
      native.selectProfile.mockRejectedValue({ code });
      const { fixture, view } = await render();
      view.querySelectorAll<HTMLButtonElement>('.profile-select')[1].click();
      await fixture.whenStable();
      expect(view.querySelector('.profile-list')).not.toBeNull();
      const alert = view.querySelector('[role="alert"]')!;
      expect(alert.textContent).toContain('This profile is no longer available.');
      alert.querySelector('button')!.click();
      await fixture.whenStable();
      expect(native.getProfileState).toHaveBeenCalledTimes(2);
    },
  );

  it('opens the library only after the selected profile becomes active', async () => {
    native.getProfileState.mockResolvedValue({ ...initial, active: null });
    native.selectProfile
      .mockRejectedValueOnce({ code: 'busy' })
      .mockResolvedValueOnce({ ...initial, active: aliceContext });
    const navigate = TestBed.inject(Router).navigate;
    const { fixture, view } = await render();
    const select = view.querySelector<HTMLButtonElement>('.profile-select')!;
    select.click();
    await fixture.whenStable();
    expect(view.querySelector('[role="alert"]')?.textContent).toContain('Vault is busy');
    expect(navigate).not.toHaveBeenCalled();

    select.click();
    await fixture.whenStable();
    expect(native.selectProfile).toHaveBeenLastCalledWith('alice', null);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/dashboard']);
  });

  it('returns to the library when selecting the already active profile', async () => {
    const navigate = TestBed.inject(Router).navigate;
    const { fixture, view } = await render();
    view.querySelector<HTMLButtonElement>('.profile-select[aria-current="true"]')!.click();
    await fixture.whenStable();
    expect(native.selectProfile).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/dashboard']);
  });

  it('does not redirect after leaving profile management during selection', async () => {
    let resolve!: (state: ProfileState) => void;
    native.selectProfile.mockReturnValue(new Promise<ProfileState>((done) => (resolve = done)));
    const navigate = TestBed.inject(Router).navigate;
    const { fixture, view } = await render();
    view.querySelector<HTMLButtonElement>('.profile-row:last-child .profile-select')!.click();
    expect(native.selectProfile).toHaveBeenCalledWith(bob.id, aliceContext);
    fixture.destroy();
    resolve({ ...initial, active: { profile_id: bob.id, generation: '2' } });
    await Promise.resolve();
    await Promise.resolve();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('creates an additional profile with the current context', async () => {
    native.createProfile.mockResolvedValue(initial);
    const { fixture, view } = await render();
    const newProfile = view.querySelector<HTMLButtonElement>('.profiles-header button')!;
    expect(newProfile.querySelector('.plus')?.textContent).toBe('+');
    newProfile.click();
    const dialog = view.querySelector<HTMLDialogElement>('[aria-labelledby="create-title"]')!;
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('button[type="submit"]')?.textContent.trim()).toBe(
      'Create profile',
    );
    fillAndSubmit(dialog.querySelector('form')!, ' New ');
    await fixture.whenStable();
    expect(native.createProfile).toHaveBeenCalledWith('New', aliceContext);
    expect(dialog.open).toBe(false);
  });

  it('requires confirmation and protects the last profile', async () => {
    native.deleteProfile.mockResolvedValue({
      profiles: [bob],
      active: { profile_id: 'bob', generation: '2' },
    });
    const { fixture, view } = await render();
    button(view, 'Actions for Alice').click();
    await fixture.whenStable();
    expect(button(view, 'Actions for Alice').getAttribute('aria-expanded')).toBe('true');
    button(view, 'Delete Alice').click();
    expect(native.deleteProfile).not.toHaveBeenCalled();
    const dialog = view.querySelector<HTMLDialogElement>('[aria-labelledby="delete-title"]')!;
    expect(dialog.open).toBe(true);
    dialog.querySelector<HTMLButtonElement>('.secondary')!.click();
    expect(native.deleteProfile).not.toHaveBeenCalled();
    expect(dialog.open).toBe(false);

    button(view, 'Actions for Alice').click();
    button(view, 'Delete Alice').click();
    dialog.querySelector<HTMLButtonElement>('.destructive')!.click();
    await fixture.whenStable();
    expect(native.deleteProfile).toHaveBeenCalledWith('alice', aliceContext);
    expect(button(view, 'Delete Bob').disabled).toBe(true);
  });

  it('dismisses the actions disclosure with Escape or a click outside', async () => {
    const { fixture, view } = await render();
    const trigger = button(view, 'Actions for Alice');
    trigger.click();
    await fixture.whenStable();
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);

    trigger.click();
    await fixture.whenStable();
    view.querySelector('h1')!.click();
    await fixture.whenStable();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens the actions above a trigger near the lower viewport edge', async () => {
    const { fixture, view } = await render();
    const trigger = button(view, 'Actions for Alice');
    const panel = view.querySelector<HTMLElement>('#actions-alice')!;
    const viewportHeight = vi
      .spyOn(document.documentElement, 'clientHeight', 'get')
      .mockReturnValue(300);
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(200, 245, 44, 44));
    vi.spyOn(panel, 'offsetHeight', 'get').mockReturnValue(54);

    trigger.click();
    await fixture.whenStable();
    expect(panel.hidden).toBe(false);
    expect(panel.classList.contains('opens-above')).toBe(true);
    viewportHeight.mockRestore();
  });

  it('captures the active context when confirmation is opened', async () => {
    const previous = { ...aliceContext };
    native.getProfileState.mockResolvedValue({ ...initial, active: previous });
    native.deleteProfile.mockResolvedValue(initial);
    const { fixture, view } = await render();
    button(view, 'Actions for Alice').click();
    button(view, 'Delete Alice').click();
    previous.generation = '2';
    view.querySelector<HTMLButtonElement>('dialog .destructive')!.click();
    await fixture.whenStable();
    expect(native.deleteProfile).toHaveBeenCalledWith('alice', aliceContext);
  });

  it('suppresses the indicator for fast actions', async () => {
    const { fixture, view } = await render();
    vi.useFakeTimers();
    const target = view.querySelector<HTMLButtonElement>(
      '.profile-row:last-child .profile-select',
    )!;
    native.selectProfile.mockResolvedValue(initial);
    target.click();
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(25);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(250);
    fixture.detectChanges();
    expect(view.querySelector('.pending-overlay.visible')).toBeNull();
    expect(target.disabled).toBe(false);
  });

  it('blocks profile actions before revealing the delayed indicator and unblocks on completion', async () => {
    let resolve!: (value: ProfileState) => void;
    native.selectProfile.mockReturnValue(new Promise<ProfileState>((done) => (resolve = done)));
    const { fixture, view } = await render();
    vi.useFakeTimers();
    const target = view.querySelector<HTMLButtonElement>(
      '.profile-row:last-child .profile-select',
    )!;
    target.click();
    fixture.detectChanges();
    expect(target.disabled).toBe(true);
    expect(view.querySelector('.pending-overlay.visible')).toBeNull();
    expect(native.selectProfile).toHaveBeenCalledWith('bob', aliceContext);
    await vi.advanceTimersByTimeAsync(200);
    fixture.detectChanges();
    expect(view.querySelector('.pending-overlay.visible')).not.toBeNull();

    resolve({ ...initial, active: { profile_id: 'bob', generation: '2' } });
    await Promise.resolve();
    fixture.detectChanges();
    expect(target.disabled).toBe(false);
    expect(target.getAttribute('aria-current')).toBe('true');
    expect(view.querySelector('.pending-overlay.visible')).toBeNull();
  });

  it('announces a delayed creation inside the open dialog outside its busy form', async () => {
    let resolve!: (value: ProfileState) => void;
    native.createProfile.mockReturnValue(new Promise<ProfileState>((done) => (resolve = done)));
    const { fixture, view } = await render();
    view.querySelector<HTMLButtonElement>('.profiles-header button')!.click();
    const dialog = view.querySelector<HTMLDialogElement>('[aria-labelledby="create-title"]')!;
    const form = dialog.querySelector('form')!;
    const status = dialog.querySelector<HTMLElement>('[role="status"]')!;

    vi.useFakeTimers();
    fillAndSubmit(form, 'New');
    fixture.detectChanges();
    expect(form.getAttribute('aria-busy')).toBe('true');
    expect(status.textContent.trim()).toBe('');
    expect(dialog.dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(false);

    await vi.advanceTimersByTimeAsync(200);
    fixture.detectChanges();
    expect(dialog.open).toBe(true);
    expect(status.closest('[aria-busy="true"]')).toBeNull();
    expect(status.textContent.trim()).toBe('Working…');

    resolve(initial);
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    expect(form.getAttribute('aria-busy')).toBe('false');
    expect(status.textContent.trim()).toBe('');
    expect(dialog.open).toBe(false);
  });

  it('follows the system theme until the user toggles it', async () => {
    native.getProfileState.mockResolvedValue({ profiles: [], active: null });
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const { fixture, view } = await render();
    expect(document.documentElement.dataset['theme']).toBeUndefined();
    const toggle = button(view, 'Switch to light theme');
    expect(toggle.type).toBe('button');
    expect(toggle.hasAttribute('title')).toBe(false);
    toggle.focus();
    TestBed.inject(I18n).setLanguage('fr');
    await fixture.whenStable();
    expect(button(view, 'Passer au thème clair')).toBe(toggle);
    toggle.click();
    await fixture.whenStable();
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(localStorage.getItem('vault.theme')).toBe('light');
    expect(document.activeElement).toBe(toggle);
    expect(button(view, 'Passer au thème sombre')).toBe(toggle);
    TestBed.inject(I18n).setLanguage('en');
    await fixture.whenStable();
    expect(button(view, 'Switch to dark theme')).toBeTruthy();
  });

  it('restores a persisted explicit theme', async () => {
    native.getProfileState.mockResolvedValue({ profiles: [], active: null });
    localStorage.setItem('vault.theme', 'dark');
    const { view } = await render();
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(button(view, 'Switch to light theme')).toBeTruthy();
  });

  it('never displays raw native errors', async () => {
    native.getProfileState.mockRejectedValue({
      code: 'internal',
      details: 'Sensitive failure details',
    });
    const { view } = await render();
    expect(view.textContent).toContain('Could not complete the profile request');
    expect(view.textContent).not.toContain('Sensitive failure details');
  });
});
