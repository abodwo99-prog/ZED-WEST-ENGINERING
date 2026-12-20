-- Building: صلاحيات FM Dispatcher / FM Admin. شغّل 21-roles-fm.sql الأول (لوحده)، وبعده الملف ده كله مرة واحدة. آمن لو اتشغل أكتر من مرة.
-- FM Dispatcher: بيفتح أوامر الشغل ويبعتها للمقاولين ويحدد المواعيد ويسحب التقارير.
-- FM Admin: زي الـ Dispatcher + بيدير المقاولين (إضافة/تعديل/إيقاف) والمدفوعات.

-- السماح بالدورين في الحسابات
create or replace function admin_create_user(
  p_email text, p_password text, p_full_name text,
  p_phone text default null, p_role text default 'viewer'
) returns uuid as $$
declare v_uid uuid;
begin
  if not is_admin() then raise exception 'تحتاج صلاحية مدير'; end if;
  if p_role not in ('admin', 'engineer', 'technician', 'viewer', 'contractor', 'fm_dispatcher', 'fm_admin') then raise exception 'دور غير صالح'; end if;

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
  if p_role not in ('admin', 'engineer', 'technician', 'viewer', 'contractor', 'fm_dispatcher', 'fm_admin') then raise exception 'دور غير صالح'; end if;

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


-- دالة: هل المستخدم FM Admin نشط؟
create or replace function is_fm_admin() returns boolean as $$
  select exists (select 1 from profiles where id = auth.uid() and active and role = 'fm_admin');
$$ language sql stable security definer set search_path = public;
grant execute on function is_fm_admin() to authenticated;

-- المقاولين: المدير و FM Admin يضيفوا ويعدلوا
drop policy if exists contractors_admin on contractors;
create policy contractors_admin on contractors for all to authenticated
  using (is_admin() or is_fm_admin()) with check (is_admin() or is_fm_admin());

-- أمر الشغل: «الموعد المطلوب» بيحدده المرسل (Dispatcher/Admin/الفريق)، وتاريخ الانتهاء المتوقع لسه بيحدده المقاول
alter table work_orders add column if not exists required_by date;

create or replace function wo_set_required(p_id uuid, p_date date) returns void as $$
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  update work_orders set required_by = p_date where id = p_id and status <> 'closed';
end;
$$ language plpgsql security definer set search_path = public;
revoke execute on function wo_set_required(uuid, date) from anon, public;
grant execute on function wo_set_required(uuid, date) to authenticated;
