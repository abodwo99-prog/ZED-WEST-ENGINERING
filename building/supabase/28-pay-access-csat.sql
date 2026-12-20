-- Building: الدفعة 5 — صلاحيات الدفع (مدير + FM Admin + FM Dispatcher بس)، منع تكرار رقم الفاتورة، مهندس على الدفع، رضا العملاء CSAT.
-- شغّله بعد 27-details.sql. آمن لو اتشغل أكتر من مرة.

-- 1) مين يشوف ويعدّل الدفع
create or replace function pay_access() returns boolean as $$
  select exists (select 1 from profiles where id = auth.uid() and active and role in ('admin', 'fm_dispatcher', 'fm_admin'));
$$ language sql stable security definer set search_path = public;
grant execute on function pay_access() to authenticated;

alter table pay_requests add column if not exists engineer uuid references profiles(id) on delete set null;

do $$
declare t text; pol text;
begin
  foreach t in array array['pay_requests', 'quotations', 'tracker_items'] loop
    for pol in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy if exists %I on %I', pol, t);
    end loop;
    execute format('create policy %I on %I for select to authenticated using (pay_access())', t || '_sel', t);
    execute format('create policy %I on %I for insert to authenticated with check (pay_access() and created_by = auth.uid())', t || '_ins', t);
    execute format('create policy %I on %I for update to authenticated using (pay_access()) with check (pay_access())', t || '_upd', t);
    execute format('create policy %I on %I for delete to authenticated using (is_admin())', t || '_del', t);
  end loop;
end $$;

-- سجل المتابعة ورسائل المتابعة: اللي يخص الدفع بس لأصحاب الصلاحية
drop policy if exists followups_read on followups;
create policy followups_read on followups for select to authenticated using (ppm_is_active() and (ref_type = 'case' or pay_access()));
drop policy if exists followups_ins on followups;
create policy followups_ins on followups for insert to authenticated
  with check (ppm_can_work() and created_by = auth.uid() and (ref_type = 'case' or pay_access()));
drop policy if exists notif_read on notif_queue;
create policy notif_read on notif_queue for select to authenticated using (ppm_is_active() and (ref_type = 'case' or pay_access()));
drop policy if exists notif_upd on notif_queue;
create policy notif_upd on notif_queue for update to authenticated
  using (ppm_can_work() and (ref_type = 'case' or pay_access())) with check (ppm_can_work() and (ref_type = 'case' or pay_access()));

-- الدوال اللي بتعرض قوايم عبر الجداول تشتغل بصلاحية اللي بيفتحها، فالدفع بيختفي من عند غير المصرح لهم
alter function global_search(text) security invoker;
alter function unit_360(text, text) security invoker;
alter function decision_queue() security invoker;
alter function priority_board() security invoker;
alter function master_list() security invoker;
alter function exceptions() security invoker;
alter function breach_list() security invoker;
alter function pipeline() security invoker;

create or replace function invoice_aging() returns jsonb as $$
begin
  perform _staff_gate();
  if not pay_access() then return jsonb_build_object('buckets', '[]'::jsonb, 'total_n', 0, 'total_amount', 0); end if;
  return (select jsonb_build_object(
    'buckets', coalesce(jsonb_agg(jsonb_build_object('bucket', b, 'n', n, 'amount', amt) order by o), '[]'::jsonb),
    'total_n', coalesce(sum(n), 0), 'total_amount', coalesce(sum(amt), 0))
  from (select case when age <= 7 then '0-7 أيام' when age <= 14 then '8-14 يوم' when age <= 30 then '15-30 يوم' else 'أكتر من 30 يوم' end b,
          case when age <= 7 then 1 when age <= 14 then 2 when age <= 30 then 3 else 4 end o,
          count(*) n, sum(amount_after) amt
        from (select amount_after, extract(day from now() - stage_since) age from pay_requests where stage in ('invoiced','submitted')) a
        group by 1, 2) z);
end;
$$ language plpgsql stable security definer set search_path = public;

