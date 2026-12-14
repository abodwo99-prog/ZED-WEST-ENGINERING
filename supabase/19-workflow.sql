-- ========================================================================
-- تحديث (19): دورة الطلب بالمراحل + الصلاحيات حسب المرحلة
--
-- شغّله بعد 18-workflow-roles.sql. Supabase > SQL Editor > New query > الصق الملف كله > Run
-- آمن للإعادة، ومابيمسحش بيانات.
--
-- القاعدة: محدش (غير المدير) بيعدّل الطلب مباشرة. كل انتقال بيتم من دالة
-- order_action اللي بتتأكد إن المستخدم هو صاحب المرحلة الحالية وتبع نفس المقاول.
-- ========================================================================

-- ------------------------------------------------------------------ 1) أعمدة جديدة
alter table orders add column if not exists stage text;
alter table orders add column if not exists inspection_at timestamptz;
alter table orders add column if not exists inspector_worker_id uuid references workers(id) on delete set null;
alter table orders add column if not exists diagnosis text;
alter table orders add column if not exists parts_needed text;
alter table orders add column if not exists parts_available boolean;
alter table orders add column if not exists earliest_start timestamptz;
alter table orders add column if not exists estimated_cost numeric;
alter table orders add column if not exists delay_reason text;
alter table orders add column if not exists client_note text;
alter table orders add column if not exists client_informed boolean not null default false;
alter table orders add column if not exists payment_status text not null default 'unpaid';
alter table orders add column if not exists cancel_reason text;
alter table orders add column if not exists review_note text;

alter table order_images add column if not exists kind text;   -- null = صورة عادية، 'pop' = إثبات دفع، 'video'

-- الطلبات الموجودة: نحطها في أقرب مرحلة
update orders set stage = case
  when status::text = 'completed' then 'closed'
  when contractor_id is null then 'new'
  when status::text in ('new', 'assigned') then 'assigned'
  when status::text in ('awaiting_workers', 'scheduled') then 'ready'
  else 'execution'
end where stage is null;

alter table orders alter column stage set default 'new';
alter table orders alter column stage set not null;
alter table orders drop constraint if exists orders_stage_check;
alter table orders add constraint orders_stage_check check (stage in (
  'new', 'assigned', 'working_diagnosis', 'working_client', 'collecting_cost',
  'compensation_approval', 'ready', 'execution', 'verifying', 'closed', 'cancelled'));
create index if not exists idx_orders_stage on orders(stage);

-- حسابات "مقاول" القديمة تبقى Provider Dispatcher بنفس المقاول
update profiles set role = 'provider_dispatcher' where role = 'contractor';

-- ------------------------------------------------------------------ 2) دوال مساعدة
-- الحساب الموقوف مالوش أي دور
create or replace function current_role_name() returns user_role as $$
  select role from profiles where id = auth.uid() and active;
$$ language sql stable security definer set search_path = public;

