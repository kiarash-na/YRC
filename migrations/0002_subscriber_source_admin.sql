-- Adding a subscriber by hand (admin, Agent) writes the source "admin", which
-- the rule refused. SQLite changes a rule only by building the table again.
CREATE TABLE newsletter_subscribers_new (
  id TEXT PRIMARY KEY NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  email TEXT NOT NULL UNIQUE CHECK (instr(email, '@') > 1),
  first_name TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'website' CHECK (source IN ('website', 'rsvp', 'admin')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '000Z') CHECK (created_at LIKE '____-__-__T__:__:__.______Z')
) STRICT;
INSERT INTO newsletter_subscribers_new (id, email, first_name, source, created_at)
  SELECT id, email, first_name, source, created_at FROM newsletter_subscribers;
DROP TABLE newsletter_subscribers;
ALTER TABLE newsletter_subscribers_new RENAME TO newsletter_subscribers;
