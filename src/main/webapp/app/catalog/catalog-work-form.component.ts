import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  input,
  output,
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
import { MEDIA_GENRES, RELEASE_STATES, CatalogMedia, CatalogMediaWrite, CoverChange, MediaGenre, ReleaseState } from './catalog.model';
import { CatalogService } from './catalog.service';
import { catalogMutationError } from './catalog-mutation-error';
import { MAX_COVER_BYTES } from './cover-file';
import { WORK_FIELDS, isoDateValidator, titleValidator, workFields } from './catalog-work-fields';
import { DataSourcesComponent } from './data-sources.component';
import {
  ExternalMediaService,
  ExternalPreview,
  ExternalRights,
  WorkProvenance,
  WorkType,
  externalMediaError,
  previewChanged,
} from './external-media.service';
import { MediaCoverComponent } from './media-cover.component';
import { MEDIA_TYPE_LABELS, mediaLabel } from './media-labels';

@Component({
  standalone: true,
  selector: 'jhi-catalog-work-form',
  imports: [ReactiveFormsModule, RouterLink, FontAwesomeModule, MediaCoverComponent, DataSourcesComponent],
  templateUrl: './catalog-work-form.component.html',
  styleUrl: './catalog-work-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class CatalogWorkFormComponent implements OnInit {
  readonly manualDraft = input<{ mediaType: WorkType; title: string }>();
  readonly externalDraft = input<ExternalPreview>();
  readonly closed = output();
  protected readonly importPreview = signal<ExternalPreview | null>(null);
  protected readonly revisionConflict = signal(false);
  protected readonly refreshingPreview = signal(false);
  protected readonly revisionNotice = signal('');
  protected readonly independentDescription = signal(false);
  protected readonly stagedSources = computed(() => {
    const draft = this.importPreview();
    if (!draft) return [];
    const source = (rights: ExternalRights, fields: string[], granularity: WorkProvenance['granularity']): WorkProvenance => ({
      provider: draft.reference.provider,
      label: rights.attribution,
      granularity,
      fields: Object.fromEntries(fields.map(field => [field, { ...rights, modified: false }])),
    });
    const fieldNames = Object.keys(draft.fields);
    const editionFields: string[] = draft.editionRights ? fieldNames.filter(field => field === 'edition' || field === 'pageCount') : [];
    return [
      source(
        draft.factsRights,
        fieldNames.filter(field => field !== 'description' && !editionFields.includes(field)),
        'WORK',
      ),
      ...(draft.editionRights ? [source(draft.editionRights, editionFields, 'EDITION')] : []),
      ...(draft.descriptionRights && !this.independentDescription() ? [source(draft.descriptionRights, ['description'], 'WORK')] : []),
    ];
  });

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
  protected readonly coverPreview = signal<string | null>(null);
  protected readonly sharedCover = signal(false);
  protected readonly preview = computed(() => {
    const stored = this.storedCover();
    return {
      mediaType: this.mediaType(),
      id: stored?.id,
      hasCover: stored?.hasCover === true && this.coverChange().coverAction === 'KEEP',
      hasPersonalCover: false,
    };
  });
  protected readonly fields = computed(() => WORK_FIELDS[this.mediaType()]);
  protected readonly cancelPath = computed(() => {
    const id = this.mediaId();
    if (id) {
      return ['/catalog', id];
    }
    return [this.route.snapshot.queryParamMap.get('from') === 'library' ? '/library' : '/catalog'];
  });
  protected readonly status = viewChild<ElementRef<HTMLElement>>('status');
  protected readonly descriptionEditor = viewChild<ElementRef<HTMLTextAreaElement>>('descriptionEditor');
  protected readonly form = new FormGroup({
    title: new FormControl('', { nonNullable: true, validators: [titleValidator] }),
    releaseState: new FormControl<ReleaseState | null>(null, Validators.required),
    releaseDate: new FormControl('', { nonNullable: true, validators: [isoDateValidator] }),
    endDate: new FormControl('', { nonNullable: true, validators: [isoDateValidator] }),
    description: new FormControl('', { nonNullable: true }),
    genres: new FormControl<readonly MediaGenre[]>([], { nonNullable: true }),
  });
  protected specific = workFields(this.mediaType());

  private readonly storedCover = signal<{ id: number; hasCover: boolean } | null>(null);
  private readonly coverChange = signal<CoverChange>({ coverAction: 'KEEP' });
  private readonly route = inject(ActivatedRoute);
  private readonly catalog = inject(CatalogService);
  private readonly external = inject(ExternalMediaService);
  private readonly library = inject(LibraryService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly reload = new Subject<void>();
  private coverReader: FileReader | null = null;
  private formVersion = 0;
  private originalWork?: CatalogMedia;

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.coverReader?.abort());
    const draft = this.externalDraft();
    if (draft) {
      this.loadForm();
      this.mediaType.set(draft.mediaType);
      this.importPreview.set(draft);
      this.form.patchValue(commonFields(draft));
      this.specific = workFields(draft.mediaType, draft.fields);
      return;
    }
    const manual = this.manualDraft();
    if (manual) {
      this.loadForm();
      this.mediaType.set(manual.mediaType);
      this.specific = workFields(manual.mediaType);
      this.form.controls.title.setValue(manual.title);
      return;
    }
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
    const fileInput = event.target as HTMLInputElement;
    const file = fileInput.files?.item(0);
    fileInput.value = '';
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
      const type = coverMimeType(data);
      if (data && type) {
        this.coverChange.set({ coverAction: 'REPLACE', coverImage: data });
        this.coverPreview.set(`data:${type};base64,${data}`);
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
    this.coverChange.set({ coverAction: 'REMOVE' });
    this.coverPreview.set(null);
  }

  protected chooseCoverTarget(shared: boolean): void {
    this.sharedCover.set(shared);
  }

  protected replaceSourceDescription(): void {
    this.form.controls.description.setValue('');
    this.independentDescription.set(true);
    this.descriptionEditor()?.nativeElement.focus();
  }

  protected submit(): void {
    if (this.saving() || this.readingCover() || this.result() || this.revisionConflict() || this.refreshingPreview()) {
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
    const media = {
      ...Object.fromEntries(
        Object.entries(this.specific.getRawValue()).map(([name, value]) => [name, optionalValue(value, original[name])]),
      ),
      mediaType: this.mediaType(),
      title: common.title,
      releaseState: common.releaseState,
      releaseDate: common.releaseDate || null,
      endDate: common.endDate || null,
      genres: common.genres,
      description: optionalValue(common.description, original['description']),
    } satisfies CatalogMediaWrite;
    const id = this.mediaId();
    this.requestError.set('');
    this.saving.set(true);

    const coverChange = this.coverChange();
    const creationCover =
      coverChange.coverAction === 'REPLACE'
        ? this.sharedCover()
          ? { coverImage: coverChange.coverImage }
          : { personalCoverImage: coverChange.coverImage }
        : {};
    const importPreview = this.importPreview();
    const operation = id
      ? this.library
          .enqueueMutation(Number(id), () => this.catalog.replace(id, { ...media, ...coverChange }))
          .pipe(map(work => ({ id: work.id, message: 'Shared catalog details updated.' })))
      : importPreview
        ? this.external.confirm(importPreview, media, coverChange.coverImage, this.independentDescription() ? false : undefined).pipe(
            map(response => {
              if (!response.body) throw new Error('Empty library response');
              return {
                id: response.body.media.id,
                message:
                  response.status === 200
                    ? 'This work was already in your library. The shared catalog details were kept.'
                    : 'The work was added to your library.',
              };
            }),
          )
        : this.library.createOrReuse({ ...media, ...creationCover }).pipe(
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
            if (this.importPreview() && previewChanged(error)) {
              this.revisionConflict.set(true);
              this.requestError.set('The source data or its usage rights changed. Refresh the preview before confirming again.');
            } else {
              this.requestError.set(
                this.importPreview() ? externalMediaError(error) : catalogMutationError(error, 'The work could not be saved. Try again.'),
              );
            }
          }
        },
      });
  }

  protected refreshPreview(): void {
    const current = this.importPreview();
    if (!current || this.refreshingPreview()) return;
    this.refreshingPreview.set(true);
    this.external
      .preview(current.mediaType, current.reference, current.edition?.externalId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.refreshingPreview.set(false)),
      )
      .subscribe({
        next: fresh => {
          this.applyRefreshedPreview(current, fresh);
          this.importPreview.set(fresh);
          this.revisionConflict.set(false);
          this.requestError.set('');
        },
        error: (error: unknown) => this.requestError.set(externalMediaError(error)),
      });
  }

  private applyRefreshedPreview(previous: ExternalPreview, fresh: ExternalPreview): void {
    const oldCommon = commonFields(previous);
    const newCommon = commonFields(fresh);
    const refresh = <T>(control: FormControl<T>, before: T, after: T, removedRights = false): void => {
      if (removedRights || JSON.stringify(control.value) === JSON.stringify(before)) control.setValue(after);
    };
    const controls = this.form.controls;
    refresh(controls.title, oldCommon.title, newCommon.title);
    refresh(controls.releaseDate, oldCommon.releaseDate, newCommon.releaseDate);
    refresh(controls.endDate, oldCommon.endDate, newCommon.endDate);
    refresh(controls.releaseState, oldCommon.releaseState, newCommon.releaseState);
    refresh(controls.genres, oldCommon.genres, newCommon.genres);
    // Free edits may still derive from the source. Only an explicit replacement starts with independent text.
    const removedDescriptionRights = !!previous.descriptionRights && !fresh.descriptionRights;
    const removedDescription = removedDescriptionRights && !this.independentDescription();
    if (!this.independentDescription()) {
      refresh(controls.description, oldCommon.description, newCommon.description, removedDescription);
    }
    const previousSpecific = workFields(previous.mediaType, previous.fields);
    const newSpecific = workFields(fresh.mediaType, fresh.fields);
    for (const [field, control] of Object.entries(this.specific.controls)) {
      refresh(control, previousSpecific.controls[field].value, newSpecific.controls[field].value);
    }
    const changes = new Set([...Object.keys(previous.fields), ...Object.keys(fresh.fields)]);
    const fields = Array.from(changes).filter(field => JSON.stringify(previous.fields[field]) !== JSON.stringify(fresh.fields[field]));
    const rightsChanged =
      JSON.stringify([previous.factsRights, previous.descriptionRights, previous.editionRights]) !==
      JSON.stringify([fresh.factsRights, fresh.descriptionRights, fresh.editionRights]);
    this.revisionNotice.set(
      [
        fields.length ? 'The source updated some suggested fields.' : '',
        rightsChanged ? 'The source rights changed. Review Data sources.' : '',
        removedDescription ? 'The previous description was removed because its usage rights are no longer available.' : '',
        'Review the refreshed suggestions and confirm again. Your other edits and cover selection are retained.',
      ]
        .filter(Boolean)
        .join(' '),
    );
  }

  private loadForm(work?: CatalogMedia): void {
    this.originalWork = work;
    const type = work?.mediaType ?? 'anime';
    this.mediaType.set(type);
    this.specific = workFields(type, work ? { ...work } : undefined);
    this.storedCover.set(work ? { id: work.id, hasCover: work.hasCover } : null);
    this.coverChange.set({ coverAction: 'KEEP' });
    this.sharedCover.set(false);
    this.coverPreview.set(null);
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

function coverMimeType(base64: string | undefined): 'image/jpeg' | 'image/png' | null {
  const signature = atob(base64?.slice(0, 16) ?? '');
  if (signature.startsWith('\x89PNG\r\n\x1a\n')) {
    return 'image/png';
  }
  return signature.startsWith('\xff\xd8\xff') ? 'image/jpeg' : null;
}

function commonFields(preview: ExternalPreview): {
  title: string;
  releaseState: ReleaseState | null;
  releaseDate: string;
  endDate: string;
  description: string;
  genres: readonly MediaGenre[];
} {
  const values = preview.fields;
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  const isReleaseState = (value: unknown): value is ReleaseState => RELEASE_STATES.some(state => state === value);
  const isGenre = (value: unknown): value is MediaGenre => MEDIA_GENRES.some(genre => genre === value);
  return {
    title: text(values['title']),
    releaseState: isReleaseState(values['releaseState']) ? values['releaseState'] : null,
    releaseDate: text(values['releaseDate']),
    endDate: text(values['endDate']),
    description: preview.descriptionRights ? text(values['description']) : '',
    genres: Array.isArray(values['genres']) ? values['genres'].filter(isGenre) : [],
  };
}
