create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  color text not null default '#2563eb',
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'manager', 'member')),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create table if not exists public.columns (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  position integer not null default 0,
  color text not null default '#64748b',
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  column_id uuid not null references public.columns(id) on delete cascade,
  title text not null,
  description text,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  due_date date,
  assignee_id uuid references public.profiles(id) on delete set null,
  position integer not null default 0,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists projects_owner_id_idx on public.projects(owner_id);
create index if not exists project_members_user_id_idx on public.project_members(user_id);
create index if not exists columns_project_id_position_idx on public.columns(project_id, position);
create index if not exists tasks_project_id_idx on public.tasks(project_id);
create index if not exists tasks_column_id_position_idx on public.tasks(column_id, position);
create index if not exists comments_task_id_idx on public.comments(task_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists tasks_set_updated_at on public.tasks;
create trigger tasks_set_updated_at
before update on public.tasks
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.is_project_member(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.project_members
    where project_id = target_project_id and user_id = auth.uid()
  );
$$;

create or replace function public.is_project_admin(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.project_members
    where project_id = target_project_id
      and user_id = auth.uid()
      and role in ('owner', 'manager')
  );
$$;


create or replace function public.shares_project_with(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.project_members own_membership
    join public.project_members target_membership
      on target_membership.project_id = own_membership.project_id
    where own_membership.user_id = auth.uid()
      and target_membership.user_id = target_user_id
  );
$$;

create or replace function public.find_profile_by_email(lookup_email text)
returns setof public.profiles
language sql
stable
security definer
set search_path = public
as $$
  select * from public.profiles
  where lower(email) = lower(lookup_email)
  limit 1;
$$;

revoke all on function public.find_profile_by_email(text) from public;
grant execute on function public.find_profile_by_email(text) to authenticated;

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.columns enable row level security;
alter table public.tasks enable row level security;
alter table public.comments enable row level security;

create policy "users can read own and shared-project profiles"
on public.profiles for select
to authenticated
using (id = auth.uid() or public.shares_project_with(id));

create policy "users can update own profile"
on public.profiles for update
to authenticated
using (id = auth.uid())
with check (id = auth.uid());

create policy "users can create own projects"
on public.projects for insert
to authenticated
with check (owner_id = auth.uid());

create policy "members can read projects"
on public.projects for select
to authenticated
using (public.is_project_member(id) or owner_id = auth.uid());

create policy "project admins can update projects"
on public.projects for update
to authenticated
using (public.is_project_admin(id) or owner_id = auth.uid())
with check (public.is_project_admin(id) or owner_id = auth.uid());

create policy "owners can delete projects"
on public.projects for delete
to authenticated
using (owner_id = auth.uid());

create policy "members can read project members"
on public.project_members for select
to authenticated
using (public.is_project_member(project_id));

create policy "owners bootstrap or admins invite members"
on public.project_members for insert
to authenticated
with check (
  (
    user_id = auth.uid()
    and role = 'owner'
    and exists (
      select 1 from public.projects
      where projects.id = project_members.project_id
        and projects.owner_id = auth.uid()
    )
  )
  or public.is_project_admin(project_id)
);

create policy "project admins can update members"
on public.project_members for update
to authenticated
using (public.is_project_admin(project_id))
with check (public.is_project_admin(project_id));

create policy "project admins or users themselves can remove members"
on public.project_members for delete
to authenticated
using (public.is_project_admin(project_id) or user_id = auth.uid());

create policy "members can read columns"
on public.columns for select
to authenticated
using (public.is_project_member(project_id));

create policy "members can create columns"
on public.columns for insert
to authenticated
with check (public.is_project_member(project_id));

create policy "members can update columns"
on public.columns for update
to authenticated
using (public.is_project_member(project_id))
with check (public.is_project_member(project_id));

create policy "members can delete columns"
on public.columns for delete
to authenticated
using (public.is_project_member(project_id));

create policy "members can read tasks"
on public.tasks for select
to authenticated
using (public.is_project_member(project_id));

create policy "members can create tasks"
on public.tasks for insert
to authenticated
with check (public.is_project_member(project_id) and created_by = auth.uid());

create policy "members can update tasks"
on public.tasks for update
to authenticated
using (public.is_project_member(project_id))
with check (public.is_project_member(project_id));

create policy "members can delete tasks"
on public.tasks for delete
to authenticated
using (public.is_project_member(project_id));

create policy "members can read comments"
on public.comments for select
to authenticated
using (
  exists (
    select 1 from public.tasks
    where tasks.id = comments.task_id
      and public.is_project_member(tasks.project_id)
  )
);

create policy "members can create comments"
on public.comments for insert
to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.tasks
    where tasks.id = comments.task_id
      and public.is_project_member(tasks.project_id)
  )
);

create policy "users can update own comments"
on public.comments for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy "users can delete own comments"
on public.comments for delete
to authenticated
using (user_id = auth.uid());
