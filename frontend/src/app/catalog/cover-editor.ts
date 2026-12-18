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
import { coverCredit } from './external-display';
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
      } @else if (personalOnly() && !visibleSelection()) {
        <button
          type="button"
          class="secondary"
          [disabled]="disabled() || busy()"
          (click)="choose()"
        >
          {{ i18n.t('cover.choose') }}
        </button>
      } @else {
        <button type="button" class="preview" [disabled]="disabled() || busy()" (click)="choose()">
          <app-media-portrait
            [type]="type()"
            [mediaId]="media()?.id ?? null"
            [shared]="original()"
            [preview]="visibleSelection()?.url ?? (removed() ? null : cachedPreview())"
            [eager]="true"
          />
          <span>{{ chooseLabel() }}</span>
        </button>
      }
      @if (target().kind === 'create_library' && !personalOnly() && !providerCover()) {
        <fieldset [disabled]="disabled() || busy()">
          <legend>{{ i18n.t('cover.scope') }}</legend>
          <div class="segments">
            <label
              ><input
                type="radio"
                name="cover-scope"
                [checked]="scope() === 'personal'"
                (change)="changeScope('personal')"
              />
              <span>{{ i18n.t('cover.personal') }}</span></label
            >
            <label
              ><input
                type="radio"
                name="cover-scope"
                [checked]="scope() === 'shared'"
                (change)="changeScope('shared')"
              />
              <span>{{ i18n.t('cover.shared') }}</span></label
            >
          </div>
          <p>
            {{ i18n.t(scope() === 'personal' ? 'cover.personalHint' : 'cover.sharedHint') }}
          </p>
        </fieldset>
      }
      <div class="options">
        @if (externalCover(); as request) {
          <button
            type="button"
            class="secondary"
            [disabled]="disabled() || busy()"
            (click)="selectExternalCover(request)"
          >
            {{ i18n.t('cover.providerSuggestion') }}
          </button>
          @if (cachedPreview() && !visibleSelection() && !removed()) {
            <p>{{ i18n.t('cover.previewNotSelected') }}</p>
          }
          @if (providerCoverUnavailable()) {
            <p role="status">{{ i18n.t('cover.providerUnavailable') }}</p>
          }
        }
        @if (visibleSelection()?.provenance; as origin) {
          <p class="cover-credit">
            {{ coverCredit(origin.credit, origin.rights_policy) }}
            <span>{{ origin.source_url }}</span>
          </p>
        }

        @if (visibleSelection() || removed()) {
          <button
            type="button"
            class="secondary"
            [disabled]="disabled() || busy()"
            (click)="reset()"
          >
            {{ i18n.t('cover.undo') }}
          </button>
        }
        @if (target().kind === 'edit_catalog' && storedCover() && !removed() && !selected()) {
          <button
            type="button"
            class="secondary"
            [disabled]="disabled() || busy()"
            (click)="remove()"
          >
            {{ i18n.t('cover.remove') }}
          </button>
        }
        @if (busy()) {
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
    .cover-credit {
      max-inline-size: 15rem;
      font-size: 0.8rem;
      overflow-wrap: anywhere;
    }
    .cover-credit span {
      display: block;
    }
    :host {
      display: block;
      min-width: 0;
    }
    app-media-portrait {
      border-radius: 0.55rem;
    }
    button.preview:focus-visible {
      outline-offset: 2px;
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
    .preview {
      padding: 0;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: 0.55rem;
      background: var(--surface);
    }
    .preview span {
      display: block;
      padding: 0.5rem;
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
    .options button {
      min-height: 2rem;
      padding: 0.25rem 0.4rem;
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
    legend {
      margin-bottom: 0.35rem;
      padding: 0;
      font-size: 0.85rem;
    }
    .segments {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 0.2rem;
      padding: 0.2rem;
      margin-bottom: 0.35rem;
      border: 1px solid var(--border);
      border-radius: 0.6rem;
    }
    .segments label {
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
      display: block;
      padding: 0.35rem 0.2rem;
      border-radius: 0.35rem;
      text-align: center;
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
  protected readonly coverCredit = coverCredit;
  readonly target = input.required<CoverTarget>();
  readonly type = input.required<MediaType>();
  readonly media = input<Media | null>(null);
  readonly disabled = input(false);
  readonly personalOnly = input(false);
  readonly externalCover = input<RebindExternalPreviewRequest | null>(null);
  readonly retainSharedSelection = input(false);
  protected readonly providerCoverUnavailable = signal(false);
  protected readonly cachedPreview = signal<string | null>(null);
  readonly updated = output<Media>();
  private readonly client = inject(CoverClient);
  private readonly catalog = inject(CatalogClient);
  private readonly native = inject(NativeClient);
  private readonly lifetime = inject(DestroyRef);
  protected readonly i18n = inject(I18n);
  protected readonly selected = signal<{
    token: string;
    url: string;
    provenance?: CoverProvenance;
  } | null>(null);
  protected readonly expanded = signal(false);
  protected readonly removed = signal(false);
  protected readonly providerCover = signal(false);
  readonly busy = signal(false);
  protected readonly error = signal<CoverErrorKey | null>(null);
  protected readonly libraryScope = signal<CoverScope>('personal');
  protected readonly scope = computed(() => {
    switch (this.target().kind) {
      case 'create_library':
        return this.libraryScope();
      case 'edit_personal':
        return 'personal';
      default:
        return 'shared';
    }
  });
  protected readonly visibleSelection = computed(() =>
    this.personalOnly() && this.scope() === 'shared' ? null : this.selected(),
  );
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
      this.visibleSelection() || (this.storedCover() && !this.removed())
        ? 'cover.replace'
        : 'cover.choose',
    ),
  );
  private sequence = 0;

  constructor() {
    effect((cleanup) => {
      const request = this.externalCover();
      const image =
        request && !request.edition_id ? this.client.cachedThumbnail(request) : undefined;
      const url = image
        ? URL.createObjectURL(new Blob([Uint8Array.from(image.jpeg)], { type: 'image/jpeg' }))
        : null;
      this.cachedPreview.set(url);
      if (url) cleanup(() => URL.revokeObjectURL(url));
    });
    this.lifetime.onDestroy(() => {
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
      const previewToken = this.externalCover()?.preview_token;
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
            this.selectedScope === 'shared';
          if (!canKeep) {
            this.reset();
            this.libraryScope.set('personal');
          } else {
            this.libraryScope.set('shared');
          }
          this.expanded.set(false);
        }
      });
      previous = current;
    });
  }

  private providerPreviewToken: string | null = null;
  private selectedScope: CoverScope | null = null;

  private contextKey(): string {
    return JSON.stringify([this.target(), this.native.activeContext()]);
  }

  protected toggleOptions(): void {
    if (!this.busy() && !this.disabled()) this.expanded.update((open) => !open);
  }

  protected changeScope(scope: CoverScope): void {
    this.libraryScope.set(scope);
    if (this.selected()) this.selectedScope = scope;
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
    return this.updateCover(true);
  }

  protected async remove(): Promise<void> {
    if (this.target().kind === 'edit_personal') {
      await this.updateCover(false);
    } else {
      this.removed.set(true);
      this.error.set(null);
    }
  }

  protected selectExternalCover(request: RebindExternalPreviewRequest): void {
    void this.updateCover(true, request);
  }

  private async updateCover(
    selectImage: boolean,
    external?: RebindExternalPreviewRequest,
  ): Promise<void> {
    if (this.busy() || this.disabled()) return;
    const target = this.target();
    const expected = this.native.activeContext();
    if (target.kind === 'edit_personal' && !expected) return;
    const seq = ++this.sequence;
    const context = this.contextKey();
    const current = () => seq === this.sequence && context === this.contextKey();
    this.busy.set(true);
    this.error.set(null);
    let token: string | undefined;
    let provenance: CoverProvenance | undefined;
    try {
      if (selectImage) {
        const prepared = external
          ? await this.client.prepareExternal(external)
          : await this.client.prepare(target, expected);
        if (!prepared) {
          if (external && current()) this.providerCoverUnavailable.set(true);
          return;
        }
        this.providerCoverUnavailable.set(false);
        token = prepared.token;
        provenance = prepared.provenance;
        if (!current()) return;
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
        if (external) this.libraryScope.set('shared');
        else if (this.personalOnly()) this.libraryScope.set('personal');
        this.selected.set({ token, url, provenance });
        this.providerCover.set(!!external);
        this.providerPreviewToken = external?.preview_token ?? null;
        this.selectedScope = this.scope();
        token = undefined;
        this.removed.set(false);
      }
    } catch (error: unknown) {
      if (current()) this.error.set(this.errorKey(error));
    } finally {
      if (token) this.client.discard(token);
      if (seq === this.sequence) this.busy.set(false);
    }
  }

  protected reset(): void {
    this.sequence++;
    this.releaseSelection();
    this.busy.set(false);
    this.removed.set(false);
    this.providerCover.set(false);
    this.providerPreviewToken = null;
    this.selectedScope = null;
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

  libraryCover(): LibraryCreationCover | undefined {
    const change = this.change();
    if (change?.kind !== 'replace') return undefined;
    return {
      token: change.token,
      scope: this.scope(),
    };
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
