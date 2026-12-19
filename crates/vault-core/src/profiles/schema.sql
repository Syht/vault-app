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
    original_title TEXT CHECK (length(original_title) BETWEEN 1 AND 255 AND instr(original_title, char(0)) = 0),
    normalized_original_title TEXT CHECK (length(normalized_original_title) BETWEEN 1 AND 768 AND instr(normalized_original_title, char(0)) = 0),
    description TEXT CHECK (instr(description, char(0)) = 0),
    release_date TEXT CHECK (substr(release_date, 1, 4) BETWEEN '0001' AND '9999'
        AND CASE length(release_date)
            WHEN 4 THEN date(release_date || '-01-01', '+0 days') IS release_date || '-01-01'
            WHEN 7 THEN date(release_date || '-01', '+0 days') IS release_date || '-01'
            WHEN 10 THEN date(release_date, '+0 days') IS release_date
            ELSE release_date IS NULL END),
    end_date TEXT CHECK (substr(end_date, 1, 4) BETWEEN '0001' AND '9999'
        AND CASE length(end_date)
            WHEN 4 THEN date(end_date || '-01-01', '+0 days') IS end_date || '-01-01'
            WHEN 7 THEN date(end_date || '-01', '+0 days') IS end_date || '-01'
            WHEN 10 THEN date(end_date, '+0 days') IS end_date
            ELSE end_date IS NULL END),
    release_state TEXT CHECK (release_state IN ('UPCOMING', 'ONGOING', 'HIATUS', 'COMPLETE', 'CANCELED')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    publication_format TEXT,
    edition TEXT CHECK (length(edition) BETWEEN 1 AND 255 AND instr(edition, char(0)) = 0),
    page_count INTEGER CHECK (page_count BETWEEN 1 AND 2147483647),
    series TEXT CHECK (length(series) BETWEEN 1 AND 255 AND instr(series, char(0)) = 0),
    duration INTEGER CHECK (duration BETWEEN 1 AND 2147483647),
    saga TEXT CHECK (length(saga) BETWEEN 1 AND 255 AND instr(saga, char(0)) = 0),
    seasons_count INTEGER CHECK (seasons_count BETWEEN 0 AND 2147483647),
    episodes_count INTEGER CHECK (episodes_count BETWEEN 0 AND 2147483647),
    episode_duration_minutes INTEGER CHECK (episode_duration_minutes BETWEEN 1 AND 2147483647),
    episode_duration_variable INTEGER NOT NULL DEFAULT 0 CHECK (episode_duration_variable IN (0, 1)),
    source_material TEXT CHECK (source_material IN ('ORIGINAL', 'MANGA', 'LIGHT_NOVEL', 'NOVEL_OR_SHORT_STORY',
        'VISUAL_NOVEL', 'VIDEO_GAME', 'WEBTOON', 'COMICS', 'FILM', 'TV_SERIES', 'OTHER_SOURCE')),
    chapters_count INTEGER CHECK (chapters_count BETWEEN 0 AND 2147483647),
    volume_count INTEGER CHECK (volume_count BETWEEN 0 AND 2147483647),
    demographic TEXT CHECK (demographic IN ('SHONEN', 'SEINEN', 'SHOJO', 'JOSEI', 'KODOMO')),
    publisher TEXT CHECK (length(publisher) BETWEEN 1 AND 255 AND instr(publisher, char(0)) = 0),
    CHECK ((original_title IS NULL) = (normalized_original_title IS NULL)),
    CHECK (CASE media_type
        WHEN 'MANGA' THEN COALESCE(publication_format IN ('ONE_SHOT', 'SERIES'), 0)
        WHEN 'COMICS' THEN COALESCE(publication_format IN ('STANDALONE_ALBUM', 'SERIES'), 0)
        ELSE publication_format IS NULL END),
    CHECK (release_state NOT IN ('ONGOING', 'HIATUS')
        OR media_type IN ('SERIES', 'ANIME') OR COALESCE(publication_format = 'SERIES', 0)),
    CHECK (end_date IS NULL OR (
        (release_state IS NULL OR release_state IN ('COMPLETE', 'CANCELED'))
        AND (media_type IN ('SERIES', 'ANIME') OR COALESCE(publication_format = 'SERIES', 0))
    )),
    CHECK (edition IS NULL OR media_type = 'BOOK'),
    CHECK (page_count IS NULL OR media_type = 'BOOK'),
    CHECK (series IS NULL OR media_type = 'BOOK'
        OR (media_type = 'COMICS' AND publication_format = 'STANDALONE_ALBUM')),
    CHECK (duration IS NULL OR media_type = 'FILM'),
    CHECK (saga IS NULL OR media_type = 'FILM'),
    CHECK (seasons_count IS NULL OR media_type IN ('SERIES', 'ANIME')),
    CHECK (episodes_count IS NULL OR media_type IN ('SERIES', 'ANIME')),
    CHECK (episode_duration_minutes IS NULL OR episode_duration_variable = 0),
    CHECK ((episode_duration_minutes IS NULL AND episode_duration_variable = 0) OR media_type IN ('SERIES', 'ANIME')),
    CHECK (source_material IS NULL OR media_type = 'ANIME'),
    CHECK (chapters_count IS NULL OR (media_type = 'MANGA' AND COALESCE(publication_format = 'SERIES', 0))),
    CHECK (volume_count IS NULL OR COALESCE(publication_format = 'SERIES', 0)),
    CHECK (demographic IS NULL OR media_type = 'MANGA'),
    CHECK (publisher IS NULL OR media_type = 'COMICS'),
    UNIQUE (id, media_type)
) STRICT;

