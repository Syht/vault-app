import { TestBed } from '@angular/core/testing';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { App } from './app';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: vi.fn() }));

describe('App', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('displays the version returned by the native command', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(invoke).mockResolvedValue({ version: '0.1.0' });
    const fixture = TestBed.createComponent(App);

    await fixture.whenStable();

    expect(invoke).toHaveBeenCalledExactlyOnceWith('get_app_version');
    expect(fixture.nativeElement.textContent).toContain('Version 0.1.0');
  });

  it('reports an IPC failure without displaying native error details', async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(invoke).mockRejectedValue({ code: 'internal', details: 'Sensitive failure details' });
    const fixture = TestBed.createComponent(App);

    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Could not read the app version.');
    expect(fixture.nativeElement.textContent).not.toContain('Sensitive failure details');
  });

  it('explains how to open Vault when visited in a browser', async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    const fixture = TestBed.createComponent(App);

    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain(
      'Open Vault from the desktop or mobile app.',
    );
    expect(invoke).not.toHaveBeenCalled();
  });
});
