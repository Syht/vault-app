export function initializeFixture() {
  const profiles = ['Camille Martin', 'Alex Morgan'].map((name, index) => ({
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
        author: 'Maya Lowell',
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
        director: 'Avery Quinn',
        duration: 117,
        box_office: '12750000.00',
        budget: '4800000.00',
        saga: null,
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
        showrunner: 'Nina Hale',
        network: 'Westline',
        episode_format: 'FORTY_MIN',
      },
    ],
    [
      'Glass Garden',
      'COMPLETE',
      '2023-08-03',
      ['ANIMATION', 'FANTASY'],
      {
        media_type: 'ANIME',
        studio: 'Northlight Studio',
        episodes_count: 12,
        adapted_from: 'ANIME_ORIGINAL',
      },
    ],
    [
      'Paper Horizon',
      'HIATUS',
      '2022-10-12',
      ['ADVENTURE', 'FANTASY'],
      {
        media_type: 'MANGA',
        mangaka: 'Kei Morita',
        illustrator: null,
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
        scenarist: 'Owen Reed',
        volume_count: null,
        illustrator: 'Ellis Ward',
        colorist: 'Adrian Lane',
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
      release_date,
      genres,
      details,
      end_date: null,
      description:
        index === 1
          ? 'A marine archivist returns to a coastal town after an unusual signal appears in a decade of tide records.'
          : null,
    },
  }));
  if (new URLSearchParams(location.search).has('many')) {
    for (let index = 0; index < 70; index++) {
      const work = structuredClone(works[index % works.length]);
      work.id = `00000000-0000-4000-8000-${String(index + 1000).padStart(12, '0')}`;
      work.input.title = `${work.input.title} ${index + 1}`;
      works.push(work);
    }
  }
  const membership = new Set(
    new URLSearchParams(location.search).has('empty') ? [] : [works[0].id],
  );
  const withLibrary = (work) => ({
    ...work,
    in_my_library: membership.has(work.id),
    referenced_by_library: membership.has(work.id) || work.id === works[1].id,
  });
  const checkProfile = (expected) => {
    if (
      !state.active ||
      expected?.profile_id !== state.active.profile_id ||
      expected?.generation !== state.active.generation
    )
      throw { code: 'stale_context' };
  };
  const unexpected = [];
  globalThis.fixtureUnexpected = unexpected;
  globalThis.isTauri = true;
  globalThis.__TAURI_INTERNALS__ = {
    async invoke(command, args) {
      switch (command) {
        case 'get_profile_state':
          return structuredClone(state);
        case 'list_genres':
          if (new URLSearchParams(location.search).has('slowgenres'))
            await new Promise((resolve) => setTimeout(resolve, 750));
          return structuredClone(genres);
        case 'list_library':
        case 'list_catalog': {
          if (command === 'list_library') checkProfile(args.request.expected);
          const { title, media_type, release_state, genre, page, size } = args.request.query;
          const matches = works.filter(
            ({ id, input }) =>
              (command !== 'list_library' || membership.has(id)) &&
              (!title || input.title.toLowerCase().includes(title.toLowerCase())) &&
              (!media_type || input.details.media_type === media_type) &&
              (!release_state || input.release_state === release_state) &&
              (!genre || input.genres.includes(genre)),
          );
          return structuredClone({
            items: matches.slice(page * size, (page + 1) * size).map(withLibrary),
            total: matches.length,
          });
        }
        case 'get_media': {
          const work = works.find(({ id }) => id === args.request.id);
          if (!work) throw { code: 'missing_media' };
          return structuredClone(withLibrary(work));
        }
        case 'add_to_library': {
          checkProfile(args.request.expected);
          const work = works.find(({ id }) => id === args.request.id);
          if (!work) throw { code: 'missing_media' };
          const outcome = membership.has(work.id) ? 'already_present' : 'reused';
          membership.add(work.id);
          return structuredClone({ media: withLibrary(work), outcome });
        }
        case 'remove_from_library':
          checkProfile(args.request.expected);
          membership.delete(args.request.id);
          return;
        case 'create_and_add_to_library':
        case 'create_media': {
          if (command === 'create_and_add_to_library') checkProfile(args.request.expected);
          const work = {
            id: '00000000-0000-4000-8000-000000000999',
            created_at: '2026-12-01T10:00:00Z',
            input: structuredClone(args.request.input),
          };
          works.push(work);
          if (command === 'create_and_add_to_library') {
            membership.add(work.id);
            return structuredClone({ media: withLibrary(work), outcome: 'created' });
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
