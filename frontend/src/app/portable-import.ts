import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { I18n } from './i18n/i18n';
import { ipcErrorCode } from './i18n/ipc-error';
import type {
  DailyBackupPreferences,
  LocalBackup,
  LocalBackupKind,
  PortableConfirmation,
  PortablePreview,
} from './native/generated/contracts';

@Component({
  selector: 'app-portable-import',
  template: `
    @if (mode() !== 'welcome') {
      <h3>{{ i18n.t('portability.local') }}</h3>
      @if (mode() === 'settings') {
        @if (dailyFailure()) {
          <p class="notice" role="status">{{ i18n.t('portability.dailyFailed') }}</p>
        }
        @if (preferences(); as current) {
          <div class="backup-controls">
            <label>
              <input
                #daily
                type="checkbox"
                [checked]="current.enabled"
                [disabled]="busy()"
                (change)="savePreferences({ enabled: daily.checked, retention: current.retention })"
              />
              {{ i18n.t('portability.dailyEnabled') }}
            </label>
            <label>
              {{ i18n.t('portability.retention') }}
              <select
                #retention
                [value]="current.retention"
                [disabled]="busy()"
                (change)="
                  savePreferences({ enabled: current.enabled, retention: +retention.value })
                "
              >
                @for (limit of limits; track limit) {
                  <option [value]="limit" [selected]="limit === current.retention">
                    {{ limit }}
                  </option>
                }
              </select>
            </label>
          </div>
        }
        @if (latestDaily(); as backup) {
          <p>
            <small>{{
              i18n.t('portability.lastDaily', { date: localDate(backup.modified_ms) })
            }}</small>
          </p>
        }
        <button type="button" class="secondary" [disabled]="busy()" (click)="createBackup()">
          {{ i18n.t('portability.create') }}
        </button>
      }
      @if (backups().length) {
        <p>{{ i18n.t('portability.total', { size: size(totalBytes()) }) }}</p>
        <ul class="backup-list">
          @for (backup of backups(); track backup.id) {
            <li>
              <div>
                <strong>{{ kindTitle(backup.kind) }}</strong>
                <small>{{ localDate(backup.modified_ms) }} · {{ size(backup.bytes) }}</small>
              </div>
              <div class="backup-controls">
                <button
                  type="button"
                  class="secondary"
                  [disabled]="busy() || recovered()"
                  (click)="inspect(backup)"
                >
                  {{ i18n.t('portability.inspect') }}
                </button>
                <button
                  type="button"
                  class="secondary"
                  [disabled]="busy()"
                  (click)="exportFile(backup)"
                >
                  {{ i18n.t('portability.export') }}
                </button>
                @if (mode() === 'settings') {
                  <button
                    type="button"
                    class="secondary"
                    [disabled]="busy()"
                    (click)="pendingDeletion.set(backup)"
                  >
                    {{ i18n.t('portability.remove') }}
                  </button>
                }
              </div>
            </li>
          }
        </ul>
      } @else if (!busy()) {
        <p>{{ i18n.t('portability.noBackups') }}</p>
      }
      @if (pendingDeletion(); as backup) {
        <p class="notice">
          {{
            i18n.t(
              backup.kind === 'safety'
                ? 'portability.removeSafetyQuestion'
                : 'portability.removeQuestion'
            )
          }}
          <button type="button" class="secondary" (click)="pendingDeletion.set(null)">
            {{ i18n.t('profile.cancel') }}
          </button>
          <button type="button" class="destructive" [disabled]="busy()" (click)="remove(backup)">
            {{ i18n.t('portability.remove') }}
          </button>
        </p>
      }
      <p>
        <small>{{ i18n.t('portability.exportHelp') }}</small>
      </p>
    }
    @if (mode() === 'settings') {
      <button type="button" class="secondary" [disabled]="busy()" (click)="exportFile()">
        {{ i18n.t('portability.export') }}
      </button>
    }
    <button type="button" class="secondary" [disabled]="busy() || recovered()" (click)="select()">
      {{ i18n.t('portability.import') }}
    </button>
    @if (error(); as message) {
      <p class="notice" role="alert">{{ i18n.t(message) }}</p>
    }
    @if (recovered()) {
      <p class="notice" role="status">{{ i18n.t('portability.recovered') }}</p>
    }
    @if (exported()) {
      <p role="status">{{ i18n.t('portability.exported') }}</p>
    }
    @if (preview(); as data) {
      <section class="preview" [attr.aria-busy]="busy()">
        <p>{{ i18n.t('portability.date', { date: localDate(data.exported_at) }) }}</p>
        @if (data.profiles.length) {
          <ul>
            @for (name of data.profiles; track $index) {
              <li>{{ name }}</li>
            }
          </ul>
        }
        <p>
          {{
            i18n.t('portability.counts', {
              works: data.works.toLocaleString(i18n.language()),
              entries: data.library_entries.toLocaleString(i18n.language()),
              covers: data.covers.toLocaleString(i18n.language()),
            })
          }}
        </p>
        <p class="notice">{{ confirmationMessage(data.confirmation) }}</p>
        @if (typed()) {
          <label>
            {{ i18n.t('portability.typeConfirmation') }}
            <input #phrase [value]="typedValue()" (input)="typedValue.set(phrase.value)" />
          </label>
        }
        <div class="dialog-actions">
          <button type="button" class="secondary" [disabled]="busy()" (click)="preview.set(null)">
            {{ i18n.t('profile.cancel') }}
          </button>
          <button
            type="button"
            class="primary"
            [disabled]="busy() || (typed() && typedValue() !== 'VAULT')"
            (click)="apply(data)"
          >
            {{ i18n.t('portability.restore') }}
          </button>
        </div>
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
      margin-block: 0.75rem;
    }
    .preview {
      margin-block: 0.75rem;
      text-align: start;
    }
    .preview ul {
      overflow: auto;
      max-block-size: 8rem;
    }
    .preview label {
      display: grid;
      gap: 0.4rem;
    }
    .backup-list {
      display: grid;
      gap: 0.5rem;
      padding: 0;
      list-style: none;
    }
    .backup-list li {
      display: grid;
      gap: 0.35rem;
      border-block-end: 1px solid var(--border);
      padding-block: 0.4rem;
    }
    .backup-list small {
      display: block;
    }
    .backup-controls {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      margin-block: 0.3rem;
      align-items: center;
    }
  `,
})
export class PortableImport implements OnInit {
  private readonly document = inject(DOCUMENT);
  protected readonly i18n = inject(I18n);
  protected readonly busy = signal(false);
  protected readonly preview = signal<PortablePreview | null>(null);
  protected readonly typedValue = signal('');
  protected readonly recovered = signal(false);
  protected readonly exported = signal(false);
  readonly mode = input<'welcome' | 'settings' | 'recovery'>('welcome');
  readonly dailyFailure = input(false);
  protected readonly backups = signal<LocalBackup[]>([]);
  protected readonly preferences = signal<DailyBackupPreferences | null>(null);
  protected readonly pendingDeletion = signal<LocalBackup | null>(null);
  protected readonly limits = [1, 2, 3, 5, 7];
  protected readonly totalBytes = computed(() =>
    this.backups().reduce((sum, item) => sum + item.bytes, 0),
  );
  protected readonly latestDaily = computed(() =>
    this.backups().find((item) => item.kind === 'daily'),
  );
  protected readonly error = signal<
    | 'portability.failed'
    | 'portability.invalid'
    | 'portability.incompatible'
    | 'portability.changed'
    | null
  >(null);
  protected readonly typed = computed(() => {
    const level = this.preview()?.confirmation;
    return (
      level === 'overlapping_profiles' || level === 'disjoint_profiles' || level === 'recovery'
    );
  });

