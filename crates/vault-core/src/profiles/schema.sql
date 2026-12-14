CREATE TABLE profile (
    id BLOB NOT NULL PRIMARY KEY CHECK (
        length(id) = 16
        AND substr(hex(id), 13, 1) = '4'
        AND substr(hex(id), 17, 1) IN ('8', '9', 'A', 'B')
    ),
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

CREATE TABLE active_profile (
    singleton INTEGER NOT NULL PRIMARY KEY CHECK (singleton = 1),
    profile_id BLOB NOT NULL CHECK (length(profile_id) = 16)
        REFERENCES profile(id) ON DELETE RESTRICT
) STRICT;

CREATE TABLE media (
    id BLOB NOT NULL PRIMARY KEY CHECK (
        length(id) = 16
        AND substr(hex(id), 13, 1) = '4'
        AND substr(hex(id), 17, 1) IN ('8', '9', 'A', 'B')
    ),
    media_type TEXT NOT NULL CHECK (media_type IN ('BOOK', 'FILM', 'SERIES', 'ANIME', 'MANGA', 'COMICS')),
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 255 AND instr(title, char(0)) = 0),
    normalized_title TEXT NOT NULL CHECK (length(normalized_title) BETWEEN 1 AND 768 AND instr(normalized_title, char(0)) = 0),
    description TEXT CHECK (instr(description, char(0)) = 0),
    release_date TEXT CHECK (release_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    end_date TEXT CHECK (end_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    release_state TEXT NOT NULL CHECK (release_state IN ('UPCOMING', 'ONGOING', 'HIATUS', 'COMPLETE', 'CANCELED')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    author TEXT CHECK (length(author) <= 255 AND instr(author, char(0)) = 0),
    edition TEXT CHECK (length(edition) <= 255 AND instr(edition, char(0)) = 0),
    page_count INTEGER CHECK (page_count BETWEEN 0 AND 2147483647),
    director TEXT CHECK (length(director) <= 255 AND instr(director, char(0)) = 0),
    duration INTEGER CHECK (duration BETWEEN 0 AND 2147483647),
    box_office INTEGER CHECK (box_office BETWEEN 0 AND 999999999999999),
    budget INTEGER CHECK (budget BETWEEN 0 AND 999999999999999),
    saga TEXT CHECK (length(saga) <= 255 AND instr(saga, char(0)) = 0),
    seasons_count INTEGER CHECK (seasons_count BETWEEN 0 AND 2147483647),
    episodes_count INTEGER CHECK (episodes_count BETWEEN 0 AND 2147483647),
    showrunner TEXT CHECK (length(showrunner) <= 255 AND instr(showrunner, char(0)) = 0),
    network TEXT CHECK (length(network) <= 255 AND instr(network, char(0)) = 0),
    episode_format TEXT CHECK (episode_format IN ('VARIABLE_LENGTH', 'FIVE_MIN', 'TEN_MIN', 'TWENTY_MIN', 'THIRTY_MIN', 'FORTY_MIN', 'FIFTY_MIN')),
    studio TEXT CHECK (length(studio) <= 255 AND instr(studio, char(0)) = 0),
    adapted_from TEXT CHECK (adapted_from IN ('MANGA', 'LIGHT_NOVEL', 'VISUAL_NOVEL', 'VIDEO_GAME', 'WEBTOON', 'ANIME_ORIGINAL', 'DRAMA')),
    mangaka TEXT CHECK (length(mangaka) <= 255 AND instr(mangaka, char(0)) = 0),
    illustrator TEXT CHECK (length(illustrator) <= 255 AND instr(illustrator, char(0)) = 0),
    chapters_count INTEGER CHECK (chapters_count BETWEEN 0 AND 2147483647),
    volume_count INTEGER CHECK (volume_count BETWEEN 0 AND 2147483647),
    demographic TEXT CHECK (demographic IN ('SHONEN', 'SEINEN', 'SHOJO', 'JOSEI')),
    scenarist TEXT CHECK (length(scenarist) <= 255 AND instr(scenarist, char(0)) = 0),
    colorist TEXT CHECK (length(colorist) <= 255 AND instr(colorist, char(0)) = 0),
    publisher TEXT CHECK (length(publisher) <= 255 AND instr(publisher, char(0)) = 0),
    CHECK (author IS NULL OR media_type = 'BOOK'),
    CHECK (edition IS NULL OR media_type = 'BOOK'),
    CHECK (page_count IS NULL OR media_type = 'BOOK'),
    CHECK (director IS NULL OR media_type = 'FILM'),
    CHECK (duration IS NULL OR media_type = 'FILM'),
    CHECK (box_office IS NULL OR media_type = 'FILM'),
    CHECK (budget IS NULL OR media_type = 'FILM'),
    CHECK (saga IS NULL OR media_type = 'FILM'),
    CHECK (seasons_count IS NULL OR media_type = 'SERIES'),
    CHECK (episodes_count IS NULL OR media_type IN ('SERIES', 'ANIME')),
    CHECK (showrunner IS NULL OR media_type = 'SERIES'),
    CHECK (network IS NULL OR media_type = 'SERIES'),
    CHECK (episode_format IS NULL OR media_type = 'SERIES'),
    CHECK (studio IS NULL OR media_type = 'ANIME'),
    CHECK (adapted_from IS NULL OR media_type = 'ANIME'),
    CHECK (mangaka IS NULL OR media_type = 'MANGA'),
    CHECK (illustrator IS NULL OR media_type IN ('MANGA', 'COMICS')),
    CHECK (chapters_count IS NULL OR media_type = 'MANGA'),
    CHECK (volume_count IS NULL OR media_type IN ('MANGA', 'COMICS')),
    CHECK (demographic IS NULL OR media_type = 'MANGA'),
    CHECK (scenarist IS NULL OR media_type = 'COMICS'),
    CHECK (colorist IS NULL OR media_type = 'COMICS'),
    CHECK (publisher IS NULL OR media_type = 'COMICS')

) STRICT;

CREATE UNIQUE INDEX media_dated_identity ON media (media_type, normalized_title, release_date) WHERE release_date IS NOT NULL;
CREATE UNIQUE INDEX media_undated_identity ON media (media_type, normalized_title) WHERE release_date IS NULL;
CREATE INDEX media_catalog_order ON media (normalized_title, id);

CREATE TABLE genre (
    code TEXT NOT NULL PRIMARY KEY
) STRICT;

CREATE TABLE media_genre (
    media_id BLOB NOT NULL CHECK (length(media_id) = 16) REFERENCES media(id) ON DELETE CASCADE,
    genre_code TEXT NOT NULL REFERENCES genre(code) ON DELETE RESTRICT,
    PRIMARY KEY (media_id, genre_code)
) STRICT;

CREATE INDEX media_genre_by_genre ON media_genre (genre_code, media_id);

CREATE TABLE library_entry (
    id BLOB NOT NULL PRIMARY KEY CHECK (
        length(id) = 16
        AND substr(hex(id), 13, 1) = '4'
        AND substr(hex(id), 17, 1) IN ('8', '9', 'A', 'B')
    ),
    profile_id BLOB NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
    media_id BLOB NOT NULL REFERENCES media(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'TO_CONSUME'
        CHECK (status IN ('TO_CONSUME', 'IN_PROGRESS', 'FINISHED', 'DROPPED')),
    rating_half_points INTEGER CHECK (rating_half_points BETWEEN 2 AND 20),
    page INTEGER CHECK (page BETWEEN 1 AND 2147483647),
    volume INTEGER CHECK (volume BETWEEN 1 AND 2147483647),
    chapter INTEGER CHECK (chapter BETWEEN 1 AND 2147483647),
    season INTEGER CHECK (season BETWEEN 1 AND 2147483647),
    episode INTEGER CHECK (episode BETWEEN 1 AND 2147483647),
    CHECK ((season IS NULL) = (episode IS NULL)),
    CHECK ((page IS NOT NULL) + (volume IS NOT NULL) + (chapter IS NOT NULL) + (season IS NOT NULL) <= 1),
    UNIQUE (profile_id, media_id)
) STRICT;

CREATE INDEX library_entry_by_media ON library_entry (media_id);
CREATE INDEX library_entry_by_profile_status ON library_entry (profile_id, status);

CREATE TABLE media_cover (
    media_id BLOB NOT NULL PRIMARY KEY REFERENCES media(id) ON DELETE CASCADE,
    revision BLOB NOT NULL CHECK (length(revision) = 16),
    width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 800),
    height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 1200),
    jpeg BLOB NOT NULL CHECK (length(jpeg) BETWEEN 1 AND 512000)
) STRICT;

CREATE TABLE personal_cover (
    entry_id BLOB NOT NULL PRIMARY KEY REFERENCES library_entry(id) ON DELETE CASCADE,
    revision BLOB NOT NULL CHECK (length(revision) = 16),
    width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 800),
    height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 1200),
    jpeg BLOB NOT NULL CHECK (length(jpeg) BETWEEN 1 AND 512000)
) STRICT;

CREATE TABLE external_reference (
    id INTEGER PRIMARY KEY,
    media_id BLOB NOT NULL REFERENCES media(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (length(provider) > 0),
    namespace TEXT NOT NULL CHECK (length(namespace) > 0),
    external_id TEXT NOT NULL CHECK (length(external_id) > 0),
    granularity TEXT NOT NULL CHECK (granularity IN ('work', 'edition')),
    canonical_url TEXT NOT NULL CHECK (length(canonical_url) > 0),
    verified_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (provider, namespace, external_id)
) STRICT;

CREATE INDEX external_reference_by_media ON external_reference (media_id);

CREATE TABLE field_attribution (
    reference_id INTEGER NOT NULL REFERENCES external_reference(id) ON DELETE CASCADE,
    field_code TEXT NOT NULL CHECK (length(field_code) > 0),
    source_url TEXT NOT NULL CHECK (length(source_url) > 0),
    rights_policy TEXT NOT NULL CHECK (length(rights_policy) > 0),
    credit TEXT NOT NULL CHECK (length(credit) > 0),
    modified INTEGER NOT NULL DEFAULT 0 CHECK (modified IN (0, 1)),
    PRIMARY KEY (reference_id, field_code)
) STRICT;
