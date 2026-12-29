import { computed, Injectable, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { ipcErrorCode } from './i18n/ipc-error';
import type { DailyBackupPreferences, DailyReport } from './native/generated/contracts';

export function calendarDay(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

type DailyCommand = 'check_daily_backup' | 'daily_backup_status' | 'save_daily_backup_preferences';

@Injectable({ providedIn: 'root' })
export class DailyBackups {
  private readonly current = signal<DailyReport | null>(null);
  readonly report = this.current.asReadonly();
  readonly stale = signal(false);
  readonly failure = signal(false);
  readonly rejected = signal(false);
  readonly uncertainSave = signal(false);
  private readonly replaced = signal(false);
  readonly coverageMessage = computed(() => {
    const report = this.report();
    if (this.stale() || !report?.preferences?.enabled) return null;
    switch (report.coverage) {
      case 'incomplete':
        return 'portability.checking' as const;
      case 'unavailable':
        return 'portability.retry' as const;
      case 'uncertain':
        return 'portability.unverified' as const;
      case 'covered':
        return this.replaced() ? ('portability.replaced' as const) : null;
      default:
        return null;
    }
  });
  private readonly pendingCause = signal<'published' | 'saved' | null>(null);
  readonly confirmation = computed(() => this.report()?.confirmation_required === true);
  readonly message = computed<
    | 'portability.uncertain'
    | 'portability.paused'
    | 'portability.capacity'
    | 'portability.reference'
    | 'portability.damaged'
    | 'portability.inspection'
    | 'portability.conflict'
    | 'portability.unsupported'
    | 'portability.review'
    | 'portability.createdPending'
    | 'portability.savedPending'
    | 'portability.pending'
    | null
  >(() => {
    const report = this.report();
    if (this.stale() || report?.cleanup === 'unknown') return 'portability.uncertain';
    if (report?.cleanup === 'paused') return 'portability.paused';
    if (report?.cleanup === 'review') return this.confirmation() ? null : 'portability.review';
    if (!report || report.cleanup === 'satisfied') return null;
    if (report.cleanup !== 'pending') return `portability.${report.cleanup}`;
    if (this.rejected() || this.uncertainSave()) return 'portability.pending';
    switch (this.pendingCause()) {
      case 'published':
        return 'portability.createdPending';
      case 'saved':
        return 'portability.savedPending';
      default:
        return 'portability.pending';
    }
  });
  private request = 0;
  private accepted = 0;
  private lastSave = 0;
  private readbackAfter = 0;
  readonly deleting = signal(false);
  // Settings may be closed while the native command is still in flight.
  // An inventory change alone cannot acknowledge a deletion.
  readonly deletionNotice = signal<
    'portability.deleteUnconfirmed' | 'catalog.vaultIsBusyPleaseTryAgain' | null
  >(null);
  readonly saveBusy = signal(false);

  async check(localDay: string, exportedAt: string): Promise<void> {
    await this.run('check_daily_backup', { localDay, exportedAt });
  }

  // A report requested before deletion cannot establish the remaining inventory.
  async refreshAfterDeletion(): Promise<void> {
    this.readbackAfter = this.request;
    this.stale.set(true);
    await this.refresh();
  }

  async refresh(): Promise<void> {
    await this.run('daily_backup_status');
  }

  async save(preferences: DailyBackupPreferences, confirmLimit: boolean): Promise<void> {
    // Never replay the other field from a stale snapshot. A deliberate reset
    // of an unreadable preference always starts disabled.
    if (
      this.stale() &&
      (this.report()?.preferences !== null || preferences.enabled || !confirmLimit)
    )
      return;
    await this.run('save_daily_backup_preferences', {
      preferences,
      confirmLimit,
      localDay: calendarDay(new Date()),
    });
  }

  private async run(command: DailyCommand, args?: Record<string, unknown>): Promise<void> {
    const request = ++this.request;
    const saving = command === 'save_daily_backup_preferences';
    const checking = command === 'check_daily_backup';
    if (saving) {
      this.lastSave = request;
      this.pendingCause.set(null);
    }
    try {
      const result = await invoke<DailyReport>(command, args);
      // A newer inventory cannot tell whether an earlier write was accepted.
      if (saving && request === this.lastSave) {
        this.saveBusy.set(false);
        this.rejected.set(result.setting === 'rejected');
        this.uncertainSave.set(result.setting === 'unknown');
      }
      const previous = this.current();
      // Revision follows native admission order, even if delivery is reversed.
      if (previous && previous.revision >= result.revision) return;
      this.accepted = Math.max(this.accepted, request);
      if (checking || result.coverage !== 'covered' || result.preferences?.enabled === false)
        this.replaced.set(result.publication === 'replaced');
      this.current.set(result);
      this.stale.set(
        request <= this.readbackAfter || result.backups === null || result.preferences === null,
      );
      if (!this.stale()) this.readbackAfter = 0;
      if (checking && result.publication !== 'unknown') this.failure.set(false);
      if (result.cleanup !== 'pending' || request < this.lastSave) this.pendingCause.set(null);
      else if (result.publication === 'published') this.pendingCause.set('published');
      else if (saving && result.setting === 'saved') this.pendingCause.set('saved');
    } catch (error) {
      if (saving && request !== this.lastSave) return;
      if (!saving && request < this.accepted) return;
      if (ipcErrorCode(error) === 'busy') {
        if (saving) {
          this.saveBusy.set(true);
          this.rejected.set(true);
          this.uncertainSave.set(false);
        }
        if (!this.report() && !checking) this.stale.set(true);
        return;
      }
      if (checking && ipcErrorCode(error)) this.failure.set(true);
      this.stale.set(true);
      if (saving) {
        this.saveBusy.set(false);
        this.rejected.set(false);
        this.uncertainSave.set(true);
        this.readbackAfter = this.request;
        // Read back effects once. Never submit the preference a second time.
        await this.refresh();
      }
    }
  }
}