-- 2) منع تكرار رقم الفاتورة
create or replace function check_dup_invoice() returns trigger as $$
declare v text;
begin
  if tg_table_name = 'pay_requests' then
    v := nullif(btrim(coalesce(new.invoice_number, '')), '');
    if v is not null and exists (select 1 from pay_requests where invoice_number = v and id <> new.id) then
      raise exception 'رقم الفاتورة % مسجّل قبل كده', v;
    end if;
  else
    v := nullif(btrim(coalesce(new.contractor_invoice_number, '')), '');
    if v is not null and exists (select 1 from quotations where contractor_invoice_number = v and id <> new.id) then
      raise exception 'رقم فاتورة المقاول % مسجّل قبل كده', v;
    end if;
    v := nullif(btrim(coalesce(new.opm_invoice_reference, '')), '');
    if v is not null and exists (select 1 from quotations where opm_invoice_reference = v and id <> new.id) then
      raise exception 'رقم فاتورة OPM % مسجّل قبل كده', v;
    end if;
  end if;
  return new;
end;
$$ language plpgsql;
drop trigger if exists trg_dup_invoice on pay_requests;
create trigger trg_dup_invoice before insert or update of invoice_number on pay_requests for each row execute function check_dup_invoice();
drop trigger if exists trg_dup_invoice on quotations;
create trigger trg_dup_invoice before insert or update of contractor_invoice_number, opm_invoice_reference on quotations for each row execute function check_dup_invoice();

-- 3) رضا العملاء CSAT (على الحالات: تسريب / SR / PQA / DLP)
create table if not exists csat (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null,
  case_id uuid not null unique references fm_cases(id) on delete cascade,
  overall int not null check (overall between 1 and 5),
  speed int check (speed between 1 and 5),
  quality int check (quality between 1 and 5),
  channel text check (channel in ('phone', 'visit', 'message')),
  comment text
);
alter table csat enable row level security;
drop policy if exists csat_read on csat;
create policy csat_read on csat for select to authenticated using (ppm_is_active());
drop policy if exists csat_ins on csat;
create policy csat_ins on csat for insert to authenticated with check (ppm_can_work() and created_by = auth.uid());
drop policy if exists csat_del on csat;
create policy csat_del on csat for delete to authenticated using (is_admin());
grant select, insert, delete on csat to authenticated;

create or replace function csat_pending() returns jsonb as $$
begin
  perform _staff_gate();
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'case_no', c.case_no, 'building', c.building, 'unit', c.unit,
      'description', left(c.description, 100), 'closed_at', coalesce(c.verified_at, c.closed_at, c.done_at))
      order by coalesce(c.verified_at, c.closed_at, c.done_at) desc)
    from fm_cases c where c.status in ('done', 'verified', 'closed') and c.kind in ('leak', 'sr', 'pqa', 'dlp')
      and coalesce(c.verified_at, c.closed_at, c.done_at) > now() - interval '60 days'
      and not exists (select 1 from csat s where s.case_id = c.id)), '[]'::jsonb);
end;
$$ language plpgsql stable security definer set search_path = public;

create or replace function csat_stats() returns jsonb as $$
begin
  perform _staff_gate();
  return jsonb_build_object(
    'responses', (select count(*) from csat),
    'avg_overall', (select round(avg(overall), 2) from csat),
    'avg_speed', (select round(avg(speed), 2) from csat),
    'avg_quality', (select round(avg(quality), 2) from csat),
    'satisfied_pct', (select case when count(*) = 0 then null else round(100.0 * count(*) filter (where overall >= 4) / count(*)) end from csat),
    'pending', (select count(*) from fm_cases c where c.status in ('done','verified','closed') and c.kind in ('leak','sr','pqa','dlp')
        and coalesce(c.verified_at, c.closed_at, c.done_at) > now() - interval '60 days' and not exists (select 1 from csat s where s.case_id = c.id)),
    'by_kind', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'n', n, 'avg', a) order by kind)
        from (select c.kind, count(*) n, round(avg(s.overall), 2) a from csat s join fm_cases c on c.id = s.case_id group by c.kind) x), '[]'::jsonb),
    'low', coalesce((select jsonb_agg(jsonb_build_object('kind', c.kind, 'case_no', c.case_no, 'building', c.building, 'unit', c.unit,
        'overall', s.overall, 'comment', s.comment, 'at', s.created_at) order by s.created_at desc)
        from (select * from csat where overall <= 2 order by created_at desc limit 20) s join fm_cases c on c.id = s.case_id), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('kind', c.kind, 'case_no', c.case_no, 'building', c.building, 'unit', c.unit,
        'overall', s.overall, 'speed', s.speed, 'quality', s.quality, 'comment', s.comment, 'at', s.created_at) order by s.created_at desc)
        from (select * from csat order by created_at desc limit 30) s join fm_cases c on c.id = s.case_id), '[]'::jsonb));
end;
$$ language plpgsql stable security definer set search_path = public;
