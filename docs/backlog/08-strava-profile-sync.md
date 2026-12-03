# Strava data: what a login copies

- Since 2026-12-03, a Strava login fills only blank name/place fields and refreshes the photo (`stravaProfileFields`, `src/lib/member-account.ts`). Edits by members and admins stick.
- The `read` scope gives no activities. If runs should ever count toward points, that needs the `activity:read` scope plus webhook handling, and the privacy text must say so.
