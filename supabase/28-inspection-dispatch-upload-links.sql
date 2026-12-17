-- 28) (أ) إشعار "العمالة في طريقها للمعاينة"  (ب) لينك رفع خارجي للفني بموافقة Provider Admin
-- ملف إضافي — آمن لو اتشغل أكتر من مرة. شغّله بعد 27.

-- ------------------------------------------------------------ (أ) خروج العمالة للمعاينة
alter table orders add column if not exists inspection_team uuid[] not null default '{}';
alter table orders add column if not exists inspection_dispatched_at timestamptz;

create or replace function dispatch_inspection(p_order_id uuid, p_workers uuid[]) returns void as $$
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
  v_msg := 'طلب #' || o.order_number || ' — ' || coalesce(v_who, 'Provider Admin') || coalesce(' (' || v_contractor || ')', '')
    || ' استلم الطلب والعمالة في طريقها للمعاينة: ' || v_names;
  perform notify_stage_users(array['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin', 'opm_site_eng'],
    o.contractor_id, v_msg, o.id);
  insert into audit_log (order_id, actor_id, action, details)
  values (o.id, auth.uid(), 'inspection_dispatched', jsonb_build_object('workers', v_names));
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function dispatch_inspection(uuid, uuid[]) to authenticated;

-- ------------------------------------------------------------ (ب) ملفات بالموافقة + لينك خارجي
alter table order_images add column if not exists review_status text not null default 'approved'
  check (review_status in ('approved', 'pending', 'rejected'));
alter table order_images add column if not exists via_link boolean not null default false;
alter table order_images add column if not exists reviewed_by uuid;
alter table order_images add column if not exists reviewed_at timestamptz;

-- الملف المعلّق يظهر لـ Provider Admin بتاع الطلب والمدير بس؛ الباقي بعد الموافقة
drop policy if exists order_images_select on order_images;
create policy order_images_select on order_images for select
  using (
    order_id in (select id from orders)
    and (review_status = 'approved'
         or current_role_name()::text = 'admin'
         or (current_role_name()::text = 'provider_admin'
             and order_id in (select id from orders where contractor_id = my_provider_contractor())))
  );

create table if not exists upload_links (
  token text primary key default replace(gen_random_uuid()::text, '-', ''),
  order_id uuid not null references orders(id) on delete cascade,
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '48 hours',
  max_uses int not null default 10,
  used_count int not null default 0
);
alter table upload_links enable row level security;   -- مفيش policies: الوصول من الدوال بس
revoke all on upload_links from anon, authenticated;

create or replace function link_valid(p_token text) returns boolean as $$
  select exists (
    select 1 from upload_links l join orders o on o.id = l.order_id
    where l.token = p_token and l.expires_at > now() and l.used_count < l.max_uses
      and o.stage not in ('closed', 'cancelled'));
$$ language sql stable security definer set search_path = public;
grant execute on function link_valid(text) to anon, authenticated;

create or replace function link_order_number(p_token text) returns int as $$
  select o.order_number from upload_links l join orders o on o.id = l.order_id
  where l.token = p_token and link_valid(p_token);
$$ language sql stable security definer set search_path = public;
grant execute on function link_order_number(text) to anon, authenticated;

create or replace function create_upload_link(p_order_id uuid) returns text as $$
declare o orders; r text := current_role_name()::text; v_token text;
begin
  select * into o from orders where id = p_order_id;
  if o.id is null then raise exception 'الطلب مش موجود'; end if;
  if r is null or r not in ('admin', 'provider_admin') then raise exception 'ده من صلاحية Provider Admin'; end if;
  if r = 'provider_admin' and o.contractor_id is distinct from my_provider_contractor() then
    raise exception 'الطلب ده مش بتاع مقاولك';
  end if;
  if o.stage in ('closed', 'cancelled') then raise exception 'الطلب مقفول'; end if;
  insert into upload_links (order_id, created_by) values (o.id, auth.uid()) returning token into v_token;
  return v_token;
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function create_upload_link(uuid) to authenticated;

-- الفني (من غير تسجيل دخول) يرفع على مسار link/<token>/ بس
drop policy if exists "order images link upload" on storage.objects;
create policy "order images link upload" on storage.objects for insert to anon
  with check (
    bucket_id = 'order-images'
    and (storage.foldername(name))[1] = 'link'
    and link_valid((storage.foldername(name))[2])
    and coalesce(metadata->>'mimetype', metadata->>'contentType', 'image/x') ~ '^(image/|video/)'
    and coalesce((metadata->>'size')::bigint, 0) <= 52428800
  );

create or replace function register_link_upload(p_token text, p_url text, p_kind text default null) returns void as $$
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
    'طلب #' || o.order_number || ' — ملف جديد مرفوع بالرابط بانتظار موافقتك', o.id);
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function register_link_upload(text, text, text) to anon, authenticated;

create or replace function review_upload(p_image_id uuid, p_approve boolean) returns void as $$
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
      o.contractor_id, 'طلب #' || o.order_number || ' — اتضاف ' || case when i.kind = 'video' then 'فيديو' else 'صورة' end || ' جديد بعد موافقة Provider Admin', o.id);
  end if;
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function review_upload(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
