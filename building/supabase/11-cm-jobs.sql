-- Building: الصيانة التصحيحية كشغلانات (CM Jobs) — أولوية + SLA تلقائي + مسؤول + قفل بدليل
-- شغّل 10-roles-engineer-tech.sql الأول (لوحده)، وبعده الملف ده كله مرة واحدة. آمن لو اتشغل أكتر من مرة.

-- السماح بأدوار مهندس / فني في الحسابات
create or replace function admin_create_user(
  p_email text, p_password text, p_full_name text,
  p_phone text default null, p_role text default 'viewer'
) returns uuid as $$
declare v_uid uuid;
begin
  if not is_admin() then raise exception 'تحتاج صلاحية مدير'; end if;
  if p_role not in ('admin', 'engineer', 'technician', 'viewer', 'contractor') then raise exception 'دور غير صالح'; end if;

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
  if p_role not in ('admin', 'engineer', 'technician', 'viewer', 'contractor') then raise exception 'دور غير صالح'; end if;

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

-- أعمدة الشغلانة الجديدة
alter table cm_requests add column if not exists priority text check (priority in ('emergency', 'p1', 'p2', 'long'));
alter table cm_requests add column if not exists sla_hours int;
alter table cm_requests add column if not exists due_at timestamptz;
alter table cm_requests add column if not exists responsible uuid references profiles(id) on delete set null;
alter table cm_requests add column if not exists photo_url text;
alter table cm_requests add column if not exists closed_at timestamptz;
alter table cm_requests add column if not exists closed_by uuid references profiles(id) on delete set null;
alter table cm_requests add column if not exists had_problem boolean;
alter table cm_requests add column if not exists solved_by text check (solved_by in ('material', 'manpower'));
alter table cm_requests add column if not exists material_cost_before numeric;
alter table cm_requests add column if not exists material_cost_after numeric;
alter table cm_requests add column if not exists close_photo_url text;
alter table cm_requests add column if not exists close_note text;
create index if not exists idx_cm_requests_due on cm_requests(status, due_at);

-- الـ SLA بيتحسب تلقائي من الأولوية: طوارئ 2 ساعة / أولوية 1 = 12 / أولوية 2 = 24 / طويل المدى = 30 يوم
create or replace function cm_set_sla() returns trigger as $$
begin
  if new.priority is not null then
    new.sla_hours := case new.priority when 'emergency' then 2 when 'p1' then 12 when 'p2' then 24 else 720 end;
    new.due_at := coalesce(new.created_at, now()) + make_interval(hours => new.sla_hours);
  end if;
  return new;
end;
$$ language plpgsql;
drop trigger if exists trg_cm_set_sla on cm_requests;
create trigger trg_cm_set_sla before insert on cm_requests for each row execute function cm_set_sla();

-- قفل الشغلانة بدليل: صورة + كان فيه مشكلة؟ + اتحلت (لازم نعم) + اتحلت بإيه + تكلفة الخامات قبل الضريبة (الضريبة 14%)
create or replace function cm_close(
  p_id uuid, p_photo text, p_had_problem boolean, p_solved boolean,
  p_solved_by text, p_material_cost numeric default null, p_note text default null
) returns void as $$
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  if nullif(coalesce(p_photo, ''), '') is null then raise exception 'ارفع صورة'; end if;
  if p_solved is distinct from true then raise exception 'مينفعش تقفل الشغلانة إلا لو اتحلت'; end if;
  if p_solved_by not in ('material', 'manpower') then raise exception 'اختار اتحلت بإيه'; end if;
  if coalesce(p_material_cost, 0) < 0 then raise exception 'التكلفة غير صالحة'; end if;
  update cm_requests set status = 'closed', closed_at = now(), closed_by = auth.uid(),
    had_problem = p_had_problem, solved_by = p_solved_by, close_photo_url = p_photo,
    material_cost_before = p_material_cost,
    material_cost_after = case when p_material_cost is null then null else round(p_material_cost * 1.14, 2) end,
    close_note = nullif(btrim(coalesce(p_note, '')), '')
  where id = p_id and status <> 'closed';
end;
$$ language plpgsql security definer set search_path = public;

create or replace function cm_reopen(p_id uuid) returns void as $$
begin
  if not ppm_can_work() then raise exception 'غير مصرح'; end if;
  update cm_requests set status = 'in_progress', closed_at = null, closed_by = null where id = p_id;
end;
$$ language plpgsql security definer set search_path = public;

-- قايمة المسؤولين المتاحين (أدمن / مهندس / فني نشطين) — لأن الجدول profiles مقفول على الأدمن بس
create or replace function staff_list() returns table (id uuid, full_name text, role text) as $$
begin
  if not ppm_is_active() then raise exception 'غير مصرح'; end if;
  return query select p.id, p.full_name, p.role::text from profiles p
    where p.active and p.role in ('admin', 'engineer', 'technician') order by p.full_name;
end;
$$ language plpgsql stable security definer set search_path = public;

-- أرقام الصيانة التصحيحية للوحة التحكم
create or replace function cm_stats() returns jsonb as $$
  select jsonb_build_object(
    'total', count(*),
    'closed', count(*) filter (where status = 'closed'),
    'open', count(*) filter (where status <> 'closed'),
    'overdue', count(*) filter (where status <> 'closed' and due_at is not null and due_at < now()),
    'sla_met', count(*) filter (where status = 'closed' and due_at is not null and closed_at <= due_at),
    'sla_total', count(*) filter (where status = 'closed' and due_at is not null)
  ) from cm_requests;
$$ language sql stable security invoker set search_path = public;

revoke execute on function cm_close(uuid, text, boolean, boolean, text, numeric, text), cm_reopen(uuid), staff_list(), cm_stats() from anon, public;
grant execute on function cm_close(uuid, text, boolean, boolean, text, numeric, text), cm_reopen(uuid), staff_list(), cm_stats() to authenticated;
