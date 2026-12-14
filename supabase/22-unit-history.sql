-- ========================================================================
-- تحديث (22): سجل الوحدات — مالك / مستأجر + تعديل السجل
-- Supabase > SQL Editor > New query > الصق الملف كله > Run — آمن للإعادة.
-- ========================================================================
alter table orders add column if not exists customer_type text;
alter table orders drop constraint if exists orders_customer_type_check;
alter table orders add constraint orders_customer_type_check check (customer_type in ('owner', 'tenant'));

create index if not exists idx_orders_unit on orders(unit_number);

-- تعديل بيانات السجل بس (الوحدة/العميل/الهاتف/مالك أو مستأجر)، من غير ما يلمس مرحلة الطلب
create or replace function unit_history_edit(p_order_id uuid, p_data jsonb)
returns void as $$
begin
  if coalesce(current_role_name()::text, '') not in ('admin', 'fm_dispatcher') then
    raise exception 'ليس لديك صلاحية لتعديل السجل';
  end if;
  if btrim(coalesce(p_data->>'unit_number', '')) = '' or btrim(coalesce(p_data->>'customer_name', '')) = '' then
    raise exception 'رقم الوحدة واسم العميل مطلوبين';
  end if;
  update orders set
    unit_number = btrim(p_data->>'unit_number'),
    customer_name = btrim(p_data->>'customer_name'),
    customer_phone = nullif(btrim(coalesce(p_data->>'customer_phone', '')), ''),
    customer_type = nullif(p_data->>'customer_type', '')
  where id = p_order_id;
  if not found then raise exception 'الطلب غير موجود'; end if;
end;
$$ language plpgsql security definer set search_path = public;

revoke all on function unit_history_edit(uuid, jsonb) from public;
grant execute on function unit_history_edit(uuid, jsonb) to authenticated;
