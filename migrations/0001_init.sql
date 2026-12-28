-- The whole database (docs/system/database.md).
--
-- Times in our own tables are text in one form: UTC, six decimals, "Z". They
-- sort as text. Better Auth's columns (camelCase) keep its own form.
-- Days are text (YYYY-MM-DD) and always Berlin days, clock times HH:MM:SS.
-- Lists and objects are JSON text, yes/no is 1/0.
--
-- Who may read and write is checked by the functions in src/db/, not here.
-- Rows that the real data brings along (points menu, texts) are not created
-- here; the only one is the row of strava_join_sync_state.

-- ---------------------------------------------------------------------------
-- Sign-in: the tables Better Auth expects
-- ---------------------------------------------------------------------------

CREATE TABLE "user" (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL UNIQUE,
  "emailVerified" INTEGER NOT NULL DEFAULT 0,
  image TEXT,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL,
  -- Ours, with the full value. Empty created_at marks a row made by Better Auth
  -- (see user_created), never one that was copied.
  created_at TEXT CHECK (created_at LIKE '____-__-__T__:__:__.______Z'),
  email_confirmed_at TEXT CHECK (email_confirmed_at LIKE '____-__-__T__:__:__.______Z'),
  last_sign_in_at TEXT CHECK (last_sign_in_at LIKE '____-__-__T__:__:__.______Z'),
  banned_until TEXT CHECK (banned_until LIKE '____-__-__T__:__:__.______Z'),
  -- When confirmation mails went out (JSON list), for the limit per day.
  email_verify_sent_at TEXT CHECK (email_verify_sent_at IS NULL OR json_valid(email_verify_sent_at))
);

CREATE TABLE "session" (
  id TEXT PRIMARY KEY NOT NULL,
  "expiresAt" TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "userId" TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE
);
CREATE INDEX session_user_idx ON "session" ("userId");

-- Only says which Strava account belongs to which member. The keys are in
-- strava_tokens and nowhere else.
CREATE TABLE "account" (
  id TEXT PRIMARY KEY NOT NULL,
  "accountId" TEXT NOT NULL,
  "providerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  "accessToken" TEXT CHECK ("accessToken" IS NULL),
  "refreshToken" TEXT CHECK ("refreshToken" IS NULL),
  "idToken" TEXT CHECK ("idToken" IS NULL),
  "accessTokenExpiresAt" TEXT,
  "refreshTokenExpiresAt" TEXT,
  scope TEXT,
  password TEXT CHECK (password IS NULL),
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL,
  UNIQUE ("providerId", "accountId")
);
CREATE INDEX account_user_idx ON "account" ("userId");

CREATE TABLE "verification" (
  id TEXT PRIMARY KEY NOT NULL,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  "expiresAt" TEXT NOT NULL,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL
);
CREATE INDEX verification_identifier_idx ON "verification" (identifier);

CREATE TABLE "rateLimit" (
  id TEXT PRIMARY KEY NOT NULL,
  key TEXT NOT NULL UNIQUE,
  count INTEGER NOT NULL,
  "lastRequest" INTEGER NOT NULL
);

-- ---------------------------------------------------------------------------
-- Members
-- ---------------------------------------------------------------------------

CREATE TABLE profiles (
  id TEXT PRIMARY KEY NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  strava_athlete_id INTEGER UNIQUE,
  first_name TEXT NOT NULL DEFAULT '' CHECK (length(first_name) <= 200),
  last_name TEXT NOT NULL DEFAULT '' CHECK (length(last_name) <= 200),
  avatar_url TEXT,
  city TEXT CHECK (length(city) <= 200),
  country TEXT CHECK (length(country) <= 200),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (created_at LIKE '____-__-__T__:__:__.______Z'),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (updated_at LIKE '____-__-__T__:__:__.______Z'),
  leaderboard_opt_out INTEGER NOT NULL DEFAULT 0 CHECK (leaderboard_opt_out IN (0, 1))
) STRICT;
CREATE TRIGGER profiles_set_updated_at AFTER UPDATE ON profiles
BEGIN
  UPDATE profiles SET updated_at = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') WHERE id = NEW.id;
END;

