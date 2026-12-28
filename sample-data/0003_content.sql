-- Invented people and events, only for the database `yrc-test` and for local
-- work (scripts/deploy.sh). Nobody here exists: every address ends in
-- example.test, every id starts with 00000000. Days count from the day this
-- file is applied. Applied files are never edited; add a new one instead.

INSERT INTO posts (id, slug, title, excerpt, cover, date, author, tags, highlights, body, status, event_id) VALUES
  ('00000000-0000-4000-800b-000000000001', 'invented-first-post', 'An invented first post', 'An invented excerpt.', '/YRC/Home/SRK09793.jpg', date('now', '+0 days'), 'Yas Rise Community', '["training", "community"]', '["/YRC/Home/SRK09793.jpg", "/YRC/Home/photo_2026-11-22_14-57-00.jpg", "/YRC/Home/photo_2026-11-22_14-57-07.jpg"]', 'Everything here is **invented**.

## A heading

Text with a [link](/events), *emphasis* and a list:

1. One
2. Two

> A quote.

```
code
```

---

The end, with ümläuts and an emoji 🏃.
', 'published', NULL),
  ('00000000-0000-4000-800b-000000000002', 'invented-second-post', 'A second one with a much longer title, so that it wraps on every card', 'An invented excerpt.', '/YRC/Home/photo_2026-11-22_14-57-00.jpg', date('now', '-7 days'), 'Yas Rise Community', '["community"]', '[]', 'Everything here is **invented**.

## A heading

Text with a [link](/events), *emphasis* and a list:

1. One
2. Two

> A quote.

```
code
```

---

The end, with ümläuts and an emoji 🏃.
', 'published', NULL),
  ('00000000-0000-4000-800b-000000000003', 'invented-third-post', 'Third, about nothing', 'An invented excerpt.', '/YRC/Home/photo_2026-11-22_14-57-07.jpg', date('now', '-14 days'), 'Yas Rise Community', '["nutrition"]', '[]', 'Everything here is **invented**.

## A heading

Text with a [link](/events), *emphasis* and a list:

1. One
2. Two

> A quote.

```
code
```

---

The end, with ümläuts and an emoji 🏃.
', 'published', NULL),
  ('00000000-0000-4000-800b-000000000004', 'invented-fourth-post', 'Fourth, still nothing', 'An invented excerpt.', '/YRC/Home/photo_2026-11-22_14-57-09.jpg', date('now', '-21 days'), 'Yas Rise Community', '["training"]', '[]', 'Everything here is **invented**.

## A heading

Text with a [link](/events), *emphasis* and a list:

1. One
2. Two

> A quote.

```
code
```

---

The end, with ümläuts and an emoji 🏃.
', 'published', NULL),
  ('00000000-0000-4000-800b-000000000005', 'draft-with-event', 'A draft about an event', 'An invented excerpt.', '/YRC/Home/photo_2026-11-22_14-57-11.jpg', date('now', '-28 days'), 'Yas Rise Community', '["community"]', '["/YRC/Home/photo_2026-11-22_14-57-07.jpg", "/YRC/Home/photo_2026-11-22_14-57-09.jpg", "/YRC/Home/photo_2026-11-22_14-57-11.jpg"]', 'Everything here is **invented**.

## A heading

Text with a [link](/events), *emphasis* and a list:

1. One
2. Two

> A quote.

```
code
```

---

The end, with ümläuts and an emoji 🏃.
', 'draft', '00000000-0000-4000-8004-000000000014'),
  ('00000000-0000-4000-800b-000000000006', 'draft-empty-cover', 'A draft without a cover', 'An invented excerpt.', '', date('now', '-35 days'), 'Yas Rise Community', '[]', '[]', 'Everything here is **invented**.

## A heading

Text with a [link](/events), *emphasis* and a list:

1. One
2. Two

> A quote.

```
code
```

---

The end, with ümläuts and an emoji 🏃.
', 'draft', NULL);
-- The texts of the events page as they were first published.
INSERT INTO content_blocks (key, items) VALUES
  ('events.course_details', '[{"title":"Format","value":"Varies by course","description":"YRC running programs are built around structured preparation, consistency and progression. The exact format is defined per course."},{"title":"Duration","value":"Varies by course","description":"Program duration depends on the course and what it builds toward. Timelines are shared together with each program."},{"title":"Participation","value":"Details announced with each program","description":"Participation details are published with each program announcement, together with everything needed to take part."}]');
INSERT INTO content_blocks (key, items) VALUES
  ('events.faqs', '[{"question":"Who is Yas Rise Community for?","answer":"YRC is for people who want to run, train, explore and grow through shared experiences and an active community."},{"question":"What kind of events does YRC offer?","answer":"YRC brings together community runs, international events, training camps, structured running programs and other shared sporting experiences."},{"question":"Do I need to be an experienced runner to join?","answer":"YRC includes experiences designed for different levels. The requirements and difficulty can vary depending on the specific event or program."},{"question":"How can I join YRC?","answer":"You can join the YRC community and explore available events and activities through the website."},{"question":"Are YRC events only about running?","answer":"Running is at the heart of YRC, but the community also includes travel, outdoor experiences, training, mobility, strength and shared activities."},{"question":"Where do YRC events take place?","answer":"YRC connects people through local and international experiences. The location depends on the specific event or program."}]');
INSERT INTO newsletter_subscribers (id, email, first_name, source, created_at) VALUES
  ('00000000-0000-4000-800c-000000000001', 'reader01@example.test', 'Jürgen', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-1 days') || '.000000Z'),
  ('00000000-0000-4000-800c-000000000002', 'reader02@example.test', 'Zoë', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-2 days') || '.000000Z'),
  ('00000000-0000-4000-800c-000000000003', 'reader03@example.test', '', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-3 days') || '.000000Z'),
  ('00000000-0000-4000-800c-000000000004', 'reader04@example.test', 'Łucja', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-4 days') || '.000000Z'),
  ('00000000-0000-4000-800c-000000000005', 'reader05@example.test', 'Öykü', 'rsvp', strftime('%Y-%m-%dT10:00:00', 'now', '-5 days') || '.000000Z'),
  ('00000000-0000-4000-800c-000000000006', 'reader06@example.test', '', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-6 days') || '.000000Z'),
  ('00000000-0000-4000-800c-000000000007', 'reader07@example.test', 'Tarek', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-7 days') || '.000000Z'),
  ('00000000-0000-4000-800c-000000000008', 'reader08@example.test', 'Ines', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-8 days') || '.000000Z'),
  ('00000000-0000-4000-800c-000000000009', 'reader09@example.test', '', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-9 days') || '.000000Z'),
  ('00000000-0000-4000-800c-00000000000a', 'reader10@example.test', 'Çağla', 'rsvp', strftime('%Y-%m-%dT10:00:00', 'now', '-10 days') || '.000000Z'),
  ('00000000-0000-4000-800c-00000000000b', 'reader11@example.test', 'Émile', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-11 days') || '.000000Z'),
  ('00000000-0000-4000-800c-00000000000c', 'reader12@example.test', '', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-12 days') || '.000000Z'),
  ('00000000-0000-4000-800c-00000000000d', 'reader13@example.test', 'Юлия', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-13 days') || '.000000Z'),
  ('00000000-0000-4000-800c-00000000000e', 'reader14@example.test', 'さくら', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-14 days') || '.000000Z'),
  ('00000000-0000-4000-800c-00000000000f', 'reader15@example.test', '', 'rsvp', strftime('%Y-%m-%dT10:00:00', 'now', '-15 days') || '.000000Z'),
  ('00000000-0000-4000-800c-000000000010', 'reader16@example.test', 'Ruben', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-16 days') || '.000000Z'),
  ('00000000-0000-4000-800c-000000000011', 'reader17@example.test', 'Fatou', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-17 days') || '.000000Z'),
  ('00000000-0000-4000-800c-000000000012', 'reader18@example.test', '', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-18 days') || '.000000Z'),
  ('00000000-0000-4000-800c-000000000013', 'reader19@example.test', 'Priya', 'website', strftime('%Y-%m-%dT10:00:00', 'now', '-19 days') || '.000000Z'),
  ('00000000-0000-4000-800c-000000000014', 'reader20@example.test', 'Änne', 'rsvp', strftime('%Y-%m-%dT10:00:00', 'now', '-20 days') || '.000000Z');
INSERT INTO mail_settings (inbox, notify_email, signature) VALUES
  ('info@yasrise.run', 'admin1@example.test', 'Invented greetings
Ada');
INSERT INTO mail_outbox (id, kind, recipients, subject, message, created_at) VALUES
  ('00000000-0000-4000-800d-000000000001', 'login', '["member10@example.test"]', 'Your invented sign-in link', '{"html": "<p>An invented mail.</p>"}', strftime('%Y-%m-%dT10:00:00', 'now', '-1 days') || '.000000Z'),
  ('00000000-0000-4000-800d-000000000002', 'event_reminder', '["member11@example.test"]', 'Tomorrow: an invented run', '{"html": "<p>See you.</p>"}', strftime('%Y-%m-%dT10:00:00', 'now', '-1 days') || '.000000Z');
