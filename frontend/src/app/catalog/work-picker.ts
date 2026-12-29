import {
  afterNextRender,
  Injector,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { I18n } from '../i18n/i18n';
import { formatNumber } from '../i18n/formats';
import type { StaticMessageKey } from '../i18n/messages';
import type { CatalogPage, Media } from '../native/generated/contracts';
import { MediaPortrait } from './media-portrait';
import { mediaLabel } from './media-display';

@Component({
  selector: 'app-work-picker',
  imports: [MediaPortrait, NgTemplateOutlet],
  templateUrl: './work-picker.html',
  styleUrl: './sagas.scss',
  styles: `
    .saga-picker {
      container-type: inline-size;
      overflow-wrap: anywhere;
      @media (width <= 420px) {
        max-inline-size: 100%;
        inline-size: calc(100vw - 24px);
        max-block-size: calc(100dvh - 24px);
        padding: min(0.85rem, 14px);
      }
    }
    @container (width < 10rem) {
      .dialog-actions button {
        padding-inline: 0.5rem;
      }
    }
    @container (width < 13rem) {
      .picker-results {
        min-block-size: min(6rem, 25dvh);
      }
      .pick-row {
        display: grid;
        grid-template-columns: 1fr auto;
        padding-inline: 0.35rem;
      }
      .work-copy {
        grid-column: 1 / -1;
        grid-row: 2;
      }
    }
    .picker-status {
      flex: none;
      min-block-size: 1.45em;
      margin-block-end: 0.4rem;
      text-align: end;
    }
    .picker-status [role='alert'] {
      color: var(--danger-text);
    }
  `,
})
export class WorkPicker {
  readonly find =
    input.required<(title: string, page: number, size: number) => Promise<CatalogPage>>();
  readonly apply = input.required<(ids: string[]) => Promise<boolean>>();
  readonly key = input<(work: Media) => string>((work) => work.id);
  readonly searchPlaceholder = input<StaticMessageKey>('saga.searchWorksPlaceholder');
  readonly failureMessage = input<StaticMessageKey>('saga.failed');
  protected readonly i18n = inject(I18n);
  protected readonly busy = signal(false);
  protected readonly failed = signal<false | 'lookup' | 'append'>(false);
  protected readonly pickerItems = signal<Media[]>([]);
  protected readonly picked = signal(new Set<string>());
  protected readonly pickerBusy = signal(false);
  protected readonly pickerPage = signal(0);
  protected readonly pickerHasNext = signal(false);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly search = viewChild.required<ElementRef<HTMLInputElement>>('workSearch');
  private readonly lifetime = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private request = 0;
  private readonly size = 12;

  reset(): void {
    this.request++;
    this.busy.set(false);
    this.failed.set(false);
    this.dialog().nativeElement.close();
  }

  protected cancel(event?: Event): void {
    event?.preventDefault();
    if (this.busy()) return;
    this.reset();
  }

  open(): void {
    if (this.busy() || this.dialog().nativeElement.open) return;
    this.picked.set(new Set());
    this.search().nativeElement.value = '';
    this.dialog().nativeElement.showModal();
    void this.lookup('', 0);
  }

  protected label(work: Media): string {
    return mediaLabel(work.input.details.media_type, this.i18n);
  }

  protected pageLabel(): string {
    return this.i18n.t('saga.page', {
      page: formatNumber(this.pickerPage() + 1, this.i18n.language()),
    });
  }

  protected async lookup(title: string, page: number): Promise<void> {
    if (this.busy() || !this.dialog().nativeElement.open) return;
    const request = ++this.request;
    this.pickerPage.set(page);
    this.pickerItems.set([]);
    this.pickerBusy.set(true);
    this.failed.set(false);
    const current = () => !this.lifetime.destroyed && request === this.request;
    try {
      const result = await this.find()(title, page, this.size);
      if (!current()) return;
      this.pickerItems.set(result.items);
      this.pickerHasNext.set((page + 1) * this.size < result.total);
    } catch {
      if (current()) this.failed.set('lookup');
    } finally {
      if (current()) this.pickerBusy.set(false);
    }
  }

  protected toggle(id: string, checked: boolean): void {
    if (this.busy() || this.pickerBusy() || !this.dialog().nativeElement.open) return;
    const selected = new Set(this.picked());
    if (checked) selected.add(id);
    else selected.delete(id);
    this.picked.set(selected);
  }

  protected async append(dialog: HTMLDialogElement): Promise<void> {
    if (!dialog.open || this.busy() || this.pickerBusy() || !this.picked().size) return;
    const ids = [...this.picked()];
    const request = ++this.request;
    const submit = dialog.querySelector<HTMLButtonElement>('button.primary');
    dialog.querySelector('h2')?.focus();
    this.busy.set(true);
    this.failed.set(false);
    let applied = false;
    try {
      applied = await this.apply()(ids);
    } catch {
      // The active picker owns the refusal.
    }
    if (this.lifetime.destroyed || request !== this.request) return;
    this.busy.set(false);
    if (applied) {
      dialog.close();
      return;
    }
    this.failed.set('append');
    afterNextRender(
      () => {
        if (dialog.open && request === this.request) {
          (submit?.isConnected && !submit.disabled ? submit : this.search().nativeElement).focus();
        }
      },
      { injector: this.injector },
    );
  }
}