create or replace function is_office_role() returns boolean as $$
  select coalesce(current_role_name()::text in ('admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'opm_site_eng'), false);
$$ language sql stable security definer set search_path = public;

create or replace function my_provider_contractor() returns uuid as $$
  select contractor_id from profiles
  where id = auth.uid() and active
    and role::text in ('provider_dispatcher', 'provider_admin', 'provider_site_manager');
$$ language sql stable security definer set search_path = public;

create or replace function user_label(p_uid uuid) returns text as $$
  select nullif(full_name, '') || case role::text
    when 'admin' then ' (مدير)'
    when 'viewer' then ' (مشاهد)'
    when 'fm_dispatcher' then ' (FM Dispatcher)'
    when 'fm_admin' then ' (FM Admin)'
    when 'provider_dispatcher' then ' (Provider Dispatcher)'
    when 'provider_admin' then ' (Provider Admin)'
    when 'provider_site_manager' then ' (On-site Manager)'
    when 'opm_site_eng' then ' (OPM Site Supervisor)'
    else '' end
  from profiles where id = p_uid;
$$ language sql stable security definer set search_path = public;

-- هل فيه فني حاضر النهارده وفاضي عند المقاول ده في التخصص ده؟
create or replace function has_free_worker(p_contractor uuid, p_specialty uuid) returns boolean as $$
  select exists (
    select 1 from workers w
    join attendance a on a.worker_id = w.id and a.attendance_date = current_date and a.status = 'present'
    where w.contractor_id = p_contractor and w.specialty_id = p_specialty
      and w.active and w.work_status <> 'busy' and not worker_has_open_order(w.id)
  );
$$ language sql stable security definer set search_path = public;

-- مين يقدر يرفع ملفات على الطلب (حسب المرحلة)
create or replace function can_upload_to_order(p_order uuid, p_kind text, p_stage text) returns boolean as $$
declare o orders; r text := current_role_name()::text;
begin
  select * into o from orders where id = p_order;
  if o.id is null or r is null then return false; end if;
  if r = 'admin' then return true; end if;
  if p_kind = 'pop' then return r = 'fm_admin' and o.stage = 'collecting_cost'; end if;
  if p_stage = 'after' then
    return r = 'provider_site_manager' and o.stage = 'execution' and o.contractor_id = my_provider_contractor();
  end if;
  if r = 'fm_dispatcher' then return o.stage = 'new'; end if;
  if r = 'fm_admin' then return o.stage = 'collecting_cost'; end if;
  if r = 'opm_site_eng' then return o.stage = 'verifying'; end if;
  if o.contractor_id is distinct from my_provider_contractor() then return false; end if;
  return (r = 'provider_dispatcher' and o.stage in ('assigned', 'working_client'))
      or (r = 'provider_admin' and o.stage in ('working_diagnosis', 'ready', 'execution'))
      or (r = 'provider_site_manager' and o.stage = 'execution');
end;
$$ language plpgsql stable security definer set search_path = public;

-- ------------------------------------------------------------------ 3) الحالة القديمة بتتحسب من المرحلة
create or replace function trg_orders_stage() returns trigger as $$
declare v_status text;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and coalesce(current_role_name()::text, '') <> 'admin' then
      new.stage := 'new';
      new.payment_status := 'unpaid';
      new.client_informed := false;
      new.final_price := null;
    end if;
  elsif new.stage is not distinct from old.stage then
    return new;
  end if;

  v_status := case new.stage
    when 'new' then 'new'
    when 'assigned' then 'assigned'
    when 'ready' then 'scheduled'
    when 'execution' then 'in_progress'
    when 'verifying' then 'in_progress'
    when 'closed' then 'completed'
    when 'cancelled' then 'cancelled'
    else 'awaiting_workers' end;

  -- "متأخر" تفضل زي ما هي لحد ما الشغل يخلص
  if tg_op = 'UPDATE' and old.status::text = 'overdue' and new.stage not in ('verifying', 'closed', 'cancelled') then
    v_status := 'overdue';
  end if;
  new.status := v_status::order_status;

  if new.stage = 'execution' and new.start_time is null then new.start_time := now(); end if;
  if new.stage = 'verifying' then new.actual_end_time := now(); end if;
  if new.stage = 'closed' then
    new.closed_at := now();
    new.actual_end_time := coalesce(new.actual_end_time, now());
    new.final_price := coalesce(new.final_price, new.estimated_cost);
    new.repair_result := coalesce(new.repair_result, 'fully_resolved');
  elsif tg_op = 'UPDATE' and old.stage = 'closed' then
    new.closed_at := null;
    new.reopen_count := coalesce(old.reopen_count, 0) + 1;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists orders_stage on orders;
create trigger orders_stage before insert or update on orders
for each row execute function trg_orders_stage();

-- بعد تغيير المرحلة: تحرير الفنيين + إشعار صاحب المرحلة الجاية
create or replace function notify_stage_users(p_roles text[], p_contractor uuid, p_message text, p_order uuid)
returns void as $$
  insert into notifications (user_id, order_id, type, message)
  select id, p_order, 'stage_changed', p_message from profiles
  where active and role::text = any(p_roles) and id is distinct from auth.uid()
    and (role::text not like 'provider%' or contractor_id = p_contractor);
$$ language sql security definer set search_path = public;

create or replace function trg_orders_notify() returns trigger as $$
declare v_roles text[]; v_text text;
begin
  if new.stage is not distinct from old.stage then
    if new.status::text = 'overdue' and old.status::text <> 'overdue' then
      perform notify_stage_users(array['admin', 'provider_dispatcher', 'provider_admin', 'provider_site_manager'],
        new.contractor_id, '⚠️ الطلب رقم ' || new.order_number || ' تجاوز الوقت المحدد', new.id);
    end if;
    return new;
  end if;

  if new.stage in ('verifying', 'closed', 'cancelled') then
    update order_workers set released_at = now() where order_id = new.id and released_at is null;
  end if;

  case new.stage
    when 'assigned' then v_roles := array['provider_dispatcher']; v_text := 'طلب جديد يحتاج تأكيد مع العميل';
    when 'working_diagnosis' then v_roles := array['provider_admin']; v_text := 'طلب يحتاج معاينة وتشخيص';
    when 'working_client' then v_roles := array['provider_dispatcher']; v_text := 'رجع من Provider Admin — بلّغ العميل';
    when 'collecting_cost' then v_roles := array['fm_admin']; v_text := 'العميل وافق — مطلوب تحصيل التكلفة';
    when 'compensation_approval' then v_roles := array['admin']; v_text := 'مطلوب موافقتك على Compensation';
    when 'ready' then v_roles := array['provider_admin']; v_text := 'مدفوع وجاهز للتشغيل';
    when 'execution' then v_roles := array['provider_site_manager']; v_text := 'طلب جاهز للتنفيذ في الموقع';
    when 'verifying' then v_roles := array['opm_site_eng', 'admin', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin', 'viewer'];
      v_text := 'خلص الشغل — في انتظار تأكيد OPM';
    when 'closed' then v_roles := array['admin', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin', 'provider_site_manager'];
      v_text := 'اتقفل بعد تأكيد المطابقة';
    when 'cancelled' then v_roles := array['admin', 'fm_dispatcher', 'provider_dispatcher', 'provider_admin'];
      v_text := 'اتلغى';
    else v_roles := array['fm_dispatcher']; v_text := 'رجع لمرحلة جديد';
  end case;

  perform notify_stage_users(v_roles, new.contractor_id, 'طلب #' || new.order_number || ' — ' || v_text, new.id);
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create or replace function trg_orders_notify_created() returns trigger as $$
begin
  perform notify_stage_users(array['admin', 'fm_dispatcher'], null,
    'طلب جديد رقم ' || new.order_number || ' — ' || new.unit_number, new.id);
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists orders_contractor_guard on orders;   -- دور المقاول اتلغى

-- الإشعارات المباشرة من التطبيق: المدير أو لنفسك بس (إشعارات النظام بتعدي)
create or replace function trg_notifications_guard() returns trigger as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if current_role_name()::text = 'admin' or new.user_id = auth.uid() then return new; end if;
  raise exception 'لا يمكنك إرسال إشعارات لهذا المستخدم';
end;
$$ language plpgsql set search_path = public;

create or replace function trg_workers_capacity_check() returns trigger as $$
begin
  perform check_capacity_alert(new.specialty_id);
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create or replace function trg_attendance_capacity_check() returns trigger as $$
begin
  perform check_capacity_alert((select specialty_id from workers where id = new.worker_id));
  return new;
end;
$$ language plpgsql security definer set search_path = public;

revoke all on function notify_stage_users(text[], uuid, text, uuid) from public, anon, authenticated;
revoke all on function notify_role(user_role, text, text, uuid) from public, anon, authenticated;
revoke all on function notify_contractor(uuid, text, text, uuid) from public, anon, authenticated;
revoke all on function check_capacity_alert(uuid) from public, anon, authenticated;

-- تخصيص/تحرير الفني بيغيّر حالته تلقائي
create or replace function trg_order_workers_status() returns trigger as $$
begin
  if tg_op = 'INSERT' and new.released_at is null then
    update workers set work_status = 'busy' where id = new.worker_id;
  elsif tg_op = 'UPDATE' and old.released_at is null and new.released_at is not null then
    update workers set work_status = 'available'
    where id = new.worker_id and not exists (
      select 1 from order_workers where worker_id = new.worker_id and released_at is null and order_id <> new.order_id);
  elsif tg_op = 'DELETE' and old.released_at is null then
    update workers set work_status = 'available' where id = old.worker_id;
  end if;
  return null;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists order_workers_status on order_workers;
create trigger order_workers_status after insert or update or delete on order_workers
for each row execute function trg_order_workers_status();

-- ------------------------------------------------------------------ 4) انتقالات المراحل
create or replace function order_action(p_order_id uuid, p_action text, p_data jsonb default '{}'::jsonb)
returns void as $$
declare
  o orders;
  r text := current_role_name()::text;
  is_admin boolean;
  mine boolean;
  d jsonb := coalesce(p_data, '{}'::jsonb);
  v_note text := nullif(btrim(coalesce(p_data->>'note', '')), '');
  v_contractor uuid; v_specialty uuid; v_at timestamptz; v_worker uuid; v_stage_from text;
begin
  if r is null then raise exception 'غير مصرح'; end if;
  is_admin := r = 'admin';
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'الطلب غير موجود'; end if;
  v_stage_from := o.stage;
  mine := is_admin or (r like 'provider%' and o.contractor_id = my_provider_contractor());

  -- التأكد من صاحب المرحلة
  if not coalesce(case p_action
    when 'send_to_provider' then o.stage = 'new' and (is_admin or r = 'fm_dispatcher')
    when 'confirm_inspection' then o.stage = 'assigned' and mine and (is_admin or r = 'provider_dispatcher')
    when 'submit_diagnosis' then o.stage = 'working_diagnosis' and mine and (is_admin or r = 'provider_admin')
    when 'report_delay' then o.stage = 'working_diagnosis' and mine and (is_admin or r = 'provider_admin')
    when 'client_approved' then o.stage = 'working_client' and mine and (is_admin or r = 'provider_dispatcher')
    when 'postpone' then o.stage = 'working_client' and mine and (is_admin or r = 'provider_dispatcher')
    when 'return_to_admin' then o.stage = 'working_client' and mine and (is_admin or r = 'provider_dispatcher')
    when 'fm_edit' then o.stage = 'collecting_cost' and (is_admin or r = 'fm_admin')
    when 'mark_unpaid' then o.stage = 'collecting_cost' and (is_admin or r = 'fm_admin')
    when 'mark_paid' then o.stage = 'collecting_cost' and (is_admin or r = 'fm_admin')
    when 'request_compensation' then o.stage = 'collecting_cost' and (is_admin or r = 'fm_admin')
    when 'approve_compensation' then o.stage = 'compensation_approval' and is_admin
    when 'reject_compensation' then o.stage = 'compensation_approval' and is_admin
    when 'send_to_site' then o.stage = 'ready' and mine and (is_admin or r = 'provider_admin')
    when 'daily_update' then o.stage = 'execution' and mine and (is_admin or r in ('provider_site_manager', 'provider_admin'))
    when 'finish_work' then o.stage = 'execution' and mine and (is_admin or r = 'provider_site_manager')
    when 'verify_ok' then o.stage = 'verifying' and (is_admin or r = 'opm_site_eng')
    when 'verify_reject' then o.stage = 'verifying' and (is_admin or r = 'opm_site_eng')
    when 'cancel' then o.stage not in ('closed', 'cancelled') and (is_admin
        or (r = 'provider_dispatcher' and o.stage = 'working_client' and mine)
        or (r = 'fm_admin' and o.stage = 'collecting_cost'))
    else false end, false)
  then
    raise exception 'الإجراء ده مش من صلاحيتك في المرحلة الحالية للطلب';
  end if;

  case p_action
  when 'send_to_provider' then
    v_contractor := coalesce(nullif(d->>'contractor_id', '')::uuid, o.contractor_id);
    if v_contractor is null then raise exception 'اختار المقاول الأول'; end if;
    update orders set contractor_id = v_contractor,
      priority = coalesce(nullif(d->>'priority', '')::priority_level, priority),
      stage = 'assigned' where id = o.id;

  when 'confirm_inspection' then
    v_specialty := coalesce(nullif(d->>'specialty_id', '')::uuid, o.specialty_id);
    v_at := nullif(d->>'inspection_at', '')::timestamptz;
    if v_specialty is null then raise exception 'حدد التخصص الأول'; end if;
    if v_at is null then raise exception 'حدد ميعاد المعاينة'; end if;
    if not has_free_worker(o.contractor_id, v_specialty) then
      raise exception 'مفيش فني متاح للتخصص ده دلوقتي — ماينفعش تحدد ميعاد';
    end if;
    update orders set specialty_id = v_specialty, inspection_at = v_at,
      problem_description = coalesce(nullif(btrim(coalesce(d->>'problem_description', '')), ''), problem_description),
      stage = 'working_diagnosis' where id = o.id;

  when 'submit_diagnosis' then
    v_worker := nullif(d->>'inspector_worker_id', '')::uuid;
    if v_worker is null or not exists (select 1 from workers where id = v_worker and contractor_id = o.contractor_id) then
      raise exception 'اختار الفني اللي عاين';
    end if;
    if nullif(btrim(coalesce(d->>'diagnosis', '')), '') is null then raise exception 'اكتب التشخيص'; end if;
    if nullif(d->>'estimated_cost', '') is null then raise exception 'اكتب التكلفة'; end if;
    update orders set inspector_worker_id = v_worker,
      diagnosis = btrim(d->>'diagnosis'),
      parts_needed = nullif(btrim(coalesce(d->>'parts_needed', '')), ''),
      parts_available = coalesce((d->>'parts_available')::boolean, false),
      earliest_start = nullif(d->>'earliest_start', '')::timestamptz,
      estimated_cost = (d->>'estimated_cost')::numeric,
      workers_required = greatest(1, coalesce(nullif(d->>'workers_required', '')::int, workers_required)),
      delay_reason = null, stage = 'working_client' where id = o.id;

  when 'report_delay' then
    if v_note is null then raise exception 'اكتب سبب التأخير بالتفصيل'; end if;
    update orders set delay_reason = v_note, stage = 'working_client' where id = o.id;

  when 'client_approved' then
    if o.delay_reason is not null or o.diagnosis is null then
      raise exception 'لسه فيه تأخير أو التشخيص ماخلصش — رجّع الطلب لـ Provider Admin';
    end if;
    v_at := nullif(d->>'scheduled_at', '')::timestamptz;
    if v_at is null then raise exception 'حدد ميعاد بدء الأعمال'; end if;
    if not has_free_worker(o.contractor_id, o.specialty_id) then
      raise exception 'مفيش فني متاح للتخصص ده دلوقتي — ماينفعش تحدد ميعاد';
    end if;
    update orders set scheduled_at = v_at, client_note = v_note, stage = 'collecting_cost' where id = o.id;

  when 'postpone' then
    if v_note is null then raise exception 'اكتب سبب التأجيل'; end if;
    update orders set client_note = v_note where id = o.id;

  when 'return_to_admin' then
    if v_note is null then raise exception 'اكتب المطلوب من Provider Admin'; end if;
    update orders set client_note = v_note, stage = 'working_diagnosis' where id = o.id;

  when 'fm_edit' then
    update orders set
      customer_name = coalesce(nullif(btrim(coalesce(d->>'customer_name', '')), ''), customer_name),
      customer_phone = coalesce(nullif(btrim(coalesce(d->>'customer_phone', '')), ''), customer_phone),
      unit_number = coalesce(nullif(btrim(coalesce(d->>'unit_number', '')), ''), unit_number),
      problem_description = coalesce(nullif(btrim(coalesce(d->>'problem_description', '')), ''), problem_description),
      estimated_cost = coalesce(nullif(d->>'estimated_cost', '')::numeric, estimated_cost)
    where id = o.id;

  when 'mark_unpaid' then
    update orders set client_informed = true, payment_status = 'unpaid', client_note = coalesce(v_note, client_note) where id = o.id;

  when 'mark_paid' then
    if not exists (select 1 from order_images where order_id = o.id and kind = 'pop') then
      raise exception 'ارفع إثبات الدفع (POP) الأول';
    end if;
    update orders set client_informed = true, payment_status = 'paid', stage = 'ready' where id = o.id;

  when 'request_compensation' then
    if v_note is null then raise exception 'اكتب سبب الـ Compensation'; end if;
    update orders set client_informed = true, payment_status = 'compensation_pending',
      review_note = v_note, stage = 'compensation_approval' where id = o.id;

  when 'approve_compensation' then
    update orders set payment_status = 'compensation_approved', stage = 'ready' where id = o.id;

  when 'reject_compensation' then
    if v_note is null then raise exception 'اكتب سبب الرفض'; end if;
    update orders set payment_status = 'unpaid', review_note = v_note, stage = 'collecting_cost' where id = o.id;

  when 'send_to_site' then
    if not exists (select 1 from order_workers where order_id = o.id and released_at is null) then
      raise exception 'خصص فني واحد على الأقل الأول';
    end if;
    update orders set stage = 'execution' where id = o.id;

  when 'daily_update' then
    if v_note is null then raise exception 'اكتب الملاحظة'; end if;

  when 'finish_work' then
    if not exists (select 1 from order_images where order_id = o.id and stage = 'after') then
      raise exception 'ارفع صورة انتهاء العمل الأول';
    end if;
    update orders set execution_notes = coalesce(v_note, execution_notes), stage = 'verifying' where id = o.id;

  when 'verify_ok' then
    update orders set review_note = v_note, stage = 'closed' where id = o.id;

  when 'verify_reject' then
    if v_note is null then raise exception 'اكتب الملاحظات المطلوب تعديلها'; end if;
    update orders set review_note = v_note, stage = 'execution' where id = o.id;

  when 'cancel' then
    if v_note is null then raise exception 'اكتب سبب الإلغاء'; end if;
    update orders set cancel_reason = v_note, stage = 'cancelled' where id = o.id;
  end case;

  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', p_action, 'from', v_stage_from, 'note', v_note));
end;
$$ language plpgsql security definer set search_path = public;

revoke all on function order_action(uuid, text, jsonb) from public, anon;
grant execute on function order_action(uuid, text, jsonb) to authenticated;
grant execute on function has_free_worker(uuid, uuid), can_upload_to_order(uuid, text, text),
  is_office_role(), my_provider_contractor() to authenticated;

create or replace function check_overdue_orders() returns void as $$
begin
  update orders set status = 'overdue'
  where stage not in ('verifying', 'closed', 'cancelled') and status::text <> 'overdue'
    and deadline_time is not null and deadline_time < now();
end;
$$ language plpgsql security definer set search_path = public;

-- سجل الطلبات يحسب إجراءات المراحل كمان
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
      and al.action in ('order_updated', 'order_assigned_to_contractor', 'inspection_completed', 'worker_assigned', 'stage_action')
    order by al.created_at desc limit 1
  ) as last_tracked_by_uid,
  (
    select coalesce(al2.actor_name, user_label(al2.actor_id)) from audit_log al2
    where al2.order_id = o.id
      and al2.action in ('order_updated', 'order_assigned_to_contractor', 'inspection_completed', 'worker_assigned', 'stage_action')
    order by al2.created_at desc limit 1
  ) as last_tracked_by_label,
  (
    select al3.actor_id from audit_log al3
    where al3.order_id = o.id and (al3.action = 'order_closed' or al3.details->>'action' = 'verify_ok')
    order by al3.created_at desc limit 1
  ) as closed_by_uid,
  (
    select coalesce(al4.actor_name, user_label(al4.actor_id)) from audit_log al4
    where al4.order_id = o.id and (al4.action = 'order_closed' or al4.details->>'action' = 'verify_ok')
    order by al4.created_at desc limit 1
  ) as closed_by_label,
  (
    select al5.created_at from audit_log al5
    where al5.order_id = o.id and (al5.action = 'order_closed' or al5.details->>'action' = 'verify_ok')
    order by al5.created_at desc limit 1
  ) as closed_at
from orders o;
grant select on order_log to authenticated;
revoke all on order_log from anon;

-- ------------------------------------------------------------------ 5) الصلاحيات (RLS)
drop policy if exists profiles_update_self on profiles;
create policy profiles_update_self on profiles for update
  using (id = auth.uid() or current_role_name() = 'admin')
  with check (
    current_role_name() = 'admin'
    or (id = auth.uid()
      and role = (select role from profiles where id = auth.uid())
      and active = (select active from profiles where id = auth.uid())
      and contractor_id is not distinct from (select contractor_id from profiles where id = auth.uid()))
  );