-- Every new member gets a profile, however they signed in. A copied row brings
-- its created_at along and its own profile, so nothing happens to it.
CREATE TRIGGER user_created AFTER INSERT ON "user" WHEN NEW.created_at IS NULL
BEGIN
  UPDATE "user" SET
    created_at = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z'),
    email_confirmed_at = CASE WHEN NEW."emailVerified" THEN (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') END
  WHERE id = NEW.id;
  INSERT INTO profiles (id) VALUES (NEW.id) ON CONFLICT (id) DO NOTHING;
END;
-- The time of the confirmation, whoever sets the yes. A no takes it back.
CREATE TRIGGER user_confirmed AFTER UPDATE OF "emailVerified" ON "user" WHEN NEW."emailVerified" <> OLD."emailVerified"
BEGIN
  UPDATE "user" SET email_confirmed_at = CASE WHEN NEW."emailVerified" THEN (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') END WHERE id = NEW.id;
END;

-- Strava's keys. Server only.
CREATE TABLE strava_tokens (
  profile_id TEXT PRIMARY KEY NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at TEXT NOT NULL CHECK (expires_at LIKE '____-__-__T__:__:__.______Z'),
  scope TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (updated_at LIKE '____-__-__T__:__:__.______Z')
) STRICT;
CREATE TRIGGER strava_tokens_set_updated_at AFTER UPDATE ON strava_tokens
BEGIN
  UPDATE strava_tokens SET updated_at = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') WHERE profile_id = NEW.profile_id;
END;

-- At most three seats. A seat fits a linked Strava number or a confirmed address.
CREATE TABLE admins (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  email TEXT NOT NULL UNIQUE,
  strava_athlete_id INTEGER UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (created_at LIKE '____-__-__T__:__:__.______Z')
) STRICT;
CREATE TRIGGER admins_max_three BEFORE INSERT ON admins WHEN (SELECT count(*) FROM admins) >= 3
BEGIN
  SELECT RAISE(ABORT, 'Maximum of 3 admins allowed');
END;

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------

CREATE TABLE events (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  cover TEXT NOT NULL,
  event_date TEXT NOT NULL CHECK (event_date LIKE '____-__-__'),
  end_date TEXT CHECK (end_date LIKE '____-__-__'),
  location TEXT NOT NULL,
  city TEXT NOT NULL,
  category TEXT NOT NULL CONSTRAINT events_category_check CHECK (category IN ('race', 'training', 'social', 'camp', 'community-run', 'long-run', 'drills', 'swim', 'trail')),
  registration_url TEXT,
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (created_at LIKE '____-__-__T__:__:__.______Z'),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (updated_at LIKE '____-__-__T__:__:__.______Z'),
  is_past INTEGER NOT NULL DEFAULT 0 CHECK (is_past IN (0, 1)),
  recurrence TEXT CHECK (recurrence IN ('weekly')),
  start_time TEXT CHECK (start_time LIKE '__:__:__'),
  duration_minutes INTEGER CONSTRAINT events_duration_minutes_check CHECK (duration_minutes BETWEEN 5 AND 4320),
  meeting_point TEXT,
  finish_point TEXT,
  distance_km REAL CONSTRAINT events_distance_km_check CHECK (distance_km > 0 AND distance_km < 10000),
  elevation_gain_m INTEGER CONSTRAINT events_elevation_gain_m_check CHECK (elevation_gain_m >= 0),
  route_notes TEXT,
  what_to_bring TEXT,
  coach_tips TEXT,
  route_gpx_path TEXT,
  route_line TEXT CHECK (json_type(route_line) = 'array'),
  overview TEXT,
  gallery TEXT NOT NULL DEFAULT '[]' CONSTRAINT events_gallery_check CHECK (json_type(gallery) = 'array' AND json_array_length(gallery) <= 40),
  series_slug TEXT,
  capacity INTEGER CONSTRAINT events_capacity_check CHECK (capacity BETWEEN 1 AND 10000)
) STRICT;
CREATE INDEX events_event_date_idx ON events (event_date);
CREATE INDEX events_is_past_date_idx ON events (is_past, event_date DESC);
CREATE INDEX events_series_idx ON events (series_slug, event_date) WHERE series_slug IS NOT NULL;
CREATE TRIGGER events_set_updated_at AFTER UPDATE ON events
BEGIN
  UPDATE events SET updated_at = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') WHERE id = NEW.id;
END;

-- A weekly event belongs to a series: its slug without the date at the end.
CREATE TRIGGER events_series_slug_insert AFTER INSERT ON events WHEN NEW.recurrence = 'weekly' AND NEW.series_slug IS NULL
BEGIN
  UPDATE events SET series_slug = CASE
    WHEN slug GLOB '*-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]' THEN substr(slug, 1, length(slug) - 9)
    ELSE slug END
  WHERE id = NEW.id;
END;
CREATE TRIGGER events_series_slug_update AFTER UPDATE OF recurrence, slug ON events WHEN NEW.recurrence = 'weekly' AND NEW.series_slug IS NULL
BEGIN
  UPDATE events SET series_slug = CASE
    WHEN slug GLOB '*-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]' THEN substr(slug, 1, length(slug) - 9)
    ELSE slug END
  WHERE id = NEW.id;
END;

CREATE TABLE event_checkin_tokens (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (created_at LIKE '____-__-__T__:__:__.______Z')
) STRICT;
CREATE INDEX event_checkin_tokens_event_id_idx ON event_checkin_tokens (event_id);

CREATE TABLE event_registrations (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (created_at LIKE '____-__-__T__:__:__.______Z'),
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'waitlisted')),
  added_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  promoted_at TEXT CHECK (promoted_at LIKE '____-__-__T__:__:__.______Z'),
  promotion_notified_at TEXT CHECK (promotion_notified_at LIKE '____-__-__T__:__:__.______Z'),
  reminder_sent_at TEXT CHECK (reminder_sent_at LIKE '____-__-__T__:__:__.______Z'),
  via_strava INTEGER NOT NULL DEFAULT 0 CHECK (via_strava IN (0, 1)),
  UNIQUE (event_id, profile_id)
) STRICT;
CREATE INDEX event_registrations_profile_id_idx ON event_registrations (profile_id);
CREATE INDEX event_registrations_event_status_idx ON event_registrations (event_id, status, created_at, id);
-- A new date needs a new reminder.
CREATE TRIGGER events_reset_reminders AFTER UPDATE OF event_date ON events WHEN NEW.event_date <> OLD.event_date
BEGIN
  UPDATE event_registrations SET reminder_sent_at = NULL WHERE event_id = NEW.id AND reminder_sent_at IS NOT NULL;
