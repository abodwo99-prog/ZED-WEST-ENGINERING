-- Building: المقاولين + أوامر الشغل للمقاول (Snaglist)
-- شغّل 08-contractor-role.sql الأول (لوحده)، وبعده الملف ده كله مرة واحدة. آمن لو اتشغل أكتر من مرة.

-- السماح بدور «مقاول» في إنشاء/تعديل الحسابات
create or replace function admin_create_user(
  p_email text, p_password text, p_full_name text,
  p_phone text default null, p_role text default 'viewer'
) returns uuid as $$
declare v_uid uuid;
begin
  if not is_admin() then raise exception 'تحتاج صلاحية مدير'; end if;
  if p_role not in ('admin', 'viewer', 'contractor') then raise exception 'دور غير صالح'; end if;

  v_uid := _create_auth_user(p_email, p_password, p_full_name);

  -- التريجر on_auth_user_created بيعمل profile تلقائياً، فنحدّثه بالبيانات الصحيحة
  insert into profiles (id, full_name, phone, role, email, active)
  values (
    v_uid,
    coalesce(nullif(btrim(coalesce(p_full_name, '')), ''), split_part(login_email(p_email), '@', 1)),
    nullif(btrim(coalesce(p_phone, '')), ''),
    p_role::user_role, login_email(p_email), true)
  on conflict (id) do update
    set full_name = excluded.full_name, phone = excluded.phone, role = excluded.role,
        email = excluded.email, active = true;

  return v_uid;
end;
$$ language plpgsql security definer set search_path = public;

create or replace function admin_update_user(
  p_user_id uuid, p_full_name text, p_phone text, p_email text,
  p_role text, p_active boolean, p_password text default null
) returns void as $$
declare
  v_target profiles;
  v_email text := login_email(p_email);
  v_password text := nullif(coalesce(p_password, ''), '');
begin
  if not is_admin() then raise exception 'تحتاج صلاحية مدير'; end if;
  select * into v_target from profiles where id = p_user_id;
  if v_target.id is null then raise exception 'الحساب غير موجود'; end if;
  if p_role not in ('admin', 'viewer', 'contractor') then raise exception 'دور غير صالح'; end if;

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

  update profiles
  set full_name = coalesce(nullif(btrim(coalesce(p_full_name, '')), ''), v_target.full_name),
      phone = nullif(btrim(coalesce(p_phone, '')), ''),
      role = p_role::user_role,
      active = coalesce(p_active, true),
      email = coalesce(v_email, v_target.email)
  where id = p_user_id;
end;
$$ language plpgsql security definer set search_path = public, extensions;

-- المقاول مش بيشتغل على الصيانة الدورية/التصحيحية ولا بيشوفها
create or replace function ppm_can_work() returns boolean as $$
  select exists (select 1 from profiles where id = auth.uid() and active and role not in ('viewer', 'contractor'));
$$ language sql stable security definer set search_path = public;

create or replace function ppm_is_active() returns boolean as $$
  select exists (select 1 from profiles where id = auth.uid() and active and role <> 'contractor');
$$ language sql stable security definer set search_path = public;

-- المقاولين
create table if not exists contractors (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  trade text,                                   -- طبيعة الأعمال
  phone text,
  user_id uuid unique references profiles(id) on delete set null,   -- حساب دخول المقاول (اختياري)
  active boolean not null default true
);

-- أوامر الشغل
create table if not exists work_orders (
  id uuid primary key default gen_random_uuid(),
  wo_no bigint generated always as identity,
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null,
  contractor_id uuid not null references contractors(id) on delete restrict,
  phase text not null,
  building text not null,
  location text not null,
  scope text not null,                          -- الشغل المطلوب
  expected_end date,                            -- بيحدده المقاول
  status text not null default 'open' check (status in ('open', 'in_progress', 'closed')),
  closed_at timestamptz
);
create index if not exists idx_wo_contractor on work_orders(contractor_id, status);

