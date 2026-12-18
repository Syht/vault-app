import { NgTemplateOutlet } from '@angular/common';
import { Router } from '@angular/router';
import {
  afterNextRender,
  Component,
  DestroyRef,
  inject,
  Injector,
  OnInit,
  PendingTasks,
  signal,
  viewChild,
} from '@angular/core';
import { PendingIndicator } from './pending-indicator';
import { I18n } from './i18n/i18n';
import { ipcErrorCode } from './i18n/ipc-error';
import type { profileEn } from './i18n/profile-messages';
import { LanguageSelector } from './language-selector';
import { ThemePreference } from './theme-preference';
import { PortableImport } from './portable-import';
import { NativeClient } from './native/native-client';
import type { IpcError, Profile, ProfileContext, ProfileState } from './native/generated/contracts';

type ProfileErrorKey = Extract<keyof typeof profileEn, `profile.error.${string}`>;

const profileErrors: Partial<Record<IpcError['code'], ProfileErrorKey>> = {
  busy: 'profile.error.busy',
  stale_context: 'profile.error.stale',
  incompatible: 'profile.error.incompatible',
  corrupt: 'profile.error.corrupt',
  unavailable: 'profile.error.unavailable',
  last_profile: 'profile.error.last',
  invalid_name: 'profile.error.invalidName',
  invalid_profile_id: 'profile.error.missing',
  missing_profile: 'profile.error.missing',
};

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styles: `
    .header-preferences {
      display: flex;
      align-items: center;
      gap: 0.4rem;
    }
  `,
  imports: [LanguageSelector, NgTemplateOutlet, PendingIndicator, PortableImport],
  host: { '(document:click)': 'dismissActions($event)' },
})
export class App implements OnInit {
  private readonly native = inject(NativeClient);
  private readonly lifetime = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly pendingTasks = inject(PendingTasks);
  private sequence = 0;
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(ThemePreference);
  protected readonly openActions = signal<string | null>(null);
  protected readonly actionsOpenAbove = signal(false);
  protected readonly creating = signal(false);
  protected readonly state = signal<ProfileState | null>(null);
  protected readonly loading = signal(false);
  protected readonly importBlocking = signal(false);
  protected readonly portableImport = viewChild(PortableImport);
  protected readonly error = signal<{ key: ProfileErrorKey; code?: IpcError['code'] } | null>(null);
  protected readonly pendingDelete = signal<{
    profile: Profile;
    expected: ProfileContext | null;
  } | null>(null);
  protected name = '';

  protected shouldReload(): boolean {
    const code = this.error()?.code;
    return (
      !this.state() ||
      code === 'stale_context' ||
      code === 'missing_profile' ||
      code === 'invalid_profile_id'
    );
  }

  ngOnInit(): void {
    this.pendingTasks.run(() => this.load());
  }

  protected async load(): Promise<void> {
    if (!this.native.available) {
      this.error.set({ key: 'profile.error.openNative' });
      return;
    }
    await this.run(() => this.native.getProfileState());
  }

  protected openCreate(dialog: HTMLDialogElement): void {
    this.name = '';
    this.error.set(null);
    this.creating.set(true);
    dialog.showModal();
    dialog.querySelector<HTMLInputElement>('input')?.focus();
  }

  protected closeCreate(): void {
    this.creating.set(false);
    if (!this.shouldReload()) this.error.set(null);
  }

  protected preventCreateCancellation(event: Event): void {
    if (this.loading()) event.preventDefault();
  }

  protected async create(dialog?: HTMLDialogElement): Promise<void> {
    if (this.importBlocking() || this.loading()) return;
    const name = this.name.trim();
    if (!name) {
      this.error.set({ key: 'profile.error.enterName' });
      return;
    }
    const firstProfile = this.state()?.profiles.length === 0;
    const success = await this.run(() =>
      this.native.createProfile(name, this.state()?.active ?? null),
    );
    if (!success) return;
    this.name = '';
    dialog?.close();
    if (firstProfile && this.state()?.active) await this.router.navigate(['/dashboard']);
  }

  protected async select(profile: Profile): Promise<void> {
    if (this.loading()) return;
    this.openActions.set(null);
    const active = this.state()?.active ?? null;
    if (
      active?.profile_id === profile.id ||
      (await this.run(() => this.native.selectProfile(profile.id, active)))
    ) {
      await this.router.navigate(['/dashboard']);
    }
  }

  protected avatarInitials(name: string): string {
    return name
      .trim()
      .split(/\s+/u, 2)
      .map((word) => Array.from(word)[0] ?? '')
      .join('')
      .toLocaleUpperCase();
  }

  protected avatarTone(id: string): number {
    let hue = 0;
    for (const character of id) hue = (Math.imul(hue, 31) + character.charCodeAt(0)) >>> 0;
    return hue % 6;
  }

  protected toggleActions(profile: Profile, trigger: HTMLButtonElement, panel: HTMLElement): void {
    const opening = this.openActions() !== profile.id;
    this.openActions.set(opening ? profile.id : null);
    this.actionsOpenAbove.set(false);
    if (!opening) return;

    afterNextRender(
      () => {
        if (this.openActions() !== profile.id) return;
        const { top, bottom } = trigger.getBoundingClientRect();
        const viewport = trigger.ownerDocument.defaultView?.visualViewport;
        const viewportTop = viewport?.offsetTop ?? 0;
        const viewportHeight =
          viewport?.height ?? trigger.ownerDocument.documentElement.clientHeight;
        const spaceAbove = top - viewportTop;
        const spaceBelow = viewportTop + viewportHeight - bottom;
        this.actionsOpenAbove.set(spaceBelow < panel.offsetHeight + 8 && spaceAbove > spaceBelow);
      },
      { injector: this.injector },
    );
  }

  protected dismissActions(event: MouseEvent): void {
    if (event.target instanceof Element && !event.target.closest('.profile-actions')) {
      this.openActions.set(null);
    }
  }

  protected dismissActionsOnBlur(event: FocusEvent): void {
    const container = event.currentTarget;
    const destination = event.relatedTarget;
    if (
      container instanceof HTMLElement &&
      !(destination instanceof Node && container.contains(destination))
    ) {
      this.openActions.set(null);
    }
  }

  protected closeActions(trigger: HTMLButtonElement): void {
    if (this.openActions() === null) return;
    this.openActions.set(null);
    trigger.focus();
  }

  protected confirmDelete(
    profile: Profile,
    dialog: HTMLDialogElement,
    trigger: HTMLButtonElement,
  ): void {
    this.closeActions(trigger);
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
      if (this.lifetime.destroyed || sequence !== this.sequence) return false;
      this.state.set(state);
      return true;
    } catch (error: unknown) {
      if (this.lifetime.destroyed || sequence !== this.sequence) return false;
      const code = ipcErrorCode(error);
      this.error.set({
        key: (code && profileErrors[code]) || 'profile.error.generic',
        code: code ?? undefined,
      });
      return false;
    } finally {
      if (!this.lifetime.destroyed && sequence === this.sequence) this.loading.set(false);
    }
  }
}