CREATE INDEX media_title_candidates ON media (media_type, normalized_title);
CREATE INDEX media_original_title_candidates ON media (media_type, normalized_original_title)
    WHERE normalized_original_title IS NOT NULL;
CREATE INDEX media_catalog_order ON media (normalized_title, id);

CREATE TABLE media_contributor (
    media_id BLOB NOT NULL,
    media_type TEXT NOT NULL,
    role TEXT NOT NULL,
    position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 99),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 255 AND instr(name, char(0)) = 0),
    normalized_name TEXT NOT NULL CHECK (length(normalized_name) > 0 AND instr(normalized_name, char(0)) = 0),
    CHECK (CASE media_type
        WHEN 'BOOK' THEN role = 'authors'
        WHEN 'FILM' THEN role = 'directors'
        WHEN 'SERIES' THEN role = 'creators'
        WHEN 'ANIME' THEN role = 'studios'
        WHEN 'MANGA' THEN role IN ('authors', 'illustrators')
        WHEN 'COMICS' THEN role IN ('writers', 'illustrators', 'colorists')
        ELSE 0 END),
    PRIMARY KEY (media_id, role, position),
    UNIQUE (media_id, role, normalized_name),
    FOREIGN KEY (media_id, media_type) REFERENCES media(id, media_type) ON DELETE CASCADE
) STRICT;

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
    volume INTEGER CHECK (volume BETWEEN 1 AND 2147483647),
    chapter INTEGER CHECK (chapter BETWEEN 1 AND 2147483647),
    season INTEGER CHECK (season BETWEEN 1 AND 2147483647),
    episode INTEGER CHECK (episode BETWEEN 1 AND 2147483647),
    personal_comment TEXT CHECK (length(personal_comment) BETWEEN 1 AND 4000
        AND instr(personal_comment, char(0)) = 0),
    CHECK ((season IS NULL) = (episode IS NULL)),
    CHECK ((volume IS NOT NULL) + (chapter IS NOT NULL) + (season IS NOT NULL) <= 1),
    UNIQUE (profile_id, media_id),
    UNIQUE (profile_id, id)
) STRICT;

CREATE INDEX library_entry_by_media ON library_entry (media_id);
CREATE INDEX library_entry_by_profile_status ON library_entry (profile_id, status);

CREATE TABLE media_cover (
    media_id BLOB NOT NULL PRIMARY KEY REFERENCES media(id) ON DELETE CASCADE,
    revision BLOB NOT NULL CHECK (length(revision) = 16),
    width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 800),
    height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 1200),
    jpeg BLOB NOT NULL CHECK (length(jpeg) BETWEEN 1 AND 512000),
    provenance TEXT CHECK (provenance IS NULL OR json_valid(provenance))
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

CREATE TABLE saga (
    id BLOB NOT NULL PRIMARY KEY CHECK (
        length(id) = 16 AND substr(hex(id), 13, 1) = '4'
        AND substr(hex(id), 17, 1) IN ('8', '9', 'A', 'B')
    ),
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 255 AND instr(name, char(0)) = 0)
) STRICT;

CREATE TABLE saga_member (
    saga_id BLOB NOT NULL REFERENCES saga(id) ON DELETE CASCADE,
    media_id BLOB NOT NULL REFERENCES media(id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position >= 1),
    PRIMARY KEY (saga_id, media_id),
    UNIQUE (saga_id, position)
) STRICT;

CREATE INDEX saga_member_by_media ON saga_member (media_id, saga_id);

CREATE TABLE personal_collection (
    id BLOB NOT NULL PRIMARY KEY CHECK (
        length(id) = 16 AND substr(hex(id), 13, 1) = '4'
        AND substr(hex(id), 17, 1) IN ('8', '9', 'A', 'B')
    ),
    profile_id BLOB NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 255 AND instr(name, char(0)) = 0),
    normalized_name TEXT NOT NULL CHECK (length(normalized_name) > 0 AND instr(normalized_name, char(0)) = 0),
    UNIQUE (profile_id, id),
    UNIQUE (profile_id, normalized_name)
) STRICT;

CREATE TABLE collection_member (
    profile_id BLOB NOT NULL,
    collection_id BLOB NOT NULL,
    entry_id BLOB NOT NULL,
    PRIMARY KEY (collection_id, entry_id),
    FOREIGN KEY (profile_id, collection_id) REFERENCES personal_collection(profile_id, id) ON DELETE CASCADE,
    FOREIGN KEY (profile_id, entry_id) REFERENCES library_entry(profile_id, id) ON DELETE CASCADE
) STRICT;

CREATE INDEX collection_member_by_entry ON collection_member (profile_id, entry_id);

CREATE TABLE profile_sort_criterion (
    profile_id BLOB NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
    scope TEXT NOT NULL CHECK (scope IN ('catalog', 'library')),
    position INTEGER NOT NULL CHECK (position >= 1),
    criterion TEXT NOT NULL CHECK (criterion IN (
        'title', 'release_date', 'shared_mean_rating', 'personal_rating', 'media_type',
        'release_state', 'consumption_status', 'book_page_count', 'book_author',
        'film_duration', 'film_director', 'series_seasons_count', 'series_episodes_count',
        'series_episode_duration', 'anime_seasons_count', 'anime_episodes_count',
        'anime_episode_duration', 'manga_chapters_count', 'manga_volume_count', 'manga_author',
        'comics_volume_count', 'comics_author'
    )),
    direction TEXT NOT NULL CHECK (direction IN ('ascending', 'descending')),
    CHECK (scope = 'library' OR criterion NOT IN ('personal_rating', 'consumption_status')),
    PRIMARY KEY (profile_id, scope, position),
    UNIQUE (profile_id, scope, criterion)
) STRICT;
