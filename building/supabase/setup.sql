-- Building & Public Maintenance — الإعداد الأول (مشروع Supabase مستقل)
-- شغّل الملف كله مرة واحدة في SQL Editor. آمن لو اتشغل أكتر من مرة.

do $$ begin
  create type user_role as enum ('admin', 'viewer');
exception when duplicate_object then null; end $$;

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role user_role not null default 'viewer',
  phone text,
  email text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- أول مستخدم يتسجل بيبقى admin تلقائياً، والباقي viewer لحد ما المدير يغيّر دورهم
create or replace function handle_new_user() returns trigger as $$
begin
  insert into profiles (id, full_name, email, role)
  values (new.id,
          coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)),
          new.email,
          case when exists (select 1 from profiles) then 'viewer'::user_role else 'admin'::user_role end)
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

create or replace function is_admin() returns boolean as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and active);
$$ language sql stable security definer set search_path = public;

alter table profiles enable row level security;
drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles for select to authenticated using (id = auth.uid() or is_admin());
drop policy if exists profiles_admin_update on profiles;
create policy profiles_admin_update on profiles for update to authenticated using (is_admin()) with check (is_admin());

-- صلاحيات الـ Data API (من 2026 Supabase مبتدّيش صلاحيات تلقائية)
grant usage on schema public to authenticated;
grant select, update on profiles to authenticated;
grant execute on function is_admin() to authenticated;
