import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  effect,
  DestroyRef,
  viewChildren,
  inject,
  Injector,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { DailyBackups } from './daily-backups';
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
  host: { '(keydown.escape)': 'escapeDeletion($event)' },
  imports: [NgTemplateOutlet],
  templateUrl: './portable-import.html',
  styleUrl: './portable-import.scss',
})
export class PortableImport implements OnInit {
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly previewHeading = viewChild<ElementRef<HTMLHeadingElement>>('previewHeading');
  private previewTrigger: HTMLElement | null = null;
  protected readonly i18n = inject(I18n);
  protected readonly busy = signal(false);
  protected readonly preview = signal<PortablePreview | null>(null);
  protected readonly typedValue = signal('');
  protected readonly unconfirmed = signal(false);
  private readonly closeResult = viewChild<ElementRef<HTMLButtonElement>>('closeResult');
  protected readonly recovered = signal(false);
  protected readonly exported = signal(false);
  readonly mode = input<'welcome' | 'settings' | 'recovery'>('welcome');
  protected readonly daily = inject(DailyBackups);
  private readonly limitControl = viewChild<ElementRef<HTMLSelectElement>>('retention');
  readonly blockingChange = output<boolean>();
  protected readonly selectedBackup = signal<LocalBackup | null>(null);
  private readonly recoveryList = signal<LocalBackup[] | null>(null);
  protected readonly inventory = computed(() =>
    this.mode() === 'settings' ? this.daily.report()?.backups : this.recoveryList(),
  );
  protected readonly backups = computed(() => this.inventory() ?? []);
  protected readonly preferences = computed(() => this.daily.report()?.preferences);
  protected readonly notice = computed(
    () =>
      this.daily.coverageMessage() ||
      this.daily.report()?.protection_uncertain ||
      this.daily.message() ||
      this.daily.confirmation() ||
      this.daily.failure() ||
      this.daily.rejected() ||
      this.daily.uncertainSave(),
  );
  protected readonly pendingDeletion = signal<LocalBackup | null>(null);
  private deletionIndex = -1;
  private readonly lifetime = inject(DestroyRef);
  private readonly cancelButton = viewChild<ElementRef<HTMLButtonElement>>('cancelButton');
  private readonly deleteButtons = viewChildren<ElementRef<HTMLButtonElement>>('deleteButton');
  private readonly deletionFailure = viewChild<ElementRef<HTMLElement>>('deletionFailure');
  private readonly failure = viewChild<ElementRef<HTMLElement>>('failure');
  private readonly listHeading = viewChild<ElementRef<HTMLElement>>('listHeading');

  constructor() {
    effect(() => {
      const target = this.pendingDeletion();
      if (target && !this.busy() && !this.currentBackup(target)) {
        this.pendingDeletion.set(null);
        this.restoreDeletionFocus(target);
      }
    });
  }

  protected currentBackup(target: LocalBackup): boolean {
    if (this.mode() !== 'settings' || this.daily.stale()) return false;
    const matches = this.backups().filter((b) => b.id === target.id && b.kind === target.kind);
    return (
      matches.length === 1 &&
      matches[0].modified_ms === target.modified_ms &&
      matches[0].bytes === target.bytes
    );
  }

  protected deletionLabel(backup: LocalBackup): string {
    const date = this.localDate(backup.modified_ms);
    const similar = this.backups().some(
      (b) =>
        b.kind === backup.kind &&
        b.id !== backup.id &&
        this.localDate(b.modified_ms) === date &&
        this.size(b.bytes) === this.size(backup.bytes),
    );
    return [
      this.kindTitle(backup.kind),
      date,
      this.size(backup.bytes),
      ...(similar ? [backup.id] : []),
    ].join(' · ');
  }

  protected requestDeletion(backup: LocalBackup): void {
    if (this.busy() || this.daily.deleting() || !this.currentBackup(backup)) return;
    this.daily.deletionNotice.set(null);
    this.deletionIndex = this.backups().indexOf(backup);
    this.error.set(null);
    this.pendingDeletion.set({ ...backup });
    this.focusCancellation();
  }

  private focusCancellation(): void {
    afterNextRender(() => this.cancelButton()?.nativeElement.focus(), { injector: this.injector });
  }

  protected escapeDeletion(event: Event): void {
    if (!this.pendingDeletion()) return;
    event.preventDefault();
    this.cancelDeletion();
  }

  protected cancelDeletion(): void {
    const target = this.pendingDeletion();
    if (!target || this.busy()) return;
    this.pendingDeletion.set(null);
    this.daily.deletionNotice.set(null);
    this.error.set(null);
    this.restoreDeletionFocus(target);
  }