drop policy if exists orders_select on orders;
create policy orders_select on orders for select using (
  is_office_role() or (stage <> 'new' and contractor_id = my_provider_contractor()));
drop policy if exists orders_insert on orders;
create policy orders_insert on orders for insert with check (current_role_name()::text in ('admin', 'fm_dispatcher'));
drop policy if exists orders_update on orders;
create policy orders_update on orders for update using (current_role_name() = 'admin');

drop policy if exists workers_select on workers;
create policy workers_select on workers for select
  using (is_office_role() or contractor_id = my_provider_contractor());
drop policy if exists workers_write_contractor on workers;
create policy workers_write_contractor on workers for update
  using (current_role_name()::text = 'provider_admin' and contractor_id = my_provider_contractor());
drop policy if exists workers_insert_contractor on workers;
create policy workers_insert_contractor on workers for insert
  with check (current_role_name()::text = 'provider_admin' and contractor_id = my_provider_contractor());

drop policy if exists attendance_select on attendance;
create policy attendance_select on attendance for select
  using (is_office_role() or worker_id in (select id from workers where contractor_id = my_provider_contractor()));
drop policy if exists attendance_write on attendance;
create policy attendance_write on attendance for all using (
  current_role_name() = 'admin'
  or (current_role_name()::text = 'provider_admin'
      and worker_id in (select id from workers where contractor_id = my_provider_contractor())));

