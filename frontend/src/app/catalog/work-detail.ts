import { Location } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { WorkShortcut } from '../work-shortcut';
import type { Subscription } from 'rxjs';
import {
  formatCalendarDate,
  formatNumber,
  localCalendarDate,
  partialDateIso,
} from '../i18n/formats';
import { I18n } from '../i18n/i18n';
import { ipcErrorCode } from '../i18n/ipc-error';
import type { StaticMessageKey } from '../i18n/messages';
import type {
  ChangeSagaRequest,
  ExternalSource,
  Media,
  MediaDetails,
  MediaType,
  ProfileContext,
  SagaSummary,
  TrackingChange,
  TrackingProgress,
} from '../native/generated/contracts';
import { NativeClient } from '../native/native-client';
import { PendingIndicator } from '../pending-indicator';
import { CatalogClient } from './catalog-client';
import { fields } from './catalog-fields';
import { CoverEditor } from './cover-editor';
import { coverCredit } from './external-display';
import { LibraryTracking } from './library-tracking';
import {
  addedMessage,
  catalogErrorKey,
  unconfirmedWorkWrite,
  type CatalogFeedbackKey,
  mediaLabel,
  primaryMetadata,
  publicationFormatLabel,
  publicationLabel,
  releaseDateLabel,
} from './media-display';
import { MediaPortrait } from './media-portrait';
import { RatingSummary } from './rating-summary';
import { normalizedSagaName, trimSagaName } from './saga-name';
import { WorkCollections } from './work-collections';
import { WorkSources } from './work-sources';
import { WorkWriteNotice, WorkWriteResult } from './work-write-result';

export type WorkDetailOrigin = 'catalog' | 'library' | 'collection';

