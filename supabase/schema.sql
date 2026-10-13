-- Doch: what the server remembers during and between calls.
-- Paste all of this into Supabase: SQL Editor > New query > Run. Safe to run once on an empty project.
-- Only the server reads and writes these tables (with the secret key). Row level security is on
-- with no policies, so the public key can't read anything.

-- One row per call Doch places.
create table calls (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  from_number text not null,
  to_number text not null,
  call_sid text,
  variables jsonb not null default '{}',
  names text[] not null default '{}',
  -- Set when the business has finished its greeting and the call goes to Doch DE.
  connected_at timestamptz
);
create index calls_from_number_idx on calls (from_number, created_at);
create index calls_created_at_idx on calls (created_at);

-- Everything the live call screen shows: captions, call status, Needs you questions.
create table call_events (
  id bigint generated always as identity primary key,
  call_id uuid not null references calls (id) on delete cascade,
  created_at timestamptz not null default now(),
  event jsonb not null
);
create index call_events_call_idx on call_events (call_id, id);

-- Half-finished sentences, joined until the speaker pauses, then translated.
create table utterances (
  call_id uuid not null references calls (id) on delete cascade,
  track text not null,
  line_id text not null,
  body text not null,
  version int not null default 1,
  primary key (call_id, track)
);

-- Needs you questions waiting for the user's answer.
create table questions (
  id text primary key,
  call_id uuid not null references calls (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  answer text,
  closed boolean not null default false
);

-- Verifying a user's own number.
create table verifications (
  phone text primary key,
  status text not null, -- calling, verified or failed
  code text,
  reason text,
  started_at timestamptz not null default now()
);
create table verification_attempts (
  id bigint generated always as identity primary key,
  phone text not null,
  at timestamptz not null default now()
);
create index verification_attempts_idx on verification_attempts (phone, at);

-- Demo limits. Change the values in the Table Editor, no redeploy needed.
create table settings (
  key text primary key,
  value jsonb not null
);
insert into settings (key, value) values
  ('calls_enabled', 'true'),     -- the off switch: set to false to stop all calls
  ('daily_call_limit', '40'),    -- calls per day across everyone
  ('calls_per_number', '2');     -- calls per tester's number (your own numbers are exempt)

-- Adds a piece of a sentence to the speaker's open line, in one step.
create function add_fragment(p_call uuid, p_track text, p_line text, p_body text)
returns table (line_id text, body text, version int)
language sql as $$
  insert into utterances as u (call_id, track, line_id, body)
  values (p_call, p_track, p_line, p_body)
  on conflict (call_id, track)
  do update set body = u.body || ' ' || excluded.body, version = u.version + 1
  returning u.line_id, u.body, u.version;
$$;

-- Closes the speaker's open line. With a version, only if nothing was added since.
create function take_utterance(p_call uuid, p_track text, p_version int default null)
returns table (line_id text, body text)
language sql as $$
  delete from utterances u
  where u.call_id = p_call and u.track = p_track and (p_version is null or u.version = p_version)
  returning u.line_id, u.body;
$$;

alter table calls enable row level security;
alter table call_events enable row level security;
alter table utterances enable row level security;
alter table questions enable row level security;
alter table verifications enable row level security;
alter table verification_attempts enable row level security;
alter table settings enable row level security;

-- The two functions are for the server only.
revoke execute on function add_fragment(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function take_utterance(uuid, text, int) from public, anon, authenticated;
