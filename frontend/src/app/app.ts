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
} from '@angular/core';
import { PendingIndicator } from './pending-indicator';
import { ThemePreference } from './theme-preference';
import { NativeClient } from './native/native-client';
import type { Profile, ProfileContext, ProfileState } from './native/generated/contracts';

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  imports: [NgTemplateOutlet, PendingIndicator],
  host: { '(document:click)': 'dismissActions($event)' },
})
export class App implements OnInit {
  private readonly native = inject(NativeClient);
  private readonly lifetime = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly pendingTasks = inject(PendingTasks);
  private sequence = 0;
  protected readonly theme = inject(ThemePreference);
  protected readonly openActions = signal<string | null>(null);
  protected readonly actionsOpenAbove = signal(false);
  protected readonly creating = signal(false);
  protected readonly state = signal<ProfileState | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly pendingDelete = signal<{
    profile: Profile;
    expected: ProfileContext | null;
  } | null>(null);
  protected name = '';

  ngOnInit(): void {
    this.pendingTasks.run(() => this.load());
  }

  protected async load(): Promise<void> {
    if (!this.native.available) {
      this.error.set('Open Vault from the desktop or mobile app.');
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
    if (!this.error()?.startsWith('The active profile changed')) this.error.set(null);
  }

  protected preventCreateCancellation(event: Event): void {
    if (this.loading()) event.preventDefault();
  }

  protected async create(dialog?: HTMLDialogElement): Promise<void> {
    const name = this.name.trim();
    if (!name) {
      this.error.set('Enter a profile name.');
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
      const code =
        typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
      this.error.set(
        code === 'busy'
          ? 'Vault is busy. Please try again.'
          : code === 'stale_context'
            ? 'The active profile changed. Reload and try again.'
            : code === 'incompatible'
              ? 'The local database is incompatible with this version of Vault.'
              : code === 'corrupt'
                ? 'The local database appears damaged. Your data has not been reset.'
                : code === 'unavailable'
                  ? 'Local storage is unavailable. Check access and try again.'
                  : code === 'last_profile'
                    ? 'Your last profile cannot be deleted.'
                    : 'Could not complete the request. Please try again.',
      );
      return false;
    } finally {
      if (!this.lifetime.destroyed && sequence === this.sequence) this.loading.set(false);
    }
  }
}