-- الفنيين على الطلب: Provider Admin بس، ومن نفس المقاول، وفي مرحلة التشغيل
drop policy if exists order_workers_write on order_workers;
create policy order_workers_write on order_workers for all
  using (
    current_role_name() = 'admin'
    or (current_role_name()::text = 'provider_admin'
        and order_id in (select id from orders where contractor_id = my_provider_contractor() and stage in ('ready', 'execution'))))
  with check (
    current_role_name() = 'admin'
    or (current_role_name()::text = 'provider_admin'
        and order_id in (select id from orders where contractor_id = my_provider_contractor() and stage in ('ready', 'execution'))
        and worker_id in (select id from workers where contractor_id = my_provider_contractor())));

drop policy if exists order_images_write on order_images;
create policy order_images_write on order_images for insert
  with check (can_upload_to_order(order_id, kind, stage::text));

do $$
declare t text;
begin
  foreach t in array array['order_spare_parts', 'order_materials'] loop
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format($p$create policy %I on %I for all using (
      current_role_name() = 'admin'
      or (current_role_name()::text = 'provider_admin'
          and order_id in (select id from orders where contractor_id = my_provider_contractor()
                           and stage in ('working_diagnosis', 'ready', 'execution'))))$p$, t || '_write', t);
  end loop;
