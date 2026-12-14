-- ========================================================================
-- نظام إدارة ومتابعة طلبات الإصلاح والصيانة — ملف الإعداد الكامل (Supabase)
--
-- ملف واحد بيجمع كل حاجة (schema.sql + 02 → 14 القديمة) بالترتيب الصحيح:
-- الجداول، الصلاحيات (RLS)، الـ Triggers، الإشعارات، التقييم، سجل الطلبات،
-- إدارة الحسابات، الـ Storage، الـ Realtime، والـ GRANTs.
--
-- طريقة التشغيل: Supabase > SQL Editor > New query > الصق الملف كله > Run
-- آمن للإعادة: ممكن تشغّله أكتر من مرة من غير ما يمسح بيانات النظام.
--
-- كل المستخدمين بيدخلوا باسم مستخدم بس، والنظام بيحوّله لـ  username@orasys.com
-- ========================================================================


-- ------------------------------------------------------------------
-- 0) تنظيف النسخة المبسطة القديمة (لو موجودة)
--    لو قاعدة البيانات فيها جداول النسخة البسيطة (index.html الواحد)،
--    بيتم حذفها عشان تتعمل الجداول الكاملة مكانها.
--    الشرط: جدول specialties موجود ومن غير عمود default_duration_normal_minutes
--    (يعني دي النسخة البسيطة). النظام الكامل نفسه عمره ما بيتمسح هنا.
-- ------------------------------------------------------------------
do $$
begin
  if to_regclass('public.specialties') is not null
     and not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'specialties'
         and column_name = 'default_duration_normal_minutes'
     ) then
    raise notice 'Removing the old simple schema tables...';
    drop table if exists public.orders cascade;
    drop table if exists public.workers cascade;
    drop table if exists public.profiles cascade;
    drop table if exists public.contractors cascade;
    drop table if exists public.specialties cascade;
    drop function if exists public.my_role() cascade;
    drop function if exists public.my_contractor() cascade;
    drop function if exists public.guard_order() cascade;
  end if;
end $$;


-- ------------------------------------------------------------------
-- 1) الإضافات
-- ------------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;


-- ------------------------------------------------------------------
-- 2) الأنواع (Enums)
-- ------------------------------------------------------------------
do $$ begin
  create type user_role as enum ('admin', 'contractor', 'viewer');
exception when duplicate_object then null; end $$;
do $$ begin
  create type priority_level as enum ('normal', 'urgent');
exception when duplicate_object then null; end $$;
do $$ begin
  create type order_status as enum (
    'new', 'assigned', 'awaiting_workers', 'scheduled', 'in_progress',
    'stopped', 'completed', 'overdue'
  );
exception when duplicate_object then null; end $$;
-- لو النوع كان موجود من قبل من غير "مجدول"
alter type order_status add value if not exists 'scheduled' before 'in_progress';
do $$ begin
  create type worker_attendance_status as enum ('present', 'absent', 'not_recorded');
exception when duplicate_object then null; end $$;
do $$ begin
  create type worker_work_status as enum ('available', 'busy', 'waiting', 'unavailable');
exception when duplicate_object then null; end $$;
do $$ begin
  create type image_stage as enum ('before', 'during', 'after');
exception when duplicate_object then null; end $$;
do $$ begin
  create type repair_result as enum ('fully_resolved', 'partially_resolved', 'needs_revisit');
exception when duplicate_object then null; end $$;


-- ------------------------------------------------------------------
-- 3) الجداول
-- ------------------------------------------------------------------

-- المستخدمون (مرتبطين بـ auth.users)
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role user_role not null default 'viewer',
  contractor_id uuid,
  phone text,
  email text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table profiles add column if not exists email text;

-- التخصصات
create table if not exists specialties (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  default_duration_normal_minutes int not null default 480,
  default_duration_urgent_minutes int not null default 120,
  low_capacity_threshold int not null default 1,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- المقاولون
create table if not exists contractors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text unique,
  phone text,
  status text not null default 'active', -- active / suspended
  created_at timestamptz not null default now()
);

do $$ begin
  alter table profiles
    add constraint profiles_contractor_fk foreign key (contractor_id) references contractors(id) on delete set null;
exception when duplicate_object then null; end $$;

create table if not exists contractor_specialties (
  contractor_id uuid references contractors(id) on delete cascade,
  specialty_id uuid references specialties(id) on delete cascade,
  primary key (contractor_id, specialty_id)
);

-- العمال
create table if not exists workers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text,
  contractor_id uuid not null references contractors(id) on delete cascade,
  specialty_id uuid not null references specialties(id),
  phone text,
  work_status worker_work_status not null default 'unavailable',
  active boolean not null default true,
  hire_date date default current_date,
  created_at timestamptz not null default now()
);
create index if not exists idx_workers_contractor on workers(contractor_id);
create index if not exists idx_workers_specialty on workers(specialty_id);

-- الحضور اليومي
create table if not exists attendance (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references workers(id) on delete cascade,
  attendance_date date not null default current_date,
  status worker_attendance_status not null default 'not_recorded',
  confirmed_at timestamptz,
  confirmed_by uuid,
  absence_reason text,
  notes text,
  unique (worker_id, attendance_date)
);
create index if not exists idx_attendance_date on attendance(attendance_date);

-- طلبات الإصلاح
create sequence if not exists order_number_seq start 1000;

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  order_number int not null default nextval('order_number_seq') unique,
  unit_number text not null,
  unit_stage text,
  customer_name text not null,
  customer_phone text,
  problem_description text not null,
  specialty_id uuid references specialties(id),           -- اختياري: المقاول يحدده في المعاينة
  priority priority_level not null default 'normal',
  status order_status not null default 'new',
  contractor_id uuid references contractors(id),
  planned_duration_minutes int,
  scheduled_at timestamptz,                                -- موعد التنفيذ اللي حدده المقاول
  start_time timestamptz,
  deadline_time timestamptz,
  actual_end_time timestamptz,
  workers_required int not null default 1,
  stop_reason text,
  stop_reason_detail text,
  stopped_at timestamptz,
  execution_notes text,
  repair_result repair_result,
  parts_cost numeric default 0,                            -- أسعار المقاول
  materials_cost numeric default 0,
  labor_cost numeric default 0,
  final_price numeric,                                     -- السعر النهائي (المشرف)
  closed_at timestamptz,
  reopen_count int not null default 0,
  rating_token uuid not null default gen_random_uuid(),    -- رابط تقييم العميل
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- ترقية أي جدول orders قديم
alter table orders alter column specialty_id drop not null;
alter table orders add column if not exists scheduled_at timestamptz;
alter table orders add column if not exists parts_cost numeric default 0;
alter table orders add column if not exists materials_cost numeric default 0;
alter table orders add column if not exists labor_cost numeric default 0;
alter table orders add column if not exists final_price numeric;
alter table orders add column if not exists rating_token uuid not null default gen_random_uuid();

