# Supabase schema proposal (not connected)

This is anonymous research data only: no names, emails or IP addresses. A session id is a random UUID made on the client. Turn on Row Level Security for every table, and accept inserts only through an Edge Function with a per-study key. Study permissions and IRB review come before any real data.

```sql
create table study_sessions (
  id uuid primary key,                 -- random client UUID
  study_code text not null,            -- classroom/study identifier, not a person
  app_version text not null,
  quality_preset text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_sec int
);
create table training_events (
  id bigserial primary key,
  session_id uuid references study_sessions(id) on delete cascade,
  round int not null default 0,
  item_id text not null,
  label text not null check (label in ('food','not_food')),
  features text[] not null default '{}',
  created_at timestamptz not null default now()
);
create table prediction_events (
  id bigserial primary key,
  session_id uuid references study_sessions(id) on delete cascade,
  round int not null,
  item_id text not null,
  predicted text not null check (predicted in ('food','not_food')),
  confidence real,
  correct boolean not null,
  created_at timestamptz not null default now()
);
create table retraining_events (
  id bigserial primary key,
  session_id uuid references study_sessions(id) on delete cascade,
  round int not null,
  example_count int not null,
  features text[] not null default '{}',
  accuracy_before real,
  accuracy_after real,
  created_at timestamptz not null default now()
);
create table survey_responses (
  id bigserial primary key,
  session_id uuid references study_sessions(id) on delete cascade,
  survey text not null check (survey in ('pre','post')),
  question_id text not null,
  answer jsonb not null,
  created_at timestamptz not null default now()
);
alter table study_sessions enable row level security;   -- repeat for every table; no anon select
```

## Mapping from the client
`src/telemetry/Telemetry.ts` events map to tables:
- `session_start` and `session_end` → `study_sessions`
- `training_example` → `training_events`
- `prediction` → `prediction_events`
- `retrain` + `accuracy` → `retraining_events`
- `survey_response` → `survey_responses`

To connect later, implement a `SupabaseSink implements TelemetrySink` that batches records to an Edge Function, and plug it in with `telemetry.setSink(...)`.
