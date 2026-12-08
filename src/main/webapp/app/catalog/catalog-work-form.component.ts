import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { EMPTY, Subject, catchError, combineLatest, distinctUntilChanged, finalize, map, of, startWith, switchMap, tap } from 'rxjs';

import { MEDIA_TYPES } from 'app/config/media-types';
import { LibraryService } from 'app/library/library.service';
import { MEDIA_GENRES, RELEASE_STATES, CatalogMedia, CatalogMediaWrite, MediaGenre, ReleaseState } from './catalog.model';
import { CatalogService } from './catalog.service';
import { catalogMutationError } from './catalog-mutation-error';
import { WORK_FIELDS, isoDateValidator, titleValidator, workFields } from './catalog-work-fields';
import { MediaCoverComponent, imageSource } from './media-cover.component';
import { MEDIA_TYPE_LABELS, mediaLabel } from './media-labels';

const MAX_COVER_BYTES = 10 * 1024 * 1024;

@Component({
  standalone: true,
  selector: 'jhi-catalog-work-form',
  imports: [ReactiveFormsModule, RouterLink, FontAwesomeModule, MediaCoverComponent],
  templateUrl: './catalog-work-form.component.html',
  styleUrl: './catalog-work-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class CatalogWorkFormComponent {
  protected readonly mediaTypes = MEDIA_TYPES;
  protected readonly labels = MEDIA_TYPE_LABELS;
  protected readonly label = mediaLabel;
  protected readonly genres = MEDIA_GENRES;
  protected readonly releaseStates = RELEASE_STATES;
  protected readonly mediaType = signal<CatalogMedia['mediaType']>('anime');
  protected readonly mediaId = signal<string | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly saving = signal(false);
  protected readonly readingCover = signal(false);
  protected readonly coverError = signal('');
  protected readonly requestError = signal('');
  protected readonly result = signal<{ id: number; message: string } | null>(null);
  protected readonly cover = signal<string | null>(null);
  protected readonly preview = computed(() => ({ mediaType: this.mediaType(), coverImage: this.cover() }));
  protected readonly fields = computed(() => WORK_FIELDS[this.mediaType()]);
  protected readonly cancelPath = computed(() => {
    const id = this.mediaId();
    if (id) {
      return ['/catalog', id];
    }
    return [this.route.snapshot.queryParamMap.get('from') === 'library' ? '/library' : '/catalog'];
  });
  protected readonly status = viewChild<ElementRef<HTMLElement>>('status');
  protected readonly form = new FormGroup({
    title: new FormControl('', { nonNullable: true, validators: [titleValidator] }),
    releaseState: new FormControl<ReleaseState | null>(null, Validators.required),
    releaseDate: new FormControl('', { nonNullable: true, validators: [isoDateValidator] }),
    endDate: new FormControl('', { nonNullable: true, validators: [isoDateValidator] }),
    description: new FormControl('', { nonNullable: true }),
    genres: new FormControl<readonly MediaGenre[]>([], { nonNullable: true }),
  });
  protected specific = workFields(this.mediaType());

  private readonly route = inject(ActivatedRoute);
  private readonly catalog = inject(CatalogService);
  private readonly library = inject(LibraryService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly reload = new Subject<void>();
  private coverReader: FileReader | null = null;
  private formVersion = 0;
  private originalWork?: CatalogMedia;

  constructor() {
    this.destroyRef.onDestroy(() => this.coverReader?.abort());
    const id = this.route.paramMap.pipe(
      map(params => params.get('mediaId')),
      distinctUntilChanged(),
    );
    combineLatest([id, this.reload.pipe(startWith(undefined))])
      .pipe(
        tap(([mediaId]) => {
          this.formVersion++;
          this.mediaId.set(mediaId);
          this.coverReader?.abort();
          this.result.set(null);
          this.requestError.set('');
          this.coverError.set('');
          this.saving.set(false);
          this.state.set('loading');
        }),
        switchMap(([mediaId]) =>
          mediaId == null
            ? of(undefined)
            : this.library.afterPendingMutations(Number(mediaId)).pipe(
                switchMap(() => this.catalog.get(mediaId)),
                catchError(() => {
                  this.state.set('error');
                  return EMPTY;
                }),
              ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(work => this.loadForm(work));
  }

  protected retry(): void {
    this.reload.next();
  }

  protected chooseType(type: string): void {
    if (this.mediaId() === null && MEDIA_TYPES.some(option => option.value === type)) {
      const mediaType = type.toLowerCase() as CatalogMedia['mediaType'];
      if (mediaType !== this.mediaType()) {
        this.mediaType.set(mediaType);
        this.specific = workFields(mediaType);
      }
    }
  }

  protected toggleGenre(genre: MediaGenre, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    const genres = this.form.controls.genres;
    genres.setValue(checked ? [...genres.value, genre] : genres.value.filter(value => value !== genre));
  }

  protected selectCover(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.item(0);
    input.value = '';
    if (file == null) {
      return;
    }
    this.coverReader?.abort();
    this.coverError.set('');
    if (file.size > MAX_COVER_BYTES) {
      this.coverError.set('Choose a cover at most 10 MiB.');
      return;
    }
    this.readingCover.set(true);

    const reader = new FileReader();
    this.coverReader = reader;
    reader.onload = () => {
      const data = typeof reader.result === 'string' ? reader.result.split(',')[1] : undefined;
      const source = imageSource(data);
      if (data && (source?.startsWith('data:image/jpeg;') || source?.startsWith('data:image/png;'))) {
        this.cover.set(data);
      } else {
        this.coverError.set('Choose a JPEG or PNG cover.');
      }
    };
    reader.onerror = () => this.coverError.set('The cover file could not be read.');
    reader.onloadend = () => {
      if (this.coverReader === reader) {
        this.coverReader = null;
        this.readingCover.set(false);
      }
    };
    reader.readAsDataURL(file);
  }

  protected removeCover(): void {
    this.coverReader?.abort();
    this.coverError.set('');
    this.cover.set(null);
  }

  protected submit(): void {
    if (this.saving() || this.readingCover() || this.result()) {
      return;
    }
    this.form.markAllAsTouched();
    this.specific.markAllAsTouched();
    if (this.form.invalid || this.specific.invalid) {
      return;
    }

    const common = this.form.getRawValue();
    if (common.releaseState == null) {
      return;
    }
    const original: Readonly<Record<string, unknown>> = { ...this.originalWork };
    const media: CatalogMediaWrite = {
      ...Object.fromEntries(
        Object.entries(this.specific.getRawValue()).map(([name, value]) => [name, optionalValue(value, original[name])]),
      ),
      coverImage: this.cover(),
      mediaType: this.mediaType(),
      title: common.title,
      releaseState: common.releaseState,
      releaseDate: common.releaseDate || null,
      endDate: common.endDate || null,
      genres: common.genres,
      description: optionalValue(common.description, original['description']),
    };
    const id = this.mediaId();
    this.requestError.set('');
    this.saving.set(true);

    const operation = id
      ? this.library
          .enqueueMutation(Number(id), () => this.catalog.replace(id, media))
          .pipe(map(work => ({ id: work.id, message: 'Shared catalog details updated.' })))
      : this.library.createOrReuse(media).pipe(
          map(response => {
            if (!response.body) {
              throw new Error('Empty library response');
            }
            const created = response.headers.get('X-Catalog-Work-Created')?.toLowerCase();
            let message = 'The work is in your library.';
            if (response.status === 200) {
              message = 'This work was already in your library. The shared catalog details were kept.';
            } else if (created === 'true') {
              message = 'New work created and added to your library.';
            } else if (created === 'false') {
              message = 'Existing work added to your library. The shared catalog details were kept.';
            }
            return { id: response.body.media.id, message };
          }),
        );

    const version = this.formVersion;
    operation
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (version === this.formVersion) {
            this.saving.set(false);
          }
        }),
      )
      .subscribe({
        next: result => {
          if (version === this.formVersion) {
            this.result.set(result);
            afterNextRender(() => this.status()?.nativeElement.focus(), { injector: this.injector });
          }
        },
        error: (error: unknown) => {
          if (version === this.formVersion) {
            this.requestError.set(catalogMutationError(error, 'The work could not be saved. Try again.'));
          }
        },
      });
  }

  private loadForm(work?: CatalogMedia): void {
    this.originalWork = work;
    const type = work?.mediaType ?? 'anime';
    this.mediaType.set(type);
    this.specific = workFields(type, work);
    this.cover.set(work?.coverImage ?? null);
    this.form.reset({
      title: work?.title ?? '',
      releaseState: work?.releaseState ?? null,
      releaseDate: work?.releaseDate ?? '',
      endDate: work?.endDate ?? '',
      description: work?.description ?? '',
      genres: work?.genres ?? [],
    });
    this.state.set('ready');
  }
}

function optionalValue<T extends string | number | null>(value: T, original: unknown): T | null {
  return typeof value === 'string' && value !== original && !value.trim() ? null : value;
}
