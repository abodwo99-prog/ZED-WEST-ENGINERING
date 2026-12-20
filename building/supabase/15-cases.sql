-- Building: تعويضات التسريبات + طلبات الخدمة (SR) + الضمان والجودة (PQA / DLP) — جدول حالات واحد بمتابعة وتاريخ حركة
-- شغّل الملف كله مرة واحدة (بعد 14-alarms.sql). آمن لو اتشغل أكتر من مرة.

create table if not exists fm_cases (
  id uuid primary key default gen_random_uuid(),
  case_no bigint generated always as identity,
  kind text not null check (kind in ('leak', 'sr', 'pqa', 'dlp')),
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null,
  status text not null default 'in_progress' check (status in (
    'not_started', 'in_progress', 'case_study', 'pending_customer', 'pending_approval', 'pending_cm',
    'approved_cm', 'pending_sub', 'needs_confirm', 'done', 'verified', 'closed')),
  priority text check (priority in ('high', 'medium', 'low', 'very_low')),
  category text,
  source text,
  cost_center text,
  phase text,
  building text,
  floor text,
  unit text,
  description text not null,
  owner uuid references profiles(id) on delete set null,
  incident_date date,
  next_action text,
  awaiting text,
  next_date date,
  last_movement_at timestamptz not null default now(),
  done_at timestamptz,
  verified_at timestamptz,
  verified_by uuid references profiles(id) on delete set null,
  closed_at timestamptz
);
create index if not exists idx_fm_cases_kind on fm_cases(kind, status);

create table if not exists fm_case_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references fm_cases(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null,
  status text,
  note text,
  next_action text,
  awaiting text,
  next_date date
);
create index if not exists idx_fm_case_events on fm_case_events(case_id, created_at desc);

alter table fm_cases enable row level security;
alter table fm_case_events enable row level security;
drop policy if exists fm_cases_read on fm_cases;
create policy fm_cases_read on fm_cases for select to authenticated using (ppm_is_active());
drop policy if exists fm_cases_insert on fm_cases;
create policy fm_cases_insert on fm_cases for insert to authenticated with check (ppm_can_work() and created_by = auth.uid());
drop policy if exists fm_cases_delete on fm_cases;
create policy fm_cases_delete on fm_cases for delete to authenticated using (is_admin());
drop policy if exists fm_case_events_read on fm_case_events;
create policy fm_case_events_read on fm_case_events for select to authenticated using (ppm_is_active());
grant select, insert, delete on fm_cases to authenticated;
grant select on fm_case_events to authenticated;

-- تحديث حالة: بيسجل حركة وبيحدّث التواريخ. «تم التحقق» ما ينفعش إلا بعد «تمت».
create or replace function fm_case_update(
  p_id uuid, p_status text, p_note text default null, p_next_action text default null,
  p_awaiting text default null, p_next_date date default null, p_owner uuid default null
) returns void as $$
declare c fm_cases;
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  select * into c from fm_cases where id = p_id for update;
  if c.id is null then raise exception 'الحالة غير موجودة'; end if;
  if p_status = 'verified' and c.status <> 'done' and c.status <> 'verified' then
    raise exception 'التحقق بيتعمل بعد حالة «تمت» بس';
  end if;
  update fm_cases set
    status = p_status,
    next_action = p_next_action, awaiting = p_awaiting, next_date = p_next_date,
    owner = coalesce(p_owner, owner),
    last_movement_at = now(),
    done_at = case when p_status = 'done' and done_at is null then now() else done_at end,
    verified_at = case when p_status = 'verified' then now() else verified_at end,
    verified_by = case when p_status = 'verified' then auth.uid() else verified_by end,
    closed_at = case when p_status = 'closed' then now() else null end
  where id = p_id;
  insert into fm_case_events (case_id, created_by, status, note, next_action, awaiting, next_date)
  values (p_id, auth.uid(), p_status, nullif(btrim(coalesce(p_note, '')), ''), p_next_action, p_awaiting, p_next_date);
end;
$$ language plpgsql security definer set search_path = public;

-- أرقام اللوحة لكل نوع: المقفول = تمت / تم التحقق / مقفول
create or replace function cases_stats() returns jsonb as $$
  select coalesce(jsonb_object_agg(kind, jsonb_build_object('total', total, 'closed', closed)), '{}'::jsonb)
  from (select kind, count(*) total, count(*) filter (where status in ('done', 'verified', 'closed')) closed from fm_cases group by kind) t;
$$ language sql stable security invoker set search_path = public;

revoke execute on function fm_case_update(uuid, text, text, text, text, date, uuid), cases_stats() from anon, public;
grant execute on function fm_case_update(uuid, text, text, text, text, date, uuid), cases_stats() to authenticated;
