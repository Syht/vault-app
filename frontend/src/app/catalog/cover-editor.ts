import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { I18n } from '../i18n/i18n';
import { ipcErrorCode } from '../i18n/ipc-error';
import type { MessageKey } from '../i18n/messages';
import type {
  CoverEdit,
  CoverProvenance,
  CoverScope,
  CoverTarget,
  LibraryCreationCover,
  Media,
  MediaType,
  RebindExternalPreviewRequest,
} from '../native/generated/contracts';
import { NativeClient } from '../native/native-client';
import { CatalogClient } from './catalog-client';
import { CoverClient } from './cover-client';
import { coverCredit, providerLabels } from './external-display';
import { MediaPortrait } from './media-portrait';

type CoverErrorKey = Extract<MessageKey, `cover.error.${string}`>;

@Component({
  selector: 'app-cover-editor',
  imports: [MediaPortrait],
  template: `
    <div class="cover-editor">
      @if (target().kind === 'edit_personal') {
        <div
          class="personal-portrait"
          tabindex="-1"
          #controls
          (focusout)="leaveOptions($event, controls)"
          (keydown.escape)="closeOptions(trigger, $event)"
        >
          <app-media-portrait
            [type]="type()"
            [mediaId]="media()?.id ?? null"
            [shared]="original()"
            [personal]="storedCover()"
            [eager]="true"
          />
          <button
            type="button"
            class="cover-trigger"
            #trigger
            [attr.aria-label]="i18n.t('cover.options')"
            aria-controls="personal-cover-actions"
            [attr.aria-expanded]="expanded()"
            [attr.aria-disabled]="disabled() || busy()"
            (click)="toggleOptions()"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="5" cy="12" r="1.75" />
              <circle cx="12" cy="12" r="1.75" />
              <circle cx="19" cy="12" r="1.75" />
            </svg>
          </button>
          <div
            class="cover-popover"
            id="personal-cover-actions"
            role="group"
            aria-labelledby="personal-cover-label"
            [hidden]="!expanded()"
          >
            <p id="personal-cover-label">{{ i18n.t('cover.personalTitle') }}</p>
            <button type="button" (click)="closeOptions(trigger); choose()">
              {{ chooseLabel() }}
            </button>
            @if (storedCover()) {
              <button type="button" (click)="closeOptions(trigger); remove()">
                {{ i18n.t('cover.remove') }}
              </button>
            }
          </div>
        </div>
      } @else {
        @if (!personalOnly() || visibleSelection()) {
          <figure>
            <app-media-portrait
              [type]="type()"
              [mediaId]="media()?.id ?? null"
              [shared]="original()"
              [preview]="visibleSelection()?.url ?? null"
              [eager]="true"
            />
            @if (caption(); as text) {
              <figcaption class="cover-credit">{{ text }}</figcaption>
            }
          </figure>
        }
        <div
          class="form-cover-controls"
          #formControls
          (focusout)="leaveOptions($event, formControls)"
        >
          <button
            type="button"
            class="secondary form-cover-trigger"
            #formTrigger
            aria-controls="form-cover-actions"
            [attr.aria-expanded]="expanded()"
            [disabled]="disabled() || busy()"
            (click)="toggleOptions()"
            (keydown.escape)="closeOptions(formTrigger, $event)"
          >
            {{ chooseLabel() }}
          </button>
          <div
            class="cover-popover"
            id="form-cover-actions"
            role="group"
            [attr.aria-label]="chooseLabel()"
            [hidden]="!expanded()"
          >
            <button
              type="button"
              (click)="closeOptions(formTrigger); choose()"
              (keydown.escape)="closeOptions(formTrigger, $event)"
            >
              {{ i18n.t('cover.chooseFile') }}
            </button>
            @if (!providerCover() && externalCover(); as request) {
              <button
                type="button"
                (click)="closeOptions(formTrigger); selectExternalCover(request)"
                (keydown.escape)="closeOptions(formTrigger, $event)"
              >
                {{ i18n.t('cover.providerSuggestion') }}
              </button>
            }
            @if (visibleSelection() || (!removed() && storedCover())) {
              <button
                class="remove-cover"
                type="button"
                (click)="closeOptions(formTrigger); remove()"
                (keydown.escape)="closeOptions(formTrigger, $event)"
              >
                {{ i18n.t('cover.remove') }}
              </button>
            }
            @if (removed() && storedCover()) {
              <button
                type="button"
                (click)="closeOptions(formTrigger); reset()"
                (keydown.escape)="closeOptions(formTrigger, $event)"
              >
                {{ i18n.t('cover.undo') }}
              </button>
            }
          </div>
        </div>
      }
      @if (target().kind === 'create_library' && !personalOnly()) {
        <fieldset [disabled]="disabled() || busy()">
          <legend class="visually-hidden">{{ i18n.t('cover.scope') }}</legend>
          <div class="segments">
            <label
              ><input
                type="radio"
                name="cover-scope"
                [checked]="scope() === 'personal'"
                [disabled]="providerCover()"
                [title]="
                  providerCover()
                    ? i18n.t('cover.providerSharedHint')
                    : i18n.t('cover.personalHint')
                "
                (change)="changeScope('personal')"
              />
              <span>{{ i18n.t('cover.personal') }}</span></label
            >
            <label
              ><input
                type="radio"
                name="cover-scope"
                [checked]="scope() === 'shared'"
                [title]="i18n.t('cover.sharedHint')"
                (change)="changeScope('shared')"
              />
              <span>{{ i18n.t('cover.shared') }}</span></label
            >
          </div>
        </fieldset>
      }
      <div class="options">
        @if (providerCoverUnavailable()) {
          <p role="status">{{ i18n.t('cover.providerUnavailable') }}</p>
        }
        @if (busy() || preparing()) {
          <p role="status" [class.visually-hidden]="target().kind === 'edit_personal'">
            {{ i18n.t('cover.busy') }}
          </p>
        }
        @if (error(); as errorKey) {
          <p role="alert">{{ i18n.t(errorKey) }}</p>
        }
      </div>
    </div>
  `,
  styles: `
    figure {
      margin: 0;
    }
    .cover-credit {
      margin-block-start: 0.3rem;
      color: var(--muted);
      font-size: 0.8rem;
      overflow-wrap: anywhere;
      text-align: center;
    }
    :host {
      display: block;
      min-width: 0;
    }
    app-media-portrait {
      border-radius: 0.55rem;
    }
    .cover-editor,
    .options {
      display: grid;
      gap: 0.45rem;
    }
    .options[hidden],
    .options:empty {
      display: none;
    }
    .form-cover-controls {
      position: relative;
    }
    .form-cover-trigger {
      width: 100%;
    }
    .form-cover-controls .cover-popover {
      inset-block-start: calc(100% + 0.25rem);
      inset-inline-start: 0;
      min-width: 100%;
      width: max-content;
      max-width: min(18rem, 75vw);
    }
    .form-cover-controls .cover-popover button {
      white-space: normal;
    }
    .remove-cover {
      color: var(--danger-text);
    }
    .segments input:disabled {
      cursor: default;
    }
    .segments input:disabled + span {
      color: var(--muted);
    }
    .personal-portrait {
      position: relative;
    }
    .cover-trigger,
    .cover-popover {
      position: absolute;
      z-index: 1;
      background: var(--raised);
      border: 1px solid var(--border);
    }
    .cover-trigger {
      inset-block-start: 0.25rem;
      inset-inline-end: 0.25rem;
      display: grid;
      place-items: center;
      width: 2rem;
      height: 2rem;
      padding: 0;
      border-radius: 0.45rem;
    }
    .cover-trigger svg {
      width: 1.15rem;
    }
    .cover-popover {
      inset-block-start: 2.5rem;
      inset-inline-start: 0.25rem;
      min-width: max-content;
      padding: 0.3rem;
      border-radius: 0.5rem;
      box-shadow: 0 0.25rem 1rem #0003;
    }
    .cover-popover p {
      padding: 0.35rem 0.5rem;
      color: var(--muted);
    }
    .cover-popover button {
      display: block;
      width: 100%;
      padding: 0.4rem 0.5rem;
      text-align: start;
      white-space: nowrap;
      border-radius: 0.3rem;
    }
    .cover-popover button:hover {
      background: var(--hover-surface);
    }
    p {
      margin: 0;
      font-size: 0.85rem;
    }
    fieldset {
      margin: 0;
      padding: 0;
      border: 0;
      min-width: 0;
    }
    .segments {
      display: flex;
      flex-wrap: wrap;
      gap: 0.2rem;
      padding: 0.2rem;
      margin-bottom: 0.35rem;
      width: fit-content;
      max-width: 100%;
      margin-inline: auto;
      border: 1px solid var(--border);
      border-radius: 0.6rem;
    }
    .segments label {
      flex: 1 1 auto;
      position: relative;
      cursor: pointer;
    }
    .segments input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      margin: 0;
      opacity: 0;
      cursor: inherit;
    }
    .segments span {
      display: grid;
      place-items: center;
      min-height: 2.75rem;
      padding: 0.35rem 0.2rem;
      border-radius: 0.35rem;
      white-space: nowrap;
      font-size: 0.85rem;
    }
    .segments input:checked + span {
      background: var(--active-surface);
      color: var(--accent);
    }
    .segments input:focus-visible + span {
      outline: 2px solid currentColor;
    }
    fieldset:disabled {
      opacity: 0.6;
    }
    [role='alert'] {
      color: var(--danger-text);
    }
  `,
})
export class CoverEditor {
  readonly target = input.required<CoverTarget>();
  readonly type = input.required<MediaType>();
  readonly media = input<Media | null>(null);
  readonly disabled = input(false);
  readonly personalOnly = input(false);
  readonly externalCover = input<RebindExternalPreviewRequest | null>(null);
  readonly retainSharedSelection = input(false);
  protected readonly providerCoverUnavailable = signal(false);
  readonly updated = output<Media>();
  private readonly client = inject(CoverClient);
  private readonly catalog = inject(CatalogClient);
  private readonly native = inject(NativeClient);
  private readonly lifetime = inject(DestroyRef);
  protected readonly i18n = inject(I18n);
  protected readonly selected = signal<{
    token: string;
    url: string;
    scope: CoverScope;
    provenance?: CoverProvenance;
  } | null>(null);
  protected readonly expanded = signal(false);
  protected readonly removed = signal(false);
  protected readonly providerCover = signal(false);
  readonly busy = signal(false);
  protected readonly preparing = signal(false);
  protected readonly error = signal<CoverErrorKey | null>(null);
  private readonly libraryScope = signal<CoverScope>('shared');
  protected readonly scope = computed(() => {
    switch (this.target().kind) {
      case 'create_library':
        return this.providerCover() ? 'shared' : this.libraryScope();
      case 'edit_personal':
        return 'personal';
      default:
        return 'shared';
    }
  });
  protected readonly visibleSelection = computed(() => {
    const selection = this.selected();
    return this.personalOnly() && selection?.scope === 'shared' ? null : selection;
  });
  readonly provenance = computed(() => this.visibleSelection()?.provenance);
  protected readonly caption = computed(() => {
    const origin = this.visibleSelection() ? this.provenance() : this.original()?.provenance;
    if (!origin) return null;
    const provider = providerLabels[origin.reference.provider];
    const credit = coverCredit(origin.credit, origin.rights_policy);
    return origin.credit === provider ? credit : `${provider} · ${credit}`;
  });
  protected readonly storedCover = computed(() =>
    this.target().kind === 'edit_personal'
      ? (this.media()?.personal_cover ?? null)
      : (this.media()?.shared_cover ?? null),
  );
  protected readonly original = computed(() =>
    this.target().kind === 'edit_personal'
      ? (this.media()?.shared_cover ?? null)
      : this.removed()
        ? null
        : this.storedCover(),
  );
  protected readonly chooseLabel = computed(() =>
    this.i18n.t(
      this.visibleSelection() || (!this.removed() && this.storedCover())
        ? this.target().kind === 'edit_personal'
          ? 'cover.replace'
          : 'cover.change'
        : 'cover.choose',
    ),
  );
  private sequence = 0;