END;

CREATE TABLE event_attendance (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  checked_in_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (checked_in_at LIKE '____-__-__T__:__:__.______Z'),
  checked_in_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  UNIQUE (event_id, profile_id)
) STRICT;
CREATE INDEX event_attendance_profile_id_idx ON event_attendance (profile_id);

CREATE TABLE event_messages (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('reminder', 'message', 'waitlist_promoted')),
  subject TEXT NOT NULL CHECK (length(subject) <= 200),
  body TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 20000),
  audience TEXT,
  recipients INTEGER NOT NULL DEFAULT 0 CHECK (recipients >= 0),
  sent_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (created_at LIKE '____-__-__T__:__:__.______Z')
) STRICT;
CREATE INDEX event_messages_event_id_idx ON event_messages (event_id, created_at DESC);

-- Addresses left on an event before there was a sign-up. Nothing writes here any more.
CREATE TABLE event_rsvps (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  email TEXT NOT NULL CHECK (instr(email, '@') > 1),
  first_name TEXT NOT NULL DEFAULT '',
  newsletter_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (newsletter_opt_in IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (created_at LIKE '____-__-__T__:__:__.______Z'),
  UNIQUE (event_id, email)
) STRICT;

-- ---------------------------------------------------------------------------
-- Points: the menu, and a list that only grows
-- ---------------------------------------------------------------------------

CREATE TABLE score_actions (
  key TEXT PRIMARY KEY NOT NULL,
  points INTEGER NOT NULL CHECK (points >= 0),
  description TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (updated_at LIKE '____-__-__T__:__:__.______Z'),
  CHECK (key <> 'admin_adjustment' OR points = 0)
) STRICT;
CREATE TRIGGER score_actions_set_updated_at AFTER UPDATE ON score_actions
BEGIN
  UPDATE score_actions SET updated_at = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') WHERE key = NEW.key;
END;

CREATE TABLE score_entries (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  profile_id TEXT NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  action_key TEXT NOT NULL REFERENCES score_actions (key),
  points INTEGER NOT NULL,
  event_id TEXT REFERENCES events (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (created_at LIKE '____-__-__T__:__:__.______Z'),
  note TEXT CHECK (length(note) <= 300),
  created_by TEXT REFERENCES "user" (id) ON DELETE SET NULL
) STRICT;
CREATE INDEX score_entries_profile_id_idx ON score_entries (profile_id);
CREATE INDEX score_entries_event_id_idx ON score_entries (event_id) WHERE event_id IS NOT NULL;
-- One-time actions count once.
CREATE UNIQUE INDEX score_entries_onetime_uidx ON score_entries (profile_id, action_key)
  WHERE event_id IS NULL AND action_key NOT IN ('admin_adjustment', 'event_attendance');

-- ---------------------------------------------------------------------------
-- Journal, texts, pictures
-- ---------------------------------------------------------------------------

CREATE TABLE posts (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  cover TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL CHECK (date LIKE '____-__-__'),
  author TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]' CHECK (json_type(tags) = 'array'),
  highlights TEXT NOT NULL DEFAULT '[]' CHECK (json_type(highlights) = 'array'),
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (created_at LIKE '____-__-__T__:__:__.______Z'),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (updated_at LIKE '____-__-__T__:__:__.______Z'),
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
  event_id TEXT REFERENCES events (id) ON DELETE SET NULL
) STRICT;
CREATE TRIGGER posts_set_updated_at AFTER UPDATE ON posts
BEGIN
  UPDATE posts SET updated_at = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') WHERE id = NEW.id;
END;

CREATE TABLE content_blocks (
  key TEXT PRIMARY KEY NOT NULL,
  items TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(items)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (updated_at LIKE '____-__-__T__:__:__.______Z')
) STRICT;
CREATE TRIGGER content_blocks_set_updated_at AFTER UPDATE ON content_blocks
BEGIN
  UPDATE content_blocks SET updated_at = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') WHERE key = NEW.key;
END;

CREATE TABLE site_media (
  key TEXT PRIMARY KEY NOT NULL CHECK (key NOT GLOB '*[^a-z.]*' AND key GLOB '[a-z]*.*[a-z]' AND instr(key, '..') = 0 AND length(key) <= 80),
  items TEXT NOT NULL CHECK (json_type(items) = 'array' AND json_array_length(items) <= 40),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (updated_at LIKE '____-__-__T__:__:__.______Z'),
  updated_by TEXT REFERENCES "user" (id) ON DELETE SET NULL
) STRICT;

-- ---------------------------------------------------------------------------
-- Mail
-- ---------------------------------------------------------------------------

CREATE TABLE newsletter_subscribers (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  email TEXT NOT NULL UNIQUE CHECK (instr(email, '@') > 1),
  first_name TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'website' CHECK (source IN ('website', 'rsvp')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (created_at LIKE '____-__-__T__:__:__.______Z')
) STRICT;

CREATE TABLE mail_settings (
  inbox TEXT PRIMARY KEY NOT NULL CHECK (inbox LIKE '_%@_%' AND inbox NOT LIKE '%@%@%' AND inbox NOT LIKE '% %' AND length(inbox) <= 200),
  notify_email TEXT CHECK (notify_email LIKE '_%@_%._%' AND notify_email NOT LIKE '%@%@%' AND notify_email NOT LIKE '% %' AND length(notify_email) <= 200),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (updated_at LIKE '____-__-__T__:__:__.______Z'),
  updated_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  signature TEXT CHECK (length(signature) <= 1000)
) STRICT;

CREATE TABLE mail_notifications (
  email_id TEXT PRIMARY KEY NOT NULL CHECK (length(email_id) <= 100),
  inbox TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (created_at LIKE '____-__-__T__:__:__.______Z')
) STRICT;

-- ---------------------------------------------------------------------------
-- Studio and Instagram
-- ---------------------------------------------------------------------------

CREATE TABLE studio_designs (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  template TEXT NOT NULL CHECK (length(template) <= 60),
  format TEXT NOT NULL CHECK (format IN ('post', 'story', 'square')),
  title TEXT NOT NULL DEFAULT '' CHECK (length(title) <= 200),
  spec TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(spec)),
  image_path TEXT NOT NULL CHECK (image_path LIKE '/%' AND length(image_path) <= 500),
  event_id TEXT REFERENCES events (id) ON DELETE SET NULL,
  caption TEXT NOT NULL DEFAULT '' CHECK (length(caption) <= 2200),
  instagram_media_id TEXT,
  posted_at TEXT CHECK (posted_at LIKE '____-__-__T__:__:__.______Z'),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (created_at LIKE '____-__-__T__:__:__.______Z'),
  created_by TEXT REFERENCES "user" (id) ON DELETE SET NULL
) STRICT;
CREATE INDEX studio_designs_created_at_idx ON studio_designs (created_at DESC);

CREATE TABLE instagram_connection (
  id INTEGER PRIMARY KEY NOT NULL DEFAULT 1 CHECK (id = 1),
  ig_user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  access_token TEXT NOT NULL,
  token_expires_at TEXT NOT NULL CHECK (token_expires_at LIKE '____-__-__T__:__:__.______Z'),
  connected_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (connected_at LIKE '____-__-__T__:__:__.______Z'),
  connected_by TEXT REFERENCES "user" (id) ON DELETE SET NULL,
  refreshed_at TEXT CHECK (refreshed_at LIKE '____-__-__T__:__:__.______Z')
) STRICT;

-- ---------------------------------------------------------------------------
-- Strava joins: consent, what was seen, and the one row that holds the lock
-- ---------------------------------------------------------------------------

CREATE TABLE strava_join_sync (
  profile_id TEXT PRIMARY KEY NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  enabled_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (enabled_at LIKE '____-__-__T__:__:__.______Z'),
  checked_at TEXT CHECK (checked_at LIKE '____-__-__T__:__:__.______Z'),
  error TEXT CHECK (length(error) <= 300)
) STRICT;
CREATE INDEX strava_join_sync_checked_at_idx ON strava_join_sync (checked_at);

CREATE TABLE strava_event_joins (
  profile_id TEXT NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (seen_at LIKE '____-__-__T__:__:__.______Z'),
  PRIMARY KEY (profile_id, event_id)
) STRICT;
CREATE INDEX strava_event_joins_event_id_idx ON strava_event_joins (event_id);

CREATE TABLE strava_join_sync_state (
  id INTEGER PRIMARY KEY NOT NULL DEFAULT 1 CHECK (id = 1),
  running_until TEXT CHECK (running_until LIKE '____-__-__T__:__:__.______Z'),
  last_run_at TEXT CHECK (last_run_at LIKE '____-__-__T__:__:__.______Z'),
  last_checked INTEGER NOT NULL DEFAULT 0,
  last_changes INTEGER NOT NULL DEFAULT 0,
  last_error TEXT CHECK (length(last_error) <= 300),
  read_usage TEXT CHECK (length(read_usage) <= 40),
  read_usage_at TEXT CHECK (read_usage_at LIKE '____-__-__T__:__:__.______Z')
) STRICT;
INSERT INTO strava_join_sync_state DEFAULT VALUES;

-- ---------------------------------------------------------------------------
-- New with this database
-- ---------------------------------------------------------------------------

-- What may leave the Worker. A missing row means off (src/db/switches.ts).
CREATE TABLE site_switches (
  key TEXT PRIMARY KEY NOT NULL,
  is_on INTEGER NOT NULL DEFAULT 0 CHECK (is_on IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (updated_at LIKE '____-__-__T__:__:__.______Z')
) STRICT;
CREATE TRIGGER site_switches_set_updated_at AFTER UPDATE ON site_switches
BEGIN
  UPDATE site_switches SET updated_at = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') WHERE key = NEW.key;
END;

-- Mails that were not sent because the switch `mail` was off. Never sent later.
CREATE TABLE mail_outbox (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  kind TEXT NOT NULL,
  recipients TEXT NOT NULL CHECK (json_type(recipients) = 'array'),
  subject TEXT NOT NULL,
  message TEXT NOT NULL CHECK (json_valid(message)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (created_at LIKE '____-__-__T__:__:__.______Z')
) STRICT;
CREATE INDEX mail_outbox_created_at_idx ON mail_outbox (created_at DESC);
