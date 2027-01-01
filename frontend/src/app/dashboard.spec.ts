import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Dashboard } from './dashboard';
import { I18n } from './i18n/i18n';
import type { DashboardSummary, ProfileContext } from './native/generated/contracts';
import { NativeClient } from './native/native-client';

describe('Dashboard', () => {
  let savedLanguage: string | null;
  const active = signal<ProfileContext>({ profile_id: 'a', generation: '1' });
  const invoke = vi.fn();
  const summary: DashboardSummary = {
    total: 0,
    by_status: [],
    by_media_type: [],
    in_progress: [],
  };

  beforeEach(() => {
    savedLanguage = localStorage.getItem('vault.language');
    localStorage.setItem('vault.language', 'en');
    active.set({ profile_id: 'a', generation: '1' });
    invoke.mockReset();
    vi.stubGlobal('__TAURI_INTERNALS__', { invoke });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: NativeClient, useValue: { activeContext: active } },
      ],
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    if (savedLanguage === null) localStorage.removeItem('vault.language');
    else localStorage.setItem('vault.language', savedLanguage);
  });

  it('distinguishes loading, error, empty and no in-progress titles', async () => {
    let finish!: (value: DashboardSummary) => void;
    invoke.mockImplementationOnce(
      () => new Promise<DashboardSummary>((resolve) => (finish = resolve)),
    );
    const fixture = TestBed.createComponent(Dashboard);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('Loading your dashboard');
    finish(summary);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(root.textContent).toContain('Your library is empty');
    const add = root.querySelector('a[href="/library/new"]');
    expect(add?.getAttribute('aria-label')).toBe('Add a title');
    expect(add?.textContent?.trim()).toBe('');
    invoke.mockRejectedValueOnce(new Error('Read failed'));
    active.set({ profile_id: 'b', generation: '2' });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('Could not load');
    invoke.mockResolvedValueOnce({
      ...summary,
      total: 1,
      by_status: [{ status: 'FINISHED', count: 1 }],
      by_media_type: [{ media_type: 'BOOK', count: 1 }],
    });
    root.querySelector('button')?.click();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(root.textContent).toContain('No titles are in progress yet');
    expect(root.querySelector('a[href="/library?status=FINISHED"]')).not.toBeNull();
    expect(root.querySelector('a[href="/library?media_type=BOOK"]')).not.toBeNull();
  });

  it('updates the displayed collection on language changes without fetching it again', async () => {
    invoke.mockResolvedValue({
      ...summary,
      total: 1234,
      by_status: [{ status: 'TO_CONSUME', count: 1234 }],
      by_media_type: [{ media_type: 'SERIES', count: 1234 }],
    });
    const fixture = TestBed.createComponent(Dashboard);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(view.textContent).toContain('1,234');
    });
    expect(view.textContent).toContain('Planned');
    expect(view.textContent).toContain('TV series');

    TestBed.inject(I18n).setLanguage('fr');
    fixture.detectChanges();

    expect(view.textContent).toContain('1\u202f234');
    expect(view.textContent).toContain('À découvrir');
    expect(view.querySelector('a[href="/library/new"]')?.getAttribute('title')).toBe(
      'Ajouter une œuvre',
    );
    expect(view.textContent).toContain('Série TV');
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('discards an old snapshot after switching away and back', async () => {
    let finish!: (value: DashboardSummary) => void;
    invoke.mockImplementationOnce(
      () => new Promise<DashboardSummary>((resolve) => (finish = resolve)),
    );
    invoke.mockResolvedValue(summary);
    const fixture = TestBed.createComponent(Dashboard);
    fixture.detectChanges();
    active.set({ profile_id: 'b', generation: '2' });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    active.set({ profile_id: 'a', generation: '3' });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    finish({ ...summary, total: 5 });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Your library is empty');
    expect(invoke).toHaveBeenLastCalledWith(
      'get_dashboard',
      { request: { expected: active(), limit: expect.any(Number) } },
      undefined,
    );
  });
  it('updates capacity only across layout thresholds and ignores old resize responses', async () => {
    let width = 900;
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(() => new DOMRect(0, 0, width, 100));
    const viewport = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1440);
    let finish!: (value: DashboardSummary) => void;
    invoke.mockImplementationOnce(
      () => new Promise<DashboardSummary>((resolve) => (finish = resolve)),
    );
    invoke.mockResolvedValue(summary);
    const fixture = TestBed.createComponent(Dashboard);
    try {
      fixture.detectChanges();
      expect(invoke.mock.calls[0][1].request.limit).toBe(4);
      width = 905;
      window.dispatchEvent(new Event('resize'));
      await new Promise((resolve) => setTimeout(resolve, 120));
      fixture.detectChanges();
      expect(invoke).toHaveBeenCalledTimes(1);

      width = 1650;
      window.dispatchEvent(new Event('resize'));
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(invoke).toHaveBeenCalledTimes(2);
      });
      expect(invoke.mock.calls[1][1].request.limit).toBe(8);
      finish({ ...summary, total: 5 });
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(fixture.nativeElement.textContent).toContain('Your library is empty');
      });
    } finally {
      rect.mockRestore();
      viewport.mockRestore();
    }
  });
});
