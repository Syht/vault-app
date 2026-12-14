import { Component, signal } from '@angular/core';
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { ConnectivityOutcome, ConnectivityReport } from '../app/native/generated/contracts';

const outcomes: Record<ConnectivityOutcome, string> = {
  success: 'Open Library responded with a valid search result.',
  no_results: 'Open Library responded successfully with no results.',
  client_unavailable: 'The native HTTPS client could not be initialized.',
  busy: 'A native request is already in progress.',
  rate_limited: 'The request was rate limited.',
  connection_failed: 'The native HTTPS client could not connect.',
  timed_out: 'The native HTTPS request timed out.',
  http_rejected: 'Open Library returned an unexpected HTTP status.',
  service_unavailable: 'Open Library is temporarily unavailable.',
  body_read_failed: 'The native HTTPS client could not read the response body.',
  response_too_large: 'The response exceeded the diagnostic size limit.',
  invalid_response: 'The response could not be decoded as an Open Library search result.',
};

@Component({
  selector: 'vault-connectivity-probe',
  templateUrl: './probe.html',
})
export class ConnectivityProbe {
  protected readonly native = isTauri();
  protected readonly pending = signal(false);
  protected readonly report = signal<ConnectivityReport | null>(null);
  protected readonly invocationFailed = signal(false);
  protected readonly outcomes = outcomes;

  protected async run(): Promise<void> {
    if (!this.native || this.pending()) return;

    this.pending.set(true);
    this.report.set(null);
    this.invocationFailed.set(false);
    try {
      this.report.set(await invoke<ConnectivityReport>('run_connectivity_probe'));
    } catch {
      this.invocationFailed.set(true);
    } finally {
      this.pending.set(false);
    }
  }
}
