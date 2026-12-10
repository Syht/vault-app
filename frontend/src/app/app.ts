import { Component, inject, OnInit, PendingTasks, signal } from '@angular/core';
import { NativeClient } from './native/native-client';

type VersionState =
  { kind: 'loading' } | { kind: 'ready'; version: string } | { kind: 'error'; message: string };

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App implements OnInit {
  private readonly native = inject(NativeClient);
  private readonly pendingTasks = inject(PendingTasks);
  protected readonly versionState = signal<VersionState>({ kind: 'loading' });

  ngOnInit(): void {
    this.pendingTasks.run(() => this.loadVersion());
  }

  private async loadVersion(): Promise<void> {
    if (!this.native.available) {
      this.versionState.set({
        kind: 'error',
        message: 'Open Vault from the desktop or mobile app.',
      });
      return;
    }

    try {
      const { version } = await this.native.getAppVersion();
      this.versionState.set({ kind: 'ready', version });
    } catch {
      this.versionState.set({ kind: 'error', message: 'Could not read the app version.' });
    }
  }
}
