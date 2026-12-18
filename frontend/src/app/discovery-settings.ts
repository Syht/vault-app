import { Component, inject, signal } from '@angular/core';
import { mediaLabel } from './catalog/media-display';
import { providerLabels } from './catalog/external-display';
import { I18n } from './i18n/i18n';
import type {
  CredentialProvider,
  DiscoveryLanguage,
  DiscoveryPreferences,
  ExternalProvider,
} from './native/generated/contracts';
import { NativeClient } from './native/native-client';

@Component({
  selector: 'app-discovery-settings',
  template: `
    @if (preferences(); as current) {
      <div class="provider-groups">
        @for (type of mediaTypes(current); track type) {
          <fieldset [disabled]="busy()">
            <legend>{{ mediaName(type) }}</legend>
            <label>
              {{ i18n.t('settings.preferredProvider') }}
              <select
                [value]="preferredProvider(current, type)"
                (change)="selectProvider(type, $event)"
              >
                @for (entry of providersFor(current, type); track entry.provider) {
                  <option
                    [value]="entry.provider"
                    [selected]="entry.provider === preferredProvider(current, type)"
                  >
                    {{ providerLabels[entry.provider] }}
                  </option>
                }
              </select>
            </label>
            @for (entry of providersFor(current, type); track entry.provider) {
              <label>
                <input
                  type="checkbox"
                  [checked]="entry.enabled"
                  (change)="toggleProvider(type, entry.provider, $event)"
                />
                {{ providerLabels[entry.provider] }}
              </label>
            }
          </fieldset>
        }
      </div>
      <label>
        {{ i18n.t('settings.metadataLanguage') }}
        <select [value]="current.language" [disabled]="busy()" (change)="changeLanguage($event)">
          <option value="interface">{{ i18n.t('settings.metadataInterfaceLanguage') }}</option>
          <option value="en" lang="en">English</option>
          <option value="fr" lang="fr">Français</option>
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          [checked]="current.cover_suggestions"
          [disabled]="busy()"
          (change)="toggleCovers($event)"
        />
        {{ i18n.t('settings.coverSuggestions') }}
      </label>
      <button class="secondary" type="button" [disabled]="busy()" (click)="reset()">
        {{ i18n.t('settings.resetDiscovery') }}
      </button>
    }
    <h3>{{ i18n.t('settings.providerCredentials') }}</h3>
    @for (account of credentialProviders; track account.id) {
      <fieldset class="credential-card" [disabled]="credentialBusy() !== null">
        <legend>{{ account.label }}</legend>
        @let state = credentials()[account.id];
        <p role="status">
          @if (state === 'saved' || state === 'tested') {
            {{ i18n.t('settings.providerCredentialSaved') }}
          } @else if (state === 'missing') {
            {{ i18n.t('settings.providerCredentialMissing') }}
          } @else if (state === 'error') {
            {{ i18n.t('settings.providerCredentialError') }}
          }
          @if (connectionTest()?.provider === account.id) {
            @switch (connectionTest()?.status) {
              @case ('pending') {
                <span role="status">◌ {{ i18n.t('settings.testingConnection') }}</span>
              }
              @case ('success') {
                <span class="connection-success" role="status"
                  ><span aria-hidden="true">✓</span>
                  {{ i18n.t('settings.providerConnectionPassed') }}</span
                >
              }
              @case ('failure') {
                <span class="connection-failure" role="status"
                  >⊗ {{ i18n.t('settings.providerCredentialError') }}</span
                >
              }
            }
          }
        </p>
        @if (credentialFailure() === account.id) {
          <p role="alert">{{ i18n.t('settings.providerCredentialError') }}</p>
        }
        @if (state === 'missing' || editing() === account.id) {
          <div class="credential-entry">
            <input
              #secret
              type="password"
              maxlength="1024"
              autocomplete="off"
              spellcheck="false"
              [attr.aria-label]="i18n.t('settings.providerCredential', { provider: account.label })"
            />
            <div class="credential-actions">
              <button type="button" class="primary" (click)="saveCredential(account.id, secret)">
                {{ i18n.t('settings.saveProviderCredential') }}
              </button>
              @if (state !== 'missing') {
                <button type="button" class="secondary" (click)="editing.set(null)">
                  {{ i18n.t('catalog.cancel') }}
                </button>
              }
            </div>
          </div>
        } @else if (state === 'saved' || state === 'tested' || state === 'error') {
          <div class="credential-actions">
            <button type="button" class="secondary" (click)="editing.set(account.id)">
              {{ i18n.t('settings.editProviderCredential') }}
            </button>
            <button type="button" class="secondary" (click)="testCredential(account.id)">
              {{ i18n.t('settings.testProviderCredential') }}
            </button>
            <button type="button" class="destructive" (click)="removeCredential(account.id)">
              {{ i18n.t('settings.removeProviderCredential') }}
            </button>
          </div>
        }
      </fieldset>
    }
    @if (failed()) {
      <p role="alert">{{ i18n.t('settings.discoverySettingsError') }}</p>
    }
  `,
  styles: `
    :host,
    fieldset {
      display: grid;
      gap: 0.5rem;
    }
    fieldset {
      padding: 0.65rem 0.8rem;
      margin: 0;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      min-inline-size: 0;
    }
    label {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }
    select,
    input[type='password'] {
      color: var(--text);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 0.55rem 0.7rem;
      max-width: 24rem;
      width: 100%;
    }
    select {
      width: auto;
    }
    input[type='checkbox'] {
      accent-color: var(--accent);
    }
    p,
    h3 {
      margin: 0;
    }
    .provider-groups {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(13rem, 100%), 1fr));
      gap: 0.75rem;
    }
    .credential-card {
      padding: 0.5rem 0.65rem;
      gap: 0.35rem;
    }
    .credential-card p {
      margin: 0;
    }
    .credential-entry {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
    }
    .credential-entry input {
      flex: 1 1 12rem;
    }
    .connection-success {
      color: #22834f;
    }
    :host-context([data-theme='dark']) .connection-success {
      color: #64d898;
    }
    .connection-success > span {
      display: inline-grid;
      place-items: center;
      width: 1.15em;
      height: 1.15em;
      border: 1px solid;
      border-radius: 50%;
    }
    .connection-failure {
      color: var(--danger, #bd3434);
    }
    .credential-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    button {
      justify-self: start;
    }
  `,
})
export class DiscoverySettings {
  protected readonly i18n = inject(I18n);
  protected readonly providerLabels = providerLabels;
  protected readonly preferences = signal<DiscoveryPreferences | null>(null);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly credentialProviders = [
    { id: 'tmdb', label: 'TMDB' },
    { id: 'my_anime_list', label: 'MyAnimeList' },
    { id: 'metron', label: 'Metron' },
  ] as const;
  protected readonly credentialBusy = signal<CredentialProvider | null>(null);
  protected readonly credentials = signal<
    Partial<Record<CredentialProvider, 'saved' | 'missing' | 'error' | 'tested'>>
  >({});
  protected readonly editing = signal<CredentialProvider | null>(null);
  protected readonly connectionTest = signal<{
    provider: CredentialProvider;
    status: 'pending' | 'success' | 'failure';
  } | null>(null);
  protected readonly credentialFailure = signal<CredentialProvider | null>(null);
  private readonly native = inject(NativeClient);

