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
