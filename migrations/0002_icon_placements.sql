-- Public illustration positions. A row is written only by the owner's editor.
CREATE TABLE IF NOT EXISTS icon_placements (
  spot_id TEXT PRIMARY KEY NOT NULL CHECK (length(spot_id) BETWEEN 1 AND 80 AND spot_id NOT GLOB '*[^a-z0-9-]*'),
  lon REAL NOT NULL CHECK (lon BETWEEN 122 AND 154),
  lat REAL NOT NULL CHECK (lat BETWEEN 20 AND 46),
  level INTEGER NOT NULL CHECK (level IN (0, 2, 3))
) STRICT;