  constructor() {
    void this.run(() => this.native.getDiscoveryPreferences());
    for (const { id } of this.credentialProviders) {
      void this.native.providerCredentialConfigured(id).then(
        (saved) => {
          if (!this.credentials()[id] && this.credentialBusy() !== id) {
            this.setCredentialState(id, saved ? 'saved' : 'missing');
          }
        },
        () => {
          if (!this.credentials()[id] && this.credentialBusy() !== id)
            this.setCredentialState(id, 'error');
        },
      );
    }
  }

  protected mediaName(type: string): string {
    return mediaLabel(type, this.i18n);
  }

  protected mediaTypes(current: DiscoveryPreferences): string[] {
    return [...new Set(current.providers.map((entry) => entry.media_type))];
  }

  protected providersFor(current: DiscoveryPreferences, type: string) {
    return current.providers.filter((entry) => entry.media_type === type);
  }

  protected preferredProvider(current: DiscoveryPreferences, type: string): string {
    return this.providersFor(current, type)[0]?.provider ?? '';
  }

  protected selectProvider(type: string, event: Event): void {
    const current = this.preferences();
    if (!current) return;
    const provider = (event.target as HTMLSelectElement).value;
    const chosen = current.providers.find(
      (entry) => entry.media_type === type && entry.provider === provider,
    );
    if (!chosen) return;
    const providers = current.providers.filter((entry) => entry !== chosen);
    const index = providers.findIndex((entry) => entry.media_type === type);
    providers.splice(index < 0 ? providers.length : index, 0, chosen);
    void this.save({ ...current, providers });
  }

