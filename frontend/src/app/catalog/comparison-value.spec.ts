import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { I18n } from '../i18n/i18n';
import type {
  CsvReviewRow,
  EnrichmentField,
  ExternalFieldCode,
  Media,
  MediaDetails,
} from '../native/generated/contracts';
import { CatalogImport } from './catalog-import';
import { WorkEnrichment } from './work-enrichment';

function consumers() {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap({}), url: [] } },
      },
    ],
  });
  const csv = TestBed.runInInjectionContext(() => new CatalogImport());
  const enrichment = TestBed.runInInjectionContext(() => new WorkEnrichment());
  const row: CsvReviewRow = {
    line: 2,
    input: null,
    error: null,
    source_issue: null,
    reference_owner: null,
    sources: [],
    batch_title_keys: [],
    candidates: [],
    sagas: [],
  };
  function context(details: MediaDetails) {
    const work: Media = {
      id: 'work',
      created_at: '2026-01-01',
      input: {
        title: 'Title',
        original_title: null,
        description: null,
        release_date: null,
        end_date: null,
        release_state: null,
        genres: [],
        details,
      },
      in_my_library: false,
      referenced_by_library: false,
      average_rating_hundredths: null,
      my_tracking: null,
      shared_cover: null,
      personal_cover: null,
    };
    row.input = work.input;
    enrichment['work'].set(work);
  }
  function both(field: ExternalFieldCode, value: EnrichmentField['current'], expected: string) {
    expect(csv['value'](row, field, value)).toBe(expected);
    expect(enrichment['value'](field, value)).toBe(expected);
  }
  return { csv, enrichment, row, context, both, i18n: TestBed.inject(I18n) };
}

