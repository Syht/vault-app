import { Component, DestroyRef, ElementRef, inject, input, signal, viewChild } from '@angular/core';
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
  protected readonly failed = signal(false);
  protected readonly pickerItems = signal<Media[]>([]);
  protected readonly picked = signal(new Set<string>());
  protected readonly pickerBusy = signal(false);
  protected readonly pickerPage = signal(0);
  protected readonly pickerHasNext = signal(false);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly search = viewChild.required<ElementRef<HTMLInputElement>>('workSearch');
  private readonly lifetime = inject(DestroyRef);
  private request = 0;
  private readonly size = 12;

  open(): void {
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
      if (current()) this.failed.set(true);
    } finally {
      if (current()) this.pickerBusy.set(false);
    }
  }

  protected toggle(id: string, checked: boolean): void {
    const selected = new Set(this.picked());
    if (checked) selected.add(id);
    else selected.delete(id);
    this.picked.set(selected);
  }

  protected async append(dialog: HTMLDialogElement): Promise<void> {
    if (this.busy() || !this.picked().size) return;
    this.busy.set(true);
    this.failed.set(false);
    try {
      if (await this.apply()([...this.picked()])) dialog.close();
      else this.failed.set(true);
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
