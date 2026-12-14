import { Injectable, computed, signal } from '@angular/core';
import { invoke, isTauri } from '@tauri-apps/api/core';
import type {
  ConfirmExternalRequest,
  ExternalConfirmationResult,
  ExternalPreview,
  ExternalSearchCandidate,
  ExternalSource,
  MediaIdRequest,
  OpenExternalLinkRequest,
  PreviewExternalRequest,
  ProfileContext,
  ProfileState,
  SearchExternalRequest,
} from './generated/contracts';

type ExternalCommands = {
  search_external: { request: SearchExternalRequest; response: ExternalSearchCandidate[] };
  preview_external: { request: PreviewExternalRequest; response: ExternalPreview };
  confirm_external: { request: ConfirmExternalRequest; response: ExternalConfirmationResult };
  list_external_sources: { request: MediaIdRequest; response: ExternalSource[] };
  open_external_link: { request: OpenExternalLinkRequest; response: void };
};

function invokeExternal<K extends keyof ExternalCommands>(
  command: K,
  request: ExternalCommands[K]['request'],
): Promise<ExternalCommands[K]['response']> {
  return invoke(command, { request });
}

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

  searchExternal(request: SearchExternalRequest): Promise<ExternalSearchCandidate[]> {
    return invokeExternal('search_external', request);
  }

  previewExternal(request: PreviewExternalRequest): Promise<ExternalPreview> {
    return invokeExternal('preview_external', request);
  }

  confirmExternal(request: ConfirmExternalRequest): Promise<ExternalConfirmationResult> {
    return invokeExternal('confirm_external', request);
  }

  listExternalSources(id: string): Promise<ExternalSource[]> {
    return invokeExternal('list_external_sources', { id });
  }

  openExternalLink(request: OpenExternalLinkRequest): Promise<void> {
    return invokeExternal('open_external_link', request);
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