end $$;

drop policy if exists audit_log_select on audit_log;
create policy audit_log_select on audit_log for select using (is_office_role());
drop policy if exists audit_log_insert on audit_log;
create policy audit_log_insert on audit_log for insert
  with check (actor_id = auth.uid() and coalesce(current_role_name()::text, 'viewer') <> 'viewer');

create or replace function order_activity(p_order_id uuid)
returns table (id uuid, action text, details jsonb, actor_label text, created_at timestamptz) as $$
begin
  if not is_office_role() and not exists (
    select 1 from orders o where o.id = p_order_id and o.stage <> 'new' and o.contractor_id = my_provider_contractor()
  ) then
    raise exception 'غير مصرح';
  end if;
  return query
    select al.id, al.action, al.details, coalesce(al.actor_name, user_label(al.actor_id)), al.created_at
    from audit_log al where al.order_id = p_order_id order by al.created_at;
end;
$$ language plpgsql stable security definer set search_path = public;

-- ------------------------------------------------------------------ 6) إدارة الحسابات
create or replace function check_account_role(p_role text, p_contractor uuid) returns void as $$
begin
  if p_role not in ('admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher',
                    'provider_admin', 'provider_site_manager', 'opm_site_eng') then
    raise exception 'دور غير صالح';
  end if;
  if p_role like 'provider%' and p_contractor is null then
    raise exception 'لازم تحدد المستخدم ده تبع أنهي مقاول';
  end if;
