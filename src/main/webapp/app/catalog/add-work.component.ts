import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faGlobe, faMagnifyingGlass, faPlus } from '@fortawesome/free-solid-svg-icons';
import { EMPTY, Subject, catchError, distinctUntilChanged, map, switchMap, takeUntil, tap } from 'rxjs';

import { MEDIA_TYPES, MediaType } from 'app/config/media-types';
import { AccountService } from 'app/core/auth/account.service';
import { StateStorageService } from 'app/core/auth/state-storage.service';
import { LibraryService } from 'app/library/library.service';
import { CatalogMedia } from './catalog.model';
import { CatalogService } from './catalog.service';
import CatalogWorkFormComponent from './catalog-work-form.component';
import {
  ExternalCandidate,
  ExternalMediaService,
  ExternalPreview,
  ProviderStatus,
  WorkType,
  externalMediaError,
} from './external-media.service';
import { MEDIA_TYPE_LABELS } from './media-labels';

type Result<T> = { state: 'idle' | 'loading' } | { state: 'error'; message: string } | { state: 'ready'; works: readonly T[] };

@Component({
  selector: 'jhi-add-work',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, FontAwesomeModule, CatalogWorkFormComponent],
  templateUrl: './add-work.component.html',
  styleUrl: './add-work.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class AddWorkComponent {
  protected readonly mediaTypes = MEDIA_TYPES.map(option => {
    const value = option.value.toLowerCase() as WorkType;
    return { value, label: MEDIA_TYPE_LABELS[value] };
  });
  protected readonly searchIcon = faMagnifyingGlass;
  protected readonly plusIcon = faPlus;
  protected readonly globeIcon = faGlobe;
  protected readonly form = new FormGroup({
    type: new FormControl<WorkType>('anime', { nonNullable: true }),
    title: new FormControl('', { nonNullable: true }),
  });
  protected readonly tab = signal<'local' | 'online'>('local');
  protected readonly local = signal<Result<CatalogMedia>>({ state: 'idle' });
  protected readonly online = signal<Result<ExternalCandidate>>({ state: 'idle' });
  protected readonly type = signal<WorkType>('anime');
  protected readonly title = signal('');
  protected readonly draft = signal<ExternalPreview | null>(null);
  protected readonly manual = signal(false);
  protected readonly selected = signal<ExternalCandidate | null>(null);
  protected readonly previewLoading = signal(false);
  protected readonly previewError = signal('');
  protected readonly addPending = signal<number | null>(null);
  protected readonly addError = signal('');
  protected readonly editionId = new FormControl('', { nonNullable: true });
  protected readonly providers = signal<readonly ProviderStatus[]>([]);
  protected readonly capabilities = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly provider = computed(() => this.providers().find(provider => provider.mediaType === this.type()));
  protected readonly providerMessage = computed(() => {
    if (this.capabilities() === 'loading') return 'Checking provider configuration…';
    if (this.capabilities() === 'error') return 'Provider configuration could not be loaded.';
    const provider = this.provider();
    if (!provider || provider.status === 'DISABLED') return 'Online search is disabled for this media type.';
    return provider.status === 'MISCONFIGURED' ? 'The provider configuration is incomplete.' : '';
  });

  protected readonly back = inject(ActivatedRoute).snapshot.queryParamMap.get('from') === 'library' ? '/library' : '/catalog';

  private readonly destroyRef = inject(DestroyRef);
  private readonly account = inject(AccountService);
  private readonly storage = inject(StateStorageService);
  private readonly catalog = inject(CatalogService);
  private readonly library = inject(LibraryService);
  private readonly external = inject(ExternalMediaService);
  private readonly cancelLocal = new Subject<void>();
  private readonly cancelOnline = new Subject<void>();
  private readonly cancelPreview = new Subject<void>();
  private readonly cancelAdd = new Subject<void>();
  private readonly refreshCapabilities = new Subject<void>();
  private authenticated = false;

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.type.set(this.form.controls.type.value);
      this.title.set(this.form.controls.title.value);
      this.clearResults();
    });
    this.refreshCapabilities
      .pipe(
        switchMap(() => {
          this.capabilities.set('loading');
          this.providers.set([]);
          if (!this.authenticated) return EMPTY;
          return this.external.providers().pipe(
            tap(providers => {
              this.providers.set(providers);
              this.capabilities.set('ready');
            }),
            catchError(() => {
              this.capabilities.set('error');
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
    this.account
      .getAuthenticationState()
      .pipe(
        map(account => (account ? { login: account.login, token: this.storage.getAuthenticationToken() } : null)),
        distinctUntilChanged((first, second) => first?.login === second?.login && first?.token === second?.token),
        takeUntilDestroyed(),
      )
      .subscribe(session => {
        this.authenticated = session != null;
        this.form.reset({ type: 'anime', title: '' });
        this.tab.set('local');
        this.refreshCapabilities.next();
      });
  }

  protected retryCapabilities(): void {
    this.refreshCapabilities.next();
  }

  protected show(tab: 'local' | 'online'): void {
    this.tab.set(tab);
    this.clearSelection();
  }

  protected submitSearch(): void {
    if (this.tab() === 'local') {
      this.searchLocal();
    } else {
      this.searchOnline();
    }
  }

  protected searchLocal(): void {
    if (!this.authenticated || !this.validQuery()) return;
    this.show('local');
    this.cancelLocal.next();
    this.local.set({ state: 'loading' });
    this.catalog
      .list({
        page: 0,
        size: 10,
        title: this.title().trim(),
        mediaType: this.type().toUpperCase() as MediaType,
        genre: null,
        releaseState: null,
      })
      .pipe(takeUntil(this.cancelLocal), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: page => this.local.set({ state: 'ready', works: page.works }),
        error: () => this.local.set({ state: 'error', message: 'The local catalog could not be searched. Try again.' }),
      });
  }

  protected searchOnline(): void {
    if (!this.authenticated || !this.validQuery() || this.provider()?.status !== 'READY') return;
    this.show('online');
    this.cancelOnline.next();
    this.online.set({ state: 'loading' });
    this.external
      .search(this.type(), this.title().trim())
      .pipe(takeUntil(this.cancelOnline), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: works => this.online.set({ state: 'ready', works }),
        error: (error: unknown) => this.online.set({ state: 'error', message: externalMediaError(error) }),
      });
  }

  protected addLocal(work: CatalogMedia): void {
    if (!this.authenticated || this.addPending() != null) return;
    this.addPending.set(work.id);
    this.addError.set('');
    this.library
      .enqueueMutation(work.id, () => this.library.add(work.id))
      .pipe(takeUntil(this.cancelAdd), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: entry => {
          this.addPending.set(null);
          this.local.update(result =>
            result.state === 'ready'
              ? { ...result, works: result.works.map(item => (item.id === entry.media.id ? { ...entry.media, inLibrary: true } : item)) }
              : result,
          );
        },
        error: () => {
          this.addPending.set(null);
          this.addError.set('The work could not be added to your library. Try again.');
        },
      });
  }

  protected select(candidate: ExternalCandidate): void {
    this.clearSelection();
    this.selected.set(candidate);
    if (candidate.reference.provider !== 'open-library') {
      this.loadPreview();
    }
  }

  protected loadPreview(): void {
    const candidate = this.selected();
    if (!candidate || !this.authenticated) return;
    this.cancelPreview.next();
    const editionId = this.editionId.value.trim();
    if (editionId && !/^OL[0-9]{1,20}M$/.test(editionId)) {
      this.previewLoading.set(false);
      this.previewError.set('Enter an Open Library edition identifier, such as OL123M.');
      return;
    }
    this.previewError.set('');
    this.previewLoading.set(true);
    this.external
      .preview(this.type(), candidate.reference, editionId || undefined)
      .pipe(takeUntil(this.cancelPreview), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: preview => {
          this.previewLoading.set(false);
          this.draft.set(preview);
        },
        error: (error: unknown) => {
          this.previewLoading.set(false);
          this.previewError.set(externalMediaError(error));
        },
      });
  }

  protected startManual(): void {
    this.clearSelection();
    this.manual.set(true);
  }

  protected clearSelection(): void {
    this.cancelPreview.next();
    this.selected.set(null);
    this.editionId.reset();
    this.previewLoading.set(false);
    this.previewError.set('');
    this.draft.set(null);
    this.manual.set(false);
  }

  private validQuery(): boolean {
    const length = Array.from(this.title().trim()).length;
    return length > 0 && length <= 255;
  }

  private clearResults(): void {
    this.cancelLocal.next();
    this.cancelOnline.next();
    this.cancelAdd.next();
    this.local.set({ state: 'idle' });
    this.online.set({ state: 'idle' });
    this.addPending.set(null);
    this.addError.set('');
    this.clearSelection();
  }
}
