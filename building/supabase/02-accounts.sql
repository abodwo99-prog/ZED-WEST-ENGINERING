-- Building & Public Maintenance — إدارة الحسابات من داخل القاعدة (زي Paid Service)
-- شغّل الملف كله مرة واحدة في SQL Editor بعد setup.sql. آمن لو اتشغل أكتر من مرة.
-- اسم المستخدم بيتحول تلقائياً إلى username@orasys.com

create or replace function login_email(p_username text) returns text as $$
  select case
    when nullif(btrim(coalesce(p_username, '')), '') is null then null
    when position('@' in btrim(p_username)) > 0 then lower(btrim(p_username))
    else lower(btrim(p_username)) || '@orasys.com'
  end;
$$ language sql immutable;

-- (داخلية) إنشاء مستخدم دخول في auth
create or replace function _create_auth_user(p_username text, p_password text, p_full_name text default '')
returns uuid as $$
declare
  v_uid uuid := gen_random_uuid();
  v_email text := login_email(p_username);
begin
  if v_email is null then raise exception 'اسم المستخدم مطلوب'; end if;
  if length(coalesce(p_password, '')) < 6 then raise exception 'كلمة المرور يجب أن تكون 6 أحرف على الأقل'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then raise exception 'اسم المستخدم مستخدم بالفعل'; end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated',
    v_email, extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', coalesce(p_full_name, ''), 'email_verified', true),
    now(), now(), '', '', '', ''
  );

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_uid, v_uid::text,
    jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now());

  return v_uid;
end;
$$ language plpgsql security definer set search_path = public, extensions;

-- إنشاء حساب جديد (للمدير فقط)
create or replace function admin_create_user(
  p_email text, p_password text, p_full_name text,
  p_phone text default null, p_role text default 'viewer'
) returns uuid as $$
declare v_uid uuid;
begin
  if not is_admin() then raise exception 'تحتاج صلاحية مدير'; end if;
  if p_role not in ('admin', 'viewer') then raise exception 'دور غير صالح'; end if;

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

-- تعديل متقدم لحساب (اسم / اسم مستخدم / هاتف / دور / تفعيل / كلمة مرور)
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
  if p_role not in ('admin', 'viewer') then raise exception 'دور غير صالح'; end if;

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

-- حذف حساب نهائياً
create or replace function admin_delete_user(p_user_id uuid) returns void as $$
declare v_target profiles;
begin
  if not is_admin() then raise exception 'تحتاج صلاحية مدير'; end if;
  if p_user_id = auth.uid() then raise exception 'لا يمكنك حذف حسابك الحالي'; end if;
  select * into v_target from profiles where id = p_user_id;
  if v_target.id is null then raise exception 'الحساب غير موجود'; end if;
  if v_target.role = 'admin' and v_target.active then
    if (select count(*) from profiles where role = 'admin' and active and id <> p_user_id) = 0 then
      raise exception 'لا يمكن حذف آخر مدير نشط في النظام';
    end if;
  end if;
  delete from auth.users where id = p_user_id;
end;
$$ language plpgsql security definer set search_path = public;

-- حماية آخر مدير نشط (حتى لو التعديل جه من برّه الدوال)
create or replace function trg_last_admin_guard() returns trigger as $$
begin
  if old.role <> 'admin' then return new; end if;
  if new.role <> 'admin' or new.active = false then
    if (select count(*) from profiles where role = 'admin' and active and id <> old.id) = 0 then
      raise exception 'لا يمكن تعطيل أو تحويل آخر مدير نشط في النظام';
    end if;
  end if;
  return new;
end;
$$ language plpgsql set search_path = public;
drop trigger if exists last_admin_guard on profiles;
create trigger last_admin_guard before update on profiles
for each row execute function trg_last_admin_guard();

revoke all on function _create_auth_user(text, text, text) from public, anon, authenticated;
revoke all on function admin_create_user(text, text, text, text, text) from public, anon;
revoke all on function admin_update_user(uuid, text, text, text, text, boolean, text) from public, anon;
revoke all on function admin_delete_user(uuid) from public, anon;
grant execute on function admin_create_user(text, text, text, text, text) to authenticated;
grant execute on function admin_update_user(uuid, text, text, text, text, boolean, text) to authenticated;
grant execute on function admin_delete_user(uuid) to authenticated;
