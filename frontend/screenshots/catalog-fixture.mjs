export function initializeFixture({
  deletionProfileName,
  tracking = false,
  covers = [],
  dashboard = null,
  discovery = false,
  sagaReview = false,
  collectionPolish = false,
  enrichment = false,
  enrichmentExistingCover = false,
} = {}) {
  const day = (value) => {
    if (!value) return null;
    const [year, month, day] = value.split('-').map(Number);
    return { precision: 'day', year, month, day };
  };
  const profileNames = deletionProfileName
    ? ['Profil de test', deletionProfileName]
    : ['Camille Martin', 'Alex Morgan'];
  const profiles = profileNames.map((name, index) => ({
    name,
    id: '00000000-0000-4000-8000-00000000000' + (index + 1),
    created_at: '2026-12-01T10:00:00Z',
  }));
  const state = {
    profiles,
    active: new URLSearchParams(location.search).has('inactive')
      ? null
      : { profile_id: profiles[0].id, generation: '1' },
  };
  const genres = [
    'ACTION',
    'ADVENTURE',
    'COMEDY',
    'DRAMA',
    'FANTASY',
    'HORROR',
    'MYSTERY',
    'ROMANCE',
    'SCI-FI',
    'THRILLER',
    'WESTERN',
    'CRIME',
    'HISTORICAL',
    'MUSICAL',
    'BIOGRAPHY',
    'DOCUMENTARY',
    'ANIMATION',
    'FAMILY',
    'WAR',
    'SPORT',
    'SUPERNATURAL',
    'PSYCHOLOGICAL',
    'SLICE OF LIFE',
    'MARTIAL ARTS',
    'MECHA',
    'SUPERHERO',
    'NOIR',
    'CYBERPUNK',
    'POST-APOCALYPTIC',
    'STEAMPUNK',
  ];
  const entries = [
    [
      'A Map of Distant Shores',
      'COMPLETE',
      '2024-05-10',
      ['ADVENTURE', 'MYSTERY'],
      {
        media_type: 'BOOK',
        authors: ['Maya Lowell'],
        edition: 'Paperback',
        page_count: 346,
      },
    ],
    [
      'Archive of Tides',
      'COMPLETE',
      '2024-04-04',
      ['DRAMA', 'SCI-FI'],
      {
        media_type: 'FILM',
        directors: ['Avery Quinn'],
        duration: 117,
      },
    ],
    [
      'City of Lanterns',
      'ONGOING',
      '2025-11-22',
      ['DRAMA', 'MYSTERY'],
      {
        media_type: 'SERIES',
        seasons_count: 2,
        episodes_count: 14,
        creators: ['Nina Hale'],
        episode_duration: { kind: 'minutes', minutes: 40 },
      },
    ],
    [
      'Glass Garden',
      'COMPLETE',
      '2023-08-03',
      ['ANIMATION', 'FANTASY'],
      {
        media_type: 'ANIME',
        studios: ['Northlight Studio'],
        seasons_count: 1,
        episodes_count: 12,
        episode_duration: null,
        source_material: 'ORIGINAL',
      },
    ],
    [
      'Paper Horizon',
      'HIATUS',
      '2022-10-12',
      ['ADVENTURE', 'FANTASY'],
      {
        media_type: 'MANGA',
        format: 'SERIES',
        authors: ['Kei Morita'],
        illustrators: [],
        chapters_count: 48,
        volume_count: 6,
        demographic: 'SEINEN',
      },
    ],
    [
      'The Night Courier',
      'UPCOMING',
      null,
      ['ACTION', 'NOIR'],
      {
        media_type: 'COMICS',
        format: 'STANDALONE_ALBUM',
        writers: ['Owen Reed'],
        volume_count: null,
        illustrators: ['Ellis Ward'],
        colorists: ['Adrian Lane'],
        publisher: 'Red Fern',
      },
    ],
  ];
  const works = entries.map(([title, release_state, release_date, genres, details], index) => ({
    id: '00000000-0000-4000-8000-00000000010' + (index + 1),
    created_at: '2026-12-01T10:00:00Z',
    input: {
      title,
      release_state,
      original_title: null,
      release_date: day(release_date),
      genres,
      details,
      end_date: null,
      description:
        index === 1
          ? 'A marine archivist returns to a coastal town after an unusual signal appears in a decade of tide records.'
          : null,
    },
  }));
  const sagas = new Map();
  if (sagaReview) {
    const titles = [
      'La Carte des rivages lointains',
      'Les Archives des marées',
      'La Cité des lanternes',
      'Le Jardin de verre',
      'L’Horizon de papier',
      'Le Courrier de nuit',
    ];
    works.slice(0, titles.length).forEach(({ input }, index) => {
      input.title = titles[index];
    });
    for (const [index, name, members] of [
      [1, 'Les Chroniques des marées', [0, 1, 2, 5]],
      [2, 'Les Cartographes de l’inconnu', [0, 4]],
      [3, 'Les Mondes de verre', [3]],
      [4, 'Veilleurs du large', []],
    ]) {
      const id = '00000000-0000-4000-8000-00000000020' + index;
      sagas.set(id, { id, name, workIds: members.map((member) => works[member].id) });
    }
  }
  const sagaSummary = ({ id, name, workIds }) => ({ id, name, work_count: workIds.length });
  if (new URLSearchParams(location.search).has('many')) {
    for (let index = 0; index < 70; index++) {
      const work = structuredClone(works[index % works.length]);
      work.id = `00000000-0000-4000-8000-${String(index + 1000).padStart(12, '0')}`;
      work.input.title = `${work.input.title} ${index + 1}`;
      works.push(work);
    }
  }
  const membership = new Map();
  let nextMembership = 1;
  const addMembership = (id, values = {}) => {
    membership.set(id, {
      entry_id: `00000000-0000-4000-8000-${String(nextMembership++).padStart(12, '0')}`,
      status: 'TO_CONSUME',
      progress: null,
      rating_half_points: null,
      personal_comment: null,
      ...values,
    });
  };
  if (!new URLSearchParams(location.search).has('empty')) addMembership(works[0].id);
  const collections = new Map();
  let nextCollection = 300;
  const collectionId = () =>
    '00000000-0000-4000-8000-' + String(nextCollection++).padStart(12, '0');
  if (new URLSearchParams(location.search).has('collectionsFixture')) {
    for (const [name, workIndexes] of [
      ['À regarder avec des amis', [0, 1]],
      ['Mes films préférés', [1]],
      ['Univers médiévaux', [2, 3]],
    ]) {
      const id = collectionId();
      collections.set(id, {
        id,
        name,
        entries: new Set(workIndexes.map((index) => works[index].id)),
      });
    }
  }
  const otherRatings = new Map();
  if (tracking) {
    addMembership(works[0].id, {
      status: 'IN_PROGRESS',
      rating_half_points: 17,
    });
    addMembership(works[1].id);
    addMembership(works[2].id, {
      status: 'IN_PROGRESS',
      progress: { kind: 'episode', season: 2, episode: 4 },
    });
    addMembership(works[3].id, { status: 'FINISHED', rating_half_points: 16 });
    addMembership(works[4].id, { status: 'DROPPED', progress: { kind: 'chapter', chapter: 8 } });
    otherRatings.set(works[0].id, 16);
    otherRatings.set(works[1].id, 18);
  }
  if (collectionPolish) {
    addMembership(works[1].id, {
      status: 'FINISHED',
      rating_half_points: 16,
      personal_comment: 'Une excellente découverte, à revoir avec des amis.',
    });
  }
  if (dashboard === 'empty') membership.clear();
  if (dashboard === 'inactive') {
    for (const entry of membership.values()) {
      if (entry.status === 'IN_PROGRESS') entry.status = 'FINISHED';
    }
  }
  if (dashboard === 'populated') {
    addMembership(works[4].id, {
      status: 'IN_PROGRESS',
      progress: { kind: 'chapter', chapter: 42 },
    });
    addMembership(works[5].id, { status: 'DROPPED' });
    for (let index = 0; index < 12; index++) {
      const work = structuredClone(works[index % 3]);
      work.id = '00000000-0000-4000-8000-' + String(index + 900).padStart(12, '0');
      work.input.title = 'Voyage ' + String(index + 1).padStart(2, '0');
      works.push(work);
      const cover = covers.find(
        (item) => item.id === works[index % 3].id && item.scope === 'shared',
      );
      if (cover) covers.push({ ...cover, id: work.id });
      addMembership(work.id, { status: 'IN_PROGRESS' });
    }
  }
  globalThis.dashboardRequests = [];
  const withLibrary = (work) => ({
    ...work,
    shared_cover:
      covers.find((cover) => cover.id === work.id && cover.scope === 'shared')?.ref ?? null,
    personal_cover: membership.has(work.id)
      ? (covers.find((cover) => cover.id === work.id && cover.scope === 'personal')?.ref ?? null)
      : null,
    in_my_library: membership.has(work.id),
    referenced_by_library: membership.has(work.id) || work.id === works[1].id,
    my_tracking: membership.get(work.id) ?? null,
    average_rating_hundredths: averageRating(work.id),
  });
  const averageRating = (id) => {
    const votes = [membership.get(id)?.rating_half_points, otherRatings.get(id)].filter(
      (vote) => vote != null,
    );
    return votes.length
      ? Math.round((50 * votes.reduce((sum, vote) => sum + vote, 0)) / votes.length)
      : null;
  };
  const checkProfile = (expected) => {
    if (
      !state.active ||
      expected?.profile_id !== state.active.profile_id ||
      expected?.generation !== state.active.generation
    )
      throw { code: 'stale_context' };
  };
  const sourceRecords = new Map();
  const assertEnrichment = (condition) => {
    if (!condition) throw new Error('Unexpected enrichment request');
  };
  const enrichmentTitle = 'Les Archives des marées';
  const archive = works[1];
  if (enrichment) {
    archive.input.title = enrichmentTitle;
    archive.input.description =
      'Une archiviste découvre un signal inhabituel dans les relevés de marée.';
    archive.input.genres = ['ADVENTURE'];
    archive.input.release_date = { precision: 'year', year: 2024 };
    archive.input.details.directors = [];
    archive.input.details.duration = 115;
  }
  const existingEnrichmentCover = enrichmentExistingCover ? { ...covers[1], id: archive.id } : null;
  if (existingEnrichmentCover) covers.push(existingEnrichmentCover);
  const enrichmentReference = {
    provider: 'tmdb',
    namespace: 'tmdb_movie',
    external_id: '39480',
  };
  const enrichmentSource = {
    reference: enrichmentReference,
    canonical_url: 'https://www.themoviedb.org/movie/39480',
    verified_at: '2026-12-20T12:00:00Z',
    attributions: [],
  };
  const knownEnrichment = enrichment && new URLSearchParams(location.search).has('known');
  if (knownEnrichment) sourceRecords.set(archive.id, [enrichmentSource]);
  const dune = structuredClone(works[0]);
  dune.id = '00000000-0000-4000-8000-000000000910';
  dune.input.title = 'Dune';
  dune.input.release_date = day('1965-08-01');
  dune.input.details.authors = ['Frank Herbert'];
  if (discovery) {
    works.push(dune);
    const shared = covers.find((cover) => cover.id === works[0].id && cover.scope === 'shared');
    if (shared) covers.push({ ...shared, id: dune.id });
  }
  const books = [
    ['OL89357W', 'Dune', 1965, null],
    ['OL2036654W', 'Dune Messiah', 1969, 'OL27071040M'],
  ].map(([external_id, title, first_publish_year, edition]) => ({
    reference: { external_id, provider: 'open_library', namespace: 'work' },
    title,
    first_publish_year,
    authors: ['Frank Herbert'],
    suggested_edition: edition
      ? { external_id: edition, title: 'Ace paperback', language: 'eng' }
      : null,
  }));
  const series = [
    { external_id: '169', title: 'Breaking Bad', first_publish_year: 2008 },
    { external_id: '83', title: 'The Simpsons', first_publish_year: 1989 },
  ].map(({ external_id, ...facts }) => ({
    ...facts,
    reference: { external_id, provider: 'tvmaze', namespace: 'show' },
    authors: [],
    suggested_edition: null,
  }));
  const wikidataEntries = {
    FILM: [
      [
        'Q475693',
        'Oldboy',
        '2003-11-21',
        { directors: ['Park Chan-wook'], duration: 120, suggested_saga: null },
      ],
      [
        'Q1529637',
        'Oldboy',
        '2013-11-27',
        { directors: ['Spike Lee'], duration: 104, suggested_saga: null },
      ],
    ],
    ANIME: [
      [
        'Q115792176',
        'Frieren',
        '2023-09-29',
        { studios: ['Madhouse'], episodes_count: null, source_material: 'MANGA' },
      ],
    ],
    MANGA: [
      [
        'Q18558978',
        'Berserk',
        '1989-08-25',
        {
          authors: ['Kentaro Miura'],
          illustrators: [],
          format: null,
          chapters_count: null,
          volume_count: null,
          demographic: 'SEINEN',
        },
      ],
    ],
    COMICS: [
      [
        'Q2261631',
        'La Foire aux immortels',
        '1980',
        {
          writers: ['Enki Bilal'],
          illustrators: ['Enki Bilal'],
          colorists: [],
          format: 'STANDALONE_ALBUM',
          publisher: null,
          volume_count: null,
        },
      ],
    ],
  };
  const candidates = {
    BOOK: books,
    SERIES: series,
    ...Object.fromEntries(
      Object.entries(wikidataEntries).map(([type, entries]) => [
        type,
        entries.map(([external_id, title, releaseDate, details]) => ({
          reference: { external_id, provider: 'wikidata', namespace: 'item' },
          title,
          first_publish_year: Number(releaseDate.slice(0, 4)),
          authors: Object.values(details)[0],
          suggested_edition: null,
        })),
      ]),
    ),
  };
  const source = (reference, fields) => {
    const tvmaze = reference.provider === 'tvmaze';
    const wikidata = reference.provider === 'wikidata';
    const path = reference.namespace === 'work' ? 'works' : 'books';
    const canonical_url = tvmaze
      ? `https://www.tvmaze.com/shows/${reference.external_id}`
      : wikidata
        ? `https://www.wikidata.org/wiki/${reference.external_id}`
        : `https://openlibrary.org/${path}/${reference.external_id}`;
    return {
      reference,
      canonical_url,
      verified_at: '2026-12-14T08:30:00Z',
      attributions: fields.map((field) => ({
        field,
        source_url: canonical_url,
        rights_policy: tvmaze
          ? 'CC-BY-SA-4.0'
          : wikidata
            ? 'CC0-1.0'
            : 'LicenseRef-OpenLibrary-Factual-Metadata',
        credit: tvmaze ? 'TVmaze' : wikidata ? 'Wikidata' : 'Open Library',
        modified: false,
      })),
    };
  };
  const contributorAttribution = {
    author: 'authors',
    director: 'directors',
    studio: 'studios',
    mangaka: 'authors',
    illustrator: 'illustrators',
    scenarist: 'writers',
    colorist: 'colorists',
  };
  const preview = ({ media_type, reference, edition_id, destination }) => {
    if (destination.kind === 'library') checkProfile(destination.expected);
    const candidate = (candidates[media_type] ?? []).find(
      ({ reference: ref }) =>
        ref.provider === reference.provider && ref.external_id === reference.external_id,
    );
    if (!candidate) throw { code: 'external_not_found' };
    if (reference.provider === 'wikidata') {
      if (edition_id) throw { code: 'external_invalid_edition' };
      const [, title, release_date, details] = wikidataEntries[media_type].find(
        ([id]) => id === reference.external_id,
      );
      const fields = Object.entries(details)
        .filter(([, value]) => (Array.isArray(value) ? value.length > 0 : value !== null))
        .map(
          ([key]) =>
            Object.keys(contributorAttribution).find(
              (field) => field !== 'author' && contributorAttribution[field] === key,
            ) ?? key,
        );
      return {
        reference,
        edition_id: null,
        revision: 'simulated-wikidata-revision',
        preview_token: 'simulated-wikidata-token',
        offered: {
          title,
          original_title: null,
          release_date:
            release_date.length === 4
              ? { precision: 'year', year: Number(release_date) }
              : day(release_date),
          end_date: null,
          release_state: null,
          genres: [],
          details: { media_type, ...details },
        },
        first_publish_year: candidate.first_publish_year,
        sources: [source(reference, ['title', 'release_date', ...fields])],
        resolution: { target: null, candidates: [], new_references: [reference] },
      };
    }
    if (media_type === 'SERIES') {
      if (edition_id) throw { code: 'external_invalid_edition' };
      const completed = reference.external_id === '169';
      const sources = [
        source(reference, [
          'title',
          'release_date',
          ...(completed ? ['end_date'] : []),
          'release_state',
          'genres',
          ...(completed ? ['seasons_count', 'episodes_count'] : []),
        ]),
      ];
      return {
        reference,
        edition_id: null,
        revision: 'simulated-tvmaze-revision',
        preview_token: 'simulated-tvmaze-token',
        offered: {
          title: candidate.title,
          original_title: null,
          release_date: day(completed ? '2008-01-20' : '1989-12-17'),
          end_date: completed ? day('2013-09-29') : null,
          release_state: completed ? 'COMPLETE' : 'ONGOING',
          genres: completed ? ['DRAMA', 'THRILLER'] : ['COMEDY'],
          details: {
            media_type,
            seasons_count: completed ? 5 : null,
            episodes_count: completed ? 62 : null,
          },
        },
        first_publish_year: candidate.first_publish_year,
        sources,
        resolution: { target: null, candidates: [], new_references: [reference] },
      };
    }
    const sources = [source(candidate.reference, ['title', 'author', 'release_date'])];
    if (edition_id) {
      if (edition_id !== candidate.suggested_edition?.external_id)
        throw { code: 'external_invalid_edition' };
      sources.push(
        source({ ...reference, namespace: 'edition', external_id: edition_id }, [
          'edition',
          'page_count',
        ]),
      );
    }
    return {
      reference,
      edition_id,
      revision: 'simulated-open-library-revision',
      preview_token: 'simulated-open-library-token',
      offered: {
        title: candidate.title,
        original_title: null,
        release_date: { precision: 'year', year: candidate.first_publish_year },
        end_date: null,
        release_state: null,
        genres: [],
        details: {
          media_type,
          authors: candidate.authors,
          edition: edition_id ? candidate.suggested_edition.title : null,
          page_count: edition_id ? 352 : null,
        },
      },
      first_publish_year: candidate.first_publish_year,
      sources,
      resolution: {
        candidates: [],
        target:
          candidate.title === dune.input.title
            ? {
                id: dune.id,
                title: dune.input.title,
                in_my_library: membership.has(dune.id),
                release_date: dune.input.release_date,
                details: dune.input.details,
                shared_cover: withLibrary(dune).shared_cover,
              }
            : null,
        new_references: sources.map((item) => item.reference),
      },
    };
  };
  const unexpected = [];
  globalThis.fixtureUnexpected = unexpected;
  globalThis.fixtureCoverWrites = [];
  globalThis.fixtureExternalLinks = [];
  globalThis.isTauri = true;
  globalThis.__TAURI_INTERNALS__ = {
    async invoke(command, args) {
      switch (command) {
        case 'check_daily_backup':
          return {
            revision: 0,
            preferences: { enabled: true, retention: 3 },
            publication: 'not_needed',
            setting: 'unchanged',
            cleanup: 'satisfied',
            confirmation_required: false,
            excess: 0,
            files_changed: false,
            backups: [],
          };
        case 'get_app_version':
          return { version: '0.5.0' };
        case 'read_cover': {
          const { media_id, scope, revision, expected } = args.request;
          if (scope === 'personal') checkProfile(expected);
          const cover = covers.find(
            (item) =>
              item.id === media_id && item.scope === scope && item.ref.revision === revision,
          );
          if (!cover) throw { code: 'cover_changed' };
          return Uint8Array.from(cover.bytes).buffer;
        }
        case 'prepare_cover':
          return {
            token: 'cover-fixture',
            width: covers[0].ref.width,
            height: covers[0].ref.height,
          };
        case 'read_prepared_cover':
          return Uint8Array.from(covers[0].bytes).buffer;
        case 'prepare_external_cover':
          if (knownEnrichment) throw { code: 'cover_read_failed' };
          return args.request.reference.external_id === 'Q475693' || enrichment
            ? {
                token: 'provider-cover-fixture',
                width: covers[0].ref.width,
                height: covers[0].ref.height,
                provenance: {
                  reference: args.request.reference,
                  source_url: enrichment
                    ? enrichmentSource.canonical_url
                    : 'https://commons.wikimedia.org/wiki/File:Fixture.jpg',
                  credit: 'Illustrative cover',
                  rights_policy: 'CC0-1.0',
                },
              }
            : null;
        case 'cancel_external_thumbnails':
          return null;
        case 'read_external_thumbnail':
          if (args.request.reference.external_id === 'Q475693') {
            globalThis.fixtureThumbnailReads = (globalThis.fixtureThumbnailReads ?? 0) + 1;
          } else if (args.request.media_type === 'FILM') {
            await new Promise((resolve) => (globalThis.fixtureFinishThumbnail = resolve));
          }
          return args.request.reference.external_id === 'Q475693'
            ? {
                jpeg: covers[0].bytes,
                source_url: 'https://commons.wikimedia.org/wiki/File:Fixture.jpg',
                credit: 'Illustrative cover',
                rights_policy: 'CC0-1.0',
              }
            : null;
        case 'discard_prepared_cover':
          return null;
        case 'get_discovery_preferences':
          return {
            language: 'interface',
            cover_suggestions: true,
            providers: Object.entries({
              BOOK: ['open_library', 'bnf'],
              SERIES: ['tvmaze', 'tmdb'],
              FILM: ['tmdb', 'wikidata'],
              ANIME: ['my_anime_list', 'wikidata'],
              MANGA: ['my_anime_list', 'manga_updates', 'wikidata'],
              COMICS: ['bnf', 'metron', 'open_library', 'wikidata'],
            }).flatMap(([media_type, providers]) =>
              providers.map((provider) => ({ media_type, provider, enabled: true })),
            ),
          };
        case 'provider_credential_configured':
          return ['tmdb', 'my_anime_list'].includes(args.request.provider);
        case 'test_provider_credential':
          if (args.request.provider === 'my_anime_list') throw { code: 'external_network' };
          return null;
        case 'list_provider_capabilities':
          return ['BOOK', 'SERIES', 'FILM', 'ANIME', 'MANGA', 'COMICS'].map((media_type) => {
            const provider =
              media_type === 'BOOK'
                ? 'open_library'
                : enrichment && media_type === 'FILM'
                  ? 'tmdb'
                  : media_type === 'SERIES'
                    ? 'tvmaze'
                    : 'wikidata';
            const alternatives =
              { BOOK: ['bnf'], SERIES: ['tmdb'], FILM: [enrichment ? 'wikidata' : 'tmdb'] }[
                media_type
              ] ?? [];
            return {
              media_type,
              default_provider: provider,
              available_providers: [provider, ...alternatives],
            };
          });
        case 'get_profile_state':
          return structuredClone(state);
        case 'list_genres':
          if (new URLSearchParams(location.search).has('slowgenres'))
            await new Promise((resolve) => setTimeout(resolve, 750));
          return structuredClone(genres);
        case 'get_dashboard': {
          const { expected, limit } = args.request;
          checkProfile(expected);
          if (!Number.isInteger(limit) || limit < 1 || limit > 12) {
            throw { code: 'invalid_request' };
          }
          globalThis.dashboardRequests.push(limit);
          const entries = works.filter(({ id }) => membership.has(id));
          const statuses = ['TO_CONSUME', 'IN_PROGRESS', 'FINISHED', 'DROPPED'];
          const types = ['BOOK', 'FILM', 'SERIES', 'ANIME', 'MANGA', 'COMICS'];
          return structuredClone({
            total: entries.length,
            by_status: statuses.map((status) => ({
              status,
              count: entries.filter(({ id }) => membership.get(id).status === status).length,
            })),
            by_media_type: types.map((media_type) => ({
              media_type,
              count: entries.filter(({ input }) => input.details.media_type === media_type).length,
            })),
            in_progress: entries
              .filter(({ id }) => membership.get(id).status === 'IN_PROGRESS')
              .sort(
                (a, b) => a.input.title.localeCompare(b.input.title) || a.id.localeCompare(b.id),
              )
              .slice(0, limit)
              .map(withLibrary),
          });
        }
        case 'read_sort':
        case 'replace_sort': {
          const { expected, scope, keys } = args.request;
          checkProfile(expected);
          const storageKey = `vault.fixture.ordering.${expected.profile_id}.${scope}`;
          if (command === 'replace_sort') {
            localStorage.setItem(storageKey, JSON.stringify(keys));
            return null;
          }
          return JSON.parse(localStorage.getItem(storageKey) ?? '[]');
        }
        case 'list_sagas': {
          const { work_id, search } = args.request;
          return [...sagas.values()]
            .filter(
              ({ name, workIds }) =>
                (!work_id || workIds.includes(work_id)) &&
                (!search || name.toLowerCase().includes(search.toLowerCase())),
            )
            .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
            .map(sagaSummary);
        }
        case 'read_saga': {
          const saga = sagas.get(args.request.saga_id);
          if (!saga) throw { code: 'missing_media' };
          return {
            saga: sagaSummary(saga),
            works: saga.workIds.map((id) => withLibrary(works.find((work) => work.id === id))),
          };
        }
        case 'change_saga': {
          const { action, name, saga_id, work_ids, work_id } = args.request;
          if (action === 'create') {
            const id = crypto.randomUUID();
            sagas.set(id, { id, name, workIds: [...work_ids] });
            return id;
          }
          const saga = sagas.get(saga_id);
          if (!saga) throw { code: 'missing_media' };
          if (action === 'edit') {
            saga.name = name;
            saga.workIds = [...work_ids];
          } else if (action === 'append') {
            saga.workIds = [...new Set([...saga.workIds, ...work_ids])];
          } else if (action === 'remove') {
            saga.workIds = saga.workIds.filter((id) => id !== work_id);
          } else {
            sagas.delete(saga_id);
          }
          return saga_id;
        }
        case 'list_collections': {
          const { expected, entry_id } = args.request;
          checkProfile(expected);
          const workId = works.find(({ id }) => membership.get(id)?.entry_id === entry_id)?.id;
          return [...collections.values()]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(({ id, name, entries }) => ({
              id,
              name,
              work_count: entries.size,
              contains_entry: entries.has(workId),
            }));
        }
        case 'change_collection': {
          const { expected, change } = args.request;
          checkProfile(expected);
          const normalize = (name) =>
            name.trim().replace(/\s+/gu, ' ').toLowerCase().normalize('NFC');
          if (
            change.name &&
            [...collections.values()].some(
              ({ id, name }) =>
                id !== change.collection_id && normalize(name) === normalize(change.name),
            )
          )
            throw { code: 'invalid_request' };
          const resolveEntry = (entry) => {
            const work = works.find(({ id }) => membership.get(id)?.entry_id === entry);
            if (!work) throw { code: 'missing_library_entry' };
            return work.id;
          };
          if (change.action === 'create') {
            const id = collectionId();
            const entries = new Set(change.entry_id ? [resolveEntry(change.entry_id)] : []);
            collections.set(id, { id, name: change.name.trim(), entries });
            return null;
          }
          const target = collections.get(change.collection_id);
          if (!target) throw { code: 'missing_library_entry' };
          switch (change.action) {
            case 'rename':
              target.name = change.name.trim();
              break;
            case 'delete':
              collections.delete(target.id);
              break;
            case 'add':
              change.entry_ids.map(resolveEntry).forEach((id) => target.entries.add(id));
              break;
            case 'remove':
              target.entries.delete(resolveEntry(change.entry_id));
              break;
          }
          return null;
        }
        case 'pick_library':
        case 'pick_catalog':
        case 'list_library':
        case 'list_catalog': {
          const library = command.endsWith('_library');
          if (library) checkProfile(args.request.expected);
          const {
            title,
            media_type,
            release_state,
            missing_release_state,
            genre,
            status,
            page,
            size,
            saga_id,
            exclude_saga_id,
            collection_id,
            exclude_collection_id,
          } = args.request.query;
          const matches = works.filter(
            ({ id, input }) =>
              (!library || membership.has(id)) &&
              (!title || input.title.toLowerCase().includes(title.toLowerCase())) &&
              (!media_type || input.details.media_type === media_type) &&
              (!release_state || input.release_state === release_state) &&
              (!missing_release_state || input.release_state === null) &&
              (!genre || input.genres.includes(genre)) &&
              (!saga_id || sagas.get(saga_id)?.workIds.includes(id)) &&
              (!exclude_saga_id || !sagas.get(exclude_saga_id)?.workIds.includes(id)) &&
              (!collection_id || collections.get(collection_id)?.entries.has(id)) &&
              (!exclude_collection_id ||
                !collections.get(exclude_collection_id)?.entries.has(id)) &&
              (!status || membership.get(id)?.status === status),
          );
          if (command.startsWith('pick_')) return matches.at(-1)?.id ?? null;
          return structuredClone({
            items: matches.slice(page * size, (page + 1) * size).map(withLibrary),
            total: matches.length,
          });
        }
        case 'validate_catalog_draft': {
          const { input, progress } = args.request;
          if (
            !progress &&
            input.release_state === 'UPCOMING' &&
            input.release_date?.year === 2000
          ) {
            return [{ code: 'upcoming_start_past', field: 'release_date' }];
          }
          return [];
        }
        case 'review_identity':
          return {
            token: 'fixture-review',
            candidates: [
              {
                id: dune.id,
                title: dune.input.title,
                original_title: dune.input.original_title,
                release_date: dune.input.release_date,
                details: dune.input.details,
                shared_cover: null,
                in_my_library: membership.has(dune.id),
              },
            ],
            removed_fields: [],
          };
        case 'confirm_identity': {
          const { action, decision, token } = args.request;
          if (token !== 'fixture-review' || decision.kind !== 'reuse' || decision.id !== dune.id) {
            throw new Error('Unexpected identity confirmation');
          }
          if (action.kind === 'create_library') addMembership(dune.id);
          return structuredClone(withLibrary(dune));
        }
        case 'get_media': {
          const work = works.find(({ id }) => id === args.request.id);
          if (!work) throw { code: 'missing_media' };
          return structuredClone(withLibrary(work));
        }
        case 'list_external_sources':
          return structuredClone(sourceRecords.get(args.request.id) ?? []);
        case 'search_external': {
          if (enrichment) {
            assertEnrichment(args.request.query === enrichmentTitle);
            return {
              candidates: [
                {
                  title: enrichmentTitle,
                  reference: enrichmentReference,
                  authors: [],
                  first_publish_year: 2024,
                  edition_count: null,
                  editions: [],
                },
              ],
              partial: false,
            };
          }
          if (!discovery) throw new Error('Discovery fixture is disabled');
          if (globalThis.fixtureHoldOnlineSearch) {
            globalThis.fixtureHoldOnlineSearch = false;
            await new Promise((_, reject) => {
              globalThis.fixtureRejectOnlineSearch = () =>
                reject({
                  code: 'external_network',
                  category: 'rate_limited',
                  retry_after_ms: 28000,
                });
            });
          }
          const query = args.request.query.toLowerCase();
          return structuredClone({
            candidates: (candidates[args.request.media_type] ?? []).filter(({ title }) =>
              title.toLowerCase().includes(query),
            ),
            partial: args.request.media_type === 'FILM' && query === 'oldboy',
          });
        }
        case 'preview_external':
          if (enrichment && args.request.destination.kind === 'enrichment') {
            assertEnrichment(args.request.destination.media_id === archive.id);
            return {
              reference: enrichmentReference,
              edition_id: null,
              revision: 'enrichment-revision',
              preview_token: 'enrichment-token',
              offered: {
                ...archive.input,
                release_date: day('2024-04-04'),
                genres: ['ADVENTURE', 'MYSTERY'],
                details: {
                  ...archive.input.details,
                  directors: ['Avery Quinn'],
                  duration: 117,
                  suggested_saga: 'Chroniques des marées',
                },
              },
              first_publish_year: 2024,
              sources: [enrichmentSource],
              resolution: {
                target: null,
                candidates: [],
                new_references: knownEnrichment ? [] : [enrichmentReference],
              },
              enrichment: {
                fields: [
                  {
                    field: 'title',
                    current: enrichmentTitle,
                    proposed: enrichmentTitle,
                    difference: 'identical',
                  },
                  {
                    field: 'release_date',
                    current: archive.input.release_date,
                    proposed: day('2024-04-04'),
                    difference: 'more_precise',
                  },
                  {
                    field: 'director',
                    current: null,
                    proposed: ['Avery Quinn'],
                    complement: ['Avery Quinn'],
                    difference: 'missing',
                  },
                  { field: 'duration', current: 115, proposed: 117, difference: 'conflicting' },
                  {
                    field: 'genres',
                    current: ['ADVENTURE'],
                    proposed: ['ADVENTURE', 'MYSTERY'],
                    complement: ['ADVENTURE', 'MYSTERY'],
                    difference: 'complementary',
                  },
                  {
                    field: 'release_state',
                    current: 'COMPLETE',
                    proposed: 'COMPLETE',
                    difference: 'identical',
                  },
                ].map((row) => ({ complement: null, ...row })),
                shared_cover: existingEnrichmentCover?.ref ?? null,
                saga_candidates: [
                  {
                    id: '00000000-0000-4000-8000-000000000022',
                    name: 'Chroniques des marées',
                    work_count: 2,
                  },
                  {
                    id: '00000000-0000-4000-8000-000000000023',
                    name: 'Chroniques des marées',
                    work_count: 5,
                  },
                ],
                saga_already_associated: false,
              },
            };
          }
          if (!discovery) throw new Error('Discovery fixture is disabled');
          return structuredClone(preview(args.request));
        case 'confirm_enrichment': {
          assertEnrichment(args.request.binding.preview_token === 'enrichment-token');
          assertEnrichment(args.request.add_references || knownEnrichment);
          globalThis.fixtureEnrichment = structuredClone(args.request);
          if (!args.request.identity_review && !knownEnrichment) {
            return {
              kind: 'review_identity',
              review: {
                token: 'enrichment-identity',
                removed_fields: [],
                candidates: [
                  { ...archive, title: 'Les Archives des marées', release_date: day('2024-04-04') },
                ],
              },
            };
          }
          archive.input.details.directors = ['Avery Quinn'];
          if (
            args.request.selections.some(
              ({ field, mode }) => field === 'genres' && mode === 'complement',
            )
          ) {
            archive.input.genres = ['ADVENTURE', 'MYSTERY'];
            const credit = {
              field: 'genres',
              source_url: enrichmentSource.canonical_url,
              rights_policy: 'LicenseRef-TMDB-API-Terms',
              credit: 'TMDB',
              modified: true,
            };
            const previousUrl = 'https://www.wikidata.org/wiki/Q475693';
            sourceRecords.set(archive.id, [
              { ...enrichmentSource, attributions: [credit] },
              {
                ...enrichmentSource,
                reference: { provider: 'wikidata', namespace: 'item', external_id: 'Q475693' },
                canonical_url: previousUrl,
                attributions: [
                  {
                    ...credit,
                    source_url: previousUrl,
                    rights_policy: 'CC0-1.0',
                    credit: 'Wikidata',
                  },
                ],
              },
            ]);
          }
          return { kind: 'saved' };
        }
        case 'open_external_link':
          if (!discovery) throw new Error('Discovery fixture is disabled');
          globalThis.fixtureExternalLinks.push(structuredClone(args.request));
          return;
        case 'confirm_external': {
          if (!discovery) throw new Error('Discovery fixture is disabled');
          globalThis.fixtureConfirmedCover = args.request.cover;
          const current = preview(args.request);
          const target = current.resolution.target;
          if ((target?.id ?? null) !== args.request.expected_media_id) {
            return { kind: 'reconfirm', preview: current, reason: 'local_resolution_changed' };
          }
          const work = target
            ? dune
            : {
                id: `00000000-0000-4000-8000-${(works.length + 1000).toString().padStart(12, '0')}`,
                created_at: '2026-12-14T08:30:00Z',
                input: structuredClone(args.request.input),
              };
          if (!target) works.push(work);
          const alreadyPresent =
            args.request.destination.kind === 'library' && membership.has(work.id);
          if (args.request.destination.kind === 'library' && !alreadyPresent)
            addMembership(work.id);
          const value = (data, field) =>
            data[field] ?? data.details[contributorAttribution[field] ?? field];
          sourceRecords.set(
            work.id,
            current.sources.map((item) => ({
              ...item,
              attributions: target
                ? []
                : item.attributions.filter(
                    ({ field }) =>
                      JSON.stringify(value(current.offered, field)) ===
                      JSON.stringify(value(work.input, field)),
                  ),
            })),
          );
          return structuredClone({
            kind: 'saved',
            media: withLibrary(work),
            outcome: alreadyPresent ? 'already_present' : target ? 'reused' : 'created',
            cover_applied: Boolean(args.request.cover),
          });
        }
        case 'add_to_library': {
          checkProfile(args.request.expected);
          const work = works.find(({ id }) => id === args.request.id);
          if (!work) throw { code: 'missing_media' };
          const outcome = membership.has(work.id) ? 'already_present' : 'reused';
          if (outcome === 'reused') addMembership(work.id);
          return structuredClone({ media: withLibrary(work), outcome });
        }
        case 'remove_from_library':
          checkProfile(args.request.expected);
          membership.delete(args.request.id);
          for (const collection of collections.values()) collection.entries.delete(args.request.id);
          return;
        case 'update_library_tracking': {
          const { expected, entry_id, change } = args.request;
          checkProfile(expected);
          const work = works.find(({ id }) => membership.get(id)?.entry_id === entry_id);
          if (!work) throw { code: 'missing_library_entry' };
          const entry = membership.get(work.id);
          switch (change.kind) {
            case 'status':
              entry.status = change.status;
              break;
            case 'progress':
              entry.progress = change.progress;
              break;
            case 'rating':
              entry.rating_half_points = change.rating_half_points;
              break;
            case 'comment':
              entry.personal_comment = change.personal_comment?.trim()
                ? change.personal_comment
                : null;
              break;
            default:
              throw new Error('Unexpected tracking change: ' + change.kind);
          }
          return structuredClone(withLibrary(work));
        }
        case 'update_personal_cover': {
          const { entry_id, expected, cover } = args.request;
          checkProfile(expected);
          const work = works.find(({ id }) => membership.get(id)?.entry_id === entry_id);
          if (!work) throw { code: 'missing_library_entry' };
          const index = covers.findIndex(({ id, scope }) => id === work.id && scope === 'personal');
          if (index >= 0) covers.splice(index, 1);
          if (cover.kind === 'replace') {
            covers.push({
              ...covers[0],
              id: work.id,
              scope: 'personal',
              ref: { ...covers[0].ref, revision: 'new-personal-cover' },
            });
          }
          return structuredClone(withLibrary(work));
        }
        case 'create_and_add_to_library':
        case 'create_media': {
          if (command === 'create_and_add_to_library') checkProfile(args.request.expected);
          if (discovery && args.request.input.title === dune.input.title)
            throw { code: 'review_required' };
          if (args.request.cover) globalThis.fixtureCoverWrites.push(args.request.cover);
          const work = {
            id: '00000000-0000-4000-8000-000000000999',
            created_at: '2026-12-01T10:00:00Z',
            input: structuredClone(args.request.input),
          };
          works.push(work);
          if (command === 'create_and_add_to_library') {
            addMembership(work.id);
            return structuredClone({
              media: withLibrary(work),
              outcome: 'created',
              cover_applied: !!args.request.cover,
            });
          }
          return structuredClone(withLibrary(work));
        }
        case 'update_media': {
          const work = works.find(({ id }) => id === args.request.id);
          if (!work) throw { code: 'missing_media' };
          work.input = structuredClone(args.request.input);
          return structuredClone(withLibrary(work));
        }
        default:
          unexpected.push(command);
          throw new Error('Unexpected mock IPC call: ' + command);
      }
    },
  };
}