create index if not exists idx_orders_status on orders(status);
create index if not exists idx_orders_specialty on orders(specialty_id);
create index if not exists idx_orders_contractor on orders(contractor_id);
create index if not exists idx_orders_created_at on orders(created_at desc);
create unique index if not exists idx_orders_rating_token on orders(rating_token);

-- العمال المخصصين لكل طلب
create table if not exists order_workers (
  order_id uuid references orders(id) on delete cascade,
  worker_id uuid references workers(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  released_at timestamptz,
  primary key (order_id, worker_id, assigned_at)
);

-- قطع الغيار
create table if not exists order_spare_parts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  name text not null,
  code text,
  quantity numeric not null default 0,
  unit text,
  cost numeric,
  notes text
);

-- الخامات
create table if not exists order_materials (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  name text not null,
  quantity numeric not null default 0,
  unit text,
  cost numeric,
  notes text
);

-- الصور (ممكن تتربط ببند قطع غيار أو خامات)
create table if not exists order_images (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  stage image_stage not null,
  url text not null,
  uploaded_by uuid,
  uploaded_at timestamptz not null default now(),
  linked_part_id uuid references order_spare_parts(id) on delete set null,
  linked_material_id uuid references order_materials(id) on delete set null
);
alter table order_images add column if not exists linked_part_id uuid references order_spare_parts(id) on delete set null;
alter table order_images add column if not exists linked_material_id uuid references order_materials(id) on delete set null;
create index if not exists idx_order_images_part on order_images(linked_part_id);
create index if not exists idx_order_images_material on order_images(linked_material_id);

-- سجل العمليات (Audit Log)
create table if not exists audit_log (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references orders(id) on delete set null,
  actor_id uuid,
  actor_name text,                       -- اسم الفاعل وقت الحدث (يفضل لو الحساب اتحذف)
  action text not null,
  details jsonb,
  created_at timestamptz not null default now()
);
alter table audit_log add column if not exists actor_name text;
create index if not exists idx_audit_order on audit_log(order_id);
create index if not exists idx_audit_created on audit_log(created_at desc);

-- الإشعارات
create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  order_id uuid references orders(id) on delete cascade,
  type text not null,
  message text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_notifications_user on notifications(user_id, read);

-- تقييمات العملاء
create table if not exists order_ratings (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade unique,
  rating int not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);

-- المراجع على profiles: "on delete set null" عشان حذف حساب ما يمسحش السجلات
do $$
declare r record;
begin
  for r in
    select conrelid::regclass as tbl, conname
    from pg_constraint
    where contype = 'f'
      and confrelid = 'profiles'::regclass
      and conrelid in ('orders'::regclass, 'attendance'::regclass, 'order_images'::regclass, 'audit_log'::regclass)
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;

alter table orders
  add constraint orders_created_by_fkey foreign key (created_by) references profiles(id) on delete set null;
alter table attendance
  add constraint attendance_confirmed_by_fkey foreign key (confirmed_by) references profiles(id) on delete set null;
alter table order_images
  add constraint order_images_uploaded_by_fkey foreign key (uploaded_by) references profiles(id) on delete set null;
alter table audit_log
  add constraint audit_log_actor_id_fkey foreign key (actor_id) references profiles(id) on delete set null;


-- ------------------------------------------------------------------
-- 4) دوال مساعدة
-- ------------------------------------------------------------------
create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create or replace function current_role_name() returns user_role as $$
  select role from profiles where id = auth.uid();
$$ language sql stable security definer set search_path = public;

create or replace function current_contractor_id() returns uuid as $$
  select contractor_id from profiles where id = auth.uid();
$$ language sql stable security definer set search_path = public;

-- هل للعامل طلب مفتوح؟ (security definer عشان العدّ ما يتأثرش بصلاحيات اللي فاتح لوحة الطاقة)
create or replace function worker_has_open_order(p_worker_id uuid)
returns boolean as $$
begin
  return exists (
    select 1 from order_workers ow
    join orders o on o.id = ow.order_id
    where ow.worker_id = p_worker_id
      and ow.released_at is null
      and o.status <> 'completed'
  );
end;
$$ language plpgsql stable security definer set search_path = public;

-- معرّف مستخدم → "الاسم (الدور)"
create or replace function user_label(p_uid uuid)
returns text as $$
declare v_name text; v_role user_role;
begin
  select full_name, role into v_name, v_role from profiles where id = p_uid;
  if v_name is null or v_name = '' then return null; end if;
  return v_name || case
    when v_role = 'admin' then ' (مدير)'
    when v_role = 'contractor' then ' (مقاول)'
    when v_role = 'viewer' then ' (مشاهد)'
    else '' end;
end;
$$ language plpgsql stable security definer set search_path = public;


-- ------------------------------------------------------------------
-- 5) العروض (Views) — كلها security_invoker عشان تحترم RLS
-- ------------------------------------------------------------------
drop view if exists specialty_capacity;
create view specialty_capacity with (security_invoker = true) as
select
  s.id as specialty_id,
  s.name as specialty_name,
  count(w.id) filter (where w.active) as total_workers,
  count(w.id) filter (where w.active and a.status = 'present') as present_workers,
  count(w.id) filter (where w.active and (a.status = 'absent' or a.status is null)) as absent_workers,
  -- "في طلب" = حاضر ومتسند لطلب مفتوح، أو حالته 'busy'
  count(w.id) filter (where w.active and a.status = 'present' and (t.on_order or w.work_status = 'busy')) as on_order_workers,
  -- "متاح" = حاضر و'available' ومش في أي طلب مفتوح
  count(w.id) filter (where w.active and a.status = 'present' and not t.on_order and w.work_status = 'available') as available_workers
from specialties s
left join workers w on w.specialty_id = s.id
left join attendance a on a.worker_id = w.id and a.attendance_date = current_date
left join lateral (select worker_has_open_order(w.id) as on_order) t on true
group by s.id, s.name;

drop view if exists contractor_performance;
create view contractor_performance with (security_invoker = true) as
select
  c.id as contractor_id,
  c.name as contractor_name,
  count(o.id) as total_orders,
  count(o.id) filter (where o.status = 'completed') as completed_orders,
  count(o.id) filter (where o.status = 'overdue') as overdue_orders,
  count(o.id) filter (where o.status = 'stopped') as stopped_orders,
  avg(extract(epoch from (o.actual_end_time - o.start_time))/60) filter (where o.actual_end_time is not null) as avg_duration_minutes
