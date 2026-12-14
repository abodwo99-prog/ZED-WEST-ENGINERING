-- ========================================================================
-- تحديث: الأولويات 1 / 2 / 3 + حساب المهلة بشيفت 8 ساعات + الإجازات الرسمية
--
-- طريقة التشغيل: Supabase > SQL Editor > New query > الصق الملف ده كله > Run
-- آمن للإعادة: ممكن تشغّله أكتر من مرة.
--
-- اللي بيعمله:
--   1) الأولوية بقت 1 / 2 / 3 بدل عاجل / عادي  (عاجل ← 1 ، عادي ← 2)
--   2) المهلة: أولوية 1 = 24 ساعة عمل ، 2 = 72 ساعة ، 3 = 120 ساعة
--   3) ساعات العمل بتتحسب كشيفت 8 ساعات في اليوم (افتراضي 8 ص → 4 م بتوقيت القاهرة)
--   4) جدول الإجازات الرسمية: أيام الإجازة مابتتحسبش من المهلة
--   5) لو أضفت/مسحت إجازة، مواعيد الطلبات المفتوحة بتتحسب تاني تلقائي
-- ========================================================================


-- ------------------------------------------------------------------
-- 1) قيم الأولوية الجديدة
-- ------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
             where t.typname = 'priority_level' and e.enumlabel = 'urgent') then
    alter type priority_level rename value 'urgent' to '1';
  end if;
  if exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
             where t.typname = 'priority_level' and e.enumlabel = 'normal') then
    alter type priority_level rename value 'normal' to '2';
  end if;
end $$;
alter type priority_level add value if not exists '3';


-- ------------------------------------------------------------------
-- 2) إعدادات الشيفت (صف واحد بس)
-- ------------------------------------------------------------------
create table if not exists work_calendar (
  id int primary key default 1 check (id = 1),
  shift_start time not null default '08:00',
  shift_hours numeric not null default 8 check (shift_hours > 0 and shift_hours <= 24),
  weekend_days int[] not null default '{}',          -- 0=الأحد ... 5=الجمعة 6=السبت (فاضي = مفيش إجازة أسبوعية)
  timezone text not null default 'Africa/Cairo',
  updated_at timestamptz not null default now()
);
insert into work_calendar (id) values (1) on conflict (id) do nothing;


-- ------------------------------------------------------------------
-- 3) جدول الإجازات الرسمية
-- ------------------------------------------------------------------
create table if not exists holidays (
  id uuid primary key default gen_random_uuid(),
  holiday_date date not null unique,
  name text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

alter table work_calendar enable row level security;
alter table holidays enable row level security;

drop policy if exists work_calendar_read on work_calendar;
create policy work_calendar_read on work_calendar for select using (auth.uid() is not null);
drop policy if exists work_calendar_write on work_calendar;
create policy work_calendar_write on work_calendar for update using (current_role_name() = 'admin');

drop policy if exists holidays_read on holidays;
create policy holidays_read on holidays for select using (auth.uid() is not null);
drop policy if exists holidays_write on holidays;
create policy holidays_write on holidays for all
  using (current_role_name() = 'admin') with check (current_role_name() = 'admin');

grant select, insert, update, delete on work_calendar, holidays to authenticated;


-- ------------------------------------------------------------------
-- 4) دوال الحساب
-- ------------------------------------------------------------------
-- عدد ساعات العمل لكل أولوية
create or replace function priority_hours(p priority_level) returns numeric as $$
  select case p::text when '1' then 24 when '2' then 72 when '3' then 120 else 72 end::numeric;
$$ language sql immutable;

-- هل اليوم ده يوم عمل؟ (مش إجازة رسمية ومش إجازة أسبوعية)
create or replace function is_work_day(d date) returns boolean as $$
  select not exists (select 1 from holidays h where h.holiday_date = d)
     and not (extract(dow from d)::int = any (coalesce((select weekend_days from work_calendar where id = 1), '{}')));
$$ language sql stable security definer set search_path = public;

-- يضيف عدد ساعات عمل على وقت البداية، بحساب شيفت واحد في اليوم ومن غير أيام الإجازة
create or replace function add_work_hours(p_start timestamptz, p_hours numeric) returns timestamptz as $$
declare
  v_tz text := 'Africa/Cairo';
  v_shift_start time := '08:00';
  v_shift_hours numeric := 8;
  v_left interval;
  v_cur timestamp;
  v_day date;
  v_day_start timestamp;
  v_day_end timestamp;
  v_guard int := 0;
begin
  if p_start is null or p_hours is null then return null; end if;
  select timezone, shift_start, shift_hours into v_tz, v_shift_start, v_shift_hours
  from work_calendar where id = 1;
  v_tz := coalesce(v_tz, 'Africa/Cairo');
  v_shift_start := coalesce(v_shift_start, '08:00');
  v_shift_hours := coalesce(v_shift_hours, 8);

  v_left := make_interval(secs => p_hours * 3600);
  v_cur := p_start at time zone v_tz;          -- الوقت المحلي

  loop
    v_guard := v_guard + 1;
    if v_guard > 4000 then raise exception 'add_work_hours: مفيش أيام عمل كفاية'; end if;

    v_day := v_cur::date;
    v_day_start := v_day + v_shift_start;
    v_day_end := v_day_start + make_interval(secs => v_shift_hours * 3600);

    if not is_work_day(v_day) or v_cur >= v_day_end then
      v_cur := (v_day + 1) + v_shift_start;      -- أول الشيفت في اليوم اللي بعده
      continue;
    end if;
    if v_cur < v_day_start then v_cur := v_day_start; end if;

    if v_left <= (v_day_end - v_cur) then
      return (v_cur + v_left) at time zone v_tz;
    end if;
    v_left := v_left - (v_day_end - v_cur);
    v_cur := (v_day + 1) + v_shift_start;
  end loop;