  constructor() {
    this.lifetime.onDestroy(() => {
      this.automaticKey = null;
      this.sequence++;
      this.releaseSelection();
    });
    let previous: { key: string; profile: string; creation: boolean } | undefined;
    effect(() => {
      const current = {
        key: this.contextKey(),
        profile: JSON.stringify(this.native.activeContext()),
        creation:
          this.target().kind === 'create_catalog' || this.target().kind === 'create_library',
      };
      const request = this.externalCover();
      const previewToken = request?.preview_token;
      const coverIdentity = request && JSON.stringify([request.reference, request.edition_id]);
      const keepShared = this.retainSharedSelection();
      untracked(() => {
        if (this.providerPreviewToken && this.providerPreviewToken !== previewToken) {
          this.reset();
        } else if (previous && previous.key !== current.key) {
          const canKeep =
            keepShared &&
            previous.profile === current.profile &&
            previous.creation &&
            current.creation &&
            !!this.selected() &&
            !this.busy() &&
            this.selected()?.scope === 'shared';
          if (!canKeep) {
            this.reset();
            if (!previous.creation || !current.creation || previous.profile !== current.profile) {
              this.libraryScope.set('shared');
            }
          }
          this.expanded.set(false);
        }
        const coverKey = request && JSON.stringify([previewToken, current.key]);
        if (coverKey !== this.automaticKey) {
          this.automaticKey = coverKey;
          if (request && !this.selected() && coverIdentity !== this.removedSuggestion) {
            const prepare = () => {
              if (this.automaticKey === coverKey && !this.selected() && !this.removed()) {
                return this.updateCover(true, request, true);
              }
              return Promise.resolve();
            };
            this.automaticPreparation = this.automaticPreparation
              ? this.automaticPreparation.then(prepare)
              : prepare();
          } else if (request && coverIdentity === this.removedSuggestion) {
            this.removed.set(true);
          }
        }
      });
      previous = current;
    });
  }

