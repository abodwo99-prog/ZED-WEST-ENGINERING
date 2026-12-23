-- SR NO: رقم التذكرة بيتكتب عند إنشاء الطلب ويتعرض بدل رقم الطلب التلقائي.
-- الطلبات القديمة اللي ملهاش SR NO بتفضل بالرقم القديم (#1001) لحد ما يتكتب لها SR NO.
alter table orders add column if not exists sr_no text;
create unique index if not exists orders_sr_no_uniq on orders (lower(btrim(sr_no))) where nullif(btrim(sr_no), '') is not null;

-- الرقم اللي بيتعرض: SR NO لو موجود، وإلا الرقم القديم
do $$ begin
  if not exists (select 1 from information_schema.columns where table_name = 'orders' and column_name = 'order_ref') then
    alter table orders add column order_ref text generated always as (coalesce(nullif(btrim(sr_no), ''), '#' || order_number::text)) stored;
  end if;
end $$;

-- SR NO إجباري على أي طلب جديد
create or replace function trg_orders_require_sr() returns trigger as $$
begin
  new.sr_no := nullif(btrim(coalesce(new.sr_no, '')), '');
  if new.sr_no is null then raise exception 'اكتب SR NO (رقم التذكرة)'; end if;
  return new;
end;
$$ language plpgsql;
drop trigger if exists orders_require_sr on orders;
create trigger orders_require_sr before insert on orders for each row execute function trg_orders_require_sr();

-- تعديل SR NO (للطلبات القديمة أو لتصحيح غلط)
create or replace function set_sr_no(p_order_id uuid, p_sr text) returns void as $$
declare v text := nullif(btrim(coalesce(p_sr, '')), ''); r text := current_role_name()::text;
begin
  if r is null or r not in ('admin', 'fm_dispatcher', 'fm_admin') then raise exception 'تعديل SR NO للأدمن وFM بس'; end if;
  if v is null then raise exception 'اكتب SR NO'; end if;
  if exists (select 1 from orders where id <> p_order_id and lower(btrim(sr_no)) = lower(v)) then raise exception 'SR NO ده مستخدم في طلب تاني'; end if;
  update orders set sr_no = v where id = p_order_id;
  insert into audit_log (order_id, actor_id, action, details) values (p_order_id, auth.uid(), 'order_updated', jsonb_build_object('sr_no', v));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function set_sr_no(uuid, text) to authenticated;


CREATE OR REPLACE FUNCTION public.trg_orders_notify_created()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform notify_stage_users(array['admin', 'fm_dispatcher'], null,
    'طلب جديد رقم ' || new.order_ref || ' — ' || new.unit_number, new.id);
  return new;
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
        new.contractor_id, '⚠️ الطلب رقم ' || new.order_ref || ' تجاوز الوقت المحدد', new.id);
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
    when 'compensation_approval' then v_roles := array['approver']; v_text := 'مطلوب موافقتك — Compensation أو متابعة بدون دفع';
    when 'ready' then v_roles := array['provider_admin']; v_text := 'مدفوع وجاهز للتشغيل';
    when 'execution' then v_roles := array['provider_admin']; v_text := 'الطلب في مرحلة التنفيذ — ابدأ الشغل وحدّث يوميًا';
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

  perform notify_stage_users(v_roles, new.contractor_id, 'طلب ' || new.order_ref || ' — ' || v_text, new.id);
  return new;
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
  if r is null or r not in ('admin', 'provider_admin') then raise exception 'ده من صلاحية Provider Admin'; end if;
  if r = 'provider_admin' and o.contractor_id is distinct from my_provider_contractor() then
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
  v_msg := 'طلب ' || o.order_ref || ' — ' || coalesce(v_who, 'Provider Admin') || coalesce(' (' || v_contractor || ')', '')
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
  perform notify_stage_users(array['admin', 'provider_admin'], o.contractor_id,
    'طلب ' || o.order_ref || ' — ملف جديد مرفوع بالرابط بانتظار موافقتك', o.id);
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
  if r is null or r not in ('admin', 'provider_admin') then raise exception 'ده من صلاحية Provider Admin'; end if;
  if r = 'provider_admin' and o.contractor_id is distinct from my_provider_contractor() then
    raise exception 'الطلب ده مش بتاع مقاولك';
  end if;
  if i.review_status <> 'pending' then raise exception 'الملف ده اتراجع قبل كده'; end if;
  update order_images set review_status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now() where id = i.id;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), case when p_approve then 'upload_approved' else 'upload_rejected' end, jsonb_build_object('image_id', i.id));
  if p_approve then
    perform notify_stage_users(array['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin', 'opm_site_eng'],
      o.contractor_id, 'طلب ' || o.order_ref || ' — اتضاف ' || case when i.kind = 'video' then 'فيديو' else 'صورة' end || ' جديد بعد موافقة Provider Admin', o.id);
  end if;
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
    perform notify_stage_users(array['provider_admin'], o.contractor_id,
      'طلب ' || o.order_ref || ' — Provider Dispatcher بلّغ إن الشغل استكمل: خلّص الطلب (Works Verifying)', o.id);
  end if;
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
    perform notify_stage_users(array['admin', 'fm_dispatcher', 'fm_admin', 'provider_admin'], o.contractor_id,
      'طلب ' || o.order_ref || ' — تحديث Leakage من Zone Owner: ' || v_note, o.id);
  end if;
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'stage_action', jsonb_build_object('action', 'leakage_update', 'status', p_status, 'note', v_note));
end;
$function$;