end;
$$ language plpgsql immutable;

create or replace function admin_create_user(
  p_email text, p_password text, p_full_name text,
  p_phone text default null, p_role text default 'viewer', p_contractor_id uuid default null
) returns uuid as $$
declare v_uid uuid;
begin
  if current_role_name() is distinct from 'admin' then raise exception 'تحتاج صلاحية مدير'; end if;
  perform check_account_role(p_role, p_contractor_id);
  v_uid := _create_auth_user(p_email, p_password, p_full_name);
  insert into profiles (id, full_name, phone, role, contractor_id, email, active)
  values (v_uid,
    coalesce(nullif(btrim(coalesce(p_full_name, '')), ''), split_part(login_email(p_email), '@', 1)),
    nullif(btrim(coalesce(p_phone, '')), ''), p_role::user_role,
    case when p_role like 'provider%' then p_contractor_id end,
    login_email(p_email), true);
  return v_uid;
end;
$$ language plpgsql security definer set search_path = public;

-- أي تعديل على الحسابات (حتى من جدول profiles مباشرة) لازم يلتزم بربط المقاول
create or replace function trg_profiles_contractor() returns trigger as $$
begin
  if new.role::text like 'provider%' then
    if new.contractor_id is null and (tg_op = 'INSERT' or old.contractor_id is null or new.role <> old.role) then
      raise exception 'لازم تحدد المستخدم ده تبع أنهي مقاول';
    end if;
  else
    new.contractor_id := null;
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;