@Component({
  selector: 'app-work-detail',
  imports: [
    WorkShortcut,
    WorkWriteNotice,
    RouterLink,
    PendingIndicator,
    MediaPortrait,
    RatingSummary,
    CoverEditor,
    LibraryTracking,
    WorkCollections,
    WorkSources,
  ],
  templateUrl: './work-detail.html',
  styleUrls: ['./catalog-shared.scss', './work-detail.scss'],
})
export class WorkDetail implements OnInit, OnDestroy {
  private readonly client = inject(CatalogClient);
  private readonly native = inject(NativeClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly detailHeading = viewChild<ElementRef<HTMLElement>>('detailHeading');
  protected readonly i18n = inject(I18n);
  protected readonly mobileDevice = /Android/i.test(navigator.userAgent);
  private readonly origin: WorkDetailOrigin = this.route.snapshot.data['origin'];
  protected readonly library = this.origin !== 'catalog';
  protected get collectionId(): string | null {
    return this.origin === 'collection' ? this.route.snapshot.paramMap.get('collectionId') : null;
  }
  protected get listPath(): string {
    return this.collectionId
      ? '/collections/' + this.collectionId
      : this.library
        ? '/library'
        : '/catalog';
  }
  protected readonly randomReturnState = signal<{ randomListScroll?: number }>({});
  protected readonly deleted = signal<WorkWriteResult | null>(null);
  protected readonly media = signal<Media | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<StaticMessageKey | null>(null);
  protected readonly feedback = signal<CatalogFeedbackKey | ''>('');
  protected readonly membershipRecovery = signal<{ outcome: CatalogFeedbackKey | '' } | null>(null);
  private readonly membershipRetry = viewChild<ElementRef<HTMLButtonElement>>('membershipRetry');
  private readonly membershipAction = viewChild<ElementRef<HTMLButtonElement>>('membershipAction');
  protected readonly coverIgnored = signal(false);
  protected readonly sources = signal<ExternalSource[]>([]);
  protected readonly sourcesError = signal(false);
  private subscription?: Subscription;
  private sequence = 0;
  private context: ProfileContext | null = this.native.activeContext();

  constructor() {
    effect(() => {
      const current = this.router.currentNavigation()?.id;
      if (this.leaveDecision && this.leaveDecision.navigation !== current) this.resolveLeave(false);
    });
    // History and transient notices belong to the successful navigation, even for query changes.
    effect(() => this.updateNavigation(this.router.lastSuccessfulNavigation()?.extras.info));
    effect(() => {
      if (!this.sameProfile()) untracked(() => void this.load(false));
    });
  }

  private ignoreGenreFailure = false;

  ngOnInit(): void {
    // Query-only changes update RouterLink destinations without resetting personal drafts.
    this.subscription = this.route.paramMap.subscribe(() => void this.load(true));
    // Keep the original one-time genre check scoped to the initial detail.
    const initial = this.sequence;
    void this.client.genres().catch(() => {
      if (this.current(initial) && !this.ignoreGenreFailure && !this.error())
        this.error.set('catalog.couldNotLoadGenres');
    });
  }

  ngOnDestroy(): void {
    this.resolveLeave(false);
    this.sequence++;
    this.subscription?.unsubscribe();
  }

  private sameProfile(): boolean {
    const active = this.native.activeContext();
    return (
      this.context?.profile_id === active?.profile_id &&
      this.context?.generation === active?.generation
    );
  }

  private current(sequence: number): boolean {
    return sequence === this.sequence && this.sameProfile();
  }

  private async load(routeChange: boolean): Promise<void> {
    this.resolveLeave(false);
    const operation = ++this.sequence;
    const current = () => this.current(operation);
    const expected = this.native.activeContext();
    this.context = expected;
    const id = this.route.snapshot.paramMap.get('id')!;
    const collectionId = this.collectionId;
    this.loading.set(true);
    this.error.set(null);
    this.deleted.set(null);
    this.membershipRecovery.set(null);
    this.media.set(null);
    this.workSagas.set([]);
    this.sagas.set([]);
    this.sagaBusy.set(false);
    this.refreshNeeded.set(false);
    this.sagaSearch.set('');
    this.sagaFailed.set(false);
    this.sources.set([]);
    this.sourcesError.set(false);
    if (!routeChange) {
      this.feedback.set('');
      this.coverIgnored.set(false);
    }
    void this.readSagas(operation);
    try {
      if (collectionId && expected) {
        const collections = await this.client.listCollections(expected);
        if (!current()) return;
        if (!collections.some((item) => item.id === collectionId)) {
          await this.router.navigate(['/collections'], { replaceUrl: true });
          return;
        }
      }
      const result = await this.client.get(id);
      if (!current()) return;
      this.media.set(result);
      void this.readSagas(operation, result.id);
      this.presentDetail(result, routeChange, current);
    } catch (error) {
      if (current()) this.fail(error);
    } finally {
      if (current()) this.loading.set(false);
    }
  }

  private fail(error: unknown): void {
    const code = ipcErrorCode(error);
    if (code === 'media_referenced')
      this.media.update((item) => item && { ...item, referenced_by_library: true });
    this.error.set(catalogErrorKey(code));
  }

  private updateNavigation(info: unknown): void {
    const { randomListScroll } = (this.location.getState() ?? {}) as { randomListScroll?: number };
    this.randomReturnState.set(typeof randomListScroll === 'number' ? { randomListScroll } : {});
    this.feedback.set(
      typeof info === 'string' && info.startsWith('library:')
        ? addedMessage(info.split(':')[1])
        : typeof info === 'string' && info.startsWith('catalog:reused')
          ? 'catalog.existingWorkConfirmedInTheSharedCatalog'
          : '',
    );

    this.coverIgnored.set(typeof info === 'string' && info.endsWith(':cover-ignored'));
  }

  private presentDetail(result: Media, focusHeading: boolean, current: () => boolean): void {
    if (focusHeading) {
      afterNextRender(
        () => {
          const document = this.host.nativeElement.ownerDocument;
          if (current() && document.activeElement === document.body) {
            this.detailHeading()?.nativeElement.focus({ preventScroll: true });
          }
        },
        { injector: this.injector },
      );
    }
    void this.native.listExternalSources(result.id).then(
      (sources) => {
        if (current()) this.sources.set(sources);
      },
      () => {
        if (current()) this.sourcesError.set(true);
      },
    );
  }

  protected readonly coverCredit = coverCredit;
  protected readonly partialDateIso = partialDateIso;
  protected readonly displayDate = formatCalendarDate;
  protected readonly label = mediaLabel;
  protected readonly primaryMetadata = primaryMetadata;
  protected readonly stateLabel = publicationLabel;
  protected readonly dateLabel = releaseDateLabel;

  protected detailFields(details: MediaDetails): { label: string; value: string }[] {
    const values = details as unknown as Record<string, string | string[] | number | null>;
    const primaryFields: Record<MediaType, string> = {
      BOOK: 'authors',
      FILM: 'directors',
      SERIES: 'creators',
      ANIME: 'studios',
      MANGA: 'authors',
      COMICS: 'writers',
    };
    const result = fields[details.media_type].flatMap((field) => {
      if (field.key === primaryFields[details.media_type]) return [];
      const value = values[field.key];
      if (value === null || value === undefined || value === '') return [];
      const label = this.i18n.t(field.key === 'duration' ? 'catalog.duration' : field.label);
      const text = Array.isArray(value) ? value.join(', ') : String(value);
      if (!text) return [];
      const formatted =
        field.kind === 'enum'
          ? mediaLabel(text, this.i18n)
          : field.key === 'duration'
            ? this.i18n.t('catalog.minuteCount', { count: Number(value) })
            : typeof value === 'number'
              ? formatNumber(value, this.i18n.language())
              : text;
      return [{ label, value: formatted }];
    });
    if ('format' in details) {
      result.unshift({
        label: this.i18n.t('catalog.format'),
        value: publicationFormatLabel(details.format, this.i18n),
      });
    }
    if ('episode_duration' in details && details.episode_duration) {
      const duration = details.episode_duration;
      result.push({
        label: this.i18n.t('catalog.episodeDuration'),
        value:
          duration.kind === 'variable'
            ? this.i18n.t('catalog.variableDuration')
            : this.i18n.t('catalog.minuteCount', { count: duration.minutes }),
      });
    }
    return result;
  }

  protected readonly sagas = signal<SagaSummary[]>([]);
  protected readonly workSagas = signal<SagaSummary[]>([]);
  protected readonly sagaSearch = signal('');
  protected readonly refreshNeeded = signal(false);
  protected readonly sagaBusy = signal(false);
  protected readonly sagaFailed = signal(false);
  private sagaRevision = 0;

  protected readonly matchingWorkSagas = computed(() => {
    const linked = new Set(this.workSagas().map(({ id }) => id));
    const search = normalizedSagaName(this.sagaSearch());
    return this.sagas().filter(
      ({ id, name }) => !linked.has(id) && normalizedSagaName(name).includes(search),
    );
  });
  protected readonly homonymousSagas = computed(() => {
    const name = normalizedSagaName(this.sagaSearch());
    return name ? this.sagas().filter((saga) => normalizedSagaName(saga.name) === name) : [];
  });
  protected get fromSaga(): string | null {
    return this.route.snapshot.queryParamMap.get('from_saga');
  }

  protected readonly newSagaName = computed(() => trimSagaName(this.sagaSearch()));

  private async readSagas(operation: number, id?: string): Promise<void> {
    // An association write can finish before the initial reads.
    const revision = this.sagaRevision;
    const current = () => this.current(operation) && revision === this.sagaRevision;
    try {
      const items = await (id ? this.client.listSagas(id) : this.client.listSagas());
      if (current()) (id ? this.workSagas : this.sagas).set(items);
    } catch {
      if (current()) this.sagaFailed.set(true);
    }
  }

  protected cancelAssociation(dialog: HTMLDialogElement, event?: Event): void {
    event?.preventDefault();
    if (this.sagaBusy()) return;
    this.sagaFailed.set(false);
    dialog.close();
  }

  protected openSagaAssociation(dialog: HTMLDialogElement): void {
    this.sagaSearch.set('');
    this.sagaFailed.set(false);
    dialog.showModal();
  }

  protected createWorkSaga(dialog: HTMLDialogElement, work: Media): void {
    const name = this.newSagaName();
    if (name)
      void this.changeWorkSaga(work, { action: 'create', name, work_ids: [work.id] }, dialog);
  }

  protected async changeWorkSaga(
    work: Media,
    change: ChangeSagaRequest,
    dialog?: HTMLDialogElement,
  ): Promise<void> {
    if (this.sagaBusy() || this.refreshNeeded() || !this.sameProfile()) return;
    const operation = this.sequence;
    this.sagaBusy.set(true);
    this.sagaFailed.set(false);
    try {
      await this.client.changeSaga(change);
      if (!this.current(operation)) return;
      this.sagaRevision++;
      await this.refreshSagas(work, operation);
      if (this.current(operation)) dialog?.close();
    } catch {
      if (this.current(operation)) this.sagaFailed.set(true);
    } finally {
      if (this.current(operation)) this.sagaBusy.set(false);
    }
  }

  protected async refreshSagas(work: Media, operation = this.sequence): Promise<void> {
    this.sagaBusy.set(true);
    try {
      const [all, linked] = await Promise.all([
        this.client.listSagas(),
        this.client.listSagas(work.id),
      ]);
      if (this.current(operation)) {
        this.sagas.set(all);
        this.workSagas.set(linked);
        this.refreshNeeded.set(false);
      }
    } catch {
      if (this.current(operation)) this.refreshNeeded.set(true);
    } finally {
      if (this.current(operation)) {
        this.sagaBusy.set(false);
        afterNextRender(
          () => {
            if (this.current(operation))
              (this.retrySagas() ?? this.addSaga())?.nativeElement.focus();
          },
          { injector: this.injector },
        );
      }
    }
  }

  private readonly addSaga = viewChild<ElementRef<HTMLButtonElement>>('addSaga');
  private readonly retrySagas = viewChild<ElementRef<HTMLButtonElement>>('retrySagas');
  private readonly trackingPanel = viewChild(LibraryTracking);

  private readonly leaveDialog = viewChild<ElementRef<HTMLDialogElement>>('leaveDialog');
  private leaveDecision: {
    navigation: number | undefined;
    promise: Promise<boolean>;
    resolve: (leave: boolean) => void;
  } | null = null;

  canLeaveTracking(): Promise<boolean> | boolean {
    if (!this.sameProfile()) return true;
    const panel = this.trackingPanel();
    const recovery = this.membershipRecovery();
    if (!recovery) return panel?.flushBeforeLeaving() ?? true;
    if (recovery.outcome || !panel?.hasUnsavedProgress()) return true;
    const navigation = this.router.currentNavigation()?.id;
    if (this.leaveDecision) {
      if (this.leaveDecision.navigation === navigation) return this.leaveDecision.promise;
      this.resolveLeave(false);
    }
    const dialog = this.leaveDialog()?.nativeElement;
    if (!dialog) return false;
    let resolve!: (decision: boolean) => void;
    const promise = new Promise<boolean>((complete) => (resolve = complete));
    this.leaveDecision = { navigation, promise, resolve };
    dialog.showModal();
    return promise;
  }

  protected resolveLeave(leave: boolean): void {
    const pending = this.leaveDecision;
    if (!pending) return;
    this.leaveDecision = null;
    this.leaveDialog()?.nativeElement.close();
    // Discard only on actual departure. A later guard can still cancel navigation.
    pending.resolve(leave && this.sameProfile());
  }

  protected readonly saveTracking = async (
    entryId: string,
    change: TrackingChange,
  ): Promise<boolean> => {
    const expected = this.context;
    const operation = this.sequence;
    const current = () =>
      this.current(operation) &&
      !this.membershipRecovery() &&
      this.media()?.my_tracking?.entry_id === entryId;
    if (!expected || !current()) return false;
    if (this.loading()) throw new Error('Membership operation in progress');
    const work = await this.client.updateTracking(entryId, expected, change);
    if (!current()) return false;
    this.media.update(
      (currentWork) =>
        currentWork && {
          ...currentWork,
          my_tracking: work.my_tracking,
          average_rating_hundredths: work.average_rating_hundredths,
        },
    );
    return true;
  };

  protected acceptCover(work: Media): void {
    if (!this.sameProfile() || this.membershipRecovery()) return;
    this.media.update((currentWork) =>
      currentWork?.id === work.id &&
      currentWork.my_tracking?.entry_id === work.my_tracking?.entry_id
        ? { ...currentWork, personal_cover: work.personal_cover }
        : currentWork,
    );
  }

  protected readonly checkTrackingWarnings = async (
    progress: TrackingProgress,
  ): Promise<string[]> => {
    const input = this.media()?.input;
    if (!input) return [];
    const warnings = await this.client.validateDraft({
      input,
      local_date: localCalendarDate(),
      progress,
    });
    return warnings
      .filter(({ code }) => code === 'progress_above_published')
      .map(({ field }) => field);
  };

  protected async changeMembership(dialog?: HTMLDialogElement): Promise<void> {
    const item = this.media();
    const expected = this.context;
    if (!item || !expected || this.loading() || this.membershipRecovery() || !this.sameProfile())
      return;
    dialog?.close();
    const operation = this.sequence;
    this.loading.set(true);
    this.error.set(null);
    this.feedback.set('');
    this.coverIgnored.set(false);
    try {
      const addition = dialog ? undefined : await this.client.add(item.id, expected);
      if (dialog) await this.client.removeFromLibrary(item.id, expected);
      if (!this.current(operation)) return;
      const outcome = addition
        ? addedMessage(addition.outcome)
        : 'catalog.workRemovedFromYourLibrary';
      await this.readMembership(item.id, operation, outcome);
    } catch (error) {
      if (!this.current(operation)) return;
      const code = ipcErrorCode(error);
      if (!code || code === 'internal') {
        // A lost removal reply can leave the same entry and its unsaved draft intact.
        this.trackingPanel()?.pauseProgressAutosave();
        this.membershipRecovery.set({ outcome: '' });
        this.focusMembership(operation);
      } else this.fail(error);
    } finally {
      if (this.current(operation)) this.loading.set(false);
    }
  }

  protected async retryMembership(): Promise<void> {
    const recovery = this.membershipRecovery();
    const id = this.media()?.id;
    if (!recovery || !id || this.loading() || !this.sameProfile()) return;
    const operation = this.sequence;
    this.loading.set(true);
    try {
      await this.readMembership(id, operation, recovery.outcome);
    } finally {
      if (this.current(operation)) this.loading.set(false);
    }
  }

  private async readMembership(
    id: string,
    operation: number,
    outcome: CatalogFeedbackKey | '',
  ): Promise<void> {
    try {
      const media = await this.client.get(id);
      if (!this.current(operation)) return;
      this.resolveLeave(false);
      const recovering = !!this.membershipRecovery();
      this.media.set(media);
      this.membershipRecovery.set(null);
      this.feedback.set(outcome);
      if (recovering) this.focusMembership(operation);
    } catch {
      if (!this.current(operation)) return;
      this.membershipRecovery.set({ outcome });
      this.focusMembership(operation);
    }
  }

  private focusMembership(operation: number): void {
    afterNextRender(
      () => {
        if (this.current(operation) && document.activeElement === document.body)
          (this.membershipRetry() ?? this.membershipAction())?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  protected requestDelete(dialog: HTMLDialogElement, restriction: HTMLElement): void {
    if (this.loading() || this.membershipRecovery()) return;
    if (this.media()?.referenced_by_library) {
      restriction.focus();
    } else {
      dialog.showModal();
    }
  }

  protected async remove(dialog: HTMLDialogElement): Promise<void> {
    const id = this.media()?.id;
    if (
      !id ||
      !this.sameProfile() ||
      this.loading() ||
      this.membershipRecovery() ||
      this.media()?.referenced_by_library
    )
      return;
    const operation = this.sequence;
    this.ignoreGenreFailure = true;
    dialog.close();
    const previousFocus = document.activeElement;
    this.error.set(null);
    this.loading.set(true);
    try {
      await this.client.delete(id);
      if (!this.current(operation)) return;
      this.media.set(null);
      this.error.set(null);
      this.deleted.set(
        new WorkWriteResult(
          this.router,
          this.listPath,
          [this.listPath],
          {
            queryParamsHandling: 'preserve',
          },
          'deleted',
        ),
      );
    } catch (e: unknown) {
      if (!this.current(operation)) return;
      if (unconfirmedWorkWrite(ipcErrorCode(e))) this.error.set('catalog.deletionUnconfirmed');
      else this.fail(e);
      afterNextRender(
        () => {
          if (!this.current(operation)) return;
          const alert = this.host.nativeElement.querySelector('main > [role=alert]');
          if (!alert) return;
          // Keep the live alert separate from the keyboard destination.
          if (document.activeElement === document.body) {
            this.host.nativeElement
              .querySelector<HTMLElement>('.detail-navigation .back-link')
              ?.focus({ preventScroll: true });
          } else if (document.activeElement !== previousFocus) return;
          alert.scrollIntoView?.({ block: 'center' });
        },
        { injector: this.injector },
      );
    } finally {
      if (this.current(operation)) this.loading.set(false);
    }
  }
}