from contractors c
left join orders o on o.contractor_id = c.id
group by c.id, c.name;

-- سجل الطلبات: مين أنشأ / مين تابع / مين قفل
drop view if exists order_log;
create view order_log with (security_invoker = true) as
select
  o.id as order_id,
  o.order_number,
  o.unit_number,
  o.customer_name,
  o.status,
  o.priority,
  o.created_at,
  o.created_by as created_by_uid,
  user_label(o.created_by) as created_by_label,
  (
    select al.actor_id from audit_log al
    where al.order_id = o.id
      and al.action in ('order_updated', 'order_assigned_to_contractor', 'inspection_completed', 'worker_assigned')
    order by al.created_at desc limit 1
  ) as last_tracked_by_uid,
  (
    select coalesce(al2.actor_name, user_label(al2.actor_id)) from audit_log al2
    where al2.order_id = o.id
      and al2.action in ('order_updated', 'order_assigned_to_contractor', 'inspection_completed', 'worker_assigned')
    order by al2.created_at desc limit 1
  ) as last_tracked_by_label,
  (
    select al3.actor_id from audit_log al3
    where al3.order_id = o.id and al3.action = 'order_closed'
    order by al3.created_at desc limit 1
  ) as closed_by_uid,
  (
    select coalesce(al4.actor_name, user_label(al4.actor_id)) from audit_log al4
    where al4.order_id = o.id and al4.action = 'order_closed'
    order by al4.created_at desc limit 1
  ) as closed_by_label,
  (
    select al5.created_at from audit_log al5
    where al5.order_id = o.id and al5.action = 'order_closed'
    order by al5.created_at desc limit 1
  ) as closed_at
from orders o;


-- ------------------------------------------------------------------
-- 6) Row Level Security
-- ------------------------------------------------------------------
alter table profiles enable row level security;
alter table specialties enable row level security;
alter table contractors enable row level security;
alter table contractor_specialties enable row level security;
alter table workers enable row level security;
alter table attendance enable row level security;
alter table orders enable row level security;
alter table order_workers enable row level security;
alter table order_images enable row level security;
alter table order_spare_parts enable row level security;
alter table order_materials enable row level security;
alter table audit_log enable row level security;
alter table notifications enable row level security;
alter table order_ratings enable row level security;

-- profiles: كل واحد يشوف نفسه، والمدير يشوف الكل. محدش يرفع صلاحيته لنفسه.
drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles for select
  using (id = auth.uid() or current_role_name() = 'admin');
drop policy if exists profiles_update_self on profiles;
create policy profiles_update_self on profiles for update
  using (id = auth.uid() or current_role_name() = 'admin')
  with check (
    current_role_name() = 'admin'
    or (
      id = auth.uid()
      and role = (select role from profiles where id = auth.uid())
      and contractor_id is not distinct from (select contractor_id from profiles where id = auth.uid())
    )
  );
drop policy if exists profiles_admin_insert on profiles;
create policy profiles_admin_insert on profiles for insert with check (current_role_name() = 'admin');

-- التخصصات / المقاولين: قراءة لأي حد مسجل، تعديل للمدير
drop policy if exists specialties_read on specialties;
create policy specialties_read on specialties for select using (auth.uid() is not null);
drop policy if exists specialties_write on specialties;
create policy specialties_write on specialties for all using (current_role_name() = 'admin');

drop policy if exists contractors_read on contractors;
create policy contractors_read on contractors for select using (auth.uid() is not null);
drop policy if exists contractors_write on contractors;
create policy contractors_write on contractors for all using (current_role_name() = 'admin');

drop policy if exists contractor_specialties_read on contractor_specialties;
create policy contractor_specialties_read on contractor_specialties for select using (auth.uid() is not null);
drop policy if exists contractor_specialties_write on contractor_specialties;
create policy contractor_specialties_write on contractor_specialties for all using (current_role_name() = 'admin');

-- العمال: المدير كله، المقاول عماله بس، المشاهد قراءة
drop policy if exists workers_select on workers;
create policy workers_select on workers for select
  using (
    current_role_name() = 'admin'
    or current_role_name() = 'viewer'
    or contractor_id = current_contractor_id()
  );
drop policy if exists workers_write_admin on workers;
create policy workers_write_admin on workers for all using (current_role_name() = 'admin');
drop policy if exists workers_write_contractor on workers;
create policy workers_write_contractor on workers for update
  using (contractor_id = current_contractor_id());
drop policy if exists workers_insert_contractor on workers;
create policy workers_insert_contractor on workers for insert
  with check (contractor_id = current_contractor_id());

-- الحضور
drop policy if exists attendance_select on attendance;
create policy attendance_select on attendance for select
  using (
    current_role_name() in ('admin', 'viewer')
    or worker_id in (select id from workers where contractor_id = current_contractor_id())
  );
drop policy if exists attendance_write on attendance;
create policy attendance_write on attendance for all
  using (
    current_role_name() = 'admin'
    or worker_id in (select id from workers where contractor_id = current_contractor_id())
  );

-- الطلبات: المدير والمشاهد الكل، المقاول طلباته بس
drop policy if exists orders_select on orders;
create policy orders_select on orders for select
  using (
    current_role_name() in ('admin', 'viewer')
    or contractor_id = current_contractor_id()
  );
drop policy if exists orders_insert on orders;
create policy orders_insert on orders for insert
  with check (current_role_name() = 'admin');
drop policy if exists orders_update on orders;
create policy orders_update on orders for update
  using (
    current_role_name() = 'admin'
    or contractor_id = current_contractor_id()
  );
drop policy if exists orders_delete_admin on orders;
create policy orders_delete_admin on orders for delete using (current_role_name() = 'admin');

-- الجداول التابعة للطلب
drop policy if exists order_workers_select on order_workers;
create policy order_workers_select on order_workers for select
  using (order_id in (select id from orders));
drop policy if exists order_workers_write on order_workers;
create policy order_workers_write on order_workers for all
  using (
    current_role_name() = 'admin'
    or order_id in (select id from orders where contractor_id = current_contractor_id())
  );

drop policy if exists order_images_select on order_images;
create policy order_images_select on order_images for select
  using (order_id in (select id from orders));
drop policy if exists order_images_write on order_images;
create policy order_images_write on order_images for insert
  with check (
    current_role_name() = 'admin'
    or order_id in (select id from orders where contractor_id = current_contractor_id())
  );

