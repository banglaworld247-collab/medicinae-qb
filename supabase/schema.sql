-- Medicinae QB — Planned PostgreSQL Schema & Row Level Security (Supabase)
-- Apply in Supabase SQL Editor when moving from Demo Prototype to Production.

create extension if not exists "pgcrypto";

-- 1. Student & Admin Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  medical_college text,
  mbbs_session text,
  role text not null default 'student' check (role in ('student', 'admin')),
  created_at timestamptz not null default now()
);

-- 2. Subjects
create table if not exists public.subjects (
  id text primary key, -- e.g. 'pharmacology', 'forensic'
  title text not null,
  code text not null,
  price_bdt integer not null check (price_bdt >= 0),
  content_version text not null default '1.0.0',
  is_published boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 3. Chapters
create table if not exists public.chapters (
  id text primary key,
  subject_id text not null references public.subjects(id) on delete cascade,
  chapter_number integer not null,
  title text not null,
  content_version text not null default '1.0.0',
  unique (subject_id, chapter_number)
);

-- 4. Questions
create table if not exists public.questions (
  id text primary key,
  chapter_id text not null references public.chapters(id) on delete cascade,
  question text not null,
  answer text not null,
  q_type text not null check (q_type in ('short_question', 'essay_question', 'clinical', 'viva')),
  important boolean not null default false,
  exam_tag text,
  updated_at timestamptz not null default now()
);

-- 5. Manual Payment Submissions (bKash / Nagad)
create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject_id text not null references public.subjects(id),
  payment_method text not null check (payment_method in ('bkash', 'nagad')),
  sender_phone text,
  transaction_id text not null,
  amount_bdt integer not null,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  verified_by uuid references public.profiles(id),
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

-- 6. Granted Access & Expiration
create table if not exists public.user_access (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject_id text not null references public.subjects(id) on delete cascade,
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked boolean not null default false,
  unique (user_id, subject_id)
);

-- 7. Device Registration (Limit concurrent devices per student)
create table if not exists public.registered_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  device_id text not null,
  device_label text,
  is_active boolean not null default true,
  last_seen_at timestamptz not null default now(),
  unique (user_id, device_id)
);

-- Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.chapters enable row level security;
alter table public.questions enable row level security;
alter table public.purchases enable row level security;
alter table public.user_access enable row level security;
alter table public.registered_devices enable row level security;

-- Helper: check if current user has active non-expired access to a subject
create or replace function public.has_subject_access(target_subject text)
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1
    from public.user_access ua
    where ua.user_id = auth.uid()
      and ua.subject_id = target_subject
      and ua.revoked = false
      and (ua.expires_at is null or ua.expires_at > now())
  );
$$;

-- RLS Policies
create policy "Users read own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Anyone signed in reads published subjects catalog"
  on public.subjects for select
  using (is_published = true);

create policy "Purchased students read chapters"
  on public.chapters for select
  using (public.has_subject_access(subject_id));

create policy "Purchased students read questions"
  on public.questions for select
  using (
    exists (
      select 1 from public.chapters c
      where c.id = questions.chapter_id
        and public.has_subject_access(c.subject_id)
    )
  );

create policy "Students submit pending purchases only"
  on public.purchases for insert
  with check (auth.uid() = user_id and status = 'pending');

create policy "Students view own purchases"
  on public.purchases for select
  using (auth.uid() = user_id);

create policy "Students view own access"
  on public.user_access for select
  using (auth.uid() = user_id);

create policy "Students manage own registered devices"
  on public.registered_devices for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
