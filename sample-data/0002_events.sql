-- Invented people and events, only for the database `yrc-test` and for local
-- work (scripts/deploy.sh). Nobody here exists: every address ends in
-- example.test, every id starts with 00000000. Days count from the day this
-- file is applied. Applied files are never edited; add a new one instead.

INSERT INTO events (id, slug, title, excerpt, cover, event_date, end_date, location, city, category, registration_url, body, is_past, recurrence, start_time, duration_minutes, meeting_point, distance_km, elevation_gain_m, route_notes, what_to_bring, coach_tips, overview, capacity, route_line, gallery) VALUES
  ('00000000-0000-4000-8004-000000000001', 'full-with-waitlist', 'Full, with a waitlist', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-00.jpg', date('now', '+6 days'), NULL, 'Musterpark, north gate', 'München', 'training', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, NULL, '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', 5, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000002', 'unlimited-social', 'Unlimited social', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-07.jpg', date('now', '+9 days'), NULL, 'Musterpark, north gate', 'München', 'social', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, NULL, '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', NULL, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000003', 'route-long-run', 'Long run with a route', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-09.jpg', date('now', '+12 days'), NULL, 'Musterpark, north gate', 'München', 'long-run', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, NULL, '18:30:00', 75, 'North gate
Car park, second row', 17.25, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', 40, '[[11.59, 48.15], [11.596, 48.1516], [11.5996, 48.1556], [11.5984, 48.1604], [11.593, 48.162], [11.5876, 48.1588], [11.587, 48.154], [11.59, 48.15]]', '[{"src": "/YRC/Home/SRK09793.jpg", "type": "image", "alt": "Invented gallery"}, {"src": "/YRC/Home/photo_2026-11-22_14-57-00.jpg", "type": "image", "alt": "Invented gallery"}, {"src": "/YRC/Home/photo_2026-11-22_14-57-07.jpg", "type": "image", "alt": "Invented gallery"}, {"src": "/YRC/Home/photo_2026-11-22_14-57-09.jpg", "type": "image", "alt": "Invented gallery"}]'),
  ('00000000-0000-4000-8004-000000000004', 'camp-three-days', 'Camp over three days', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-11.jpg', date('now', '+30 days'), date('now', '+32 days'), 'Musterpark, north gate', 'München', 'camp', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, NULL, '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', 20, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000005', 'today-run', 'Run of today', 'An invented event to try things out.', '/YRC/Community/photo_2026-11-16_18-56-58.jpg', date('now', '+0 days'), NULL, 'Musterpark, north gate', 'München', 'community-run', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, NULL, '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', NULL, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000006', 'strava-linked', 'Linked with Strava', 'An invented event to try things out.', '/YRC/Home/SRK09793.jpg', date('now', '+15 days'), NULL, 'Musterpark, north gate', 'München', 'trail', 'https://www.strava.com/clubs/1/group_events/990001', '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, NULL, '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', NULL, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000007', 'one-place-left', 'One place left', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-00.jpg', date('now', '+20 days'), NULL, 'Musterpark, north gate', 'München', 'drills', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, NULL, '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', 3, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000008', 'tuesday-intervals-' || strftime('%Y%m%d', 'now', '+3 days'), 'Tuesday intervals', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-07.jpg', date('now', '+3 days'), NULL, 'Musterpark, north gate', 'München', 'training', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, 'weekly', '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', 25, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000009', 'tuesday-intervals-' || strftime('%Y%m%d', 'now', '+10 days'), 'Tuesday intervals', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-09.jpg', date('now', '+10 days'), NULL, 'Musterpark, north gate', 'München', 'training', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, 'weekly', '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', 25, NULL, '[]'),
  ('00000000-0000-4000-8004-00000000000a', 'tuesday-intervals-' || strftime('%Y%m%d', 'now', '+17 days'), 'Tuesday intervals', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-11.jpg', date('now', '+17 days'), NULL, 'Musterpark, north gate', 'München', 'training', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, 'weekly', '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', 25, NULL, '[]'),
  ('00000000-0000-4000-8004-00000000000b', 'tuesday-intervals-' || strftime('%Y%m%d', 'now', '+24 days'), 'Tuesday intervals', 'An invented event to try things out.', '/YRC/Community/photo_2026-11-16_18-56-58.jpg', date('now', '+24 days'), NULL, 'Musterpark, north gate', 'München', 'training', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, 'weekly', '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', 25, NULL, '[]'),
  ('00000000-0000-4000-8004-00000000000c', 'tuesday-intervals-' || strftime('%Y%m%d', 'now', '+31 days'), 'Tuesday intervals', 'An invented event to try things out.', '/YRC/Home/SRK09793.jpg', date('now', '+31 days'), NULL, 'Musterpark, north gate', 'München', 'training', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, 'weekly', '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', 25, NULL, '[]'),
  ('00000000-0000-4000-8004-00000000000d', 'tuesday-intervals-' || strftime('%Y%m%d', 'now', '+38 days'), 'Tuesday intervals', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-00.jpg', date('now', '+38 days'), NULL, 'Musterpark, north gate', 'München', 'training', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, 'weekly', '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', 25, NULL, '[]');
INSERT INTO events (id, slug, title, excerpt, cover, event_date, end_date, location, city, category, registration_url, body, is_past, recurrence, start_time, duration_minutes, meeting_point, distance_km, elevation_gain_m, route_notes, what_to_bring, coach_tips, overview, capacity, route_line, gallery) VALUES
  ('00000000-0000-4000-8004-00000000000e', 'sunday-easy-run-' || strftime('%Y%m%d', 'now', '+5 days'), 'Sunday easy run, with a very long title that has to wrap onto several lines on a small phone', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-07.jpg', date('now', '+5 days'), NULL, 'Musterpark, north gate', 'München', 'community-run', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, 'weekly', '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', NULL, NULL, '[]'),
  ('00000000-0000-4000-8004-00000000000f', 'sunday-easy-run-' || strftime('%Y%m%d', 'now', '+12 days'), 'Sunday easy run, with a very long title that has to wrap onto several lines on a small phone', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-09.jpg', date('now', '+12 days'), NULL, 'Musterpark, north gate', 'München', 'community-run', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, 'weekly', '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', NULL, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000010', 'sunday-easy-run-' || strftime('%Y%m%d', 'now', '+19 days'), 'Sunday easy run, with a very long title that has to wrap onto several lines on a small phone', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-11.jpg', date('now', '+19 days'), NULL, 'Musterpark, north gate', 'München', 'community-run', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, 'weekly', '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', NULL, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000011', 'sunday-easy-run-' || strftime('%Y%m%d', 'now', '+26 days'), 'Sunday easy run, with a very long title that has to wrap onto several lines on a small phone', 'An invented event to try things out.', '/YRC/Community/photo_2026-11-16_18-56-58.jpg', date('now', '+26 days'), NULL, 'Musterpark, north gate', 'München', 'community-run', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, 'weekly', '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', NULL, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000012', 'sunday-easy-run-' || strftime('%Y%m%d', 'now', '+33 days'), 'Sunday easy run, with a very long title that has to wrap onto several lines on a small phone', 'An invented event to try things out.', '/YRC/Home/SRK09793.jpg', date('now', '+33 days'), NULL, 'Musterpark, north gate', 'München', 'community-run', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, 'weekly', '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', NULL, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000013', 'sunday-easy-run-' || strftime('%Y%m%d', 'now', '+40 days'), 'Sunday easy run, with a very long title that has to wrap onto several lines on a small phone', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-00.jpg', date('now', '+40 days'), NULL, 'Musterpark, north gate', 'München', 'community-run', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 0, 'weekly', '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', NULL, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000014', 'past-race', 'Race of the past', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-07.jpg', date('now', '-10 days'), NULL, 'Musterpark, north gate', 'München', 'race', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 1, NULL, '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', NULL, NULL, '[{"src": "/YRC/Home/SRK09793.jpg", "type": "image", "alt": "Invented gallery"}, {"src": "/YRC/Home/photo_2026-11-22_14-57-00.jpg", "type": "image", "alt": "Invented gallery"}, {"src": "/YRC/Home/photo_2026-11-22_14-57-07.jpg", "type": "image", "alt": "Invented gallery"}, {"src": "/YRC/Home/photo_2026-11-22_14-57-09.jpg", "type": "image", "alt": "Invented gallery"}]'),
  ('00000000-0000-4000-8004-000000000015', 'past-swim', 'Swim of the past', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-09.jpg', date('now', '-30 days'), NULL, 'Musterpark, north gate', 'München', 'swim', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 1, NULL, '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', 30, NULL, '[{"src": "/YRC/Home/SRK09793.jpg", "type": "image", "alt": "Invented gallery"}, {"src": "/YRC/Home/photo_2026-11-22_14-57-00.jpg", "type": "image", "alt": "Invented gallery"}, {"src": "/YRC/Home/photo_2026-11-22_14-57-07.jpg", "type": "image", "alt": "Invented gallery"}, {"src": "/YRC/Home/photo_2026-11-22_14-57-09.jpg", "type": "image", "alt": "Invented gallery"}]'),
  ('00000000-0000-4000-8004-000000000016', 'past-trail', 'Trail of the past', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-11.jpg', date('now', '-50 days'), NULL, 'Musterpark, north gate', 'München', 'trail', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 1, NULL, '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', NULL, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000017', 'past-social', 'Social of the past', 'An invented event to try things out.', '/YRC/Community/photo_2026-11-16_18-56-58.jpg', date('now', '-70 days'), NULL, 'Musterpark, north gate', 'München', 'social', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 1, NULL, '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', 30, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000018', 'past-training', 'Training of the past', 'An invented event to try things out.', '/YRC/Home/SRK09793.jpg', date('now', '-90 days'), NULL, 'Musterpark, north gate', 'München', 'training', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 1, NULL, '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', NULL, NULL, '[]'),
  ('00000000-0000-4000-8004-000000000019', 'past-run', 'Run of the past', 'An invented event to try things out.', '/YRC/Home/photo_2026-11-22_14-57-00.jpg', date('now', '-110 days'), NULL, 'Musterpark, north gate', 'München', 'community-run', NULL, '## Before you come

This event is **invented**. It shows how a text looks:

- a list
- with a [link](/community)

> And a quote.

| Pace | Group |
|---|---|
| 6:00 | A |
| 7:00 | B |
', 1, NULL, '18:30:00', 75, 'North gate
Car park, second row', 8.5, 40, 'Flat, gravel paths.', 'Water and a light jacket.', 'Start slower than you think.', '**What:** an easy invented run
**Where:** Musterpark', 30, NULL, '[]');
INSERT INTO event_checkin_tokens (id, event_id, token) VALUES
  ('00000000-0000-4000-8005-000000000001', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8006-000000000001'),
  ('00000000-0000-4000-8005-000000000002', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8006-000000000002'),
  ('00000000-0000-4000-8005-000000000003', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8006-000000000003'),
  ('00000000-0000-4000-8005-000000000004', '00000000-0000-4000-8004-000000000004', '00000000-0000-4000-8006-000000000004'),
  ('00000000-0000-4000-8005-000000000005', '00000000-0000-4000-8004-000000000005', '00000000-0000-4000-8006-000000000005'),
  ('00000000-0000-4000-8005-000000000006', '00000000-0000-4000-8004-000000000006', '00000000-0000-4000-8006-000000000006'),
  ('00000000-0000-4000-8005-000000000007', '00000000-0000-4000-8004-000000000007', '00000000-0000-4000-8006-000000000007'),
  ('00000000-0000-4000-8005-000000000008', '00000000-0000-4000-8004-000000000008', '00000000-0000-4000-8006-000000000008'),
  ('00000000-0000-4000-8005-000000000009', '00000000-0000-4000-8004-000000000009', '00000000-0000-4000-8006-000000000009'),
  ('00000000-0000-4000-8005-00000000000a', '00000000-0000-4000-8004-00000000000a', '00000000-0000-4000-8006-00000000000a'),
  ('00000000-0000-4000-8005-00000000000b', '00000000-0000-4000-8004-00000000000b', '00000000-0000-4000-8006-00000000000b'),
  ('00000000-0000-4000-8005-00000000000c', '00000000-0000-4000-8004-00000000000c', '00000000-0000-4000-8006-00000000000c'),
  ('00000000-0000-4000-8005-00000000000d', '00000000-0000-4000-8004-00000000000d', '00000000-0000-4000-8006-00000000000d'),
  ('00000000-0000-4000-8005-00000000000e', '00000000-0000-4000-8004-00000000000e', '00000000-0000-4000-8006-00000000000e'),
  ('00000000-0000-4000-8005-00000000000f', '00000000-0000-4000-8004-00000000000f', '00000000-0000-4000-8006-00000000000f'),
  ('00000000-0000-4000-8005-000000000010', '00000000-0000-4000-8004-000000000010', '00000000-0000-4000-8006-000000000010'),
  ('00000000-0000-4000-8005-000000000011', '00000000-0000-4000-8004-000000000011', '00000000-0000-4000-8006-000000000011'),
  ('00000000-0000-4000-8005-000000000012', '00000000-0000-4000-8004-000000000012', '00000000-0000-4000-8006-000000000012'),
  ('00000000-0000-4000-8005-000000000013', '00000000-0000-4000-8004-000000000013', '00000000-0000-4000-8006-000000000013'),
  ('00000000-0000-4000-8005-000000000014', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8006-000000000014'),
  ('00000000-0000-4000-8005-000000000015', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8006-000000000015'),
  ('00000000-0000-4000-8005-000000000016', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8006-000000000016'),
  ('00000000-0000-4000-8005-000000000017', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8006-000000000017'),
  ('00000000-0000-4000-8005-000000000018', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8006-000000000018'),
  ('00000000-0000-4000-8005-000000000019', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8006-000000000019');
INSERT INTO event_registrations (id, event_id, profile_id, created_at, status) VALUES
  ('00000000-0000-4000-8007-000000000001', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8001-00000000000a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000001Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000002', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8001-00000000000b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000002Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000003', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8001-00000000000c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000003Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000004', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8001-00000000000d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000004Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000005', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8001-00000000000e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000005Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000006', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000006Z', 'waitlisted'),
  ('00000000-0000-4000-8007-000000000007', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000007Z', 'waitlisted'),
  ('00000000-0000-4000-8007-000000000008', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000008Z', 'waitlisted'),
  ('00000000-0000-4000-8007-000000000009', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000009Z', 'waitlisted'),
  ('00000000-0000-4000-8007-00000000000a', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000010Z', 'waitlisted'),
  ('00000000-0000-4000-8007-00000000000b', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000011Z', 'waitlisted'),
  ('00000000-0000-4000-8007-00000000000c', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000012Z', 'waitlisted'),
  ('00000000-0000-4000-8007-00000000000d', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000013Z', 'waitlisted'),
  ('00000000-0000-4000-8007-00000000000e', '00000000-0000-4000-8004-000000000001', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000014Z', 'waitlisted'),
  ('00000000-0000-4000-8007-00000000000f', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000015Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000010', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000016Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000011', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000017Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000012', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000018Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000013', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000018', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000019Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000014', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000019', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000020Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000015', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-00000000001a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000021Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000016', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-00000000001b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000022Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000017', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-00000000001c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000023Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000018', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-00000000001d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000024Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000019', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-00000000001e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000025Z', 'confirmed');
INSERT INTO event_registrations (id, event_id, profile_id, created_at, status) VALUES
  ('00000000-0000-4000-8007-00000000001a', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-00000000001f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000026Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000001b', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000020', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000027Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000001c', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000021', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000028Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000001d', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000022', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000029Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000001e', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000023', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000030Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000001f', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000024', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000031Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000020', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000025', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000032Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000021', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000026', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000033Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000022', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000027', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000034Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000023', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000028', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000035Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000024', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-000000000029', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000036Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000025', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-00000000002a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000037Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000026', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-00000000002b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000038Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000027', '00000000-0000-4000-8004-000000000002', '00000000-0000-4000-8001-00000000002c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000039Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000028', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-000000000008', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000040Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000029', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-000000000009', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000041Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000002a', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-00000000000a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000042Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000002b', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-00000000000b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000043Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000002c', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-00000000000c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000044Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000002d', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-00000000000d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000045Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000002e', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-00000000000e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000046Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000002f', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000047Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000030', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000048Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000031', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000049Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000032', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000050Z', 'confirmed');
INSERT INTO event_registrations (id, event_id, profile_id, created_at, status) VALUES
  ('00000000-0000-4000-8007-000000000033', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000051Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000034', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000052Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000035', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000053Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000036', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000054Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000037', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000055Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000038', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-000000000018', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000056Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000039', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-000000000019', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000057Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000003a', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-00000000001a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000058Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000003b', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-00000000001b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000059Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000003c', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-00000000001c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000060Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000003d', '00000000-0000-4000-8004-000000000003', '00000000-0000-4000-8001-00000000001d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000061Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000003e', '00000000-0000-4000-8004-000000000004', '00000000-0000-4000-8001-00000000001e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000062Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000003f', '00000000-0000-4000-8004-000000000004', '00000000-0000-4000-8001-00000000001f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000063Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000040', '00000000-0000-4000-8004-000000000004', '00000000-0000-4000-8001-000000000020', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000064Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000041', '00000000-0000-4000-8004-000000000004', '00000000-0000-4000-8001-000000000021', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000065Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000042', '00000000-0000-4000-8004-000000000004', '00000000-0000-4000-8001-000000000022', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000066Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000043', '00000000-0000-4000-8004-000000000004', '00000000-0000-4000-8001-000000000023', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000067Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000044', '00000000-0000-4000-8004-000000000004', '00000000-0000-4000-8001-000000000024', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000068Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000045', '00000000-0000-4000-8004-000000000004', '00000000-0000-4000-8001-000000000025', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000069Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000046', '00000000-0000-4000-8004-000000000004', '00000000-0000-4000-8001-000000000026', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000070Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000047', '00000000-0000-4000-8004-000000000004', '00000000-0000-4000-8001-000000000027', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000071Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000048', '00000000-0000-4000-8004-000000000004', '00000000-0000-4000-8001-000000000028', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000072Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000049', '00000000-0000-4000-8004-000000000005', '00000000-0000-4000-8001-000000000008', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000073Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000004a', '00000000-0000-4000-8004-000000000005', '00000000-0000-4000-8001-000000000009', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000074Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000004b', '00000000-0000-4000-8004-000000000005', '00000000-0000-4000-8001-00000000000a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000075Z', 'confirmed');
INSERT INTO event_registrations (id, event_id, profile_id, created_at, status) VALUES
  ('00000000-0000-4000-8007-00000000004c', '00000000-0000-4000-8004-000000000005', '00000000-0000-4000-8001-00000000000b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000076Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000004d', '00000000-0000-4000-8004-000000000005', '00000000-0000-4000-8001-00000000000c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000077Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000004e', '00000000-0000-4000-8004-000000000005', '00000000-0000-4000-8001-00000000000d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000078Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000004f', '00000000-0000-4000-8004-000000000005', '00000000-0000-4000-8001-00000000000e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000079Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000050', '00000000-0000-4000-8004-000000000005', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000080Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000051', '00000000-0000-4000-8004-000000000005', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000081Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000052', '00000000-0000-4000-8004-000000000005', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000082Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000053', '00000000-0000-4000-8004-000000000005', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000083Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000054', '00000000-0000-4000-8004-000000000005', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000084Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000055', '00000000-0000-4000-8004-000000000006', '00000000-0000-4000-8001-00000000000a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000085Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000056', '00000000-0000-4000-8004-000000000006', '00000000-0000-4000-8001-000000000030', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000086Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000057', '00000000-0000-4000-8004-000000000006', '00000000-0000-4000-8001-000000000032', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000087Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000058', '00000000-0000-4000-8004-000000000007', '00000000-0000-4000-8001-000000000001', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000088Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000059', '00000000-0000-4000-8004-000000000007', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000089Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000005a', '00000000-0000-4000-8004-000000000008', '00000000-0000-4000-8001-00000000001c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000090Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000005b', '00000000-0000-4000-8004-000000000008', '00000000-0000-4000-8001-00000000001d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000091Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000005c', '00000000-0000-4000-8004-000000000008', '00000000-0000-4000-8001-00000000001e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000092Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000005d', '00000000-0000-4000-8004-000000000008', '00000000-0000-4000-8001-00000000001f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000093Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000005e', '00000000-0000-4000-8004-000000000008', '00000000-0000-4000-8001-000000000020', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000094Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000005f', '00000000-0000-4000-8004-000000000008', '00000000-0000-4000-8001-000000000021', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000095Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000060', '00000000-0000-4000-8004-000000000008', '00000000-0000-4000-8001-000000000022', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000096Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000061', '00000000-0000-4000-8004-000000000008', '00000000-0000-4000-8001-000000000023', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000097Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000062', '00000000-0000-4000-8004-000000000009', '00000000-0000-4000-8001-00000000001d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000098Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000063', '00000000-0000-4000-8004-000000000009', '00000000-0000-4000-8001-00000000001e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000099Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000064', '00000000-0000-4000-8004-000000000009', '00000000-0000-4000-8001-00000000001f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000100Z', 'confirmed');
INSERT INTO event_registrations (id, event_id, profile_id, created_at, status) VALUES
  ('00000000-0000-4000-8007-000000000065', '00000000-0000-4000-8004-000000000009', '00000000-0000-4000-8001-000000000020', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000101Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000066', '00000000-0000-4000-8004-000000000009', '00000000-0000-4000-8001-000000000021', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000102Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000067', '00000000-0000-4000-8004-000000000009', '00000000-0000-4000-8001-000000000022', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000103Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000068', '00000000-0000-4000-8004-000000000009', '00000000-0000-4000-8001-000000000023', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000104Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000069', '00000000-0000-4000-8004-000000000009', '00000000-0000-4000-8001-000000000024', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000105Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000006a', '00000000-0000-4000-8004-00000000000a', '00000000-0000-4000-8001-00000000001e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000106Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000006b', '00000000-0000-4000-8004-00000000000a', '00000000-0000-4000-8001-00000000001f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000107Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000006c', '00000000-0000-4000-8004-00000000000a', '00000000-0000-4000-8001-000000000020', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000108Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000006d', '00000000-0000-4000-8004-00000000000a', '00000000-0000-4000-8001-000000000021', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000109Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000006e', '00000000-0000-4000-8004-00000000000a', '00000000-0000-4000-8001-000000000022', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000110Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000006f', '00000000-0000-4000-8004-00000000000a', '00000000-0000-4000-8001-000000000023', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000111Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000070', '00000000-0000-4000-8004-00000000000a', '00000000-0000-4000-8001-000000000024', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000112Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000071', '00000000-0000-4000-8004-00000000000a', '00000000-0000-4000-8001-000000000025', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000113Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000072', '00000000-0000-4000-8004-00000000000b', '00000000-0000-4000-8001-00000000001f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000114Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000073', '00000000-0000-4000-8004-00000000000b', '00000000-0000-4000-8001-000000000020', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000115Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000074', '00000000-0000-4000-8004-00000000000b', '00000000-0000-4000-8001-000000000021', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000116Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000075', '00000000-0000-4000-8004-00000000000b', '00000000-0000-4000-8001-000000000022', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000117Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000076', '00000000-0000-4000-8004-00000000000b', '00000000-0000-4000-8001-000000000023', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000118Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000077', '00000000-0000-4000-8004-00000000000b', '00000000-0000-4000-8001-000000000024', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000119Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000078', '00000000-0000-4000-8004-00000000000b', '00000000-0000-4000-8001-000000000025', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000120Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000079', '00000000-0000-4000-8004-00000000000b', '00000000-0000-4000-8001-000000000026', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000121Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000007a', '00000000-0000-4000-8004-00000000000c', '00000000-0000-4000-8001-000000000020', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000122Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000007b', '00000000-0000-4000-8004-00000000000c', '00000000-0000-4000-8001-000000000021', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000123Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000007c', '00000000-0000-4000-8004-00000000000c', '00000000-0000-4000-8001-000000000022', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000124Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000007d', '00000000-0000-4000-8004-00000000000c', '00000000-0000-4000-8001-000000000023', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000125Z', 'confirmed');
INSERT INTO event_registrations (id, event_id, profile_id, created_at, status) VALUES
  ('00000000-0000-4000-8007-00000000007e', '00000000-0000-4000-8004-00000000000c', '00000000-0000-4000-8001-000000000024', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000126Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000007f', '00000000-0000-4000-8004-00000000000c', '00000000-0000-4000-8001-000000000025', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000127Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000080', '00000000-0000-4000-8004-00000000000c', '00000000-0000-4000-8001-000000000026', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000128Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000081', '00000000-0000-4000-8004-00000000000c', '00000000-0000-4000-8001-000000000027', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000129Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000082', '00000000-0000-4000-8004-00000000000d', '00000000-0000-4000-8001-000000000021', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000130Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000083', '00000000-0000-4000-8004-00000000000d', '00000000-0000-4000-8001-000000000022', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000131Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000084', '00000000-0000-4000-8004-00000000000d', '00000000-0000-4000-8001-000000000023', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000132Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000085', '00000000-0000-4000-8004-00000000000d', '00000000-0000-4000-8001-000000000024', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000133Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000086', '00000000-0000-4000-8004-00000000000d', '00000000-0000-4000-8001-000000000025', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000134Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000087', '00000000-0000-4000-8004-00000000000d', '00000000-0000-4000-8001-000000000026', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000135Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000088', '00000000-0000-4000-8004-00000000000d', '00000000-0000-4000-8001-000000000027', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000136Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000089', '00000000-0000-4000-8004-00000000000d', '00000000-0000-4000-8001-000000000028', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000137Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000008a', '00000000-0000-4000-8004-00000000000e', '00000000-0000-4000-8001-000000000022', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000138Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000008b', '00000000-0000-4000-8004-00000000000e', '00000000-0000-4000-8001-000000000023', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000139Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000008c', '00000000-0000-4000-8004-00000000000e', '00000000-0000-4000-8001-000000000024', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000140Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000008d', '00000000-0000-4000-8004-00000000000e', '00000000-0000-4000-8001-000000000025', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000141Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000008e', '00000000-0000-4000-8004-00000000000e', '00000000-0000-4000-8001-000000000026', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000142Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000008f', '00000000-0000-4000-8004-00000000000e', '00000000-0000-4000-8001-000000000027', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000143Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000090', '00000000-0000-4000-8004-00000000000e', '00000000-0000-4000-8001-000000000028', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000144Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000091', '00000000-0000-4000-8004-00000000000e', '00000000-0000-4000-8001-000000000029', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000145Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000092', '00000000-0000-4000-8004-00000000000f', '00000000-0000-4000-8001-000000000023', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000146Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000093', '00000000-0000-4000-8004-00000000000f', '00000000-0000-4000-8001-000000000024', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000147Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000094', '00000000-0000-4000-8004-00000000000f', '00000000-0000-4000-8001-000000000025', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000148Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000095', '00000000-0000-4000-8004-00000000000f', '00000000-0000-4000-8001-000000000026', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000149Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000096', '00000000-0000-4000-8004-00000000000f', '00000000-0000-4000-8001-000000000027', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000150Z', 'confirmed');
INSERT INTO event_registrations (id, event_id, profile_id, created_at, status) VALUES
  ('00000000-0000-4000-8007-000000000097', '00000000-0000-4000-8004-00000000000f', '00000000-0000-4000-8001-000000000028', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000151Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000098', '00000000-0000-4000-8004-00000000000f', '00000000-0000-4000-8001-000000000029', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000152Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000099', '00000000-0000-4000-8004-00000000000f', '00000000-0000-4000-8001-00000000002a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000153Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000009a', '00000000-0000-4000-8004-000000000010', '00000000-0000-4000-8001-000000000024', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000154Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000009b', '00000000-0000-4000-8004-000000000010', '00000000-0000-4000-8001-000000000025', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000155Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000009c', '00000000-0000-4000-8004-000000000010', '00000000-0000-4000-8001-000000000026', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000156Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000009d', '00000000-0000-4000-8004-000000000010', '00000000-0000-4000-8001-000000000027', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000157Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000009e', '00000000-0000-4000-8004-000000000010', '00000000-0000-4000-8001-000000000028', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000158Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000009f', '00000000-0000-4000-8004-000000000010', '00000000-0000-4000-8001-000000000029', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000159Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000a0', '00000000-0000-4000-8004-000000000010', '00000000-0000-4000-8001-00000000002a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000160Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000a1', '00000000-0000-4000-8004-000000000010', '00000000-0000-4000-8001-00000000002b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000161Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000a2', '00000000-0000-4000-8004-000000000011', '00000000-0000-4000-8001-000000000025', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000162Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000a3', '00000000-0000-4000-8004-000000000011', '00000000-0000-4000-8001-000000000026', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000163Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000a4', '00000000-0000-4000-8004-000000000011', '00000000-0000-4000-8001-000000000027', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000164Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000a5', '00000000-0000-4000-8004-000000000011', '00000000-0000-4000-8001-000000000028', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000165Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000a6', '00000000-0000-4000-8004-000000000011', '00000000-0000-4000-8001-000000000029', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000166Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000a7', '00000000-0000-4000-8004-000000000011', '00000000-0000-4000-8001-00000000002a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000167Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000a8', '00000000-0000-4000-8004-000000000011', '00000000-0000-4000-8001-00000000002b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000168Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000a9', '00000000-0000-4000-8004-000000000011', '00000000-0000-4000-8001-00000000002c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000169Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000aa', '00000000-0000-4000-8004-000000000012', '00000000-0000-4000-8001-000000000026', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000170Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000ab', '00000000-0000-4000-8004-000000000012', '00000000-0000-4000-8001-000000000027', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000171Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000ac', '00000000-0000-4000-8004-000000000012', '00000000-0000-4000-8001-000000000028', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000172Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000ad', '00000000-0000-4000-8004-000000000012', '00000000-0000-4000-8001-000000000029', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000173Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000ae', '00000000-0000-4000-8004-000000000012', '00000000-0000-4000-8001-00000000002a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000174Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000af', '00000000-0000-4000-8004-000000000012', '00000000-0000-4000-8001-00000000002b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000175Z', 'confirmed');
INSERT INTO event_registrations (id, event_id, profile_id, created_at, status) VALUES
  ('00000000-0000-4000-8007-0000000000b0', '00000000-0000-4000-8004-000000000012', '00000000-0000-4000-8001-00000000002c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000176Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000b1', '00000000-0000-4000-8004-000000000012', '00000000-0000-4000-8001-00000000002d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000177Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000b2', '00000000-0000-4000-8004-000000000013', '00000000-0000-4000-8001-000000000027', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000178Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000b3', '00000000-0000-4000-8004-000000000013', '00000000-0000-4000-8001-000000000028', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000179Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000b4', '00000000-0000-4000-8004-000000000013', '00000000-0000-4000-8001-000000000029', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000180Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000b5', '00000000-0000-4000-8004-000000000013', '00000000-0000-4000-8001-00000000002a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000181Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000b6', '00000000-0000-4000-8004-000000000013', '00000000-0000-4000-8001-00000000002b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000182Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000b7', '00000000-0000-4000-8004-000000000013', '00000000-0000-4000-8001-00000000002c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000183Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000b8', '00000000-0000-4000-8004-000000000013', '00000000-0000-4000-8001-00000000002d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000184Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000b9', '00000000-0000-4000-8004-000000000013', '00000000-0000-4000-8001-00000000002e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000185Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000ba', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000000a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000186Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000bb', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000000b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000187Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000bc', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000000c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000188Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000bd', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000000d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000189Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000be', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000000e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000190Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000bf', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000191Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000c0', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000192Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000c1', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000193Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000c2', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000194Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000c3', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000195Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000c4', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000196Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000c5', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000197Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000c6', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000198Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000c7', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000199Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000c8', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000018', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000200Z', 'confirmed');
INSERT INTO event_registrations (id, event_id, profile_id, created_at, status) VALUES
  ('00000000-0000-4000-8007-0000000000c9', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000019', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000201Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000ca', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000001a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000202Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000cb', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000001b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000203Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000cc', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000001c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000204Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000cd', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000001d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000205Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000ce', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000001e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000206Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000cf', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000001f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000207Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000d0', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000000b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000208Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000d1', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000000c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000209Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000d2', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000000d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000210Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000d3', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000000e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000211Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000d4', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000212Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000d5', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000213Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000d6', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000214Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000d7', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000215Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000d8', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000216Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000d9', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000217Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000da', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000218Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000db', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000219Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000dc', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000220Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000dd', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000018', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000221Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000de', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000019', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000222Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000df', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000001a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000223Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000e0', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000001b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000224Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000e1', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000001c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000225Z', 'confirmed');
INSERT INTO event_registrations (id, event_id, profile_id, created_at, status) VALUES
  ('00000000-0000-4000-8007-0000000000e2', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000001d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000226Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000e3', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000001e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000227Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000e4', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000001f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000228Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000e5', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000020', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000229Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000e6', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000000c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000230Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000e7', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000000d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000231Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000e8', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000000e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000232Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000e9', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000233Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000ea', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000234Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000eb', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000235Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000ec', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000236Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000ed', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000237Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000ee', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000238Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000ef', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000239Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000f0', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000240Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000f1', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000241Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000f2', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000018', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000242Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000f3', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000019', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000243Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000f4', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000001a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000244Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000f5', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000001b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000245Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000f6', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000001c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000246Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000f7', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000001d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000247Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000f8', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000001e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000248Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000f9', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000001f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000249Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000fa', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000020', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000250Z', 'confirmed');
INSERT INTO event_registrations (id, event_id, profile_id, created_at, status) VALUES
  ('00000000-0000-4000-8007-0000000000fb', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000021', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000251Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000fc', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000000d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000252Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000fd', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000000e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000253Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000fe', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000254Z', 'confirmed'),
  ('00000000-0000-4000-8007-0000000000ff', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000255Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000100', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000256Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000101', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000257Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000102', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000258Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000103', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000259Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000104', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000260Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000105', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000261Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000106', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000262Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000107', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000018', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000263Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000108', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000019', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000264Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000109', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000001a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000265Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000010a', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000001b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000266Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000010b', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000001c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000267Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000010c', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000001d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000268Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000010d', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000001e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000269Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000010e', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000001f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000270Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000010f', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000020', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000271Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000110', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000021', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000272Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000111', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000022', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000273Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000112', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000000e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000274Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000113', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000275Z', 'confirmed');
INSERT INTO event_registrations (id, event_id, profile_id, created_at, status) VALUES
  ('00000000-0000-4000-8007-000000000114', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000276Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000115', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000277Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000116', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000278Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000117', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000279Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000118', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000280Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000119', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000281Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000011a', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000282Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000011b', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000283Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000011c', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000018', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000284Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000011d', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000019', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000285Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000011e', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000001a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000286Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000011f', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000001b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000287Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000120', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000001c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000288Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000121', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000001d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000289Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000122', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000001e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000290Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000123', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000001f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000291Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000124', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000020', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000292Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000125', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000021', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000293Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000126', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000022', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000294Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000127', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000023', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000295Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000128', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000296Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000129', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000297Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000012a', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000298Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000012b', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000299Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000012c', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000300Z', 'confirmed');
INSERT INTO event_registrations (id, event_id, profile_id, created_at, status) VALUES
  ('00000000-0000-4000-8007-00000000012d', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000301Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000012e', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000302Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000012f', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000303Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000130', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000304Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000131', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000018', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000305Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000132', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000019', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000306Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000133', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-00000000001a', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000307Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000134', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-00000000001b', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000308Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000135', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-00000000001c', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000309Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000136', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-00000000001d', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000310Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000137', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-00000000001e', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000311Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000138', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-00000000001f', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000312Z', 'confirmed'),
  ('00000000-0000-4000-8007-000000000139', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000020', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000313Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000013a', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000021', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000314Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000013b', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000022', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000315Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000013c', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000023', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000316Z', 'confirmed'),
  ('00000000-0000-4000-8007-00000000013d', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000024', strftime('%Y-%m-%dT12:00:00', 'now', '-5 days') || '.000317Z', 'confirmed');
INSERT INTO score_actions (key, points, description, is_active) VALUES
  ('admin_adjustment', 0, 'Points by hand', 1),
  ('event_attendance', 10, 'Checked in at an event', 1),
  ('newsletter_subscribe', 1, 'Subscribed to the newsletter', 1),
  ('strava_connect', 1, 'Connected a Strava account', 1),
  ('profile_complete', 1, 'Completed the profile', 1);
INSERT INTO event_attendance (id, event_id, profile_id, checked_in_at, checked_in_by) VALUES
  ('00000000-0000-4000-8008-000000000001', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000000a', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000010Z', NULL),
  ('00000000-0000-4000-8008-000000000002', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000000b', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000011Z', NULL),
  ('00000000-0000-4000-8008-000000000003', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000000c', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000012Z', NULL),
  ('00000000-0000-4000-8008-000000000004', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000000d', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000013Z', NULL),
  ('00000000-0000-4000-8008-000000000005', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000000e', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000014Z', NULL),
  ('00000000-0000-4000-8008-000000000006', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000015Z', NULL),
  ('00000000-0000-4000-8008-000000000007', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000016Z', NULL),
  ('00000000-0000-4000-8008-000000000008', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000017Z', NULL),
  ('00000000-0000-4000-8008-000000000009', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000018Z', '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8008-00000000000a', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000019Z', NULL),
  ('00000000-0000-4000-8008-00000000000b', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000020Z', NULL),
  ('00000000-0000-4000-8008-00000000000c', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000021Z', NULL),
  ('00000000-0000-4000-8008-00000000000d', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000022Z', NULL),
  ('00000000-0000-4000-8008-00000000000e', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000023Z', NULL),
  ('00000000-0000-4000-8008-00000000000f', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000024Z', NULL),
  ('00000000-0000-4000-8008-000000000010', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000025Z', NULL),
  ('00000000-0000-4000-8008-000000000011', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000001a', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000026Z', NULL),
  ('00000000-0000-4000-8008-000000000012', '00000000-0000-4000-8004-000000000014', '00000000-0000-4000-8001-00000000001b', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000027Z', '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8008-000000000013', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000000b', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000011Z', NULL),
  ('00000000-0000-4000-8008-000000000014', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000000c', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000012Z', NULL),
  ('00000000-0000-4000-8008-000000000015', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000000d', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000013Z', NULL),
  ('00000000-0000-4000-8008-000000000016', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000000e', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000014Z', NULL),
  ('00000000-0000-4000-8008-000000000017', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000015Z', NULL),
  ('00000000-0000-4000-8008-000000000018', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000016Z', NULL),
  ('00000000-0000-4000-8008-000000000019', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000017Z', NULL);
INSERT INTO event_attendance (id, event_id, profile_id, checked_in_at, checked_in_by) VALUES
  ('00000000-0000-4000-8008-00000000001a', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000018Z', '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8008-00000000001b', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000019Z', NULL),
  ('00000000-0000-4000-8008-00000000001c', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000020Z', NULL),
  ('00000000-0000-4000-8008-00000000001d', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000021Z', NULL),
  ('00000000-0000-4000-8008-00000000001e', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000022Z', NULL),
  ('00000000-0000-4000-8008-00000000001f', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000023Z', NULL),
  ('00000000-0000-4000-8008-000000000020', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000024Z', NULL),
  ('00000000-0000-4000-8008-000000000021', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000025Z', NULL),
  ('00000000-0000-4000-8008-000000000022', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000001a', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000026Z', NULL),
  ('00000000-0000-4000-8008-000000000023', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000001b', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000027Z', '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8008-000000000024', '00000000-0000-4000-8004-000000000015', '00000000-0000-4000-8001-00000000001c', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000028Z', NULL),
  ('00000000-0000-4000-8008-000000000025', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000000c', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000012Z', NULL),
  ('00000000-0000-4000-8008-000000000026', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000000d', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000013Z', NULL),
  ('00000000-0000-4000-8008-000000000027', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000000e', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000014Z', NULL),
  ('00000000-0000-4000-8008-000000000028', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000015Z', NULL),
  ('00000000-0000-4000-8008-000000000029', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000016Z', NULL),
  ('00000000-0000-4000-8008-00000000002a', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000017Z', NULL),
  ('00000000-0000-4000-8008-00000000002b', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000018Z', '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8008-00000000002c', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000019Z', NULL),
  ('00000000-0000-4000-8008-00000000002d', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000020Z', NULL),
  ('00000000-0000-4000-8008-00000000002e', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000021Z', NULL),
  ('00000000-0000-4000-8008-00000000002f', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000022Z', NULL),
  ('00000000-0000-4000-8008-000000000030', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000023Z', NULL),
  ('00000000-0000-4000-8008-000000000031', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000024Z', NULL),
  ('00000000-0000-4000-8008-000000000032', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000025Z', NULL);
INSERT INTO event_attendance (id, event_id, profile_id, checked_in_at, checked_in_by) VALUES
  ('00000000-0000-4000-8008-000000000033', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000001a', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000026Z', NULL),
  ('00000000-0000-4000-8008-000000000034', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000001b', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000027Z', '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8008-000000000035', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000001c', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000028Z', NULL),
  ('00000000-0000-4000-8008-000000000036', '00000000-0000-4000-8004-000000000016', '00000000-0000-4000-8001-00000000001d', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000029Z', NULL),
  ('00000000-0000-4000-8008-000000000037', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000000d', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000013Z', NULL),
  ('00000000-0000-4000-8008-000000000038', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000000e', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000014Z', NULL),
  ('00000000-0000-4000-8008-000000000039', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000015Z', NULL),
  ('00000000-0000-4000-8008-00000000003a', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000016Z', NULL),
  ('00000000-0000-4000-8008-00000000003b', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000017Z', NULL),
  ('00000000-0000-4000-8008-00000000003c', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000018Z', '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8008-00000000003d', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000019Z', NULL),
  ('00000000-0000-4000-8008-00000000003e', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000020Z', NULL),
  ('00000000-0000-4000-8008-00000000003f', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000021Z', NULL),
  ('00000000-0000-4000-8008-000000000040', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000022Z', NULL),
  ('00000000-0000-4000-8008-000000000041', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000023Z', NULL),
  ('00000000-0000-4000-8008-000000000042', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000024Z', NULL),
  ('00000000-0000-4000-8008-000000000043', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000025Z', NULL),
  ('00000000-0000-4000-8008-000000000044', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000001a', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000026Z', NULL),
  ('00000000-0000-4000-8008-000000000045', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000001b', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000027Z', '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8008-000000000046', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000001c', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000028Z', NULL),
  ('00000000-0000-4000-8008-000000000047', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000001d', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000029Z', NULL),
  ('00000000-0000-4000-8008-000000000048', '00000000-0000-4000-8004-000000000017', '00000000-0000-4000-8001-00000000001e', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000030Z', NULL),
  ('00000000-0000-4000-8008-000000000049', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000000e', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000014Z', NULL),
  ('00000000-0000-4000-8008-00000000004a', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000015Z', NULL),
  ('00000000-0000-4000-8008-00000000004b', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000016Z', NULL);
INSERT INTO event_attendance (id, event_id, profile_id, checked_in_at, checked_in_by) VALUES
  ('00000000-0000-4000-8008-00000000004c', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000017Z', NULL),
  ('00000000-0000-4000-8008-00000000004d', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000018Z', '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8008-00000000004e', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000019Z', NULL),
  ('00000000-0000-4000-8008-00000000004f', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000020Z', NULL),
  ('00000000-0000-4000-8008-000000000050', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000021Z', NULL),
  ('00000000-0000-4000-8008-000000000051', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000022Z', NULL),
  ('00000000-0000-4000-8008-000000000052', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000023Z', NULL),
  ('00000000-0000-4000-8008-000000000053', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000024Z', NULL),
  ('00000000-0000-4000-8008-000000000054', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000025Z', NULL),
  ('00000000-0000-4000-8008-000000000055', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000001a', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000026Z', NULL),
  ('00000000-0000-4000-8008-000000000056', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000001b', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000027Z', '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8008-000000000057', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000001c', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000028Z', NULL),
  ('00000000-0000-4000-8008-000000000058', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000001d', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000029Z', NULL),
  ('00000000-0000-4000-8008-000000000059', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000001e', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000030Z', NULL),
  ('00000000-0000-4000-8008-00000000005a', '00000000-0000-4000-8004-000000000018', '00000000-0000-4000-8001-00000000001f', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000031Z', NULL),
  ('00000000-0000-4000-8008-00000000005b', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-00000000000f', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000015Z', NULL),
  ('00000000-0000-4000-8008-00000000005c', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000010', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000016Z', NULL),
  ('00000000-0000-4000-8008-00000000005d', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000011', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000017Z', NULL),
  ('00000000-0000-4000-8008-00000000005e', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000012', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000018Z', '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8008-00000000005f', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000013', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000019Z', NULL),
  ('00000000-0000-4000-8008-000000000060', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000020Z', NULL),
  ('00000000-0000-4000-8008-000000000061', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000021Z', NULL),
  ('00000000-0000-4000-8008-000000000062', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000022Z', NULL),
  ('00000000-0000-4000-8008-000000000063', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000023Z', NULL),
  ('00000000-0000-4000-8008-000000000064', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000024Z', NULL);
INSERT INTO event_attendance (id, event_id, profile_id, checked_in_at, checked_in_by) VALUES
  ('00000000-0000-4000-8008-000000000065', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000025Z', NULL),
  ('00000000-0000-4000-8008-000000000066', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-00000000001a', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000026Z', NULL),
  ('00000000-0000-4000-8008-000000000067', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-00000000001b', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000027Z', '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8008-000000000068', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-00000000001c', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000028Z', NULL),
  ('00000000-0000-4000-8008-000000000069', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-00000000001d', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000029Z', NULL),
  ('00000000-0000-4000-8008-00000000006a', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-00000000001e', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000030Z', NULL),
  ('00000000-0000-4000-8008-00000000006b', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-00000000001f', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000031Z', NULL),
  ('00000000-0000-4000-8008-00000000006c', '00000000-0000-4000-8004-000000000019', '00000000-0000-4000-8001-000000000020', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000032Z', NULL);
INSERT INTO score_entries (id, profile_id, action_key, points, event_id, created_at, note, created_by) VALUES
  ('00000000-0000-4000-8009-000000000001', '00000000-0000-4000-8001-00000000000a', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000010Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000002', '00000000-0000-4000-8001-00000000000b', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000011Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000003', '00000000-0000-4000-8001-00000000000c', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000012Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000004', '00000000-0000-4000-8001-00000000000d', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000013Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000005', '00000000-0000-4000-8001-00000000000e', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000014Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000006', '00000000-0000-4000-8001-00000000000f', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000015Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000007', '00000000-0000-4000-8001-000000000010', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000016Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000008', '00000000-0000-4000-8001-000000000011', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000017Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000009', '00000000-0000-4000-8001-000000000012', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000018Z', NULL, '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8009-00000000000a', '00000000-0000-4000-8001-000000000013', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000019Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000000b', '00000000-0000-4000-8001-000000000014', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000020Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000000c', '00000000-0000-4000-8001-000000000015', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000021Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000000d', '00000000-0000-4000-8001-000000000016', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000022Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000000e', '00000000-0000-4000-8001-000000000017', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000023Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000000f', '00000000-0000-4000-8001-000000000018', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000024Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000010', '00000000-0000-4000-8001-000000000019', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000025Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000011', '00000000-0000-4000-8001-00000000001a', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000026Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000012', '00000000-0000-4000-8001-00000000001b', 'event_attendance', 10, '00000000-0000-4000-8004-000000000014', strftime('%Y-%m-%dT18:40:00', 'now', '-10 days') || '.000027Z', NULL, '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8009-000000000013', '00000000-0000-4000-8001-00000000000b', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000011Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000014', '00000000-0000-4000-8001-00000000000c', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000012Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000015', '00000000-0000-4000-8001-00000000000d', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000013Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000016', '00000000-0000-4000-8001-00000000000e', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000014Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000017', '00000000-0000-4000-8001-00000000000f', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000015Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000018', '00000000-0000-4000-8001-000000000010', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000016Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000019', '00000000-0000-4000-8001-000000000011', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000017Z', NULL, NULL);
INSERT INTO score_entries (id, profile_id, action_key, points, event_id, created_at, note, created_by) VALUES
  ('00000000-0000-4000-8009-00000000001a', '00000000-0000-4000-8001-000000000012', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000018Z', NULL, '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8009-00000000001b', '00000000-0000-4000-8001-000000000013', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000019Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000001c', '00000000-0000-4000-8001-000000000014', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000020Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000001d', '00000000-0000-4000-8001-000000000015', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000021Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000001e', '00000000-0000-4000-8001-000000000016', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000022Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000001f', '00000000-0000-4000-8001-000000000017', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000023Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000020', '00000000-0000-4000-8001-000000000018', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000024Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000021', '00000000-0000-4000-8001-000000000019', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000025Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000022', '00000000-0000-4000-8001-00000000001a', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000026Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000023', '00000000-0000-4000-8001-00000000001b', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000027Z', NULL, '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8009-000000000024', '00000000-0000-4000-8001-00000000001c', 'event_attendance', 10, '00000000-0000-4000-8004-000000000015', strftime('%Y-%m-%dT18:40:00', 'now', '-30 days') || '.000028Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000025', '00000000-0000-4000-8001-00000000000c', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000012Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000026', '00000000-0000-4000-8001-00000000000d', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000013Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000027', '00000000-0000-4000-8001-00000000000e', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000014Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000028', '00000000-0000-4000-8001-00000000000f', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000015Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000029', '00000000-0000-4000-8001-000000000010', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000016Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000002a', '00000000-0000-4000-8001-000000000011', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000017Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000002b', '00000000-0000-4000-8001-000000000012', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000018Z', NULL, '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8009-00000000002c', '00000000-0000-4000-8001-000000000013', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000019Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000002d', '00000000-0000-4000-8001-000000000014', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000020Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000002e', '00000000-0000-4000-8001-000000000015', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000021Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000002f', '00000000-0000-4000-8001-000000000016', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000022Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000030', '00000000-0000-4000-8001-000000000017', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000023Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000031', '00000000-0000-4000-8001-000000000018', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000024Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000032', '00000000-0000-4000-8001-000000000019', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000025Z', NULL, NULL);
INSERT INTO score_entries (id, profile_id, action_key, points, event_id, created_at, note, created_by) VALUES
  ('00000000-0000-4000-8009-000000000033', '00000000-0000-4000-8001-00000000001a', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000026Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000034', '00000000-0000-4000-8001-00000000001b', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000027Z', NULL, '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8009-000000000035', '00000000-0000-4000-8001-00000000001c', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000028Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000036', '00000000-0000-4000-8001-00000000001d', 'event_attendance', 10, '00000000-0000-4000-8004-000000000016', strftime('%Y-%m-%dT18:40:00', 'now', '-50 days') || '.000029Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000037', '00000000-0000-4000-8001-00000000000d', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000013Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000038', '00000000-0000-4000-8001-00000000000e', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000014Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000039', '00000000-0000-4000-8001-00000000000f', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000015Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000003a', '00000000-0000-4000-8001-000000000010', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000016Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000003b', '00000000-0000-4000-8001-000000000011', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000017Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000003c', '00000000-0000-4000-8001-000000000012', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000018Z', NULL, '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8009-00000000003d', '00000000-0000-4000-8001-000000000013', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000019Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000003e', '00000000-0000-4000-8001-000000000014', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000020Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000003f', '00000000-0000-4000-8001-000000000015', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000021Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000040', '00000000-0000-4000-8001-000000000016', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000022Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000041', '00000000-0000-4000-8001-000000000017', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000023Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000042', '00000000-0000-4000-8001-000000000018', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000024Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000043', '00000000-0000-4000-8001-000000000019', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000025Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000044', '00000000-0000-4000-8001-00000000001a', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000026Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000045', '00000000-0000-4000-8001-00000000001b', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000027Z', NULL, '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8009-000000000046', '00000000-0000-4000-8001-00000000001c', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000028Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000047', '00000000-0000-4000-8001-00000000001d', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000029Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000048', '00000000-0000-4000-8001-00000000001e', 'event_attendance', 10, '00000000-0000-4000-8004-000000000017', strftime('%Y-%m-%dT18:40:00', 'now', '-70 days') || '.000030Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000049', '00000000-0000-4000-8001-00000000000e', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000014Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000004a', '00000000-0000-4000-8001-00000000000f', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000015Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000004b', '00000000-0000-4000-8001-000000000010', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000016Z', NULL, NULL);
INSERT INTO score_entries (id, profile_id, action_key, points, event_id, created_at, note, created_by) VALUES
  ('00000000-0000-4000-8009-00000000004c', '00000000-0000-4000-8001-000000000011', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000017Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000004d', '00000000-0000-4000-8001-000000000012', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000018Z', NULL, '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8009-00000000004e', '00000000-0000-4000-8001-000000000013', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000019Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000004f', '00000000-0000-4000-8001-000000000014', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000020Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000050', '00000000-0000-4000-8001-000000000015', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000021Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000051', '00000000-0000-4000-8001-000000000016', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000022Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000052', '00000000-0000-4000-8001-000000000017', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000023Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000053', '00000000-0000-4000-8001-000000000018', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000024Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000054', '00000000-0000-4000-8001-000000000019', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000025Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000055', '00000000-0000-4000-8001-00000000001a', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000026Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000056', '00000000-0000-4000-8001-00000000001b', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000027Z', NULL, '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8009-000000000057', '00000000-0000-4000-8001-00000000001c', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000028Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000058', '00000000-0000-4000-8001-00000000001d', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000029Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000059', '00000000-0000-4000-8001-00000000001e', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000030Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000005a', '00000000-0000-4000-8001-00000000001f', 'event_attendance', 10, '00000000-0000-4000-8004-000000000018', strftime('%Y-%m-%dT18:40:00', 'now', '-90 days') || '.000031Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000005b', '00000000-0000-4000-8001-00000000000f', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000015Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000005c', '00000000-0000-4000-8001-000000000010', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000016Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000005d', '00000000-0000-4000-8001-000000000011', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000017Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000005e', '00000000-0000-4000-8001-000000000012', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000018Z', NULL, '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8009-00000000005f', '00000000-0000-4000-8001-000000000013', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000019Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000060', '00000000-0000-4000-8001-000000000014', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000020Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000061', '00000000-0000-4000-8001-000000000015', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000021Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000062', '00000000-0000-4000-8001-000000000016', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000022Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000063', '00000000-0000-4000-8001-000000000017', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000023Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000064', '00000000-0000-4000-8001-000000000018', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000024Z', NULL, NULL);
INSERT INTO score_entries (id, profile_id, action_key, points, event_id, created_at, note, created_by) VALUES
  ('00000000-0000-4000-8009-000000000065', '00000000-0000-4000-8001-000000000019', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000025Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000066', '00000000-0000-4000-8001-00000000001a', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000026Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000067', '00000000-0000-4000-8001-00000000001b', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000027Z', NULL, '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8009-000000000068', '00000000-0000-4000-8001-00000000001c', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000028Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000069', '00000000-0000-4000-8001-00000000001d', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000029Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000006a', '00000000-0000-4000-8001-00000000001e', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000030Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000006b', '00000000-0000-4000-8001-00000000001f', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000031Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000006c', '00000000-0000-4000-8001-000000000020', 'event_attendance', 10, '00000000-0000-4000-8004-000000000019', strftime('%Y-%m-%dT18:40:00', 'now', '-110 days') || '.000032Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000006d', '00000000-0000-4000-8001-000000000002', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-194 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000006e', '00000000-0000-4000-8001-00000000000a', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-170 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000006f', '00000000-0000-4000-8001-00000000000b', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-167 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000070', '00000000-0000-4000-8001-00000000000c', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-164 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000071', '00000000-0000-4000-8001-000000000030', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-56 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000072', '00000000-0000-4000-8001-000000000031', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-53 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000073', '00000000-0000-4000-8001-000000000032', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-50 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000074', '00000000-0000-4000-8001-000000000033', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-47 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000075', '00000000-0000-4000-8001-000000000034', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-44 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000076', '00000000-0000-4000-8001-000000000035', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-41 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000077', '00000000-0000-4000-8001-000000000036', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-38 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000078', '00000000-0000-4000-8001-000000000037', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-35 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-000000000079', '00000000-0000-4000-8001-000000000038', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-32 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000007a', '00000000-0000-4000-8001-000000000039', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-29 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000007b', '00000000-0000-4000-8001-00000000003a', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-26 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000007c', '00000000-0000-4000-8001-00000000003b', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-23 days') || '.000000Z', NULL, NULL),
  ('00000000-0000-4000-8009-00000000007d', '00000000-0000-4000-8001-00000000003c', 'strava_connect', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-20 days') || '.000000Z', NULL, NULL);
INSERT INTO score_entries (id, profile_id, action_key, points, event_id, created_at, note, created_by) VALUES
  ('00000000-0000-4000-8009-00000000007e', '00000000-0000-4000-8001-00000000000a', 'admin_adjustment', 50, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-4 days') || '.000000Z', 'Helped at the invented water station', '00000000-0000-4000-8001-000000000001'),
  ('00000000-0000-4000-8009-00000000007f', '00000000-0000-4000-8001-00000000000a', 'admin_adjustment', -5, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-3 days') || '.000000Z', 'Correction', '00000000-0000-4000-8001-000000000001');
INSERT INTO event_messages (id, event_id, kind, subject, body, audience, recipients, sent_by, created_at) VALUES
  ('00000000-0000-4000-800a-000000000001', '00000000-0000-4000-8004-000000000014', 'reminder', 'Tomorrow: Race of the past', 'See you there.', 'confirmed', 20, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-11 days') || '.000000Z'),
  ('00000000-0000-4000-800a-000000000002', '00000000-0000-4000-8004-000000000001', 'message', 'A new meeting point', 'We meet at the south gate.', 'all', 14, '00000000-0000-4000-8001-000000000001', strftime('%Y-%m-%dT10:00:00', 'now', '-2 days') || '.000000Z'),
  ('00000000-0000-4000-800a-000000000003', '00000000-0000-4000-8004-000000000001', 'waitlist_promoted', 'You are in', 'A place is yours.', 'promoted', 1, NULL, strftime('%Y-%m-%dT10:00:00', 'now', '-1 days') || '.000000Z');
