-- 30) متابعة يومية لـ Provider Dispatcher على الطلبات في مرحلة التنفيذ
-- كل يوم: يكلّم Provider Admin يتأكد الشغل استكمل ولا لا، ويسجّل هيطلعوا الساعة كام للاستكمال.
-- ملف إضافي — آمن لو اتشغل أكتر من مرة. شغّله بعد 29.

create table if not exists execution_followups (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  followup_date date not null default current_date,
  work_completed boolean not null default false,
  next_visit_at timestamptz,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (order_id, followup_date)
);
alter table execution_followups enable row level security;
drop policy if exists execution_followups_select on execution_followups;
create policy execution_followups_select on execution_followups for select to authenticated
  using (order_id in (select id from orders));   -- نفس رؤية الطلب
grant select on execution_followups to authenticated;

create or replace function log_execution_followup(p_order_id uuid, p_completed boolean, p_next_visit timestamptz default null, p_note text default null)
returns void as $$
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
      'طلب #' || o.order_number || ' — Provider Dispatcher بلّغ إن الشغل استكمل: خلّص الطلب (Works Verifying)', o.id);
  end if;
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function log_execution_followup(uuid, boolean, timestamptz, text) to authenticated;

-- بيرجّع الطلبات اللي في التنفيذ مع حالة متابعة النهارده، وبيبعت إشعار واحد في اليوم لو فيه متابعات لسه
create or replace function execution_followups_today()
returns table (order_id uuid, order_number int, unit_number text, customer_name text, contractor_name text,
               followed_today boolean, work_completed boolean, next_visit_at timestamptz, note text, last_update text)
as $$
declare r text := current_role_name()::text; v_pending int;
begin
  if r is null or r not in ('admin', 'provider_dispatcher') then return; end if;
  create temp table _fu on commit drop as
    select o.id as oid, o.order_number as onum, o.unit_number as unit, o.customer_name as cust, c.name as cname,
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
$$ language plpgsql security definer set search_path = public;
grant execute on function execution_followups_today() to authenticated;

notify pgrst, 'reload schema';