  private restoreDeletionFocus(target: LocalBackup, fallback = this.deletionIndex): void {
    afterNextRender(
      () => {
        if (this.pendingDeletion() || this.busy()) return;
        const failure = (this.deletionFailure() ?? this.failure())?.nativeElement;
        if (failure) {
          failure.focus();
          return;
        }
        const position = this.backups().findIndex(
          (b) => b.kind === target.kind && b.id === target.id,
        );
        const buttons = this.deleteButtons();
        const index = position >= 0 ? position : Math.min(fallback, buttons.length - 1);
        const button = buttons[index]?.nativeElement;
        (button && !button.disabled ? button : this.listHeading()?.nativeElement)?.focus();
      },
      { injector: this.injector },
    );
  }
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
      });
    }
  }

  private async loadBackups(): Promise<void> {
    if (this.mode() === 'settings') await this.daily.refresh();
    else this.recoveryList.set(await invoke('list_local_backups'));
  }

  protected size(bytes: number): string {
    return new Intl.NumberFormat(this.i18n.language(), {
      style: 'unit',
      unit: bytes >= 1_000_000 ? 'megabyte' : 'kilobyte',
      maximumFractionDigits: 1,
    }).format(bytes / (bytes >= 1_000_000 ? 1_000_000 : 1000));
  }

  protected localDate(value: string | number): string {
    return new Date(value).toLocaleString(this.i18n.language(), {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  }

  protected kindTitle(kind: LocalBackupKind): string {
    return this.i18n.t(`portability.${kind}`);
  }

  protected async inspect(backup: LocalBackup): Promise<void> {
    this.resetPreview();
    this.rememberPreviewTrigger();
    this.selectedBackup.set(backup);
    await this.perform(async () =>
      this.showPreview(
        await invoke('prepare_local_restore', {
          id: backup.id,
          kind: backup.kind,
        }),
      ),
    );
    if (backup.kind === 'daily' && this.mode() === 'settings') await this.daily.refresh();
  }

  protected async savePreferences(
    preferences: DailyBackupPreferences,
    confirmLimit: boolean,
    control: HTMLSelectElement | HTMLInputElement | null = null,
  ): Promise<void> {
    const current = this.preferences();
    if (current && control instanceof HTMLSelectElement) control.value = String(current.retention);
    if (current && control instanceof HTMLInputElement) control.checked = current.enabled;
    await this.perform(() => this.daily.save(preferences, confirmLimit));
    afterNextRender(
      () => {
        if (this.document.activeElement === this.document.body)
          (control ?? this.limitControl()?.nativeElement)?.focus();
      },
      { injector: this.injector },
    );
  }

  protected async createBackup(): Promise<void> {
    await this.perform(async () => {
      await invoke('create_local_backup', { exportedAt: new Date().toISOString() });
      await this.loadBackups();
    });
  }

  protected async remove(backup: LocalBackup): Promise<void> {
    const target = this.pendingDeletion();
    if (
      this.busy() ||
      this.daily.deleting() ||
      !target ||
      target !== backup ||
      !this.currentBackup(target)
    )
      return;
    const position = this.backups().findIndex((b) => b.id === target.id && b.kind === target.kind);
    this.daily.deletionNotice.set(null);
    this.daily.deleting.set(true);
    try {
      await this.perform(async () => {
        try {
          await invoke('delete_local_backup', {
            id: target.id,
            kind: target.kind,
            confirmed: true,
          });
        } catch (error) {
          if (ipcErrorCode(error) === 'busy') {
            this.daily.deletionNotice.set('catalog.vaultIsBusyPleaseTryAgain');
            return;
          }
          this.daily.deletionNotice.set('portability.deleteUnconfirmed');
        }
        this.pendingDeletion.set(null);
        await this.daily.refreshAfterDeletion();
      }, true);
    } finally {
      this.daily.deleting.set(false);
    }
    if (this.lifetime.destroyed) return;
    if (this.pendingDeletion()) this.focusCancellation();
    else this.restoreDeletionFocus(target, position);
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
    if (backup?.kind === 'daily' && this.mode() === 'settings') await this.daily.refresh();
  }

  protected resetPreview(): void {
    this.preview.set(null);
    this.unconfirmed.set(false);
    this.selectedBackup.set(null);
    this.typedValue.set('');
    this.blockingChange.emit(this.busy());
  }

  protected cancelPreview(): void {
    const trigger = this.previewTrigger;
    this.resetPreview();
    this.previewTrigger = null;
    afterNextRender(() => trigger?.focus(), { injector: this.injector });
  }

  protected confirmationMessage(value: PortableConfirmation): string {
    return this.i18n.t(`portability.${value}`);
  }

  async select(): Promise<void> {
    if (this.busy()) return;
    this.resetPreview();
    this.rememberPreviewTrigger();
    await this.perform(async () => this.showPreview(await invoke('prepare_portable_import')));
  }

  private rememberPreviewTrigger(): void {
    const active = this.document.activeElement;
    this.previewTrigger = active instanceof HTMLElement ? active : null;
  }

  private showPreview(preview: PortablePreview | null): void {
    this.preview.set(preview);
    if (preview)
      afterNextRender(() => this.previewHeading()?.nativeElement.focus(), {
        injector: this.injector,
      });
  }

  protected async apply(data: PortablePreview): Promise<void> {
    if (this.unconfirmed() || data !== this.preview()) return;
    await this.perform(async () => {
      try {
        await invoke('apply_portable_import', {
          token: data.token,
          confirmation: this.typed() ? this.typedValue() : 'confirm',
          exportedAt: new Date().toISOString(),
        });
      } catch (error) {
        const code = ipcErrorCode(error);
        // Startup recovery can report an I/O error after activating the new database.
        const uncertain =
          !code ||
          code === 'internal' ||
          (code === 'unavailable' && data.confirmation === 'recovery');
        if (!uncertain) throw error;
        if (this.preview() === data) {
          this.unconfirmed.set(true);
          afterNextRender(() => this.closeResult()?.nativeElement.focus(), {
            injector: this.injector,
          });
        }
        return;
      }
      this.preview.set(null);
      if (data.confirmation === 'recovery') {
        this.recovered.set(true);
      } else {
        this.document.defaultView?.location.reload();
      }
    });
  }

  private async perform(operation: () => Promise<void>, deleting = false): Promise<void> {
    if (this.busy()) return;
    if (!deleting) this.pendingDeletion.set(null);
    this.busy.set(true);
    this.blockingChange.emit(true);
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
      this.blockingChange.emit(this.preview() !== null);
    }
  }
}
