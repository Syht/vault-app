import { Injectable, computed, signal } from '@angular/core';
import { invoke, isTauri } from '@tauri-apps/api/core';
import type {
  ConfirmExternalRequest,
  ConfirmEnrichmentRequest,
  EnrichmentResult,
  CredentialProvider,
  DiscoveryPreferences,
  ExternalConfirmationResult,
  ExternalPreview,
  ExternalSearchResult,
  ExternalSource,
  MediaIdRequest,
  OpenExternalLinkRequest,
  PreviewExternalRequest,
  ProviderCapabilities,
  RebindExternalPreviewRequest,
  ProfileContext,
  ProfileState,
  SearchExternalRequest,
} from './generated/contracts';

type ExternalCommands = {
  search_external: { request: SearchExternalRequest; response: ExternalSearchResult };
  preview_external: { request: PreviewExternalRequest; response: ExternalPreview };
  rebind_external_preview: { request: RebindExternalPreviewRequest; response: ExternalPreview };
  confirm_external: { request: ConfirmExternalRequest; response: ExternalConfirmationResult };
  confirm_enrichment: { request: ConfirmEnrichmentRequest; response: EnrichmentResult };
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
  private readonly discoveryRevision = signal(0);
  readonly discoveryPreferencesRevision = this.discoveryRevision.asReadonly();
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

  providerCredentialConfigured(provider: CredentialProvider): Promise<boolean> {
    return invoke('provider_credential_configured', { request: { provider } });
  }

  saveProviderCredential(provider: CredentialProvider, secret: string): Promise<void> {
    return invoke('save_provider_credential', { request: { provider, secret } });
  }

  removeProviderCredential(provider: CredentialProvider): Promise<void> {
    return invoke('remove_provider_credential', { request: { provider } });
  }

  testProviderCredential(provider: CredentialProvider): Promise<void> {
    return invoke('test_provider_credential', { request: { provider } });
  }

  getDiscoveryPreferences(): Promise<DiscoveryPreferences> {
    return invoke('get_discovery_preferences');
  }

  async saveDiscoveryPreferences(preferences: DiscoveryPreferences): Promise<DiscoveryPreferences> {
    const saved = await invoke<DiscoveryPreferences>('save_discovery_preferences', {
      request: { preferences },
    });
    this.discoveryRevision.update((value) => value + 1);
    return saved;
  }

  async resetDiscoveryPreferences(): Promise<DiscoveryPreferences> {
    const saved = await invoke<DiscoveryPreferences>('reset_discovery_preferences');
    this.discoveryRevision.update((value) => value + 1);
    return saved;
  }

  listProviderCapabilities(): Promise<ProviderCapabilities[]> {
    return invoke('list_provider_capabilities');
  }

  rebindExternalPreview(request: RebindExternalPreviewRequest): Promise<ExternalPreview> {
    return invokeExternal('rebind_external_preview', request);
  }

  searchExternal(request: SearchExternalRequest): Promise<ExternalSearchResult> {
    return invokeExternal('search_external', request);
  }

  previewExternal(request: PreviewExternalRequest): Promise<ExternalPreview> {
    return invokeExternal('preview_external', request);
  }

  confirmExternal(request: ConfirmExternalRequest): Promise<ExternalConfirmationResult> {
    return invokeExternal('confirm_external', request);
  }

  confirmEnrichment(request: ConfirmEnrichmentRequest): Promise<EnrichmentResult> {
    return invokeExternal('confirm_enrichment', request);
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
