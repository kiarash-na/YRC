-- 0020: the admin mailbox, the Studio and the Instagram connection.
--
-- mail_settings        — per inbox (Resend Inboxes, e.g. info@yasrise.run):
--                        where "you have new email" reminders go. The mail
--                        itself lives in Resend, not here.
-- mail_notifications   — one row per received email a reminder went out
--                        for, so a webhook retry never sends it twice.
-- studio_designs       — social images made in /admin/studio (or by the
--                        Agent): the template spec and the rendered PNG's
--                        ImageKit path, so they can be reopened and posted.
-- instagram_connection — the one connected Instagram account and its
--                        long-lived token (server-only).
-- posts.status         — journal drafts: the public only reads published
--                        posts; posts.event_id links a post to its event.
--
-- Every new table is service-role only: RLS on, no policies, no grants.

create table public.mail_settings (
  inbox text primary key check (inbox ~ '^[^@\s]+@[^@\s]+$' and length(inbox) <= 200),
  notify_email text check (
    notify_email is null or (notify_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(notify_email) <= 200)
  ),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

create table public.mail_notifications (
  email_id text primary key check (length(email_id) <= 100),
  inbox text not null,
  created_at timestamptz not null default now()
);

create table public.studio_designs (
  id uuid primary key default gen_random_uuid(),
  template text not null check (length(template) <= 60),
  format text not null check (format in ('post', 'story', 'square')),
  title text not null default '' check (length(title) <= 200),
  spec jsonb not null default '{}'::jsonb,
  image_path text not null check (image_path like '/%' and length(image_path) <= 500),
  event_id uuid references public.events (id) on delete set null,
  caption text not null default '' check (length(caption) <= 2200),
  instagram_media_id text,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
create index studio_designs_created_at_idx on public.studio_designs (created_at desc);

create table public.instagram_connection (
  id boolean primary key default true check (id),
  ig_user_id text not null,
  username text not null,
  access_token text not null,
  token_expires_at timestamptz not null,
  connected_at timestamptz not null default now(),
  connected_by uuid references auth.users (id) on delete set null,
  refreshed_at timestamptz
);

alter table public.mail_settings enable row level security;
alter table public.mail_notifications enable row level security;
alter table public.studio_designs enable row level security;
alter table public.instagram_connection enable row level security;

revoke all on public.mail_settings, public.mail_notifications, public.studio_designs,
  public.instagram_connection from anon, authenticated;

-- Journal drafts ------------------------------------------------------------

alter table public.posts
  add column status text not null default 'published' check (status in ('draft', 'published')),
  add column event_id uuid references public.events (id) on delete set null;

drop policy if exists posts_public_read on public.posts;
create policy posts_public_read on public.posts
  for select using (status = 'published');