-- RPCs اللي بترجّع الرقم: بنرجّع الرقم المعروض (order_ref)
drop function if exists get_order_for_rating(uuid);
create function get_order_for_rating(p_token uuid)
returns table(order_number integer, unit_number text, customer_name text, already_rated boolean, order_ref text)
language sql stable security definer set search_path = public as $$
  select o.order_number, o.unit_number, o.customer_name,
         exists(select 1 from order_ratings r where r.order_id = o.id) as already_rated, o.order_ref
  from orders o
  where o.rating_token = p_token and o.status = 'completed';
$$;
grant execute on function get_order_for_rating(uuid) to anon, authenticated;

drop function if exists link_order_number(text);
create function link_order_number(p_token text) returns text
language sql stable security definer set search_path = public as $$
  select o.order_ref from upload_links l join orders o on o.id = l.order_id
  where l.token = p_token and link_valid(p_token);
$$;
grant execute on function link_order_number(text) to anon, authenticated;

drop function if exists execution_followups_today();
CREATE OR REPLACE FUNCTION public.execution_followups_today()
 RETURNS TABLE(order_id uuid, order_number text, unit_number text, customer_name text, contractor_name text, followed_today boolean, work_completed boolean, next_visit_at timestamp with time zone, note text, last_update text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r text := current_role_name()::text; v_pending int;
begin
  if r is null or r not in ('admin', 'provider_dispatcher') then return; end if;
  create temp table _fu on commit drop as
    select o.id as oid, o.order_ref as onum, o.unit_number as unit, o.customer_name as cust, c.name as cname,
           (f.id is not null) as done, f.work_completed as wc, f.next_visit_at as nva, f.note as fnote,
           (select a.details->>'note' from audit_log a where a.order_id = o.id and a.action = 'stage_action'
              and a.details->>'action' = 'daily_update' order by a.created_at desc limit 1) as lastu
    from orders o left join contractors c on c.id = o.contractor_id
    left join execution_followups f on f.order_id = o.id and f.followup_date = current_date
    where o.stage = 'execution' and (r = 'admin' or o.contractor_id = my_provider_contractor());
  select count(*) into v_pending from _fu where not done;
  if r = 'provider_dispatcher' and v_pending > 0 and not exists (
      select 1 from notifications where user_id = auth.uid() and type = 'execution_followup' and created_at::date = current_date) then
    insert into notifications (user_id, type, message)
    values (auth.uid(), 'execution_followup', 'متابعة اليوم: ' || v_pending || ' طلب في التنفيذ — كلّم Provider Admin وتأكد الشغل استكمل ولا لا');
  end if;
  return query select oid, onum, unit, cust, cname, done, wc, nva, fnote, lastu from _fu order by done, onum;
end;
$function$;
grant execute on function execution_followups_today() to authenticated;

create or replace view order_log as
SELECT id AS order_id,
    order_number,
    unit_number,
    customer_name,
    status,
    priority,
    created_at,
    created_by AS created_by_uid,
    user_label(created_by) AS created_by_label,
    ( SELECT al.actor_id
           FROM audit_log al
          WHERE ((al.order_id = o.id) AND (al.action = ANY (ARRAY['order_updated'::text, 'order_assigned_to_contractor'::text, 'inspection_completed'::text, 'worker_assigned'::text, 'stage_action'::text])))
          ORDER BY al.created_at DESC
         LIMIT 1) AS last_tracked_by_uid,
    ( SELECT COALESCE(al2.actor_name, user_label(al2.actor_id)) AS "coalesce"
           FROM audit_log al2
          WHERE ((al2.order_id = o.id) AND (al2.action = ANY (ARRAY['order_updated'::text, 'order_assigned_to_contractor'::text, 'inspection_completed'::text, 'worker_assigned'::text, 'stage_action'::text])))
          ORDER BY al2.created_at DESC
         LIMIT 1) AS last_tracked_by_label,
    ( SELECT al3.actor_id
           FROM audit_log al3
          WHERE ((al3.order_id = o.id) AND ((al3.action = 'order_closed'::text) OR ((al3.details ->> 'action'::text) = 'verify_ok'::text)))
          ORDER BY al3.created_at DESC
         LIMIT 1) AS closed_by_uid,
    ( SELECT COALESCE(al4.actor_name, user_label(al4.actor_id)) AS "coalesce"
           FROM audit_log al4
          WHERE ((al4.order_id = o.id) AND ((al4.action = 'order_closed'::text) OR ((al4.details ->> 'action'::text) = 'verify_ok'::text)))
          ORDER BY al4.created_at DESC
         LIMIT 1) AS closed_by_label,
    ( SELECT al5.created_at
           FROM audit_log al5
          WHERE ((al5.order_id = o.id) AND ((al5.action = 'order_closed'::text) OR ((al5.details ->> 'action'::text) = 'verify_ok'::text)))
          ORDER BY al5.created_at DESC
         LIMIT 1) AS closed_at,
    order_ref
   FROM orders o;
alter view order_log set (security_invoker = true);
