-- 27) شاشة SR (Service Requests): جدول مستقل بالبنود المطلوبة. القواعد (Rules) هتتضاف بعدين.
-- الصلاحيات المؤقتة: عرض = admin / viewer / fm_admin / fm_dispatcher / opm_site_eng، إضافة وتعديل = admin / fm_admin / fm_dispatcher، حذف = admin.
-- آمن لو اتشغل أكتر من مرة.

create table if not exists service_requests (
  id uuid primary key default gen_random_uuid(),
  sr_number bigint generated always as identity,
  location text not null default '',
  service text not null default '',
  sr_date date,
  time_slot text,
  description text,
  feedback_tech text,
  status text not null default 'open' check (status in ('open', 'scheduled', 'in_progress', 'completed', 'cancelled')),
  case_open_date date not null default current_date,
  tech_name text,
  number text,
  materials text,
  cost numeric(12, 2),
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function service_requests_touch() returns trigger as $$
begin new.updated_at := now(); return new; end;
$$ language plpgsql;
drop trigger if exists trg_service_requests_touch on service_requests;
create trigger trg_service_requests_touch before update on service_requests
  for each row execute function service_requests_touch();

alter table service_requests enable row level security;
drop policy if exists sr_select on service_requests;
create policy sr_select on service_requests for select to authenticated
  using (current_role_name()::text in ('admin', 'viewer', 'fm_admin', 'fm_dispatcher', 'opm_site_eng'));
drop policy if exists sr_insert on service_requests;
create policy sr_insert on service_requests for insert to authenticated
  with check (current_role_name()::text in ('admin', 'fm_admin', 'fm_dispatcher'));
drop policy if exists sr_update on service_requests;
create policy sr_update on service_requests for update to authenticated
  using (current_role_name()::text in ('admin', 'fm_admin', 'fm_dispatcher'))
  with check (current_role_name()::text in ('admin', 'fm_admin', 'fm_dispatcher'));
drop policy if exists sr_delete on service_requests;
create policy sr_delete on service_requests for delete to authenticated
  using (current_role_name()::text = 'admin');

grant select, insert, update, delete on service_requests to authenticated;
