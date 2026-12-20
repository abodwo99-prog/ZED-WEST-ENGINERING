-- Building: متابعة طلبات وأوامر الدفع — مراحل من «لم يُقدَّم» لحد «مدفوع» بتكلفة قبل/بعد الضريبة 14%
-- شغّل الملف كله مرة واحدة (بعد 15-cases.sql). آمن لو اتشغل أكتر من مرة.

create table if not exists pay_requests (
  id uuid primary key default gen_random_uuid(),
  ref_no bigint generated always as identity,
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null,
  description text not null,
  party text,                                   -- المقاول / المورد
  contractor_id uuid references contractors(id) on delete set null,
  cost_center text,
  amount_before numeric not null check (amount_before >= 0),
  amount_after numeric generated always as (round(amount_before * 1.14, 2)) stored,
  stage text not null default 'not_submitted' check (stage in
    ('not_submitted', 'pr', 'po_draft', 'po_confirmed', 'invoiced', 'submitted', 'paid')),
  stage_since timestamptz not null default now(),
  pr_number text,
  po_number text,
  invoice_number text,
  linked_ref text,                              -- مرجع: أمر شغل / شغلانة / مبنى
  paid_at timestamptz,
  notes text
);
create index if not exists idx_pay_stage on pay_requests(stage);

create or replace function pay_stage_touch() returns trigger as $$
begin
  if new.stage is distinct from old.stage then
    new.stage_since := now();
    new.paid_at := case when new.stage = 'paid' then now() else null end;
  end if;
  return new;
end;
$$ language plpgsql;
drop trigger if exists trg_pay_stage on pay_requests;
create trigger trg_pay_stage before update on pay_requests for each row execute function pay_stage_touch();

alter table pay_requests enable row level security;
drop policy if exists pay_read on pay_requests;
create policy pay_read on pay_requests for select to authenticated using (ppm_is_active());
drop policy if exists pay_insert on pay_requests;
create policy pay_insert on pay_requests for insert to authenticated with check (ppm_can_work() and created_by = auth.uid());
drop policy if exists pay_update on pay_requests;
create policy pay_update on pay_requests for update to authenticated using (ppm_can_work()) with check (ppm_can_work());
drop policy if exists pay_delete on pay_requests;
create policy pay_delete on pay_requests for delete to authenticated using (is_admin());
grant select, insert, update, delete on pay_requests to authenticated;

create or replace function pay_stats() returns jsonb as $$
  select jsonb_build_object(
    'total', count(*), 'paid', count(*) filter (where stage = 'paid'),
    'amount_total', coalesce(sum(amount_after), 0), 'amount_paid', coalesce(sum(amount_after) filter (where stage = 'paid'), 0))
  from pay_requests;
$$ language sql stable security invoker set search_path = public;
revoke execute on function pay_stats() from anon, public;
grant execute on function pay_stats() to authenticated;