  private providerPreviewToken: string | null = null;
  private automaticKey: string | null = null;
  private automaticPreparation?: Promise<void>;
  private automaticSelection = false;
  private removedSuggestion: string | null = null;

  private contextKey(): string {
    return JSON.stringify([this.target(), this.native.activeContext()]);
  }

  protected toggleOptions(): void {
    if (!this.busy() && !this.disabled()) this.expanded.update((open) => !open);
  }

  protected changeScope(scope: CoverScope): void {
    if (this.providerCover()) return;
    this.libraryScope.set(scope);
    this.selected.update((selection) => selection && { ...selection, scope });
  }

  protected closeOptions(trigger: HTMLButtonElement, event?: Event): void {
    if (!this.expanded()) return;
    event?.stopPropagation();
    event?.preventDefault();
    trigger.focus();
    this.expanded.set(false);
  }

  protected leaveOptions(event: FocusEvent, controls: HTMLElement): void {
    if (!(event.relatedTarget instanceof Node) || !controls.contains(event.relatedTarget)) {
      this.expanded.set(false);
    }
  }

  protected choose(): Promise<void> {
    this.preparing.set(false);
    return this.updateCover(true);
  }

  protected async remove(): Promise<void> {
    if (this.target().kind === 'edit_personal') {
      await this.updateCover(false);
    } else {
      const request = this.externalCover();
      if (request) this.removedSuggestion = JSON.stringify([request.reference, request.edition_id]);
      this.reset();
      this.removed.set(true);
    }
  }