-- المتابعة اليومية
create table if not exists work_order_updates (
  id uuid primary key default gen_random_uuid(),
  wo_id uuid not null references work_orders(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null,
  update_date date not null default current_date,
  note text not null,
  photo_url text not null
);
create index if not exists idx_wou_wo on work_order_updates(wo_id, update_date desc);

create or replace function my_contractor_id() returns uuid as $$
  select c.id from contractors c join profiles p on p.id = c.user_id
  where c.user_id = auth.uid() and c.active and p.active limit 1;
$$ language sql stable security definer set search_path = public;
grant execute on function my_contractor_id() to authenticated;

alter table contractors enable row level security;
alter table work_orders enable row level security;
alter table work_order_updates enable row level security;

drop policy if exists contractors_read on contractors;
create policy contractors_read on contractors for select to authenticated
  using (ppm_is_active() or id = my_contractor_id());
drop policy if exists contractors_admin on contractors;
create policy contractors_admin on contractors for all to authenticated
  using (is_admin()) with check (is_admin());

drop policy if exists wo_read on work_orders;
create policy wo_read on work_orders for select to authenticated
  using (ppm_is_active() or contractor_id = my_contractor_id());
drop policy if exists wo_insert on work_orders;
create policy wo_insert on work_orders for insert to authenticated
  with check (ppm_can_work() and created_by = auth.uid());
drop policy if exists wo_delete on work_orders;
create policy wo_delete on work_orders for delete to authenticated using (is_admin());

drop policy if exists wou_read on work_order_updates;
create policy wou_read on work_order_updates for select to authenticated
  using (exists (select 1 from work_orders w where w.id = wo_id));

grant select, insert, update, delete on contractors to authenticated;
grant select, insert, delete on work_orders to authenticated;
grant select on work_order_updates to authenticated;

-- المقاول (صاحب الأمر) أو الإدارة/الفريق يقدر يتعامل مع الأمر
create or replace function _wo_can_touch(p_wo uuid) returns boolean as $$
  select ppm_can_work() or exists (select 1 from work_orders w where w.id = p_wo and w.contractor_id = my_contractor_id());
$$ language sql stable security definer set search_path = public;

-- المقاول بيحدد وقت الانتهاء
create or replace function wo_set_end(p_id uuid, p_date date) returns void as $$
begin
  if not _wo_can_touch(p_id) then raise exception 'غير مصرح'; end if;
  if p_date is null then raise exception 'حدد التاريخ'; end if;
  update work_orders set expected_end = p_date,
    status = case when status = 'open' then 'in_progress' else status end
  where id = p_id and status <> 'closed';
end;
$$ language plpgsql security definer set search_path = public;

-- متابعة يومية: كتابة + صورة (إجباريين)
create or replace function wo_add_update(p_id uuid, p_note text, p_photo text, p_date date default current_date) returns uuid as $$
declare v uuid;
begin
  if not _wo_can_touch(p_id) then raise exception 'غير مصرح'; end if;
  if nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'اكتب اللي حصل'; end if;
  if nullif(coalesce(p_photo, ''), '') is null then raise exception 'ارفع صورة'; end if;
  if exists (select 1 from work_orders where id = p_id and status = 'closed') then raise exception 'الأمر مقفول'; end if;
  insert into work_order_updates (wo_id, created_by, update_date, note, photo_url)
  values (p_id, auth.uid(), coalesce(p_date, current_date), btrim(p_note), p_photo) returning id into v;
  update work_orders set status = 'in_progress' where id = p_id and status = 'open';
  return v;
end;
$$ language plpgsql security definer set search_path = public;

-- قفل / إعادة فتح الأمر: الفريق فقط (مش المقاول)
create or replace function wo_set_status(p_id uuid, p_status text) returns void as $$
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  if p_status not in ('open', 'in_progress', 'closed') then raise exception 'حالة غير صالحة'; end if;
  update work_orders set status = p_status,
    closed_at = case when p_status = 'closed' then now() else null end
  where id = p_id;
end;
$$ language plpgsql security definer set search_path = public;

revoke execute on function wo_set_end(uuid, date), wo_add_update(uuid, text, text, date), wo_set_status(uuid, text), _wo_can_touch(uuid) from anon, public;
grant execute on function wo_set_end(uuid, date), wo_add_update(uuid, text, text, date), wo_set_status(uuid, text), _wo_can_touch(uuid) to authenticated;

-- صور المتابعة
insert into storage.buckets (id, name, public, file_size_limit)
values ('wo-photos', 'wo-photos', true, 10485760)
on conflict (id) do nothing;
drop policy if exists wo_photos_insert on storage.objects;
create policy wo_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'wo-photos' and (ppm_can_work() or my_contractor_id() is not null));
drop policy if exists "wo photos public read" on storage.objects;
create policy "wo photos public read" on storage.objects for select using (bucket_id = 'wo-photos');
