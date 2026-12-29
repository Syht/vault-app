import { TestBed } from '@angular/core/testing';
import type { CsvImportPreview, CsvReviewRow } from '../native/generated/contracts';
import { CatalogClient } from './catalog-client';
import { CatalogImport } from './catalog-import';

function fixture() {
  const row: CsvReviewRow = {
    line: 2,
    input: {
      title: 'North',
      original_title: null,
      description: null,
      release_date: null,
      end_date: null,
      release_state: null,
      genres: [],
      details: { media_type: 'FILM', directors: [], duration: null },
    },
    error: null,
    source_issue: null,
    reference_owner: null,
    sources: [],
    batch_title_keys: [],
    candidates: [],
    sagas: [],
  };
  const existing: CsvReviewRow = {
    ...row,
    line: 28,
    candidates: [
      {
        id: 'owner',
        title: 'North',
        release_date: null,
        identity_matches: [],
        fields: [
          {
            field: 'genres',
            current: ['DRAMA'],
            proposed: ['SCI-FI'],
            complement: ['DRAMA', 'SCI-FI'],
            difference: 'complementary',
          },
        ],
      },
    ],
    sources: [
      {
        reference: { provider: 'tmdb', namespace: 'tmdb_movie', external_id: '42' },
        canonical_url: 'https://www.themoviedb.org/movie/42',
        verified_at: null,
        attributions: [],
      },
    ],
    sagas: [
      { name: 'Keep', candidates: [{ id: 's', name: 'Keep', work_count: 1 }] },
      { name: 'Skip', candidates: [] },
    ],
  };
  const preview: CsvImportPreview = {
    token: 'original',
    source_name: 'review.csv',
    rows: [...Array.from({ length: 26 }, (_, i) => ({ ...row, line: i + 2 })), existing],
  };
  const client = {
    prepareCsv: vi.fn<CatalogClient['prepareCsv']>().mockResolvedValueOnce(preview),
    applyCsv: vi.fn<CatalogClient['applyCsv']>(),
  };
  TestBed.configureTestingModule({ providers: [{ provide: CatalogClient, useValue: client }] });
  const screen = TestBed.runInInjectionContext(() => new CatalogImport());
  return { screen, client, preview, existing };
}

describe('CSV confirmation', () => {
  it('localizes CSV field errors and hides unknown field codes', () => {
    const { screen } = fixture();
    expect(screen['rowError']('release_date')).not.toContain('release_date');
    expect(screen['rowError']('media_type')).toContain('Media type');
    expect(screen['rowError']('sagas')).toContain('Sagas');
    expect(screen['rowError']('authors')).toContain('Author');
    expect(screen['rowError']('unknown_field')).toBe('Check the values in this row.');
    expect(screen['i18n'].t('catalog.csvImported', { count: 1 })).toBe('Imported 1 row.');
    expect(screen['i18n'].t('catalog.csvImported', { count: 2 })).toBe('Imported 2 rows.');
  });
  it('keeps every decision and navigation state across repeated refusals and suppresses concurrent submits', async () => {
    const { screen, client, preview, existing } = fixture();
    await screen['chooseFile']();
    screen['selectAction'](preview.rows[0], 'ignore');
    screen['selectAction'](existing, 'owner');
    screen['setField'](existing, existing.candidates[0].fields[0], true);
    screen['selectSources'](existing, 'omit');
    screen['selectSaga'](existing, 1, 'ignore');
    screen['setAcknowledge'](existing, true);
    screen['selectFilter']('ready');
    screen['page'].set(1);
    screen['confirming'].set(true);
    const choices = structuredClone(screen['choices']());
    let refuse!: (error: unknown) => void;
    const pending = new Promise<number>((_, reject) => (refuse = reject));
    client.applyCsv
      .mockReturnValueOnce(pending)
      .mockRejectedValueOnce({ code: 'csv_preview_busy' })
      .mockResolvedValueOnce(26);
    const first = screen['apply']();
    await screen['apply']();
    expect(screen.canLeave()).toBe(false);
    expect(client.applyCsv).toHaveBeenCalledTimes(1);
    refuse({ code: 'csv_preview_busy' });
    await first;
    expect(client.applyCsv).toHaveBeenCalledTimes(1);
    await screen['apply']();
    expect(screen['error']()).toBe('catalog.csvPreviewBusy');
    expect(screen['preview']()).toBe(preview);
    expect(screen['choices']()).toEqual(choices);
    expect(screen['confirming']()).toBe(true);
    expect(screen['filter']()).toBe('ready');
    expect(screen['page']()).toBe(1);
    await screen['apply']();
    const calls = client.applyCsv.mock.calls;
    expect(calls).toEqual([calls[0], calls[0], calls[0]]);
    expect(calls[0][0]).toBe('original');
    expect(calls[0][1].some((d) => d.line === 2)).toBe(false);
    expect(calls[0][1].at(-1)).toEqual({
      line: 28,
      action: {
        kind: 'enrich',
        target: 'owner',
        fields: [{ field: 'genres', mode: 'complement' }],
      },
      keep_sources: false,
      confirm_identity: true,
      sagas: [{ index: 0, target: 's' }],
      omitted_sagas: [1],
    });
    expect(screen['saved']()).toEqual({ count: 26, create: 25, enrich: 1, excluded: 1 });
    await screen['apply']();
    expect(client.applyCsv).toHaveBeenCalledTimes(3);
  });

  it.each([
    ['review_expired', 'catalog.csvStale'],
    ['busy', 'catalog.csvWriteError'],
    ['internal', 'catalog.csvUnconfirmed'],
    ['transport', 'catalog.csvUnconfirmed'],
    ['invalid-count', 'catalog.csvUnconfirmed'],
  ])('requires a new native review after %s', async (code, message) => {
    const { screen, client, preview, existing } = fixture();
    await screen['chooseFile']();
    screen['excludeUnresolved']();
    screen['confirming'].set(true);
    client.applyCsv.mockRejectedValueOnce({ code: 'csv_preview_busy' });
    await screen['apply']();
    if (code === 'invalid-count') client.applyCsv.mockResolvedValueOnce(0);
    else
      client.applyCsv.mockRejectedValueOnce(
        code === 'transport' ? new Error('lost reply') : { code },
      );
    await screen['apply']();
    expect(screen['error']()).toBe(message);
    expect(screen['saved']()).toBeNull();
    expect(screen['preview']()).toBeNull();
    expect(screen['choices']().size).toBe(0);
    client.prepareCsv
      .mockRejectedValueOnce({ code: 'busy' })
      .mockResolvedValueOnce({ ...preview, token: 'fresh', rows: [existing] });
    await screen['chooseFile']();
    expect(screen['error']()).toBe('catalog.vaultIsBusyPleaseTryAgain');
    await screen['apply']();
    await screen['chooseFile']();
    expect(screen['confirming']()).toBe(false);
    expect(screen['unresolved']()).toEqual([existing]);
    await screen['apply']();
    expect(client.applyCsv).toHaveBeenCalledTimes(2);
    screen['selectAction'](existing, 'owner');
    screen['confirming'].set(true);
    client.applyCsv.mockResolvedValueOnce(1);
    await screen['apply']();
    expect(client.applyCsv).toHaveBeenLastCalledWith('fresh', expect.any(Array));
  });
});