  protected async selectExternalCover(request: RebindExternalPreviewRequest): Promise<void> {
    if (this.preparing()) {
      await this.automaticPreparation;
      return;
    }
    if (this.providerCover()) return;
    await this.updateCover(true, request);
  }

  private async updateCover(
    selectImage: boolean,
    external?: RebindExternalPreviewRequest,
    automatic = false,
  ): Promise<void> {
    if (this.busy() || this.disabled()) return;
    const target = this.target();
    const expected = this.native.activeContext();
    if (target.kind === 'edit_personal' && !expected) return;
    const seq = ++this.sequence;
    const context = this.contextKey();
    const current = () =>
      seq === this.sequence &&
      context === this.contextKey() &&
      (!external || external.preview_token === this.externalCover()?.preview_token);
    const pending = automatic ? this.preparing : this.busy;
    pending.set(true);
    this.error.set(null);
    let token: string | undefined;
    let provenance: CoverProvenance | undefined;
    try {
      if (selectImage) {
        const prepared = external
          ? await this.client.prepareExternal(external)
          : await this.client.prepare(target, expected);
        if (!prepared) {
          if (external && current() && !automatic) this.providerCoverUnavailable.set(true);
          return;
        }
        token = prepared.token;
        provenance = prepared.provenance;
        if (!current()) return;
        this.providerCoverUnavailable.set(false);
      }
      if (target.kind === 'edit_personal' && expected) {
        const change: CoverEdit = token ? { kind: 'replace', token } : { kind: 'remove' };
        const media = await this.catalog.updatePersonalCover(target.entry_id, expected, change);
        token = undefined;
        if (current()) this.updated.emit(media);
      } else if (token) {
        const url = await this.client.preview(token);
        if (!current()) {
          URL.revokeObjectURL(url);
          return;
        }
        this.releaseSelection();
        this.providerCover.set(!!external);
        const scope = this.personalOnly() && !external ? 'personal' : this.scope();
        this.selected.set({ token, url, provenance, scope });
        this.automaticSelection = automatic;
        this.removedSuggestion = null;
        this.providerPreviewToken = external?.preview_token ?? null;
        token = undefined;
        this.removed.set(false);
      }
    } catch (error: unknown) {
      if (current() && !automatic) this.error.set(this.errorKey(error));
    } finally {
      if (token) this.client.discard(token);
      if (seq === this.sequence) pending.set(false);
    }
  }