  protected toggleProvider(mediaType: string, provider: ExternalProvider, event: Event): void {
    const current = this.preferences();
    if (!current) return;
    const enabled = (event.target as HTMLInputElement).checked;
    void this.save({
      ...current,
      providers: current.providers.map((entry) =>
        entry.media_type === mediaType && entry.provider === provider
          ? { ...entry, enabled }
          : entry,
      ),
    });
  }

  protected changeLanguage(event: Event): void {
    const current = this.preferences();
    if (!current) return;
    const language = (event.target as HTMLSelectElement).value as DiscoveryLanguage;
    void this.save({ ...current, language });
  }

  protected toggleCovers(event: Event): void {
    const current = this.preferences();
    if (!current) return;
    void this.save({ ...current, cover_suggestions: (event.target as HTMLInputElement).checked });
  }

  protected reset(): void {
    void this.run(() => this.native.resetDiscoveryPreferences());
  }

  protected saveCredential(provider: CredentialProvider, input: HTMLInputElement): void {
    const secret = input.value.trim();
    if (!secret || this.credentialBusy()) return;
    input.value = '';
    void this.changeCredential(
      provider,
      () => this.native.saveProviderCredential(provider, secret),
      'saved',
    );
  }

  protected async testCredential(provider: CredentialProvider): Promise<void> {
    if (this.credentialBusy()) return;
    this.credentialBusy.set(provider);
    this.connectionTest.set({ provider, status: 'pending' });
    try {
      await this.native.testProviderCredential(provider);
      this.connectionTest.set({ provider, status: 'success' });
    } catch {
      this.connectionTest.set({ provider, status: 'failure' });
    } finally {
      this.credentialBusy.set(null);
    }
  }

  protected removeCredential(provider: CredentialProvider): void {
    void this.changeCredential(
      provider,
      () => this.native.removeProviderCredential(provider),
      'missing',
    );
  }

  private setCredentialState(
    provider: CredentialProvider,
    state: 'saved' | 'missing' | 'error' | 'tested',
  ): void {
    this.credentials.update((states) => ({ ...states, [provider]: state }));
  }

  private async changeCredential(
    provider: CredentialProvider,
    operation: () => Promise<void>,
    state: 'saved' | 'missing' | 'tested',
  ): Promise<void> {
    if (this.credentialBusy()) return;
    this.credentialBusy.set(provider);
    this.credentialFailure.set(null);
    if (this.connectionTest()?.provider === provider) this.connectionTest.set(null);
    try {
      await operation();
      this.setCredentialState(provider, state);
      this.editing.set(null);
    } catch {
      this.credentialFailure.set(provider);
    } finally {
      this.credentialBusy.set(null);
    }
  }

  private save(preferences: DiscoveryPreferences): Promise<void> {
    return this.run(() => this.native.saveDiscoveryPreferences(preferences));
  }

  private async run(operation: () => Promise<DiscoveryPreferences>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    try {
      this.preferences.set(await operation());
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