drop policy if exists order_spare_parts_select on order_spare_parts;
create policy order_spare_parts_select on order_spare_parts for select
  using (order_id in (select id from orders));
drop policy if exists order_spare_parts_write on order_spare_parts;
create policy order_spare_parts_write on order_spare_parts for all
  using (
    current_role_name() = 'admin'
    or order_id in (select id from orders where contractor_id = current_contractor_id())
  );

drop policy if exists order_materials_select on order_materials;
create policy order_materials_select on order_materials for select
  using (order_id in (select id from orders));
drop policy if exists order_materials_write on order_materials;
create policy order_materials_write on order_materials for all
  using (
    current_role_name() = 'admin'
    or order_id in (select id from orders where contractor_id = current_contractor_id())
  );

-- سجل العمليات: قراءة للمدير والمشاهد، والكتابة عن نفسك بس
drop policy if exists audit_log_select on audit_log;
create policy audit_log_select on audit_log for select
  using (current_role_name() in ('admin', 'viewer'));
drop policy if exists audit_log_insert on audit_log;
create policy audit_log_insert on audit_log for insert
  with check (actor_id = auth.uid() and current_role_name() in ('admin', 'contractor'));

-- الإشعارات: كل واحد يشوف إشعاراته
drop policy if exists notifications_select on notifications;
create policy notifications_select on notifications for select using (user_id = auth.uid());
drop policy if exists notifications_update on notifications;
create policy notifications_update on notifications for update using (user_id = auth.uid());
drop policy if exists notifications_insert on notifications;
create policy notifications_insert on notifications for insert with check (auth.uid() is not null);

-- التقييمات: قراءة للمدير والمشاهد (العميل بيقيّم عن طريق دالة عامة تحت)
drop policy if exists order_ratings_select on order_ratings;
create policy order_ratings_select on order_ratings for select
  using (current_role_name() in ('admin', 'viewer'));


-- ------------------------------------------------------------------
-- 7) Triggers وحراس البيانات
-- ------------------------------------------------------------------

-- updated_at تلقائي
drop trigger if exists trg_orders_updated_at on orders;
create trigger trg_orders_updated_at
before update on orders
for each row execute function set_updated_at();

-- حارس الإشعارات: المدير لأي حد، المستخدم لنفسه، المقاول للمدير بس
create or replace function trg_notifications_guard() returns trigger as $$
declare v_role user_role;
begin
  if auth.uid() is null then
    return new; -- إشعارات النظام التلقائية
  end if;
  v_role := current_role_name();
  if v_role is null then
    raise exception 'مستخدم غير معروف';
  end if;
  if v_role = 'admin' or new.user_id = auth.uid() then
    return new;
  end if;
  if v_role = 'contractor' and exists (
    select 1 from profiles p where p.id = new.user_id and p.role = 'admin'
  ) then
    return new;
  end if;
  raise exception 'لا يمكنك إرسال إشعارات لهذا المستخدم';
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists notifications_guard on notifications;
create trigger notifications_guard before insert on notifications
for each row execute function trg_notifications_guard();

-- حارس الطلبات: المقاول ما يعدلش البيانات الأساسية ولا يقفل الطلب ولا يحدد السعر النهائي
create or replace function trg_orders_contractor_guard() returns trigger as $$
declare v_role user_role;
begin
  v_role := current_role_name();
  if v_role = 'contractor' then
    if new.customer_name is distinct from old.customer_name
      or new.customer_phone is distinct from old.customer_phone
      or new.unit_number is distinct from old.unit_number
      or new.unit_stage is distinct from old.unit_stage
      or new.problem_description is distinct from old.problem_description
      or new.priority is distinct from old.priority
      or new.contractor_id is distinct from old.contractor_id then
      raise exception 'لا يمكن للمقاول تعديل بيانات الطلب الأساسية أو إعادة إسناده';
    end if;
    if new.status = 'completed' and old.status <> 'completed' then
      raise exception 'إغلاق الطلب يتم بواسطة المشرف فقط';
    end if;
    if new.final_price is distinct from old.final_price
      or new.repair_result is distinct from old.repair_result
      or new.actual_end_time is distinct from old.actual_end_time
      or new.closed_at is distinct from old.closed_at then
      raise exception 'السعر النهائي ونتيجة الإصلاح يتم تحديدهما بواسطة المشرف فقط';
    end if;
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

drop trigger if exists orders_contractor_guard on orders;
create trigger orders_contractor_guard before update on orders
for each row execute function trg_orders_contractor_guard();

-- حماية آخر مدير نشط
create or replace function trg_last_admin_guard() returns trigger as $$
declare v_active_admins int;
begin
  if old.role <> 'admin' then return new; end if;
  if new.role <> 'admin' or new.active = false then
    select count(*) into v_active_admins
    from profiles
    where role = 'admin' and active and id <> old.id;
    if v_active_admins = 0 then
      raise exception 'لا يمكن تعطيل أو تحويل آخر مدير نشط في النظام';
    end if;
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

drop trigger if exists last_admin_guard on profiles;
create trigger last_admin_guard before update on profiles
for each row execute function trg_last_admin_guard();

-- البريد يتملى تلقائياً في profiles من auth.users
create or replace function fill_profile_email() returns trigger as $$
begin
  if new.email is null then
    select u.email into new.email from auth.users u where u.id = new.id;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists trg_fill_profile_email on profiles;
create trigger trg_fill_profile_email
  before insert on profiles
  for each row execute function fill_profile_email();

update profiles p set email = u.email
from auth.users u
where u.id = p.id and p.email is null;

-- اسم الفاعل يتحفظ في السجل لحظة الحدث
create or replace function fill_audit_actor_name() returns trigger as $$
begin
  if new.actor_name is null and new.actor_id is not null then
    select full_name into new.actor_name from profiles where id = new.actor_id;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists trg_fill_audit_actor_name on audit_log;
create trigger trg_fill_audit_actor_name
  before insert on audit_log
  for each row execute function fill_audit_actor_name();


-- ------------------------------------------------------------------
-- 8) الإشعارات التلقائية
-- ------------------------------------------------------------------
create or replace function notify_role(p_role user_role, p_type text, p_message text, p_order_id uuid default null)
returns void as $$
begin
  insert into notifications (user_id, order_id, type, message)
  select id, p_order_id, p_type, p_message from profiles where role = p_role and active;
end;
$$ language plpgsql security definer set search_path = public;