  protected reset(): void {
    this.sequence++;
    this.releaseSelection();
    this.busy.set(false);
    this.preparing.set(false);
    this.removed.set(false);
    this.providerCover.set(false);
    this.automaticSelection = false;
    this.providerPreviewToken = null;
    this.providerCoverUnavailable.set(false);
    this.error.set(null);
  }

  change(): CoverEdit | undefined {
    const selected = this.selected();
    if (selected) {
      return { kind: 'replace', token: selected.token };
    }
    return this.removed() ? { kind: 'remove' } : undefined;
  }

  hasAutomaticSelection(): boolean {
    return this.automaticSelection;
  }

  libraryCover(): LibraryCreationCover | undefined {
    const selection = this.selected();
    return selection ? { token: selection.token, scope: selection.scope } : undefined;
  }

  private releaseSelection(): void {
    const selected = this.selected();
    if (!selected) return;
    URL.revokeObjectURL(selected.url);
    this.client.discard(selected.token);
    this.selected.set(null);
  }

  private errorKey(error: unknown): CoverErrorKey {
    switch (ipcErrorCode(error)) {
      case 'cover_input_too_large':
      case 'cover_invalid_dimensions':
        return 'cover.error.size';
      case 'cover_invalid_image':
      case 'cover_unsupported_format':
        return 'cover.error.format';
      default:
        return 'cover.error.change';
    }
  }
}
