import { Injectable } from '@angular/core';
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { ProfileContext, ProfileState } from './generated/contracts';

@Injectable({ providedIn: 'root' })
export class NativeClient {
  get available(): boolean {
    return isTauri();
  }

  getProfileState(): Promise<ProfileState> {
    return invoke<ProfileState>('get_profile_state');
  }

  createProfile(name: string, expected: ProfileContext | null): Promise<ProfileState> {
    return invoke<ProfileState>('create_profile', { request: { name, expected } });
  }

  selectProfile(profileId: string, expected: ProfileContext | null): Promise<ProfileState> {
    return invoke<ProfileState>('select_profile', { request: { profile_id: profileId, expected } });
  }

  deleteProfile(profileId: string, expected: ProfileContext | null): Promise<ProfileState> {
    return invoke<ProfileState>('delete_profile', {
      request: { profile_id: profileId, expected, confirmed: true },
    });
  }
}