create or replace function notify_contractor(p_contractor_id uuid, p_type text, p_message text, p_order_id uuid default null)
returns void as $$
begin
  insert into notifications (user_id, order_id, type, message)
  select id, p_order_id, p_type, p_message from profiles where contractor_id = p_contractor_id and active;
end;
$$ language plpgsql security definer set search_path = public;

-- عند تغيّر حالة الطلب أو إسناده
create or replace function trg_orders_notify() returns trigger as $$
begin
  if new.contractor_id is not null and (old.contractor_id is null or old.contractor_id <> new.contractor_id) then
    perform notify_contractor(new.contractor_id, 'order_assigned', 'تم إسناد طلب جديد رقم ' || new.order_number || ' إليك', new.id);
  end if;

  if new.status <> old.status then
    if new.status = 'stopped' then
      perform notify_role('admin', 'order_stopped', 'تم إيقاف الطلب رقم ' || new.order_number || ' — السبب: ' || coalesce(new.stop_reason, 'غير محدد'), new.id);
    elsif new.status = 'overdue' then
      perform notify_role('admin', 'order_overdue', '⚠️ الطلب رقم ' || new.order_number || ' تجاوز الوقت المحدد', new.id);
      if new.contractor_id is not null then
        perform notify_contractor(new.contractor_id, 'order_overdue', '⚠️ الطلب رقم ' || new.order_number || ' تجاوز الوقت المحدد', new.id);
      end if;
    elsif new.status = 'completed' then
      perform notify_role('admin', 'order_completed', 'انتهى الطلب رقم ' || new.order_number || ' ويحتاج مراجعة', new.id);
    elsif new.status = 'awaiting_workers' then
      if new.contractor_id is not null then
        perform notify_contractor(new.contractor_id, 'needs_workers', 'الطلب رقم ' || new.order_number || ' يحتاج تخصيص عمال', new.id);
      end if;
    end if;
  end if;

  return new;
end;
$$ language plpgsql set search_path = public;

drop trigger if exists orders_notify on orders;
create trigger orders_notify after update on orders
for each row execute function trg_orders_notify();

-- طلب جديد → كل المديرين
create or replace function trg_orders_notify_created() returns trigger as $$
begin
  perform notify_role('admin', 'order_created', 'طلب جديد رقم ' || new.order_number || ' — ' || new.unit_number, new.id);
  return new;
end;
$$ language plpgsql set search_path = public;

drop trigger if exists orders_notify_created on orders;
create trigger orders_notify_created after insert on orders
for each row execute function trg_orders_notify_created();

-- انخفاض / انعدام الطاقة الاستيعابية (مرة كل ساعة للتخصص)
create or replace function check_capacity_alert(p_specialty_id uuid) returns void as $$
declare
  v_available int;
  v_threshold int;
  v_name text;
  v_recent_count int;
begin
  select available_workers into v_available from specialty_capacity where specialty_id = p_specialty_id;
  select low_capacity_threshold, name into v_threshold, v_name from specialties where id = p_specialty_id;

  if v_available is null then return; end if;

  select count(*) into v_recent_count from notifications
    where type in ('capacity_zero', 'capacity_low')
    and message like '%' || v_name || '%'
    and created_at > now() - interval '1 hour';

  if v_recent_count > 0 then return; end if;

  if v_available = 0 then
    perform notify_role('admin', 'capacity_zero', '🔴 لا يوجد عمال متاحون في تخصص ' || v_name, null);
  elsif v_available <= v_threshold then
    perform notify_role('admin', 'capacity_low', '🟡 تنبيه: تخصص ' || v_name || ' لديه ' || v_available || ' عامل متاح فقط', null);
  end if;
end;
$$ language plpgsql security definer set search_path = public;

create or replace function trg_workers_capacity_check() returns trigger as $$
begin
  perform check_capacity_alert(new.specialty_id);
  return new;
end;
$$ language plpgsql set search_path = public;

drop trigger if exists workers_capacity_check on workers;
create trigger workers_capacity_check after update of work_status, active on workers
for each row execute function trg_workers_capacity_check();

create or replace function trg_attendance_capacity_check() returns trigger as $$
declare v_specialty uuid;
begin
  select specialty_id into v_specialty from workers where id = new.worker_id;
  perform check_capacity_alert(v_specialty);
  return new;
end;
$$ language plpgsql set search_path = public;

drop trigger if exists attendance_capacity_check on attendance;
create trigger attendance_capacity_check after insert or update of status on attendance
for each row execute function trg_attendance_capacity_check();

-- فحص دوري: تحويل المتأخر + تنبيه قرب انتهاء الوقت
-- ==================================================================
-- ربط تخصص العامل بالمقاول تلقائياً
-- أي عامل يتضاف أو يتعدل تخصصه، تخصصه بيتسجل على المقاول بتاعه
-- (في contractor_specialties) علشان المقاول يظهر في الطلبات بالتخصص ده.
-- آمن إنك تشغله أكتر من مرة.
-- ==================================================================
create or replace function trg_workers_link_contractor_specialty() returns trigger as $$
begin
  if new.contractor_id is not null and new.specialty_id is not null then
    insert into contractor_specialties (contractor_id, specialty_id)
    values (new.contractor_id, new.specialty_id)
    on conflict do nothing;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists workers_link_contractor_specialty on workers;
create trigger workers_link_contractor_specialty
after insert or update of contractor_id, specialty_id on workers
for each row execute function trg_workers_link_contractor_specialty();

-- ربط العمال الموجودين حالياً
insert into contractor_specialties (contractor_id, specialty_id)
select distinct contractor_id, specialty_id from workers
where contractor_id is not null and specialty_id is not null
on conflict do nothing;

create or replace function check_overdue_orders() returns void as $$
begin
  update orders set status = 'overdue'
  where status in ('in_progress', 'assigned', 'awaiting_workers', 'stopped')
    and deadline_time is not null
    and deadline_time < now();

  insert into notifications (user_id, order_id, type, message)
  select p.id, o.id, 'deadline_soon', '⚠️ متبقي أقل من 30 دقيقة على انتهاء الوقت المحدد للطلب رقم ' || o.order_number
  from orders o
  join profiles p on p.contractor_id = o.contractor_id
  where o.status = 'in_progress'
    and o.deadline_time between now() and now() + interval '30 minutes'
    and not exists (
      select 1 from notifications n
      where n.order_id = o.id and n.type = 'deadline_soon' and n.created_at > now() - interval '2 hours'
    );
end;
$$ language plpgsql security definer set search_path = public;

