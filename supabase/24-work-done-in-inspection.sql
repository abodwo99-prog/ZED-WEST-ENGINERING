-- ========================================================================
-- تحديث (24): الشغل اتعمل أثناء المعاينة
-- Provider Admin يقدر يعلّم إن الشغل خلص وقت المعاينة → الطلب يروح Collecting Cost →
-- بعد الدفع (أو موافقة المدير) يروح Works Verifying على طول من غير Ready والتنفيذ.
-- Supabase > SQL Editor > New query > الصق الملف كله > Run — آمن للإعادة.
-- لازم 23-approver.sql يكون اتشغّل قبله.
-- ========================================================================
alter table orders add column if not exists done_in_inspection boolean not null default false;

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
    when 'approve_compensation' then o.stage = 'compensation_approval' and is_approver()
    when 'reject_compensation' then o.stage = 'compensation_approval' and is_approver()
    when 'send_to_site' then o.stage = 'ready' and mine and (is_admin or r = 'provider_admin')
    when 'daily_update' then o.stage = 'execution' and mine and (is_admin or r in ('provider_site_manager', 'provider_admin'))
    when 'finish_work' then o.stage = 'execution' and mine and (is_admin or r = 'provider_site_manager')
    when 'verify_ok' then o.stage = 'verifying' and (is_admin or r = 'opm_site_eng')
    when 'verify_reject' then o.stage = 'verifying' and (is_admin or r = 'opm_site_eng')
    when 'work_done_in_inspection' then o.stage = 'working_diagnosis' and mine and (is_admin or r = 'provider_admin')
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
$$ language plpgsql security definer set search_path = public;
