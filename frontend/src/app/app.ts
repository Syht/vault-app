import { Component, inject, OnInit, PendingTasks, signal } from '@angular/core';
import { NativeClient } from './native/native-client';
import type { Profile, ProfileContext, ProfileState } from './native/generated/contracts';

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App implements OnInit {
  private readonly native = inject(NativeClient);
  private readonly pendingTasks = inject(PendingTasks);
  private sequence = 0;
  protected readonly state = signal<ProfileState | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly pendingDelete = signal<{
    profile: Profile;
    expected: ProfileContext | null;
  } | null>(null);
  protected name = '';

  ngOnInit(): void {
    this.pendingTasks.run(() => this.load());
  }

  protected async load(): Promise<void> {
    if (!this.native.available) {
      this.error.set('Open Vault from the desktop or mobile app.');
      return;
    }
    await this.run(() => this.native.getProfileState());
  }

  protected async create(): Promise<void> {
    const name = this.name.trim();
    if (!name) {
      this.error.set('Enter a profile name.');
      return;
    }
    const success = await this.run(() =>
      this.native.createProfile(name, this.state()?.active ?? null),
    );
    if (success) this.name = '';
  }

  protected async select(profile: Profile): Promise<void> {
    await this.run(() => this.native.selectProfile(profile.id, this.state()?.active ?? null));
  }

  protected confirmDelete(profile: Profile, dialog: HTMLDialogElement): void {
    const active = this.state()?.active ?? null;
    this.pendingDelete.set({ profile, expected: active ? { ...active } : null });
    dialog.showModal();
  }

  protected async remove(dialog: HTMLDialogElement): Promise<void> {
    const pending = this.pendingDelete();
    if (!pending) return;
    dialog.close();
    this.pendingDelete.set(null);
    await this.run(() => this.native.deleteProfile(pending.profile.id, pending.expected));
  }

  protected cancelDelete(dialog: HTMLDialogElement): void {
    dialog.close();
    this.pendingDelete.set(null);
  }

  protected clearDelete(): void {
    this.pendingDelete.set(null);
  }

  private async run(operation: () => Promise<ProfileState>): Promise<boolean> {
    if (this.loading()) return false;
    const sequence = ++this.sequence;
    this.loading.set(true);
    this.error.set(null);
    try {
      const state = await operation();
      if (sequence !== this.sequence) return false;
      this.state.set(state);
      return true;
    } catch (error: unknown) {
      if (sequence !== this.sequence) return false;
      const code =
        typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
      this.error.set(
        code === 'busy'
          ? 'Vault is busy. Please try again.'
          : code === 'stale_context'
            ? 'The active profile changed. Reload and try again.'
            : code === 'incompatible'
              ? 'The local database is incompatible with this version of Vault.'
              : code === 'corrupt'
                ? 'The local database appears damaged. Your data has not been reset.'
                : code === 'unavailable'
                  ? 'Local storage is unavailable. Check access and try again.'
                  : code === 'last_profile'
                    ? 'Your last profile cannot be deleted.'
                    : 'Could not complete the request. Please try again.',
      );
      return false;
    } finally {
      if (sequence === this.sequence) this.loading.set(false);
    }
  }
}