-- تشغيل الفحص كل 5 دقائق تلقائياً لو pg_cron متفعّل
-- (Database > Extensions > pg_cron). لو مش متفعّل السطر ده بيتخطى من غير خطأ.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $c$select cron.schedule('check-overdue-orders', '*/5 * * * *', 'select public.check_overdue_orders();')$c$;
  end if;
end $$;


-- ------------------------------------------------------------------
-- 9) دوال يستدعيها التطبيق (RPC)
-- ------------------------------------------------------------------

-- هواتف المديرين (لإشعار المعاينة من المقاول)
create or replace function list_admin_phones()
returns table (admin_id uuid, admin_phone text) as $$
declare v_role user_role;
begin
  v_role := current_role_name();
  if v_role is null or v_role not in ('admin', 'contractor') then
    raise exception 'غير مصرح';
  end if;
  return query select id, phone from profiles where role = 'admin' and active;
end;
$$ language plpgsql security definer set search_path = public;

-- سجل نشاط طلب (مين / عمل إيه / إمتى)
create or replace function order_activity(p_order_id uuid)
returns table (
  id uuid,
  action text,
  details jsonb,
  actor_label text,
  created_at timestamptz
) as $$
declare v_role user_role;
begin
  v_role := current_role_name();
  if v_role is null or v_role not in ('admin', 'viewer') then
    if not exists (
      select 1 from orders o
      where o.id = p_order_id and o.contractor_id = current_contractor_id()
    ) then
      raise exception 'غير مصرح';
    end if;
  end if;
  return query
    select al.id, al.action, al.details,
           coalesce(al.actor_name, user_label(al.actor_id)), al.created_at
    from audit_log al
    where al.order_id = p_order_id
    order by al.created_at;
end;
$$ language plpgsql stable security definer set search_path = public;

-- صفحة التقييم العامة (من غير تسجيل دخول) — بالرمز بس
create or replace function get_order_for_rating(p_token uuid)
returns table (order_number int, unit_number text, customer_name text, already_rated boolean) as $$
  select o.order_number, o.unit_number, o.customer_name,
         exists(select 1 from order_ratings r where r.order_id = o.id) as already_rated
  from orders o
  where o.rating_token = p_token and o.status = 'completed';
$$ language sql security definer stable set search_path = public;

create or replace function submit_order_rating(p_token uuid, p_rating int, p_comment text)
returns boolean as $$
declare v_order_id uuid;
begin
  select id into v_order_id from orders where rating_token = p_token and status = 'completed';
  if v_order_id is null then
    return false;
  end if;
  insert into order_ratings (order_id, rating, comment)
  values (v_order_id, p_rating, p_comment)
  on conflict (order_id) do nothing;
  return true;
end;
$$ language plpgsql security definer set search_path = public;


-- ------------------------------------------------------------------
-- 10) إدارة الحسابات من داخل القاعدة (من غير Edge Functions)
--     اسم المستخدم بيتحول تلقائياً إلى username@orasys.com
-- ------------------------------------------------------------------

-- تحويل اسم مستخدم إلى بريد الدخول
create or replace function login_email(p_username text) returns text as $$
  select case
    when nullif(btrim(coalesce(p_username, '')), '') is null then null
    when position('@' in btrim(p_username)) > 0 then lower(btrim(p_username))
    else lower(btrim(p_username)) || '@orasys.com'
  end;
$$ language sql immutable;

-- (داخلية) إنشاء مستخدم دخول في auth — مش متاحة للتطبيق مباشرة،
-- بس ممكن تستخدمها من SQL Editor لإنشاء أول مدير.
create or replace function _create_auth_user(p_username text, p_password text, p_full_name text default '')
returns uuid as $$
declare
  v_uid uuid := gen_random_uuid();
  v_email text := login_email(p_username);
begin
  if v_email is null then
    raise exception 'اسم المستخدم مطلوب';
  end if;
  if length(coalesce(p_password, '')) < 6 then
    raise exception 'كلمة المرور يجب أن تكون 6 أحرف على الأقل';
  end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'اسم المستخدم مستخدم بالفعل';
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated',
    v_email, extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', coalesce(p_full_name, ''), 'email_verified', true),
    now(), now(),
    '', '', '', ''
  );

  insert into auth.identities (
    id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(), v_uid, v_uid::text,
    jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now()
  );

  return v_uid;
end;
$$ language plpgsql security definer set search_path = public, extensions;

-- إنشاء حساب جديد (للمدير فقط) — تستدعيها صفحة "الحسابات"
create or replace function admin_create_user(
  p_email text,
  p_password text,
  p_full_name text,
  p_phone text default null,
  p_role text default 'viewer',
  p_contractor_id uuid default null
) returns uuid as $$
declare
  v_uid uuid;
begin
  if current_role_name() is distinct from 'admin' then
    raise exception 'تحتاج صلاحية مدير';
  end if;
  if p_role not in ('admin', 'contractor', 'viewer') then
    raise exception 'دور غير صالح';
  end if;

  v_uid := _create_auth_user(p_email, p_password, p_full_name);

  insert into profiles (id, full_name, phone, role, contractor_id, email, active)
  values (
    v_uid,
    coalesce(nullif(btrim(coalesce(p_full_name, '')), ''), split_part(login_email(p_email), '@', 1)),
    nullif(btrim(coalesce(p_phone, '')), ''),
    p_role::user_role,
    p_contractor_id,
    login_email(p_email),
    true
  );

  return v_uid;
end;
$$ language plpgsql security definer set search_path = public;

-- تعديل متقدم لحساب (اسم / اسم مستخدم / هاتف / دور / مقاول / تفعيل / كلمة مرور)
create or replace function admin_update_user(
  p_user_id uuid,
  p_full_name text,
  p_phone text,
  p_email text,
  p_role text,
  p_contractor_id uuid,
  p_active boolean,
  p_password text default null
) returns void as $$
declare
  v_target profiles;
  v_email text := login_email(p_email);
  v_password text := nullif(coalesce(p_password, ''), '');
