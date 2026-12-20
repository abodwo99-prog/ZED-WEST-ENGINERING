-- Building: المرور اليومي (Walkthrough) + الحضور + الدوران الأسبوعي
-- شغّل الملف كله مرة واحدة (بعد 11-cm-jobs.sql). آمن لو اتشغل أكتر من مرة.

create or replace function cairo_today() returns date as $$
  select (now() at time zone 'Africa/Cairo')::date;
$$ language sql stable;
grant execute on function cairo_today() to authenticated;

-- بداية الأسبوع (الأحد) لأي تاريخ
create or replace function week_start(d date) returns date as $$
  select d - extract(dow from d)::int;
$$ language sql immutable;
grant execute on function week_start(date) to authenticated;

-- جولة مرور على مبنى/دور
create table if not exists walk_rounds (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null,
  walk_date date not null default cairo_today(),
  phase text,
  building text not null,
  floor text not null,
  responsible uuid references profiles(id) on delete set null,
  ok_count int not null default 0,
  fault_count int not null default 0,
  comment text
);
create index if not exists idx_walk_rounds_date on walk_rounds(walk_date, building);

-- الأعطال اللي اتسجلت في الجولة (وبتفتح شغلانة صيانة تصحيحية تلقائي)
create table if not exists walk_faults (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references walk_rounds(id) on delete cascade,
  check_item text not null,
  priority text not null check (priority in ('emergency', 'p1', 'p2', 'long')),
  description text not null,
  photo_url text not null,
  cm_id uuid references cm_requests(id) on delete set null
);
create index if not exists idx_walk_faults_round on walk_faults(round_id);

-- حضور الفنيين والمهندسين
create table if not exists attendance (
  att_date date not null default cairo_today(),
  user_id uuid not null references profiles(id) on delete cascade,
  status text not null check (status in ('present', 'absent', 'leave')),
  note text,
  marked_by uuid references profiles(id) on delete set null,
  primary key (att_date, user_id)
);

-- الدوران الأسبوعي: مين بيمرّ على أنهي مبنى في أنهي أسبوع (الأسبوع بيبدأ الأحد)
create table if not exists rotation (
  week_start date not null,
  user_id uuid not null references profiles(id) on delete cascade,
  building text not null references ppm_buildings(code) on delete cascade,
  primary key (week_start, user_id)
);

alter table walk_rounds enable row level security;
alter table walk_faults enable row level security;
alter table attendance enable row level security;
alter table rotation enable row level security;

drop policy if exists walk_rounds_read on walk_rounds;
create policy walk_rounds_read on walk_rounds for select to authenticated using (ppm_is_active());
drop policy if exists walk_rounds_del on walk_rounds;
create policy walk_rounds_del on walk_rounds for delete to authenticated using (is_admin());
drop policy if exists walk_faults_read on walk_faults;
create policy walk_faults_read on walk_faults for select to authenticated using (ppm_is_active());
drop policy if exists attendance_read on attendance;
create policy attendance_read on attendance for select to authenticated using (ppm_is_active());
drop policy if exists rotation_read on rotation;
create policy rotation_read on rotation for select to authenticated using (ppm_is_active());

grant select on walk_rounds, walk_faults, attendance, rotation to authenticated;
grant delete on walk_rounds to authenticated;

-- تسجيل جولة كاملة: p_faults = [{item, priority, description, photo}] — كل عطل بيفتح شغلانة CM بالـ SLA بتاعه
create or replace function walk_submit(
  p_phase text, p_building text, p_floor text, p_responsible uuid,
  p_total int, p_comment text, p_faults jsonb
) returns uuid as $$
declare
  v_round uuid; f jsonb; v_cm uuid; n int := coalesce(jsonb_array_length(p_faults), 0);
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  if nullif(btrim(coalesce(p_building, '')), '') is null or nullif(btrim(coalesce(p_floor, '')), '') is null then
    raise exception 'اختار المبنى والدور';
  end if;
  if p_total is null or p_total < n then raise exception 'عدد البنود غير صالح'; end if;

  insert into walk_rounds (created_by, phase, building, floor, responsible, ok_count, fault_count, comment)
  values (auth.uid(), nullif(p_phase, ''), p_building, p_floor, p_responsible, p_total - n, n, nullif(btrim(coalesce(p_comment, '')), ''))
  returning id into v_round;

  for f in select * from jsonb_array_elements(coalesce(p_faults, '[]'::jsonb)) loop
    if nullif(f ->> 'photo', '') is null or nullif(btrim(coalesce(f ->> 'description', '')), '') is null then
      raise exception 'كل عطل لازم وصف وصورة';
    end if;
    insert into cm_requests (requester, phase, building, location, problem, maintenance, priority, responsible, photo_url, created_by)
    values ('المرور اليومي', coalesce(nullif(p_phase, ''), 'غير محدد'), p_building, p_floor || ' — ' || (f ->> 'item'),
            btrim(f ->> 'description'), 'معالجة العطل', f ->> 'priority', p_responsible, f ->> 'photo', auth.uid())
    returning id into v_cm;
    insert into walk_faults (round_id, check_item, priority, description, photo_url, cm_id)
    values (v_round, f ->> 'item', f ->> 'priority', btrim(f ->> 'description'), f ->> 'photo', v_cm);
  end loop;
  return v_round;
end;
$$ language plpgsql security definer set search_path = public;

-- حفظ الحضور
create or replace function att_set(p_date date, p_user uuid, p_status text, p_note text default null) returns void as $$
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  if p_status not in ('present', 'absent', 'leave') then raise exception 'حالة غير صالحة'; end if;
  insert into attendance (att_date, user_id, status, note, marked_by)
  values (coalesce(p_date, cairo_today()), p_user, p_status, nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  on conflict (att_date, user_id) do update set status = excluded.status, note = excluded.note, marked_by = excluded.marked_by;
end;
$$ language plpgsql security definer set search_path = public;

-- تعيين مبنى لشخص في أسبوع (أو مسحه لو p_building فاضي)
create or replace function rotation_set(p_week date, p_user uuid, p_building text) returns void as $$
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  if nullif(p_building, '') is null then
    delete from rotation where week_start = week_start(p_week) and user_id = p_user;
  else
    insert into rotation (week_start, user_id, building) values (week_start(p_week), p_user, p_building)
    on conflict (week_start, user_id) do update set building = excluded.building;
  end if;
end;
$$ language plpgsql security definer set search_path = public;

-- تدوير تلقائي: ياخد توزيع الأسبوع اللي فات ويزحّق كل واحد للمبنى اللي بعده في القايمة
create or replace function rotation_auto(p_week date) returns int as $$
declare n int; w date := week_start(p_week); codes text[];
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  select array_agg(code order by sort, code) into codes from ppm_buildings;
  if codes is null then return 0; end if;
  delete from rotation where week_start = w;
  insert into rotation (week_start, user_id, building)
  select w, r.user_id, codes[1 + (array_position(codes, r.building) % cardinality(codes))]
  from rotation r where r.week_start = w - 7 and array_position(codes, r.building) is not null;
  get diagnostics n = row_count;
  return n;
end;
$$ language plpgsql security definer set search_path = public;

revoke execute on function walk_submit(text, text, text, uuid, int, text, jsonb), att_set(date, uuid, text, text),
  rotation_set(date, uuid, text), rotation_auto(date) from anon, public;
grant execute on function walk_submit(text, text, text, uuid, int, text, jsonb), att_set(date, uuid, text, text),
  rotation_set(date, uuid, text), rotation_auto(date) to authenticated;
