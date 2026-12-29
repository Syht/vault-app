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
    <div class="credential-list">
      @for (account of credentialProviders; track account.id) {
        <fieldset
          class="credential-card"
          [attr.aria-label]="account.label"
          [disabled]="credentialBusy() !== null"
        >
          <div class="credential-info">
            <strong>{{ account.label }}</strong>
            @let state = credentials()[account.id];
            <p role="status">
              @if (state === 'saved' || state === 'tested') {
                {{ i18n.t('settings.providerCredentialSaved') }}
              } @else if (state === 'missing') {
                {{ i18n.t('settings.providerCredentialMissing') }}
              } @else if (state === 'error') {
                {{ i18n.t('settings.providerCredentialError') }}
              }
            </p>
          </div>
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
                [attr.aria-label]="
                  i18n.t('settings.providerCredential', { provider: account.label })
                "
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
              <div class="connection-action">
                @let result = connectionTest()[account.id];
                <button type="button" class="secondary" (click)="testCredential(account.id)">
                  {{ i18n.t('settings.testProviderCredential') }}
                </button>
                <span class="connection-slot" role="status">
                  @if (result) {
                    @let message =
                      i18n.t(
                        result === 'pending'
                          ? 'settings.testingConnection'
                          : result === 'success'
                            ? 'settings.providerConnectionPassed'
                            : 'settings.providerConnectionFailed'
                      );
                    <span
                      class="connection-icon"
                      [class.connection-pending]="result === 'pending'"
                      [class.connection-success]="result === 'success'"
                      [class.connection-failure]="result === 'failure'"
                      [title]="message"
                      aria-hidden="true"
                      >{{ result === 'success' ? '✓' : result === 'failure' ? '×' : '' }}</span
                    >
                    <span class="visually-hidden">{{ message }}</span>
                  }
                </span>
              </div>
              <button
                type="button"
                class="icon-button credential-remove"
                [attr.aria-label]="i18n.t('settings.removeProviderCredential')"
                [title]="i18n.t('settings.removeProviderCredential')"
                (click)="removeCredential(account.id)"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                  <path d="M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7" />
                </svg>
              </button>
            </div>
          }
        </fieldset>
      }
    </div>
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
      background-color: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding-block: 0.55rem;
      padding-inline: 0.7rem var(--select-padding-end, 0.7rem);
      max-width: 24rem;
      width: 100%;
    }
    select {
      width: auto;
      max-width: min(100%, 24rem);
      min-height: 2.5rem;
      font-size: 0.875rem;
    }
    @media (pointer: coarse), (width <= 600px) {
      select {
        min-height: 2.75rem;
        font-size: 1rem;
      }
    }
    input[type='checkbox'] {
      accent-color: var(--accent);
    }
    @media (pointer: coarse), (width <= 600px) {
      label:has(> input[type='checkbox']) {
        min-block-size: 2.75rem;
      }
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
    .credential-list {
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding-inline: 0.65rem;
    }
    .credential-card {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.6rem 1rem;
      padding: 0.7rem 0;
      border: 0;
      border-bottom: 1px solid var(--border);
      border-radius: 0;
      min-block-size: 4.5rem;
    }
    .credential-card:last-child {
      border-bottom: 0;
    }
    .credential-info {
      display: grid;
      gap: 0.2rem;
    }
    .credential-info p {
      margin: 0;
    }
    .credential-entry,
    .credential-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
    }
    .credential-entry {
      flex: 0 1 auto;
      justify-content: flex-end;
      flex-wrap: nowrap;
      max-inline-size: 100%;
    }
    .credential-entry input {
      inline-size: 10rem;
      min-inline-size: 0;
      block-size: 2.5rem;
    }
    .credential-card .primary,
    .credential-card .secondary {
      min-block-size: 2.5rem;
      padding: 0.4rem 0.65rem;
      white-space: nowrap;
    }
    .credential-card .secondary {
      border: 1px solid var(--border);
    }
    .connection-action {
      display: flex;
      align-items: center;
      gap: 0.25rem;
    }
    .connection-slot {
      display: inline-grid;
      place-items: center;
      width: 1.4rem;
      height: 1.4rem;
    }
    .connection-icon {
      display: inline-grid;
      place-items: center;
      width: 1.2rem;
      height: 1.2rem;
      border: 1px solid;
      border-radius: 50%;
      line-height: 1;
    }
    .connection-success {
      color: #22834f;
    }
    :host-context([data-theme='dark']) .connection-success {
      color: #64d898;
    }
    .connection-pending {
      border-style: dotted;
      color: var(--muted);
    }
    .connection-failure {
      color: var(--danger-text);
    }
    .credential-remove {
      color: var(--danger-text);
      inline-size: 2.5rem;
      block-size: 2.5rem;
    }
    .credential-remove svg {
      inline-size: 1rem;
      block-size: 1rem;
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
  protected readonly connectionTest = signal<
    Partial<Record<CredentialProvider, 'pending' | 'success' | 'failure'>>
  >({});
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
    this.connectionTest.update((results) => ({ ...results, [provider]: 'pending' }));
    try {
      await this.native.testProviderCredential(provider);
      this.connectionTest.update((results) => ({ ...results, [provider]: 'success' }));
    } catch {
      this.connectionTest.update((results) => ({ ...results, [provider]: 'failure' }));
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
    this.connectionTest.update((results) => ({ ...results, [provider]: undefined }));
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