drop trigger if exists profiles_contractor_link on profiles;
create trigger profiles_contractor_link before insert or update of role, contractor_id on profiles
for each row execute function trg_profiles_contractor();

create or replace function admin_update_user(
  p_user_id uuid, p_full_name text, p_phone text, p_email text, p_role text,
  p_contractor_id uuid, p_active boolean, p_password text default null
) returns void as $$
declare
  v_target profiles;
  v_email text := login_email(p_email);
  v_password text := nullif(coalesce(p_password, ''), '');
begin
  if current_role_name() is distinct from 'admin' then raise exception 'تحتاج صلاحية مدير'; end if;
  select * into v_target from profiles where id = p_user_id;
  if v_target.id is null then raise exception 'الحساب غير موجود'; end if;
  perform check_account_role(p_role, p_contractor_id);

  if v_target.role = 'admin' and v_target.active and (p_role <> 'admin' or p_active = false) then
    if (select count(*) from profiles where role = 'admin' and active and id <> p_user_id) = 0 then
      raise exception 'لا يمكن تعطيل أو تحويل آخر مدير نشط في النظام';
    end if;
  end if;

  if v_email is not null and v_email <> lower(coalesce(v_target.email, '')) then
    if exists (select 1 from auth.users where lower(email) = v_email and id <> p_user_id) then
      raise exception 'اسم المستخدم مستخدم بالفعل في حساب آخر';
    end if;
    update auth.users set email = v_email, email_confirmed_at = coalesce(email_confirmed_at, now()),
      email_change = '', updated_at = now() where id = p_user_id;
    update auth.identities set identity_data = jsonb_set(identity_data, '{email}', to_jsonb(v_email)),
      updated_at = now() where user_id = p_user_id and provider = 'email';
  end if;

  if v_password is not null then
    if length(v_password) < 6 then raise exception 'كلمة المرور يجب أن تكون 6 أحرف على الأقل'; end if;
    update auth.users set encrypted_password = extensions.crypt(v_password, extensions.gen_salt('bf')),
      updated_at = now() where id = p_user_id;
  end if;

  update profiles set
    full_name = coalesce(nullif(btrim(coalesce(p_full_name, '')), ''), v_target.full_name),
    phone = nullif(btrim(coalesce(p_phone, '')), ''),
    role = p_role::user_role,
    contractor_id = case when p_role like 'provider%' then p_contractor_id end,
    active = coalesce(p_active, true),
    email = coalesce(v_email, v_target.email)
  where id = p_user_id;
end;
$$ language plpgsql security definer set search_path = public, extensions;

grant execute on function check_account_role(text, uuid) to authenticated;

-- ------------------------------------------------------------------ 7) رفع الفيديو و POP
update storage.buckets set file_size_limit = 52428800 where id = 'order-images';
drop policy if exists "order images authenticated upload" on storage.objects;
create policy "order images authenticated upload" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'order-images' and current_role_name() is not null and current_role_name()::text <> 'viewer'
    and coalesce(metadata->>'mimetype', metadata->>'contentType', 'image/x') ~ '^(image/|video/|application/pdf)'
    and coalesce((metadata->>'size')::bigint, 0) <= 52428800
  );

notify pgrst, 'reload schema';
