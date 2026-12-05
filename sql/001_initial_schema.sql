-- CareTrack + FastAid initial schema for Supabase PostgreSQL.
-- Apply only to a NEW/test Supabase project after reviewing the setup guide.
-- The Vercel API uses the server-only service-role key and performs authorization
-- after validating every Supabase Auth access token. Browser clients receive no
-- direct table grants; no permissive public/authenticated RLS policies are used.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role text not null check (role in ('admin','care_staff','doctor','nurse','receptionist','lab','pharmacist','patient','volunteer')),
  workspace_id text not null default 'caretrack-default',
  phone text,
  certification_type text,
  certification_number text,
  years_experience integer check (years_experience between 0 and 50),
  verified_status text not null default 'approved' check (verified_status in ('pending','approved','rejected')),
  available boolean not null default false,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  dnd_start time,
  dnd_end time,
  dnd_timezone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.fastaid_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  volunteer_id uuid references public.profiles(id) on delete set null,
  emergency_type text not null,
  description text not null default '',
  address text not null,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  conscious_breathing boolean not null default true,
  status text not null default 'requested' check (status in ('requested','accepted','on_the_way','arrived','completed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  accepted_at timestamptz,
  arrived_at timestamptz,
  completed_at timestamptz
);
create index if not exists fastaid_requests_patient_created_idx on public.fastaid_requests(user_id, created_at desc);
create index if not exists fastaid_requests_volunteer_created_idx on public.fastaid_requests(volunteer_id, created_at desc);
create index if not exists fastaid_requests_open_idx on public.fastaid_requests(status, created_at) where status = 'requested';

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  request_id uuid references public.fastaid_requests(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_created_idx on public.notifications(user_id, created_at desc);

create table if not exists public.request_ratings (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.fastaid_requests(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete restrict,
  stars integer not null check (stars between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.request_debriefs (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.fastaid_requests(id) on delete cascade,
  volunteer_id uuid not null references public.profiles(id) on delete restrict,
  answers jsonb not null default '[]'::jsonb check (jsonb_typeof(answers) = 'array'),
  created_at timestamptz not null default now()
);

-- CareTrack's current UI stores category arrays locally. This table provides
-- per-account cloud backup/synchronization without changing its existing UI.
create table if not exists public.caretrack_records (
  workspace_id text not null default 'caretrack-default',
  category text not null check (category in ('patients','history','medications','reports','vitals','care','emergency','icu','observations','notes','family')),
  payload jsonb not null default '[]'::jsonb check (jsonb_typeof(payload) = 'array'),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, category)
);

alter table public.profiles enable row level security;
alter table public.fastaid_requests enable row level security;
alter table public.notifications enable row level security;
alter table public.request_ratings enable row level security;
alter table public.request_debriefs enable row level security;
alter table public.caretrack_records enable row level security;

-- Clients access data only through the Vercel API. The service key must never
-- be exposed to frontend code. No grants are made to anon/authenticated.
revoke all on table public.profiles from anon, authenticated;
revoke all on table public.fastaid_requests from anon, authenticated;
revoke all on table public.notifications from anon, authenticated;
revoke all on table public.request_ratings from anon, authenticated;
revoke all on table public.request_debriefs from anon, authenticated;
revoke all on table public.caretrack_records from anon, authenticated;
grant all on table public.profiles to service_role;
grant all on table public.fastaid_requests to service_role;
grant all on table public.notifications to service_role;
grant all on table public.request_ratings to service_role;
grant all on table public.request_debriefs to service_role;
grant all on table public.caretrack_records to service_role;

-- No RLS policies are defined for browser roles: direct Supabase Data API access
-- is denied. Authorization is enforced in the server function, which uses the
-- secret service-role key only after validating the caller's Auth JWT and role.
