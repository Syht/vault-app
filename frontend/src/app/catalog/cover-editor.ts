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
import type {
  CoverEdit,
  CoverScope,
  CoverTarget,
  LibraryCreationCover,
  Media,
  MediaType,
} from '../native/generated/contracts';
import { NativeClient } from '../native/native-client';
import { CatalogClient } from './catalog-client';
import { CoverClient } from './cover-client';
import { MediaPortrait } from './media-portrait';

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
            aria-label="Personal cover options"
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
            <p id="personal-cover-label">Personal cover</p>
            <button type="button" (click)="closeOptions(trigger); choose()">
              {{ chooseLabel() }}
            </button>
            @if (storedCover()) {
              <button type="button" (click)="closeOptions(trigger); remove()">Remove cover</button>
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
          Choose cover
        </button>
      } @else {
        <button type="button" class="preview" [disabled]="disabled() || busy()" (click)="choose()">
          <app-media-portrait
            [type]="type()"
            [mediaId]="media()?.id ?? null"
            [shared]="original()"
            [preview]="visibleSelection()?.url ?? null"
            [eager]="true"
          />
          <span>{{ chooseLabel() }}</span>
        </button>
      }
      @if (target().kind === 'create_library' && !personalOnly()) {
        <fieldset [disabled]="disabled() || busy()">
          <legend>Cover type</legend>
          <div class="segments">
            <label
              ><input
                type="radio"
                name="cover-scope"
                [checked]="scope() === 'personal'"
                (change)="libraryScope.set('personal')"
              />
              <span>Personal</span></label
            >
            <label
              ><input
                type="radio"
                name="cover-scope"
                [checked]="scope() === 'shared'"
                (change)="libraryScope.set('shared')"
              />
              <span>Shared</span></label
            >
          </div>
          <p>
            {{
              scope() === 'personal'
                ? 'Only visible to the active profile.'
                : 'Available to every profile.'
            }}
          </p>
        </fieldset>
      }
      <div class="options">
        @if (visibleSelection() || removed()) {
          <button
            type="button"
            class="secondary"
            [disabled]="disabled() || busy()"
            aria-label="Undo cover change"
            (click)="reset()"
          >
            Undo cover change
          </button>
        }
        @if (target().kind === 'edit_catalog' && storedCover() && !removed() && !selected()) {
          <button
            type="button"
            class="secondary"
            [disabled]="disabled() || busy()"
            (click)="remove()"
          >
            Remove cover
          </button>
        }
        @if (busy()) {
          <p role="status" [class.visually-hidden]="target().kind === 'edit_personal'">
            Preparing or saving cover…
          </p>
        }
        @if (error()) {
          <p role="alert">{{ error() }}</p>
        }
      </div>
    </div>
  `,
  styles: `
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
  readonly target = input.required<CoverTarget>();
  readonly type = input.required<MediaType>();
  readonly media = input<Media | null>(null);
  readonly disabled = input(false);
  readonly personalOnly = input(false);
  readonly updated = output<Media>();
  private readonly client = inject(CoverClient);
  private readonly catalog = inject(CatalogClient);
  private readonly native = inject(NativeClient);
  private readonly lifetime = inject(DestroyRef);
  protected readonly selected = signal<{ token: string; url: string } | null>(null);
  protected readonly expanded = signal(false);
  protected readonly removed = signal(false);
  readonly busy = signal(false);
  protected readonly error = signal('');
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
    this.visibleSelection() || (this.storedCover() && !this.removed())
      ? 'Replace cover'
      : 'Choose cover',
  );
  private sequence = 0;

  constructor() {
    this.lifetime.onDestroy(() => {
      this.sequence++;
      this.releaseSelection();
    });
    let key = '';
    effect(() => {
      const current = this.contextKey();
      if (key && key !== current) {
        untracked(() => this.reset());
        this.libraryScope.set('personal');
        this.expanded.set(false);
      }
      key = current;
    });
  }

  private contextKey(): string {
    return JSON.stringify([this.target(), this.native.activeContext()]);
  }

  protected toggleOptions(): void {
    if (!this.busy() && !this.disabled()) this.expanded.update((open) => !open);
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
      this.error.set('');
    }
  }

  private async updateCover(selectImage: boolean): Promise<void> {
    if (this.busy() || this.disabled()) return;
    const target = this.target();
    const expected = this.native.activeContext();
    if (target.kind === 'edit_personal' && !expected) return;
    const seq = ++this.sequence;
    const context = this.contextKey();
    const current = () => seq === this.sequence && context === this.contextKey();
    this.busy.set(true);
    this.error.set('');
    let token: string | undefined;
    try {
      if (selectImage) {
        const prepared = await this.client.prepare(target, expected);
        if (!prepared) return;
        token = prepared.token;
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
        if (this.personalOnly()) this.libraryScope.set('personal');
        this.selected.set({ token, url });
        token = undefined;
        this.removed.set(false);
      }
    } catch (error: unknown) {
      if (current()) this.error.set(this.errorMessage(error));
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
    this.error.set('');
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

  private errorMessage(error: unknown): string {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
    switch (code) {
      case 'cover_input_too_large':
      case 'cover_invalid_dimensions':
        return 'Choose a JPEG or PNG of at most 10 MiB and 20 million pixels.';
      case 'cover_invalid_image':
      case 'cover_unsupported_format':
        return 'This file could not be prepared as a JPEG or PNG cover.';
      default:
        return 'Could not change the cover. The saved cover was preserved.';
    }
  }
}
