import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Dashboard } from './dashboard';
import type { DashboardSummary, ProfileContext } from './native/generated/contracts';
import { NativeClient } from './native/native-client';

describe('Dashboard', () => {
  const active = signal<ProfileContext>({ profile_id: 'a', generation: '1' });
  const invoke = vi.fn();
  const summary: DashboardSummary = {
    total: 0,
    by_status: [],
    by_media_type: [],
    in_progress: [],
  };

  beforeEach(() => {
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
  afterEach(() => vi.unstubAllGlobals());

  it('distinguishes loading, error, empty and no in-progress works', async () => {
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
    expect(root.textContent).toContain('No works are in progress yet');
    expect(root.querySelector('a[href="/library?status=FINISHED"]')).not.toBeNull();
    expect(root.querySelector('a[href="/library?media_type=BOOK"]')).not.toBeNull();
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
      { request: { expected: active() } },
      undefined,
    );
  });
});
