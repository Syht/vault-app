import { TestBed } from '@angular/core/testing';
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { ConnectivityReport } from '../app/native/generated/contracts';
import { ConnectivityProbe } from './probe';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: vi.fn() }));

describe('connectivity probe', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(isTauri).mockReturnValue(true);
  });

  it('uses the single fixed command and displays native phases, status and retry information', async () => {
    let resolveReport!: (report: ConnectivityReport) => void;
    vi.mocked(invoke).mockReturnValue(
      new Promise<ConnectivityReport>((resolve) => {
        resolveReport = resolve;
      }),
    );
    const fixture = TestBed.createComponent(ConnectivityProbe);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const button = page.querySelector('button')!;
    button.click();
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    expect(page.textContent).toContain('Waiting for the native response');
    expect(invoke).toHaveBeenCalledExactlyOnceWith('run_connectivity_probe');

    resolveReport({
      phase: 'http_status',
      outcome: 'rate_limited',
      http_status: 429,
      retry_after_ms: 4000,
      elapsed_ms: 128,
    });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(button.disabled).toBe(false);
    expect(page.textContent).toContain('429');
    expect(page.textContent).toContain('4000 ms');
    expect(page.textContent).toContain('http_status');
  });

  it('displays a generic IPC failure when the native handler rejects', async () => {
    vi.mocked(invoke).mockRejectedValue('private invocation detail');
    const fixture = TestBed.createComponent(ConnectivityProbe);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    page.querySelector('button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.textContent).toContain('The native diagnostic command could not be invoked.');
    expect(page.textContent).not.toContain('private invocation detail');
  });
});