  ngOnInit(): void {
    if (this.mode() !== 'welcome') {
      void this.perform(async () => {
        await this.loadBackups();
        if (this.mode() === 'settings') {
          this.preferences.set(await invoke('get_daily_backup_preferences'));
        }
      });
    }
  }

  private async loadBackups(): Promise<void> {
    this.backups.set(await invoke('list_local_backups'));
  }

  protected size(bytes: number): string {
    return new Intl.NumberFormat(this.i18n.language(), {
      style: 'unit',
      unit: bytes >= 1_000_000 ? 'megabyte' : 'kilobyte',
      maximumFractionDigits: 1,
    }).format(bytes / (bytes >= 1_000_000 ? 1_000_000 : 1000));
  }

  protected localDate(value: string | number): string {
    return new Date(value).toLocaleString(this.i18n.language());
  }

  protected kindTitle(kind: LocalBackupKind): string {
    return this.i18n.t(`portability.${kind}`);
  }

  protected async inspect(backup: LocalBackup): Promise<void> {
    this.preview.set(null);
    this.typedValue.set('');
    await this.perform(async () =>
      this.preview.set(
        await invoke('prepare_local_restore', {
          id: backup.id,
          kind: backup.kind,
        }),
      ),
    );
  }

  protected async savePreferences(preferences: DailyBackupPreferences): Promise<void> {
    await this.perform(async () => {
      await invoke('save_daily_backup_preferences', { preferences });
      this.preferences.set(preferences);
      await this.loadBackups();
    });
  }

  protected async createBackup(): Promise<void> {
    await this.perform(async () => {
      await invoke('create_local_backup', { exportedAt: new Date().toISOString() });
      await this.loadBackups();
    });
  }

  protected async remove(backup: LocalBackup): Promise<void> {
    await this.perform(async () => {
      await invoke('delete_local_backup', { id: backup.id, kind: backup.kind, confirmed: true });
      this.pendingDeletion.set(null);
      await this.loadBackups();
    });
  }

  protected async exportFile(backup?: LocalBackup): Promise<void> {
    await this.perform(async () =>
      this.exported.set(
        await invoke('export_portable', {
          source: backup ? { id: backup.id, kind: backup.kind } : null,
          exportedAt: new Date().toISOString(),
        }),
      ),
    );
  }

  protected confirmationMessage(value: PortableConfirmation): string {
    return this.i18n.t(`portability.${value}`);
  }

  protected async select(): Promise<void> {
    this.preview.set(null);
    this.typedValue.set('');
    await this.perform(async () => this.preview.set(await invoke('prepare_portable_import')));
  }

  protected async apply(data: PortablePreview): Promise<void> {
    await this.perform(async () => {
      await invoke('apply_portable_import', {
        token: data.token,
        confirmation: this.typed() ? this.typedValue() : 'confirm',
        exportedAt: new Date().toISOString(),
      });
      this.preview.set(null);
      if (data.confirmation === 'recovery') {
        this.recovered.set(true);
      } else {
        this.document.defaultView?.location.reload();
      }
    });
  }

  private async perform(operation: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.exported.set(false);
    try {
      await operation();
    } catch (error) {
      const code = ipcErrorCode(error);
      this.error.set(
        code === 'corrupt'
          ? 'portability.invalid'
          : code === 'incompatible'
            ? 'portability.incompatible'
            : code === 'stale_context'
              ? 'portability.changed'
              : 'portability.failed',
      );
    } finally {
      this.busy.set(false);
    }
  }
}