begin
  if current_role_name() is distinct from 'admin' then
    raise exception 'تحتاج صلاحية مدير';
  end if;

  select * into v_target from profiles where id = p_user_id;
  if v_target.id is null then
    raise exception 'الحساب غير موجود';
  end if;

  if p_role not in ('admin', 'contractor', 'viewer') then
    raise exception 'دور غير صالح';
  end if;

  if v_target.role = 'admin' and v_target.active and (p_role <> 'admin' or p_active = false) then
    if (select count(*) from profiles where role = 'admin' and active and id <> p_user_id) = 0 then
      raise exception 'لا يمكن تعطيل أو تحويل آخر مدير نشط في النظام';
    end if;
  end if;

  if v_email is not null and v_email <> lower(coalesce(v_target.email, '')) then
    if exists (select 1 from auth.users where lower(email) = v_email and id <> p_user_id) then
      raise exception 'اسم المستخدم مستخدم بالفعل في حساب آخر';
    end if;
    update auth.users
    set email = v_email,
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        email_change = '',
        updated_at = now()
    where id = p_user_id;

    update auth.identities
    set identity_data = jsonb_set(identity_data, '{email}', to_jsonb(v_email)),
        updated_at = now()
    where user_id = p_user_id and provider = 'email';
  end if;

  if v_password is not null then
    if length(v_password) < 6 then
      raise exception 'كلمة المرور يجب أن تكون 6 أحرف على الأقل';
    end if;
    update auth.users
    set encrypted_password = extensions.crypt(v_password, extensions.gen_salt('bf')),
        updated_at = now()
    where id = p_user_id;
  end if;

  update profiles
  set full_name = coalesce(nullif(btrim(coalesce(p_full_name, '')), ''), v_target.full_name),
      phone = nullif(btrim(coalesce(p_phone, '')), ''),
      role = p_role::user_role,
      contractor_id = p_contractor_id,
      active = coalesce(p_active, true),
      email = coalesce(v_email, v_target.email)
  where id = p_user_id;
end;
$$ language plpgsql security definer set search_path = public, extensions;

-- حذف حساب نهائياً (السجلات التاريخية بتفضل)
create or replace function admin_delete_user(p_user_id uuid)
returns void as $$
declare
  v_target profiles;
begin
  if current_role_name() is distinct from 'admin' then
    raise exception 'تحتاج صلاحية مدير';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'لا يمكنك حذف حسابك الحالي';
  end if;

  select * into v_target from profiles where id = p_user_id;
  if v_target.id is null then
    raise exception 'الحساب غير موجود';
  end if;

  if v_target.role = 'admin' and v_target.active then
    if (select count(*) from profiles where role = 'admin' and active and id <> p_user_id) = 0 then
      raise exception 'لا يمكن حذف آخر مدير نشط في النظام';
    end if;
  end if;

  delete from auth.users where id = p_user_id;
end;
$$ language plpgsql security definer set search_path = public;


-- ------------------------------------------------------------------
-- 10-ب) الدخول بكود QR (زي Zed East) — من غير Edge Functions
--     كل مستخدم ليه كود سري (64 حرف) بيعمله المدير من صفحة "الحسابات".
--     لما حد يمسح الكود، الدالة qr_login بتطلّع كود دخول لمرة واحدة،
--     والتطبيق بيستخدمه مع Supabase Auth (verifyOtp) عشان يفتح الجلسة.
-- ------------------------------------------------------------------
create table if not exists user_qr_tokens (
  user_id uuid primary key references profiles(id) on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table user_qr_tokens enable row level security;

-- المدير بس يشوف الأكواد (الإنشاء والإلغاء عن طريق الدوال تحت)
drop policy if exists user_qr_tokens_admin_select on user_qr_tokens;
create policy user_qr_tokens_admin_select on user_qr_tokens for select
  using (current_role_name() = 'admin');

-- إنشاء / تجديد كود QR لمستخدم (للمدير بس)
create or replace function admin_qr_generate(p_user_id uuid)
returns text as $$
declare v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if current_role_name() is distinct from 'admin' then
    raise exception 'تحتاج صلاحية مدير';
  end if;
  if not exists (select 1 from profiles where id = p_user_id) then
    raise exception 'الحساب غير موجود';
  end if;
  insert into user_qr_tokens (user_id, token, created_at, last_used_at)
  values (p_user_id, v_token, now(), null)
  on conflict (user_id) do update set token = excluded.token, created_at = now(), last_used_at = null;
  return v_token;
end;
$$ language plpgsql security definer set search_path = public, extensions;

-- إلغاء كود QR لمستخدم (للمدير بس)
create or replace function admin_qr_revoke(p_user_id uuid)
returns void as $$
begin
  if current_role_name() is distinct from 'admin' then
    raise exception 'تحتاج صلاحية مدير';
  end if;
  delete from user_qr_tokens where user_id = p_user_id;
end;
$$ language plpgsql security definer set search_path = public;

-- الدخول بالكود (متاحة للزائر قبل تسجيل الدخول)
-- بترجع البريد + كود لمرة واحدة صالح لمدة ساعة بحد أقصى
create or replace function qr_login(p_token text)
returns table (email text, otp text) as $$
declare
  v_token text := lower(btrim(coalesce(p_token, '')));
  v_uid uuid;
  v_email text;
  v_active boolean;
  v_otp text := encode(extensions.gen_random_bytes(16), 'hex');
  v_hash text;
begin
  if v_token !~ '^[a-f0-9]{64}$' then
    raise exception 'كود غير صالح';
  end if;

  select t.user_id into v_uid from user_qr_tokens t where t.token = v_token;
  if v_uid is null then
    raise exception 'الكود غير صالح أو تم إلغاؤه';
  end if;

  select p.active into v_active from profiles p where p.id = v_uid;
  if v_active is distinct from true then
    raise exception 'الحساب موقوف، تواصل مع الإدارة';
  end if;

  select lower(u.email) into v_email from auth.users u where u.id = v_uid;
  if v_email is null then
    raise exception 'تعذّر إيجاد الحساب';
  end if;

  -- نفس طريقة Supabase Auth في تخزين الأكواد: sha224(email + otp)
  v_hash := encode(extensions.digest(v_email || v_otp, 'sha224'), 'hex');

  update auth.users
  set recovery_token = v_hash,
      recovery_sent_at = now()
  where id = v_uid;

  -- النسخ الأحدث من Supabase Auth بتقرا الأكواد من جدول one_time_tokens كمان
  begin
    if to_regclass('auth.one_time_tokens') is not null then
      delete from auth.one_time_tokens where user_id = v_uid and token_type = 'recovery_token';
      if exists (select 1 from information_schema.columns
                 where table_schema = 'auth' and table_name = 'one_time_tokens' and column_name = 'expires_at') then
        execute 'insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to, created_at, updated_at, expires_at)
                 values (gen_random_uuid(), $1, ''recovery_token'', $2, $3, now(), now(), now() + interval ''10 minutes'')'
          using v_uid, v_hash, v_email;
      else
        execute 'insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to, created_at, updated_at)
                 values (gen_random_uuid(), $1, ''recovery_token'', $2, $3, now(), now())'
          using v_uid, v_hash, v_email;
      end if;
    end if;
  exception when others then
    null; -- لو الجدول مش متاح، الطريقة الأساسية (عمود recovery_token) كفاية
  end;

  update user_qr_tokens set last_used_at = now() where user_id = v_uid;

  email := v_email;
  otp := v_otp;
  return next;
end;
$$ language plpgsql security definer set search_path = public, extensions;

-- ------------------------------------------------------------------
-- 11) Storage: bucket صور الطلبات (صور بس، وحد أقصى 10MB)
-- ------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('order-images', 'order-images', true)
on conflict (id) do nothing;