end;
$$ language plpgsql stable security definer set search_path = public;

-- ساعات العمل بين وقتين (للعرض: الوقت المتبقي)
create or replace function work_hours_between(p_from timestamptz, p_to timestamptz) returns numeric as $$
declare
  v_tz text := 'Africa/Cairo';
  v_shift_start time := '08:00';
  v_shift_hours numeric := 8;
  v_from timestamp; v_to timestamp; v_day date; v_s timestamp; v_e timestamp;
  v_total numeric := 0; v_sign int := 1;
begin
  if p_from is null or p_to is null then return null; end if;
  if p_to < p_from then v_sign := -1; select p_to, p_from into p_from, p_to; end if;
  select timezone, shift_start, shift_hours into v_tz, v_shift_start, v_shift_hours from work_calendar where id = 1;
  v_tz := coalesce(v_tz, 'Africa/Cairo'); v_shift_start := coalesce(v_shift_start, '08:00'); v_shift_hours := coalesce(v_shift_hours, 8);
  v_from := p_from at time zone v_tz; v_to := p_to at time zone v_tz;
  if v_to::date - v_from::date > 4000 then return null; end if;
  v_day := v_from::date;
  while v_day <= v_to::date loop
    if is_work_day(v_day) then
      v_s := greatest(v_day + v_shift_start, v_from);
      v_e := least(v_day + v_shift_start + make_interval(secs => v_shift_hours * 3600), v_to);
      if v_e > v_s then v_total := v_total + extract(epoch from (v_e - v_s)) / 3600; end if;
    end if;
    v_day := v_day + 1;
  end loop;
  return round(v_sign * v_total, 2);
end;
$$ language plpgsql stable security definer set search_path = public;

grant execute on function priority_hours(priority_level), is_work_day(date),
  add_work_hours(timestamptz, numeric), work_hours_between(timestamptz, timestamptz) to authenticated;


-- ------------------------------------------------------------------
-- 5) مهلة الطلب (SLA) — بتتحسب تلقائي من وقت إنشاء الطلب والأولوية
-- ------------------------------------------------------------------
alter table orders add column if not exists sla_due_at timestamptz;
alter table orders alter column priority set default '2';

create or replace function trg_orders_sla() returns trigger as $$
begin
  if tg_op = 'INSERT' then
    new.sla_due_at := add_work_hours(coalesce(new.created_at, now()), priority_hours(new.priority));
    new.deadline_time := new.sla_due_at;
  elsif new.priority is distinct from old.priority then
    new.sla_due_at := add_work_hours(old.created_at, priority_hours(new.priority));
    -- لو المشرف ماغيرش الموعد النهائي يدوي في نفس التعديل، ناخد المهلة الجديدة
    if new.deadline_time is not distinct from old.deadline_time then
      new.deadline_time := new.sla_due_at;
    end if;
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

drop trigger if exists orders_sla on orders;
create trigger orders_sla before insert or update of priority on orders
for each row execute function trg_orders_sla();

-- إعادة حساب مهلة الطلبات المفتوحة (بعد تعديل الإجازات أو الشيفت).
-- الطلب اللي المشرف مدد مهلته يدوي، موعده النهائي مابيتغيرش.
create or replace function recalc_open_orders_sla() returns void as $$
begin
  update orders o
  set deadline_time = case when o.deadline_time is not distinct from o.sla_due_at
                           then x.new_sla else o.deadline_time end,
      sla_due_at = x.new_sla
  from (
    select id, add_work_hours(created_at, priority_hours(priority)) as new_sla
    from orders where status <> 'completed'
  ) x
  where o.id = x.id and o.sla_due_at is distinct from x.new_sla;
end;
$$ language plpgsql security definer set search_path = public;

create or replace function trg_recalc_sla() returns trigger as $$
begin
  perform recalc_open_orders_sla();
  return null;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists holidays_recalc on holidays;
create trigger holidays_recalc after insert or update or delete on holidays
for each statement execute function trg_recalc_sla();

drop trigger if exists work_calendar_recalc on work_calendar;
create trigger work_calendar_recalc after update on work_calendar
for each statement execute function trg_recalc_sla();


-- ------------------------------------------------------------------
-- 6) تطبيق القاعدة الجديدة على الطلبات الموجودة
--    (المفتوحة: الموعد النهائي يتحسب من جديد. المنتهية: بنحفظ المهلة بس للتقارير)
-- ------------------------------------------------------------------
update orders
set sla_due_at = add_work_hours(created_at, priority_hours(priority))
where sla_due_at is null;

update orders
set deadline_time = sla_due_at
where status <> 'completed' and deadline_time is distinct from sla_due_at
  and not exists (select 1 from audit_log a where a.order_id = orders.id and a.action = 'deadline_extended');
notify pgrst, 'reload schema';
