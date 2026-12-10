import { AbstractControl, FormControl, FormRecord, ValidationErrors, ValidatorFn } from '@angular/forms';

import { CatalogMedia } from './catalog.model';

interface WorkField {
  readonly name: string;
  readonly label: string;
  readonly type: 'text' | 'integer' | 'decimal' | 'select';
  readonly options?: readonly string[];
}

type WorkFieldValue = string | number | null;

type MediaType = CatalogMedia['mediaType'];

export const WORK_FIELDS: Record<MediaType, readonly WorkField[]> = {
  anime: [
    { name: 'studio', label: 'Studio', type: 'text' },
    { name: 'episodesCount', label: 'Episodes', type: 'integer' },
    {
      name: 'adaptedFrom',
      label: 'Adapted from',
      type: 'select',
      options: ['MANGA', 'LIGHT_NOVEL', 'VISUAL_NOVEL', 'VIDEO_GAME', 'WEBTOON', 'ANIME_ORIGINAL', 'DRAMA'],
    },
  ],
  manga: [
    { name: 'mangaka', label: 'Mangaka', type: 'text' },
    { name: 'illustrator', label: 'Illustrator', type: 'text' },
    { name: 'chaptersCount', label: 'Chapters', type: 'integer' },
    { name: 'volumeCount', label: 'Volumes', type: 'integer' },
    { name: 'demographic', label: 'Demographic', type: 'select', options: ['SHONEN', 'SEINEN', 'SHOJO', 'JOSEI'] },
  ],
  book: [
    { name: 'author', label: 'Author', type: 'text' },
    { name: 'edition', label: 'Edition', type: 'text' },
    { name: 'pageCount', label: 'Pages', type: 'integer' },
  ],
  comics: [
    { name: 'scenarist', label: 'Writer', type: 'text' },
    { name: 'illustrator', label: 'Illustrator', type: 'text' },
    { name: 'volumeCount', label: 'Volumes', type: 'integer' },
    { name: 'colorist', label: 'Colorist', type: 'text' },
    { name: 'publisher', label: 'Publisher', type: 'text' },
  ],
  film: [
    { name: 'director', label: 'Director', type: 'text' },
    { name: 'duration', label: 'Duration (minutes)', type: 'integer' },
    { name: 'boxOffice', label: 'Box office', type: 'decimal' },
    { name: 'budget', label: 'Budget', type: 'decimal' },
    { name: 'saga', label: 'Saga', type: 'text' },
  ],
  series: [
    { name: 'seasonsCount', label: 'Seasons', type: 'integer' },
    { name: 'episodesCount', label: 'Episodes', type: 'integer' },
    { name: 'showrunner', label: 'Showrunner', type: 'text' },
    { name: 'network', label: 'Network', type: 'text' },
    {
      name: 'episodeFormat',
      label: 'Episode format',
      type: 'select',
      options: ['VARIABLE_LENGTH', 'FIVE_MIN', 'TEN_MIN', 'TWENTY_MIN', 'THIRTY_MIN', 'FORTY_MIN', 'FIFTY_MIN'],
    },
  ],
};

export const titleValidator: ValidatorFn = (control): ValidationErrors | null => {
  const title = control.value as string;
  if (!title.replace(/\p{White_Space}/gu, '')) {
    return { required: true };
  }
  return codePointLength(control);
};

export function isoDateValidator(control: AbstractControl<string>): ValidationErrors | null {
  const date = control.value;
  if (date === '') {
    return null;
  }

  const parsedDate = new Date(date);
  const valid =
    /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date;
  return valid ? null : { isoDate: true };
}

export function workFields(type: MediaType, work?: Readonly<Record<string, unknown>>): FormRecord<FormControl<WorkFieldValue>> {
  const values: Readonly<Record<string, unknown>> = { ...work };
  return new FormRecord(
    Object.fromEntries(
      WORK_FIELDS[type].map(field => {
        const value = values[field.name];
        return [
          field.name,
          new FormControl<WorkFieldValue>(typeof value === 'string' || typeof value === 'number' ? value : null, fieldValidator(field)),
        ];
      }),
    ),
  );
}

function codePointLength(control: AbstractControl<string | null>): ValidationErrors | null {
  return control.value && Array.from(control.value).length > 255 ? { codePointLength: true } : null;
}

function fieldValidator(field: WorkField): ValidatorFn {
  return control => {
    const value = control.value as WorkFieldValue;
    if (value == null || value === '') {
      return null;
    }
    switch (field.type) {
      case 'integer':
        return typeof value === 'number' && Number.isInteger(value) && value >= -2147483648 && value <= 2147483647
          ? null
          : { integer: true };
      case 'decimal':
        return typeof value === 'number' && Number.isFinite(value) && Math.abs(Math.round(value * 100) / 100) < 10_000_000_000_000
          ? null
          : { decimal: true };
      case 'select':
        return typeof value === 'string' && field.options?.includes(value) ? null : { option: true };
      case 'text':
        return codePointLength(control);
    }
  };
}