drop policy if exists "order images public read" on storage.objects;
create policy "order images public read" on storage.objects for select
  using (bucket_id = 'order-images');
drop policy if exists "order images authenticated upload" on storage.objects;
create policy "order images authenticated upload" on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'order-images'
    and auth.uid() is not null
    and (coalesce(metadata->>'mimetype', metadata->>'contentType') like 'image/%')
    and coalesce((metadata->>'size')::bigint, 0) < 10485760
  );


-- ------------------------------------------------------------------
-- 12) Realtime لجرس الإشعارات
-- ------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
     ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;


-- ------------------------------------------------------------------
-- 13) GRANTs صريحة (مشروعك محتاجها عشان الـ API يشوف الجداول)
--     RLS فوق بيحدد مين يشوف إيه بالظبط.
-- ------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

-- المستخدم المسجل: كل الجداول والعروض (والصفوف محكومة بـ RLS)
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- الزائر (anon): مفيش وصول لأي جدول — بس دالتين صفحة التقييم العامة
revoke all on all tables in schema public from anon;
revoke insert, update, delete on table notifications from anon;
grant execute on function get_order_for_rating(uuid) to anon;
grant execute on function submit_order_rating(uuid, int, text) to anon;
grant execute on function qr_login(text) to anon, authenticated;

-- دوال الحسابات: للمسجلين بس (وجواها فحص إن المتصل مدير)
revoke all on function admin_create_user(text, text, text, text, text, uuid) from public, anon;
revoke all on function admin_update_user(uuid, text, text, text, text, uuid, boolean, text) from public, anon;
revoke all on function admin_delete_user(uuid) from public, anon;
revoke all on function admin_qr_generate(uuid) from public, anon;
revoke all on function admin_qr_revoke(uuid) from public, anon;
grant execute on function admin_create_user(text, text, text, text, text, uuid) to authenticated;
grant execute on function admin_update_user(uuid, text, text, text, text, uuid, boolean, text) to authenticated;
grant execute on function admin_delete_user(uuid) to authenticated;
grant execute on function admin_qr_generate(uuid) to authenticated;
grant execute on function admin_qr_revoke(uuid) to authenticated;

-- الدالة الداخلية لإنشاء مستخدم auth: ممنوعة على التطبيق تماماً
revoke all on function _create_auth_user(text, text, text) from public, anon, authenticated;


-- ------------------------------------------------------------------
-- 14) بيانات ابتدائية (تخصصات شائعة)
-- ------------------------------------------------------------------
insert into specialties (name, default_duration_normal_minutes, default_duration_urgent_minutes) values
  ('كهرباء', 480, 120),
  ('سباكة', 360, 60),
  ('نجارة', 480, 180),
  ('تكييف', 720, 240),
  ('دهانات', 480, 180),
  ('ألوميتال', 480, 180),
  ('أعمال مدنية', 720, 240)
on conflict (name) do nothing;


-- ------------------------------------------------------------------
-- 15) أول مدير للنظام
--     لو المستخدم esamy@orasys.com موجود في Authentication، بيتعمله
--     profile بدور admin تلقائياً. لو مش موجود، السطر ده مش بيعمل حاجة.
--
--     لإنشاء مدير جديد خالص من هنا (بدل Dashboard)، شيل الـ -- من السطر ده
--     وغيّر اسم المستخدم وكلمة المرور، وبعدين شغّل البلوك اللي تحته بنفس الاسم:
--       select _create_auth_user('admin', 'غير-كلمة-المرور-دي', 'المدير');
-- ------------------------------------------------------------------
do $$
declare
  v_username text := 'esamy';          -- ← اسم مستخدم المدير الأول
  v_uid uuid;
begin
  select id into v_uid from auth.users where lower(email) = login_email(v_username);
  if v_uid is null then
    raise notice 'المستخدم % غير موجود في Authentication — أنشئه أولاً ثم أعد تشغيل هذا الجزء', login_email(v_username);
    return;
  end if;
  insert into profiles (id, full_name, role, email, active)
  values (v_uid, v_username, 'admin', login_email(v_username), true)
  on conflict (id) do update set role = 'admin', active = true;
end $$;


-- تحديث ذاكرة PostgREST فوراً
notify pgrst, 'reload schema';


-- ========================================================================
-- (15) الأولويات 1/2/3 + شيفت 8 ساعات + الإجازات الرسمية — نفس ملف supabase/15-priorities-shift-sla.sql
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

-- ========================================================================
-- (16) المهلة بأيام العمل — شيفت 9 ص لـ 5 م + الجمعة والسبت إجازة — نفس ملف supabase/16-sla-working-days-9to5.sql
-- ========================================================================

-- عدد ساعات العمل لكل أولوية = عدد الأيام × ساعات الشيفت
create or replace function priority_hours(p priority_level) returns numeric as $$
  select (case p::text when '1' then 1 when '2' then 3 when '3' then 5 else 3 end)
         * coalesce((select shift_hours from work_calendar where id = 1), 8)::numeric;
$$ language sql stable security definer set search_path = public;

alter table work_calendar alter column shift_start set default '09:00';
alter table work_calendar alter column weekend_days set default '{5,6}';

-- الجمعة (5) والسبت (6) إجازة أسبوعية دايماً، ولو الشيفت لسه على الافتراضي القديم (8 ص) نخليه 9 ص.
-- تعديل الصف ده بيعيد حساب مواعيد الطلبات المفتوحة تلقائي.
update work_calendar
set shift_start = case when shift_start = '08:00' then '09:00'::time else shift_start end,
    weekend_days = (select array_agg(distinct d order by d) from unnest(weekend_days || '{5,6}'::int[]) d),
    updated_at = now()
where id = 1;

-- إعادة حساب المهلة لكل الطلبات (المفتوحة: الموعد النهائي كمان، إلا لو المشرف مددها يدوي)
select recalc_open_orders_sla();
update orders set sla_due_at = add_work_hours(created_at, priority_hours(priority))
where status = 'completed';

notify pgrst, 'reload schema';
