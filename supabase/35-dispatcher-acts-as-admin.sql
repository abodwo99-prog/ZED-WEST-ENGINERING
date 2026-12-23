-- مؤقت: Provider Dispatcher يقوم بدور Provider Admin (ويفضل محتفظ بصلاحياته).
-- للرجوع: شغّل 35-revert-dispatcher-as-admin.sql

CREATE OR REPLACE FUNCTION public.can_upload_to_order(p_order uuid, p_kind text, p_stage text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders; r text := current_role_name()::text;
begin
  select * into o from orders where id = p_order;
  if o.id is null or r is null then return false; end if;
  if r = 'admin' then return true; end if;
  if p_kind = 'pop' then
    return r = 'fm_admin' and (o.stage = 'collecting_cost'
      or (o.stage in ('ready', 'execution', 'verifying', 'closed') and o.payment_status = 'unpaid'));
  end if;
  if p_stage = 'after' then
    return r in ('provider_admin', 'provider_dispatcher') and o.stage = 'execution' and o.contractor_id = my_provider_contractor();
  end if;
  if r = 'fm_dispatcher' then return o.stage = 'new'; end if;
  if r = 'fm_admin' then return o.stage = 'collecting_cost'; end if;
  if r = 'opm_site_eng' then return o.stage = 'verifying'; end if;
  if o.contractor_id is distinct from my_provider_contractor() then return false; end if;
  return (r = 'provider_dispatcher' and o.stage in ('assigned', 'working_client'))
      or (r in ('provider_admin', 'provider_dispatcher') and o.stage in ('working_diagnosis', 'ready', 'execution'));
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_upload_link(p_order_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders; r text := current_role_name()::text; v_token text;
begin
  select * into o from orders where id = p_order_id;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_admin', 'provider_dispatcher') then raise exception 'ده من صلاحية Provider Admin'; end if;
  if r in ('provider_admin', 'provider_dispatcher') and o.contractor_id is distinct from my_provider_contractor() then
    raise exception 'الطلب ده مش بتاع مقاولك';
  end if;
  if o.stage in ('closed', 'cancelled') then raise exception 'الطلب مقفول'; end if;
  insert into upload_links (order_id, created_by) values (o.id, auth.uid()) returning token into v_token;
  return v_token;
end;
$function$;

CREATE OR REPLACE FUNCTION public.dispatch_inspection(p_order_id uuid, p_workers uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders; r text := current_role_name()::text; v_names text; v_who text; v_contractor text; v_msg text;
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_admin', 'provider_dispatcher') then raise exception 'ده من صلاحية Provider Admin'; end if;
  if r in ('provider_admin', 'provider_dispatcher') and o.contractor_id is distinct from my_provider_contractor() then
    raise exception 'الطلب ده مش بتاع مقاولك';
  end if;
  if o.stage <> 'working_diagnosis' then raise exception 'الطلب مش في مرحلة المعاينة'; end if;
  if coalesce(array_length(p_workers, 1), 0) = 0 then raise exception 'اختار العمال اللي هيطلعوا المعاينة'; end if;
  if exists (select 1 from unnest(p_workers) w where not exists
      (select 1 from workers x where x.id = w and x.contractor_id = o.contractor_id)) then
    raise exception 'فيه عامل مش تابع للمقاول ده';
  end if;
  select string_agg(name, '، ' order by name) into v_names from workers where id = any(p_workers);
  select nullif(full_name, '') into v_who from profiles where id = auth.uid();
  select name into v_contractor from contractors where id = o.contractor_id;
  update orders set inspection_team = p_workers, inspection_dispatched_at = now() where id = o.id;
  v_msg := 'طلب #' || o.order_number || ' — ' || coalesce(v_who, 'Provider Admin') || coalesce(' (' || v_contractor || ')', '')
    || ' استلم الطلب والعمالة في طريقها للمعاينة: ' || v_names;
  -- الإشعار يوصل لكل الأدوار المعنية + اللي ضغط الزرار نفسه (تأكيد إن الإشعار اتبعت)
  insert into notifications (user_id, order_id, type, message)
  select id, o.id, 'stage_changed', v_msg from profiles
  where active
    and (role::text = any(array['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin', 'opm_site_eng'])
         or id = auth.uid())
    and (role::text not like 'provider%' or contractor_id = o.contractor_id);
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'inspection_dispatched', jsonb_build_object('workers', v_names));
end;
$function$;

CREATE OR REPLACE FUNCTION public.leakage_update(p_order_id uuid, p_status text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders; r text := current_role_name()::text; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into o from orders where id = p_order_id for update;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or (r <> 'admin' and not has_zone_access()) then raise exception 'ده من صلاحية Zone Owner'; end if;
  if o.stage <> 'leakage' then raise exception 'الطلب مش في مرحلة Leakage Compensations'; end if;
  if p_status not in ('in_progress', 'completed') then raise exception 'حالة غير صحيحة'; end if;
  if p_status = 'in_progress' and v_note is null then raise exception 'اكتب تحديث الشغل'; end if;
  if p_status = 'completed' then
    update orders set leakage_status = 'completed', execution_notes = coalesce(v_note, execution_notes), stage = 'closed' where id = o.id;
  else
    update orders set leakage_status = 'in_progress' where id = o.id;
    perform notify_stage_users(array['admin', 'fm_dispatcher', 'fm_admin', 'provider_admin', 'provider_dispatcher'], o.contractor_id,
      'طلب #' || o.order_number || ' — تحديث Leakage من Zone Owner: ' || v_note, o.id);
  end if;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', 'leakage_update', 'status', p_status, 'note', v_note));
end;
$function$;

CREATE OR REPLACE FUNCTION public.log_execution_followup(p_order_id uuid, p_completed boolean, p_next_visit timestamp with time zone DEFAULT NULL::timestamp with time zone, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o orders; r text := current_role_name()::text; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into o from orders where id = p_order_id;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_dispatcher') then raise exception 'المتابعة اليومية لـ Provider Dispatcher'; end if;
  if r = 'provider_dispatcher' and o.contractor_id is distinct from my_provider_contractor() then
    raise exception 'الطلب ده مش بتاع مقاولك';
  end if;
  if o.stage <> 'execution' then raise exception 'الطلب مش في مرحلة التنفيذ'; end if;
  if not p_completed and p_next_visit is null then raise exception 'حدد هيطلعوا الساعة كام للاستكمال'; end if;
  insert into execution_followups (order_id, followup_date, work_completed, next_visit_at, note, created_by)
  values (o.id, current_date, p_completed, case when p_completed then null else p_next_visit end, v_note, auth.uid())
  on conflict (order_id, followup_date) do update
    set work_completed = excluded.work_completed, next_visit_at = excluded.next_visit_at, note = excluded.note, created_by = excluded.created_by, created_at = now();
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'execution_followup', jsonb_build_object('completed', p_completed, 'next_visit_at', p_next_visit, 'note', v_note));
  if p_completed then
    perform notify_stage_users(array['provider_admin', 'provider_dispatcher'], o.contractor_id,
      'طلب #' || o.order_number || ' — Provider Dispatcher بلّغ إن الشغل استكمل: خلّص الطلب (Works Verifying)', o.id);
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.order_action(p_order_id uuid, p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    when 'submit_diagnosis' then o.stage = 'working_diagnosis' and mine and (is_admin or r in ('provider_admin', 'provider_dispatcher'))
    when 'report_delay' then o.stage = 'working_diagnosis' and mine and (is_admin or r in ('provider_admin', 'provider_dispatcher'))
    when 'client_approved' then o.stage = 'working_client' and mine and (is_admin or r = 'provider_dispatcher')
    when 'postpone' then o.stage = 'working_client' and mine and (is_admin or r = 'provider_dispatcher')
    when 'return_to_admin' then o.stage = 'working_client' and mine and (is_admin or r = 'provider_dispatcher')
    when 'fm_edit' then o.stage = 'collecting_cost' and (is_admin or r = 'fm_admin')
    when 'mark_unpaid' then o.stage = 'collecting_cost' and (is_admin or r = 'fm_admin')
    when 'mark_paid' then o.stage = 'collecting_cost' and (is_admin or r = 'fm_admin')
    when 'request_compensation' then o.stage = 'collecting_cost' and (is_admin or r = 'fm_admin')
    when 'approve_compensation' then o.stage = 'compensation_approval' and is_approver()
    when 'reject_compensation' then o.stage = 'compensation_approval' and is_approver()
    when 'send_to_site' then o.stage = 'ready' and mine and (is_admin or r in ('provider_admin', 'provider_dispatcher'))
    when 'daily_update' then o.stage = 'execution' and mine and (is_admin or r in ('provider_admin', 'provider_dispatcher'))
    when 'finish_work' then o.stage = 'execution' and mine and (is_admin or r in ('provider_admin', 'provider_dispatcher'))
    when 'verify_ok' then o.stage = 'verifying' and (is_admin or r = 'opm_site_eng')
    when 'verify_reject' then o.stage = 'verifying' and (is_admin or r = 'opm_site_eng')
    when 'work_done_in_inspection' then o.stage = 'working_diagnosis' and mine and (is_admin or r in ('provider_admin', 'provider_dispatcher'))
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

  when 'work_done_in_inspection' then
    v_worker := nullif(d->>'inspector_worker_id', '')::uuid;
    if v_worker is null or not exists (select 1 from workers where id = v_worker and contractor_id = o.contractor_id) then
      raise exception 'اختار الفني اللي عاين ونفّذ';
    end if;
    if v_note is null then raise exception 'اكتب الشغل اللي اتعمل أثناء المعاينة'; end if;
    if nullif(btrim(coalesce(d->>'diagnosis', '')), '') is null then raise exception 'اكتب التشخيص'; end if;
    if nullif(d->>'estimated_cost', '') is null then raise exception 'اكتب التكلفة'; end if;
    update orders set inspector_worker_id = v_worker,
      diagnosis = btrim(d->>'diagnosis'),
      estimated_cost = (d->>'estimated_cost')::numeric,
      execution_notes = v_note, done_in_inspection = true,
      delay_reason = null, stage = 'collecting_cost' where id = o.id;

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
    if v_note is null then raise exception 'اكتب سبب المتابعة بدون دفع'; end if;
    update orders set client_informed = true, payment_status = 'unpaid_pending',
      review_note = v_note, stage = 'compensation_approval' where id = o.id;

  when 'mark_paid' then
    if not exists (select 1 from order_images where order_id = o.id and kind = 'pop') then
      raise exception 'ارفع إثبات الدفع (POP) الأول';
    end if;
    update orders set client_informed = true, payment_status = 'paid',
      stage = case when o.done_in_inspection then 'verifying' else 'ready' end where id = o.id;

  when 'request_compensation' then
    if v_note is null then raise exception 'اكتب سبب الـ Compensation'; end if;
    update orders set client_informed = true, payment_status = 'compensation_pending',
      review_note = v_note, stage = 'compensation_approval' where id = o.id;

  when 'approve_compensation' then
    update orders set payment_status = case when o.payment_status = 'unpaid_pending' then 'unpaid' else 'compensation_approved' end,
      stage = case when o.done_in_inspection then 'verifying' else 'ready' end where id = o.id;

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
$function$;

CREATE OR REPLACE FUNCTION public.register_link_upload(p_token text, p_url text, p_kind text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare l upload_links; o orders;
begin
  select * into l from upload_links where token = p_token for update;
  if l.token is null or not link_valid(p_token) then raise exception 'اللينك منتهي أو غير صالح'; end if;
  if position('/order-images/link/' || p_token || '/' in p_url) = 0 then raise exception 'مسار الملف غير صحيح'; end if;
  select * into o from orders where id = l.order_id;
  insert into order_images (order_id, stage, url, kind, review_status, via_link)
  values (o.id, 'before', p_url, case when p_kind = 'video' then 'video' else null end, 'pending', true);
  update upload_links set used_count = used_count + 1 where token = p_token;
  perform notify_stage_users(array['admin', 'provider_admin', 'provider_dispatcher'], o.contractor_id,
    'طلب #' || o.order_number || ' — ملف جديد مرفوع بالرابط بانتظار موافقتك', o.id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_upload(p_image_id uuid, p_approve boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare i order_images; o orders; r text := current_role_name()::text;
begin
  select * into i from order_images where id = p_image_id for update;
  if i.id is null then raise exception 'الملف مش موجود'; end if;
  select * into o from orders where id = i.order_id;
  if r is null or r not in ('admin', 'provider_admin', 'provider_dispatcher') then raise exception 'ده من صلاحية Provider Admin'; end if;
  if r in ('provider_admin', 'provider_dispatcher') and o.contractor_id is distinct from my_provider_contractor() then
    raise exception 'الطلب ده مش بتاع مقاولك';
  end if;
  if i.review_status <> 'pending' then raise exception 'الملف ده اتراجع قبل كده'; end if;
  update order_images set review_status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now() where id = i.id;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), case when p_approve then 'upload_approved' else 'upload_rejected' end, jsonb_build_object('image_id', i.id));
  if p_approve then
    perform notify_stage_users(array['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin', 'opm_site_eng'],
      o.contractor_id, 'طلب #' || o.order_number || ' — اتضاف ' || case when i.kind = 'video' then 'فيديو' else 'صورة' end || ' جديد بعد موافقة Provider Admin', o.id);
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.trg_orders_notify()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_roles text[]; v_text text;
begin
  if new.stage is not distinct from old.stage then
    if new.status::text = 'overdue' and old.status::text <> 'overdue' then
      perform notify_stage_users(array['admin', 'provider_dispatcher', 'provider_admin'],
        new.contractor_id, '⚠️ الطلب رقم ' || new.order_number || ' تجاوز الوقت المحدد', new.id);
    end if;
    return new;
  end if;

  if new.stage in ('verifying', 'closed', 'cancelled') then
    update order_workers set released_at = now() where order_id = new.id and released_at is null;
  end if;

  case new.stage
    when 'assigned' then v_roles := array['provider_dispatcher']; v_text := 'طلب جديد يحتاج تأكيد مع العميل';
    when 'working_diagnosis' then v_roles := array['provider_admin', 'provider_dispatcher']; v_text := 'طلب يحتاج معاينة وتشخيص';
    when 'working_client' then v_roles := array['provider_dispatcher']; v_text := 'رجع من Provider Admin — بلّغ العميل';
    when 'collecting_cost' then v_roles := array['fm_admin']; v_text := 'العميل وافق — مطلوب تحصيل التكلفة';
    when 'compensation_approval' then v_roles := array['approver']; v_text := 'مطلوب موافقتك — Compensation أو متابعة بدون دفع';
    when 'ready' then v_roles := array['provider_admin', 'provider_dispatcher']; v_text := 'مدفوع وجاهز للتشغيل';
    when 'execution' then v_roles := array['provider_admin', 'provider_dispatcher']; v_text := 'الطلب في مرحلة التنفيذ — ابدأ الشغل وحدّث يوميًا';
    when 'verifying' then v_roles := array['opm_site_eng', 'admin', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin', 'viewer'];
      v_text := 'خلص الشغل — في انتظار تأكيد OPM';
    when 'closed' then v_roles := array['admin', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin'];
      v_text := 'اتقفل بعد تأكيد المطابقة';
    when 'cancelled' then v_roles := array['admin', 'fm_dispatcher', 'provider_dispatcher', 'provider_admin'];
      v_text := 'اتلغى';
    when 'leakage_approval' then v_roles := array['fm_dispatcher']; v_text := 'Provider Admin طلب تحويل الطلب لـ Leakage Compensations — مطلوب موافقتك';
    when 'leakage' then v_roles := array['zone', 'zone_owner', 'admin', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin']; v_text := 'اتحوّل لـ Leakage Compensations — Zone Owners بيتابعوه';
    else v_roles := array['fm_dispatcher']; v_text := 'رجع لمرحلة جديد';
  end case;

  perform notify_stage_users(v_roles, new.contractor_id, 'طلب #' || new.order_number || ' — ' || v_text, new.id);
  return new;
end;
$function$;

alter policy attendance_write on public.attendance
  using (((current_role_name() = 'admin'::user_role) OR (((current_role_name())::text in ('provider_admin'::text, 'provider_dispatcher'::text)) AND (worker_id IN ( SELECT workers.id
   FROM workers
  WHERE (workers.contractor_id = my_provider_contractor()))))));

alter policy order_images_select on public.order_images
  using (((order_id IN ( SELECT orders.id
   FROM orders)) AND ((review_status = 'approved'::text) OR ((current_role_name())::text = 'admin'::text) OR (((current_role_name())::text in ('provider_admin'::text, 'provider_dispatcher'::text)) AND (order_id IN ( SELECT orders.id
   FROM orders
  WHERE (orders.contractor_id = my_provider_contractor())))))));

alter policy order_materials_write on public.order_materials
  using (((current_role_name() = 'admin'::user_role) OR (((current_role_name())::text in ('provider_admin'::text, 'provider_dispatcher'::text)) AND (order_id IN ( SELECT orders.id
   FROM orders
  WHERE ((orders.contractor_id = my_provider_contractor()) AND (orders.stage = ANY (ARRAY['working_diagnosis'::text, 'ready'::text, 'execution'::text]))))))));

alter policy order_spare_parts_write on public.order_spare_parts
  using (((current_role_name() = 'admin'::user_role) OR (((current_role_name())::text in ('provider_admin'::text, 'provider_dispatcher'::text)) AND (order_id IN ( SELECT orders.id
   FROM orders
  WHERE ((orders.contractor_id = my_provider_contractor()) AND (orders.stage = ANY (ARRAY['working_diagnosis'::text, 'ready'::text, 'execution'::text]))))))));

alter policy order_workers_write on public.order_workers
  using (((current_role_name() = 'admin'::user_role) OR (((current_role_name())::text in ('provider_admin'::text, 'provider_dispatcher'::text)) AND (order_id IN ( SELECT orders.id
   FROM orders
  WHERE ((orders.contractor_id = my_provider_contractor()) AND (orders.stage = ANY (ARRAY['ready'::text, 'execution'::text]))))))))
  with check (((current_role_name() = 'admin'::user_role) OR (((current_role_name())::text in ('provider_admin'::text, 'provider_dispatcher'::text)) AND (order_id IN ( SELECT orders.id
   FROM orders
  WHERE ((orders.contractor_id = my_provider_contractor()) AND (orders.stage = ANY (ARRAY['ready'::text, 'execution'::text]))))) AND (worker_id IN ( SELECT workers.id
   FROM workers
  WHERE (workers.contractor_id = my_provider_contractor()))))));

alter policy workers_delete_provider on public.workers
  using ((((current_role_name())::text in ('provider_admin'::text, 'provider_dispatcher'::text)) AND (contractor_id = my_provider_contractor()) AND (NOT worker_has_open_order(id))));

alter policy workers_insert_contractor on public.workers
  with check ((((current_role_name())::text in ('provider_admin'::text, 'provider_dispatcher'::text)) AND (contractor_id = my_provider_contractor())));

alter policy workers_write_contractor on public.workers
  using ((((current_role_name())::text in ('provider_admin'::text, 'provider_dispatcher'::text)) AND (contractor_id = my_provider_contractor())));
