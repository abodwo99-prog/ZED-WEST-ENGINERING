-- 25) صور وفيديوهات الطلبات: ما بتتمسحش تلقائي أبداً.
-- كل ما يعدّي 6 شهور على ملفات طلبات مقفولة/ملغية، بيتفتح طلب مسح وبيجي تنبيه للمدير المعتمد (Ereny)،
-- وهي بس اللي تقرر: تمسح / تأجّل. إثباتات الدفع (POP) ما بتتمسحش.
-- شغّل الملف ده بعد 23-approver.sql. آمن لو اتشغل أكتر من مرة.

alter table order_images add column if not exists deleted_at timestamptz;

create table if not exists media_cleanup_requests (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'pending' check (status in ('pending', 'approved', 'postponed', 'done')),
  cutoff timestamptz not null,
  file_count int not null default 0,
  total_bytes bigint not null default 0,
  created_at timestamptz not null default now(),
  decided_by uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  postponed_until timestamptz,
  deleted_count int
);
create unique index if not exists media_cleanup_one_pending on media_cleanup_requests ((true)) where status = 'pending';
alter table media_cleanup_requests enable row level security;
grant select on media_cleanup_requests to authenticated;
drop policy if exists media_cleanup_select on media_cleanup_requests;
create policy media_cleanup_select on media_cleanup_requests for select to authenticated using (is_approver());

-- الملفات اللي عدّى عليها 6 شهور (داخلية — مش متاحة للمستخدمين مباشرة)
create or replace function media_expired_images(p_cutoff timestamptz) returns table(id uuid, url text) as $$
  select i.id, i.url
  from order_images i join orders o on o.id = i.order_id
  where i.deleted_at is null and coalesce(i.kind, '') <> 'pop'
    and i.uploaded_at < p_cutoff and o.stage in ('closed', 'cancelled');
$$ language sql stable security definer set search_path = public;
revoke all on function media_expired_images(timestamptz) from public, anon, authenticated;

-- بيتنادى لما أي مستخدم يفتح النظام. بيفتح طلب مسح لو فيه ملفات قديمة ومفيش طلب شغال
create or replace function media_cleanup_check() returns void as $$
declare v_cut timestamptz := now() - interval '6 months'; v_n int; v_b bigint; v_id uuid;
begin
  if auth.uid() is null then return; end if;
  if exists (select 1 from media_cleanup_requests
             where status = 'pending'
                or (status = 'approved' and decided_at > now() - interval '1 day')
                or (status = 'postponed' and postponed_until > now())) then
    return;
  end if;
  select count(*), coalesce(sum(coalesce((so.metadata ->> 'size')::bigint, 0)), 0) into v_n, v_b
  from media_expired_images(v_cut) e
  left join storage.objects so on so.bucket_id = 'order-images' and so.name = substring(e.url from 'order-images/(.*)$');
  if v_n = 0 then return; end if;
  begin
    insert into media_cleanup_requests (cutoff, file_count, total_bytes) values (v_cut, v_n, v_b) returning id into v_id;
  exception when unique_violation then return;
  end;
  insert into notifications (user_id, order_id, type, message)
  select id, null, 'media_cleanup',
    '🗑️ تنبيه: ' || v_n || ' صورة/فيديو عدّى عليها 6 شهور — القرار ليك: مسح أو تأجيل (من لوحة التحكم)'
  from profiles where active and is_approver_profile(id);
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function media_cleanup_check() to authenticated;

-- قرار المدير: approve = امسح / postpone = أجّل عدد أيام
create or replace function media_cleanup_decide(p_request uuid, p_decision text, p_days int default 30) returns void as $$
declare r media_cleanup_requests;
begin
  if not is_approver() then raise exception 'القرار ده للمدير المعتمد بس'; end if;
  select * into r from media_cleanup_requests where id = p_request for update;
  if r.id is null or r.status <> 'pending' then raise exception 'الطلب ده اتقرر قبل كده'; end if;
  if p_decision = 'approve' then
    update media_cleanup_requests set status = 'approved', decided_by = auth.uid(), decided_at = now() where id = r.id;
  elsif p_decision = 'postpone' then
    update media_cleanup_requests set status = 'postponed', decided_by = auth.uid(), decided_at = now(),
      postponed_until = now() + make_interval(days => greatest(1, least(coalesce(p_days, 30), 365))) where id = r.id;
  else
    raise exception 'قرار غير معروف';
  end if;
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function media_cleanup_decide(uuid, text, int) to authenticated;

-- قائمة الملفات اللي المفروض تتمسح بعد الموافقة (المتصفح هو اللي بيمسحها من التخزين)
create or replace function media_cleanup_files(p_request uuid) returns table(id uuid, url text) as $$
declare r media_cleanup_requests;
begin
  if not is_approver() then raise exception 'مش مسموح'; end if;
  select * into r from media_cleanup_requests where media_cleanup_requests.id = p_request;
  if r.id is null or r.status <> 'approved' then raise exception 'الطلب ده مش معتمد'; end if;
  return query select e.id, e.url from media_expired_images(r.cutoff) e;
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function media_cleanup_files(uuid) to authenticated;

-- بعد ما المتصفح يمسح الملفات من التخزين: نعلّم الصفوف ونقفل الطلب. بيرجّع عدد اللي لسه ماتمسحش
create or replace function media_cleanup_finish(p_request uuid, p_ids uuid[]) returns int as $$
declare r media_cleanup_requests; v_done int; v_left int;
begin
  if not is_approver() then raise exception 'مش مسموح'; end if;
  select * into r from media_cleanup_requests where id = p_request for update;
  if r.id is null or r.status <> 'approved' then raise exception 'الطلب ده مش معتمد'; end if;
  update order_images set deleted_at = now()
  where id = any(coalesce(p_ids, '{}')) and id in (select e.id from media_expired_images(r.cutoff) e);
  get diagnostics v_done = row_count;
  select count(*) into v_left from media_expired_images(r.cutoff);
  update media_cleanup_requests set deleted_count = coalesce(deleted_count, 0) + v_done,
    status = case when v_left = 0 then 'done' else 'approved' end where id = r.id;
  return v_left;
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function media_cleanup_finish(uuid, uuid[]) to authenticated;

-- صلاحية مسح الملفات من التخزين للمدير المعتمد بس
drop policy if exists "order images approver delete" on storage.objects;
create policy "order images approver delete" on storage.objects for delete to authenticated
  using (bucket_id = 'order-images' and is_approver());
