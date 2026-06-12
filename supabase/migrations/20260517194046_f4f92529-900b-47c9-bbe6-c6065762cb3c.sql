
-- Profiles table
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Profiles are viewable by owner"
on public.profiles for select
to authenticated
using (auth.uid() = id);

create policy "Users can update own profile"
on public.profiles for update
to authenticated
using (auth.uid() = id);

create policy "Users can insert own profile"
on public.profiles for insert
to authenticated
with check (auth.uid() = id);

-- Demo credits table: tracks free analyses per user
create table public.user_demo_credits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  demos_used integer not null default 0,
  demos_limit integer not null default 1,
  is_premium boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_demo_credits enable row level security;

create policy "Users read own credits"
on public.user_demo_credits for select
to authenticated
using (auth.uid() = user_id);

create policy "Users update own credits"
on public.user_demo_credits for update
to authenticated
using (auth.uid() = user_id);

create policy "Users insert own credits"
on public.user_demo_credits for insert
to authenticated
with check (auth.uid() = user_id);

-- Trigger: on new auth user, create profile + demo credits
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'name', new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;

  insert into public.user_demo_credits (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- updated_at trigger function
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;

create trigger profiles_touch before update on public.profiles
for each row execute function public.touch_updated_at();

create trigger demo_credits_touch before update on public.user_demo_credits
for each row execute function public.touch_updated_at();