describe('CSV and enrichment comparison display', () => {
  const originalLanguage = document.documentElement.lang;
  const previous = localStorage.getItem('vault.language');
  afterEach(() => {
    document.documentElement.lang = originalLanguage;
    if (previous === null) localStorage.removeItem('vault.language');
    else localStorage.setItem('vault.language', previous);
  });
  it('reads the active language on every call without normalizing lists or raw text', () => {
    const { both, i18n, csv, row } = consumers();
    const cases: [ExternalFieldCode, EnrichmentField['current'], string, string][] = [
      ['title', null, '—', '—'],
      ['episodes_count', 0, '0', '0'],
      ['page_count', 12345, '12,345', '12\u202f345'],
      ['release_date', { precision: 'year', year: 2024 }, '2024', '2024'],
      ['release_date', { precision: 'month', year: 2024, month: 7 }, 'July 2024', 'juillet 2024'],
      [
        'end_date',
        { precision: 'day', year: 2024, month: 7, day: 9 },
        'Jul 9, 2024',
        '9 juil. 2024',
      ],
      ['genres', [], '', ''],
      ['genres', ['DRAMA'], 'Drama', 'Drame'],
      ['genres', ['DRAMA', '未知', 'DRAMA'], 'Drama, 未知, and Drama', 'Drame, 未知 et Drame'],
      ['author', ['Zoë', 'DRAMA', 'Zoë'], 'Zoë, DRAMA, and Zoë', 'Zoë, DRAMA et Zoë'],
      ['format', 'SERIES', 'Series', 'Série'],
      ['format', 'TV_SERIES', 'TV series', 'Série TV'],
      ['demographic', 'SHONEN', 'Shōnen', 'Shōnen'],
      ['source_material', 'NOVEL_OR_SHORT_STORY', 'Novel / short story', 'Roman ou nouvelle'],
      ['release_state', 'COMPLETE', 'COMPLETE', 'COMPLETE'],
      ['title', '  É\u00a0…  ', '  É\u00a0…  ', '  É\u00a0…  '],
    ];
    for (const lang of ['en', 'fr', 'en'] as const) {
      i18n.setLanguage(lang);
      for (const [field, value, en, fr] of cases) both(field, value, lang === 'fr' ? fr : en);
      for (const field of ['format', 'demographic', 'source_material', 'release_state'] as const)
        both(field, '? X', '? X');
      expect(csv['value'](row, 'future', 'DRAMA')).toBe('DRAMA');
    }
  });
  it('keeps structured CSV durations distinct from numeric enrichment minutes', () => {
    const { csv, enrichment, row, i18n } = consumers();
    for (const lang of ['fr', 'en'] as const) {
      i18n.setLanguage(lang);
      expect(csv['value'](row, 'episode_duration', { kind: 'variable' })).toBe(
        lang === 'fr' ? 'Durée variable' : 'Variable duration',
      );
      for (const n of [0, 12345]) {
        const formatted = n === 0 ? '0' : lang === 'fr' ? '12\u202f345' : '12,345';
        expect(csv['value'](row, 'episode_duration', { kind: 'minutes', minutes: n })).toBe(
          formatted + ' min',
        );
        expect(csv['value'](row, 'duration', n)).toBe(formatted);
        expect(enrichment['value']('duration', n)).toBe(formatted + ' min');
      }
    }
  });
  it('uses the row and current work independently for publication grammar', () => {
    const { context, both, i18n, csv, row, enrichment } = consumers();
    const types: [MediaDetails, string, string][] = [
      [{ media_type: 'BOOK', authors: [], edition: null, page_count: null }, 'Published', 'Publié'],
      [{ media_type: 'FILM', directors: [], duration: null }, 'Released', 'Sorti'],
      [
        {
          media_type: 'SERIES',
          creators: [],
          episode_duration: null,
          seasons_count: null,
          episodes_count: null,
        },
        'Ended',
        'Terminée',
      ],
      [
        {
          media_type: 'ANIME',
          studios: [],
          episode_duration: null,
          seasons_count: null,
          episodes_count: null,
          source_material: null,
        },
        'Ended',
        'Terminé',
      ],
      [
        {
          media_type: 'MANGA',
          format: 'ONE_SHOT',
          authors: [],
          illustrators: [],
          volume_count: null,
          chapters_count: null,
          demographic: null,
        },
        'Completed',
        'Terminé',
      ],
      [
        {
          media_type: 'COMICS',
          format: 'STANDALONE_ALBUM',
          writers: [],
          illustrators: [],
          volume_count: null,
          publisher: null,
          colorists: [],
        },
        'Completed',
        'Terminé',
      ],
    ];
    for (const [details, en, fr] of types) {
      context(details);
      i18n.setLanguage('en');
      both('release_state', 'COMPLETE', en);
      i18n.setLanguage('fr');
      both('release_state', 'COMPLETE', fr);
      both('release_state', 'FUTURE', 'FUTURE');
      both('format', 'SERIES', 'Série');
      if (details.media_type === 'SERIES') both('release_state', 'CANCELED', 'Annulée');
      if (['SERIES', 'ANIME'].includes(details.media_type))
        both('release_state', 'ONGOING', 'En cours de diffusion');
      if (['MANGA', 'COMICS', 'BOOK'].includes(details.media_type))
        both('release_state', 'UPCOMING', 'À paraître');
      row.input = null;
      expect(csv['value'](row, 'release_state', 'COMPLETE')).toBe('COMPLETE');
      expect(enrichment['value']('release_state', 'COMPLETE')).toBe(fr);
    }
  });
  it('leaves unavailable and identical values disabled and list decisions with the parent', () => {
    const { enrichment } = consumers();
    const field: EnrichmentField = {
      field: 'genres',
      current: ['DRAMA'],
      proposed: ['ACTION'],
      complement: ['DRAMA', 'ACTION'],
      difference: 'complementary',
    };
    for (const difference of ['identical', 'unavailable'] as const)
      expect(enrichment['selectable']({ ...field, difference })).toBe(false);
    enrichment['toggleField'](field, true);
    expect(enrichment['selection']()).toEqual({ genres: 'complement' });
    enrichment['listMode']('genres', 'replace');
    expect(enrichment['selection']()).toEqual({ genres: 'replace' });
    enrichment['toggleField'](field, false);
    expect(enrichment['selection']()).toEqual({});
  });
});
