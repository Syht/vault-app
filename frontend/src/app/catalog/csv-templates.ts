import { Component, inject, signal } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { I18n } from '../i18n/i18n';

@Component({
  selector: 'app-csv-templates',
  template: `
    <ul #choices>
      @for (template of templates; track template.file) {
        <li>
          <button
            type="button"
            class="secondary bordered-control"
            aria-haspopup="dialog"
            (click)="open(template.file, i18n.t(template.label), preview)"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
            >
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path d="M3 9h18M10 3v18" />
            </svg>
            {{ i18n.t(template.label) }}
          </button>
        </li>
      }
    </ul>
    <dialog
      #preview
      class="dialog dialog-wide"
      closedby="any"
      aria-label="CSV"
      (close)="onClose(preview, choices)"
    >
      <div class="dialog-heading">
        <h2>{{ title() }}</h2>
        <button
          type="button"
          class="icon-button dialog-close"
          [attr.aria-label]="i18n.t('catalog.csvCloseTemplates')"
          [title]="i18n.t('catalog.csvCloseTemplates')"
          (click)="preview.close()"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <p class="template-hint">{{ i18n.t('catalog.csvTemplateOptionalColumns') }}</p>
      <textarea
        #content
        class="vault-input"
        readonly
        rows="8"
        [value]="csv()"
        [attr.aria-label]="title()"
      ></textarea>
      <div class="dialog-actions">
        <div class="template-feedback">
          <div role="status">
            @if (!failed() && message(); as feedback) {
              {{ i18n.t(feedback) }}
            }
          </div>
          <div role="alert">
            @if (failed() && message(); as feedback) {
              {{ i18n.t(feedback) }}
            }
          </div>
        </div>
        <button
          type="button"
          class="secondary bordered-control icon-button"
          [attr.aria-label]="i18n.t('catalog.csvDownloadTemplate')"
          [attr.title]="i18n.t('catalog.csvDownloadTemplate')"
          (click)="download()"
          [disabled]="!csv() || saving()"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4" />
          </svg>
        </button>
        <button
          type="button"
          class="primary"
          (click)="copy(content)"
          [disabled]="!csv() || saving()"
        >
          {{ i18n.t('catalog.csvCopyTemplate') }}
        </button>
      </div>
    </dialog>
  `,
  styles: `
    :host {
      min-width: 0;
    }
    ul {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem 1rem;
      padding: 0;
      margin: 0.25rem 0;
      list-style: none;
    }
    ul svg,
    .dialog-actions svg {
      width: 0.9rem;
      flex: none;
    }
    textarea {
      box-sizing: border-box;
      width: 100%;
      font:
        0.875rem/1.5 ui-monospace,
        Consolas,
        monospace;
      overflow-wrap: anywhere;
      resize: vertical;
    }
    .template-hint {
      color: var(--muted);
    }
    .dialog-actions {
      flex-wrap: nowrap;
      margin-block-start: 0.75rem;
    }
    .dialog-actions button {
      flex-shrink: 0;
    }
    .template-feedback {
      flex: 1;
      min-inline-size: 0;
      max-block-size: 2.75rem;
      overflow: auto;
      overflow-wrap: anywhere;
      font-size: 0.875rem;
      color: var(--muted);
    }
    .template-feedback [role='alert'] {
      color: var(--danger-text);
    }
  `,
})
export class CsvTemplates {
  protected readonly i18n = inject(I18n);
  protected readonly csv = signal('');
  protected readonly title = signal('');
  protected readonly saving = signal(false);
  protected readonly failed = signal(false);
  protected readonly message = signal<
    | 'catalog.csvTemplateReadFailed'
    | 'catalog.csvTemplateCopied'
    | 'catalog.csvTemplateCopyFailed'
    | 'catalog.csvTemplateSaved'
    | 'catalog.csvTemplateSaveFailed'
    | null
  >(null);
  private template = '';
  private generation = 0;

  protected async open(file: string, label: string, dialog: HTMLDialogElement): Promise<void> {
    this.reset();
    const request = this.generation;
    this.template = file;
    this.title.set(label);
    dialog.showModal();
    try {
      const response = await fetch(`csv-templates/${file}.csv`);
      if (!response.ok) throw new Error('CSV template unavailable');
      const content = await response.text();
      if (request === this.generation) this.csv.set(content);
    } catch {
      if (request === this.generation) this.feedback('catalog.csvTemplateReadFailed', true);
    }
  }

  protected onClose(dialog: HTMLDialogElement, choices: HTMLUListElement): void {
    // A queued close event can arrive after another template has opened.
    if (dialog.open) return;
    this.reset();
    const document = dialog.ownerDocument;
    if (document.activeElement === document.body || dialog.contains(document.activeElement)) {
      choices.querySelector('button')?.focus();
    }
  }

  private reset(): void {
    this.generation++;
    this.csv.set('');
    this.message.set(null);
    this.failed.set(false);
  }

  protected async copy(content: HTMLTextAreaElement): Promise<void> {
    const request = this.generation;
    try {
      await navigator.clipboard.writeText(this.csv());
    } catch {
      if (request !== this.generation) return;
      content.select();
      if (!document.execCommand('copy')) {
        this.feedback('catalog.csvTemplateCopyFailed', true);
        return;
      }
    }
    if (request === this.generation) this.feedback('catalog.csvTemplateCopied');
  }

  protected async download(): Promise<void> {
    if (this.saving()) return;
    const request = this.generation;
    this.saving.set(true);
    this.message.set(null);
    try {
      const saved = await invoke<boolean>('save_csv_template', { template: this.template });
      if (saved && request === this.generation) this.feedback('catalog.csvTemplateSaved');
    } catch {
      if (request === this.generation) this.feedback('catalog.csvTemplateSaveFailed', true);
    } finally {
      this.saving.set(false);
    }
  }

  private feedback(message: NonNullable<ReturnType<typeof this.message>>, failed = false): void {
    this.failed.set(failed);
    this.message.set(message);
  }
  protected readonly templates = [
    { file: 'book', label: 'catalog.csvBook' },
    { file: 'film', label: 'catalog.csvFilm' },
    { file: 'series', label: 'catalog.csvSeries' },
    { file: 'anime', label: 'catalog.csvAnime' },
    { file: 'manga', label: 'catalog.csvManga' },
    { file: 'comics', label: 'catalog.csvComics' },
    { file: 'mixed', label: 'catalog.csvMixed' },
  ] as const;
}
