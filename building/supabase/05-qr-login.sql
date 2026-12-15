-- Building: الدخول بكود QR (زي Paid Service) — من غير Edge Functions
-- شغّل الملف كله مرة واحدة (بعد setup.sql و 02-accounts.sql). آمن لو اتشغل أكتر من مرة.
-- كل مستخدم ليه كود سري (64 حرف) بيعمله المدير من شاشة "الحسابات".
-- لما حد يمسح الكود، الدالة qr_login بتطلّع كود دخول لمرة واحدة، والتطبيق بيستخدمه مع Supabase Auth (verifyOtp).

create table if not exists user_qr_tokens (
  user_id uuid primary key references profiles(id) on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table user_qr_tokens enable row level security;
drop policy if exists user_qr_tokens_admin_select on user_qr_tokens;
create policy user_qr_tokens_admin_select on user_qr_tokens for select to authenticated using (is_admin());
grant select on user_qr_tokens to authenticated;

create or replace function admin_qr_generate(p_user_id uuid) returns text as $$
declare v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if not is_admin() then raise exception 'تحتاج صلاحية مدير'; end if;
  if not exists (select 1 from profiles where id = p_user_id) then raise exception 'الحساب غير موجود'; end if;
  insert into user_qr_tokens (user_id, token, created_at, last_used_at)
  values (p_user_id, v_token, now(), null)
  on conflict (user_id) do update set token = excluded.token, created_at = now(), last_used_at = null;
  return v_token;
end;
$$ language plpgsql security definer set search_path = public, extensions;

create or replace function admin_qr_revoke(p_user_id uuid) returns void as $$
begin
  if not is_admin() then raise exception 'تحتاج صلاحية مدير'; end if;
  delete from user_qr_tokens where user_id = p_user_id;
end;
$$ language plpgsql security definer set search_path = public;

-- الدخول بالكود (متاحة للزائر قبل تسجيل الدخول): بترجع البريد + كود لمرة واحدة
create or replace function qr_login(p_token text) returns table (email text, otp text) as $$
declare
  v_token text := lower(btrim(coalesce(p_token, '')));
  v_uid uuid;
  v_email text;
  v_active boolean;
  v_otp text := encode(extensions.gen_random_bytes(16), 'hex');
  v_hash text;
begin
  if v_token !~ '^[a-f0-9]{64}$' then raise exception 'كود غير صالح'; end if;
  select t.user_id into v_uid from user_qr_tokens t where t.token = v_token;
  if v_uid is null then raise exception 'الكود غير صالح أو تم إلغاؤه'; end if;
  select p.active into v_active from profiles p where p.id = v_uid;
  if v_active is distinct from true then raise exception 'الحساب موقوف، تواصل مع الإدارة'; end if;
  select lower(u.email) into v_email from auth.users u where u.id = v_uid;
  if v_email is null then raise exception 'تعذّر إيجاد الحساب'; end if;

  -- نفس طريقة Supabase Auth في تخزين الأكواد: sha224(email + otp)
  v_hash := encode(extensions.digest(v_email || v_otp, 'sha224'), 'hex');
  update auth.users set recovery_token = v_hash, recovery_sent_at = now() where id = v_uid;

  -- النسخ الأحدث من Supabase Auth بتقرا الأكواد من جدول one_time_tokens كمان
  begin
    if to_regclass('auth.one_time_tokens') is not null then
      delete from auth.one_time_tokens where user_id = v_uid and token_type = 'recovery_token';
      if exists (select 1 from information_schema.columns
                 where table_schema = 'auth' and table_name = 'one_time_tokens' and column_name = 'expires_at') then
        execute 'insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to, created_at, updated_at, expires_at)
                 values (gen_random_uuid(), $1, ''recovery_token'', $2, $3, now(), now(), now() + interval ''10 minutes'')'
          using v_uid, v_hash, v_email;
      else
        execute 'insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to, created_at, updated_at)
                 values (gen_random_uuid(), $1, ''recovery_token'', $2, $3, now(), now())'
          using v_uid, v_hash, v_email;
      end if;
    end if;
  exception when others then
    null; -- لو الجدول مش متاح، الطريقة الأساسية (عمود recovery_token) كفاية
  end;

  update user_qr_tokens set last_used_at = now() where user_id = v_uid;
  email := v_email;
  otp := v_otp;
  return next;
end;
$$ language plpgsql security definer set search_path = public, extensions;

revoke all on function admin_qr_generate(uuid) from public, anon;
revoke all on function admin_qr_revoke(uuid) from public, anon;
grant execute on function admin_qr_generate(uuid) to authenticated;
grant execute on function admin_qr_revoke(uuid) to authenticated;
grant execute on function qr_login(text) to anon, authenticated;
