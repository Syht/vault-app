import { Injectable, computed, signal } from '@angular/core';
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { ProfileContext, ProfileState } from './generated/contracts';

@Injectable({ providedIn: 'root' })
export class NativeClient {
  private readonly profileState = signal<ProfileState | null>(null);
  private profileRequest = 0;
  private readonly pendingProfiles = signal(0);
  readonly profilePending = computed(() => this.pendingProfiles() > 0);
  readonly activeContext = computed(() => this.profileState()?.active ?? null);
  readonly activeProfile = computed(() => {
    const state = this.profileState();
    return state?.profiles.find((profile) => profile.id === state.active?.profile_id) ?? null;
  });

  private async profileOperation(operation: () => Promise<ProfileState>): Promise<ProfileState> {
    const request = ++this.profileRequest;
    this.pendingProfiles.update((count) => count + 1);
    try {
      const state = await operation();
      if (request === this.profileRequest) this.profileState.set(state);
      return state;
    } finally {
      this.pendingProfiles.update((count) => count - 1);
    }
  }

  get available(): boolean {
    return isTauri();
  }

  getProfileState(): Promise<ProfileState> {
    return this.profileOperation(() => invoke<ProfileState>('get_profile_state'));
  }

  createProfile(name: string, expected: ProfileContext | null): Promise<ProfileState> {
    return this.profileOperation(() =>
      invoke<ProfileState>('create_profile', { request: { name, expected } }),
    );
  }

  selectProfile(profileId: string, expected: ProfileContext | null): Promise<ProfileState> {
    return this.profileOperation(() =>
      invoke<ProfileState>('select_profile', { request: { profile_id: profileId, expected } }),
    );
  }

  deleteProfile(profileId: string, expected: ProfileContext | null): Promise<ProfileState> {
    return this.profileOperation(() =>
      invoke<ProfileState>('delete_profile', {
        request: { profile_id: profileId, expected, confirmed: true },
      }),
    );
  }
}
