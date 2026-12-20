-- Building: المخزون — أصناف + حركة وارد/صادر + حد أدنى
-- شغّل الملف كله مرة واحدة (بعد 11-cm-jobs.sql). آمن لو اتشغل أكتر من مرة.

create table if not exists inv_items (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  category text not null,
  supplier text,
  store text,                               -- المخزن / المبنى
  uom text not null default 'قطعة',
  qty numeric not null default 0 check (qty >= 0),
  unit_cost numeric,                        -- متوسط تكلفة الوحدة قبل الضريبة
  min_qty numeric not null default 0,
  reorder_qty numeric,
  notes text,
  active boolean not null default true
);

create table if not exists inv_moves (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null,
  item_id uuid not null references inv_items(id) on delete cascade,
  kind text not null check (kind in ('in', 'out', 'adjust')),
  qty numeric not null,
  balance_after numeric not null,
  unit_cost numeric,
  supplier text,
  reference text,
  notes text
);
create index if not exists idx_inv_moves_item on inv_moves(item_id, created_at desc);

alter table inv_items enable row level security;
alter table inv_moves enable row level security;
drop policy if exists inv_items_read on inv_items;
create policy inv_items_read on inv_items for select to authenticated using (ppm_is_active());
drop policy if exists inv_items_write on inv_items;
create policy inv_items_write on inv_items for insert to authenticated with check (ppm_can_work());
drop policy if exists inv_items_update on inv_items;
create policy inv_items_update on inv_items for update to authenticated using (ppm_can_work()) with check (ppm_can_work());
drop policy if exists inv_items_delete on inv_items;
create policy inv_items_delete on inv_items for delete to authenticated using (is_admin());
drop policy if exists inv_moves_read on inv_moves;
create policy inv_moves_read on inv_moves for select to authenticated using (ppm_is_active());
grant select, insert, update, delete on inv_items to authenticated;
grant select on inv_moves to authenticated;

-- حركة مخزون: وارد / صادر (مينفعش يزيد عن الرصيد) / جرد (الكمية = الرصيد الجديد المعدود)
create or replace function inv_move(
  p_item uuid, p_kind text, p_qty numeric, p_cost numeric default null,
  p_supplier text default null, p_reference text default null, p_notes text default null
) returns numeric as $$
declare it inv_items; bal numeric; newcost numeric;
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  if p_kind not in ('in', 'out', 'adjust') then raise exception 'نوع حركة غير صالح'; end if;
  if p_qty is null or p_qty < 0 or (p_kind <> 'adjust' and p_qty = 0) then raise exception 'الكمية غير صالحة'; end if;
  select * into it from inv_items where id = p_item for update;
  if it.id is null then raise exception 'الصنف غير موجود'; end if;

  if p_kind = 'in' then
    bal := it.qty + p_qty;
    if p_cost is not null then
      newcost := case when it.qty + p_qty > 0 then ((it.qty * coalesce(it.unit_cost, p_cost)) + (p_qty * p_cost)) / (it.qty + p_qty) else p_cost end;
    else newcost := it.unit_cost; end if;
  elsif p_kind = 'out' then
    if p_qty > it.qty then raise exception 'الكمية المطلوبة أكبر من الرصيد (%)', it.qty; end if;
    bal := it.qty - p_qty; newcost := it.unit_cost;
  else
    bal := p_qty; newcost := it.unit_cost;
  end if;

  update inv_items set qty = bal, unit_cost = newcost,
    supplier = coalesce(nullif(btrim(coalesce(p_supplier, '')), ''), supplier) where id = p_item;
  insert into inv_moves (created_by, item_id, kind, qty, balance_after, unit_cost, supplier, reference, notes)
  values (auth.uid(), p_item, p_kind, p_qty, bal, p_cost, nullif(btrim(coalesce(p_supplier, '')), ''),
          nullif(btrim(coalesce(p_reference, '')), ''), nullif(btrim(coalesce(p_notes, '')), ''));
  return bal;
end;
$$ language plpgsql security definer set search_path = public;

revoke execute on function inv_move(uuid, text, numeric, numeric, text, text, text) from anon, public;
grant execute on function inv_move(uuid, text, numeric, numeric, text, text, text) to authenticated;
