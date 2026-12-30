-- قسم الإدارة والتكاليف (داشبورد مدير القسم). ملف إضافي على مشروع Supabase الخاص بالمباني.
-- شغّله كله مرة واحدة في SQL Editor. آمن لو اتشغل تاني. محدش يشوف أي حاجة غير المدير (admin) لحد ما تديه صلاحية.

create sequence if not exists mgmt_rev;
create table if not exists mgmt_docs (
  col text not null, id text not null, data jsonb not null,
  ver int not null default 1, del boolean not null default false,
  rev bigint not null default nextval('mgmt_rev'),
  upd timestamptz not null default now(), by_email text,
  primary key (col, id));
create index if not exists mgmt_docs_rev on mgmt_docs(rev);

create table if not exists mgmt_access (
  user_id uuid not null references profiles(id) on delete cascade,
  section text not null check (section in ('tasks','contracts','prpo','invoices','ded','leak','hvac','util','opm','paid','building')),
  level text not null check (level in ('view','edit')),
  primary key (user_id, section));

create or replace function mgmt_active() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and active) $$;

-- كل شاشة محتاجة تقرا سجلات من شاشات تانية علشان أرقامها تطلع صح
create or replace function mgmt_can_read(p_col text) returns boolean language sql stable security definer set search_path = public as $$
  select mgmt_active() and (is_admin() or exists (
    select 1 from mgmt_access a where a.user_id = auth.uid() and p_col = any (case a.section
      when 'tasks'     then array['tasks','settings']
      when 'contracts' then array['contracts','invoices','prpo','settings']
      when 'prpo'      then array['prpo','contracts','settings','units','meters']
      when 'invoices'  then array['invoices','prpo','deductions','leak','contracts','settings']
      when 'ded'       then array['deductions','settings','units','meters']
      when 'leak'      then array['leak','leakcs','deductions','prpo','meters','units','settings']
      when 'hvac'      then array['hvac','meters','units','settings']
      when 'util'      then array['util','meters','units','settings']
      when 'opm'       then array['opm','contracts','settings']
      else array[]::text[] end)))
$$;

create or replace function mgmt_can_write(p_col text) returns boolean language sql stable security definer set search_path = public as $$
  select mgmt_active() and (is_admin() or exists (
    select 1 from mgmt_access a where a.user_id = auth.uid() and a.level = 'edit' and p_col = any (case a.section
      when 'tasks'     then array['tasks','settings']
      when 'contracts' then array['contracts','invoices','settings']
      when 'prpo'      then array['prpo','settings']
      when 'invoices'  then array['invoices','settings']
      when 'ded'       then array['deductions','settings']
      when 'leak'      then array['leak','leakcs','deductions','settings']
      when 'hvac'      then array['hvac']
      when 'util'      then array['util','meters','units']
      when 'opm'       then array['opm']
      else array[]::text[] end)))
$$;

alter table mgmt_docs enable row level security;
drop policy if exists mgmt_docs_read on mgmt_docs;
create policy mgmt_docs_read on mgmt_docs for select to authenticated using (mgmt_can_read(col));

alter table mgmt_access enable row level security;
drop policy if exists mgmt_access_read on mgmt_access;
create policy mgmt_access_read on mgmt_access for select to authenticated using (user_id = auth.uid() or is_admin());
drop policy if exists mgmt_access_admin on mgmt_access;
create policy mgmt_access_admin on mgmt_access for all to authenticated using (is_admin()) with check (is_admin());

-- الحفظ والمسح من هنا بس (مسح ناعم). p_ver = رقم النسخة اللي المستخدم شايفها، عشان محدش يكتب فوق شغل غيره
create or replace function mgmt_save(p_col text, p_id text, p_data jsonb, p_ver int, p_del boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r mgmt_docs; v_email text := (select email from profiles where id = auth.uid());
begin
  if not coalesce(mgmt_can_write(p_col), false) then raise exception 'mgmt_forbidden'; end if;
  if p_ver = 0 then
    insert into mgmt_docs(col,id,data,del,by_email) values (p_col,p_id,p_data,p_del,v_email)
      on conflict (col,id) do nothing returning * into r;
  else
    update mgmt_docs set data = case when p_del then data else p_data end, del = p_del, ver = ver + 1,
      rev = nextval('mgmt_rev'), upd = now(), by_email = v_email
      where col = p_col and id = p_id and ver = p_ver returning * into r;
  end if;
  if r.id is null then
    select * into r from mgmt_docs where col = p_col and id = p_id;
    return jsonb_build_object('conflict', true, 'data', r.data, 'ver', coalesce(r.ver,0), 'del', coalesce(r.del,true));
  end if;
  return jsonb_build_object('ver', r.ver);
end $$;

-- استيراد نسخة البيانات (للمدير فقط): يضيف ويحدّث في خطوة واحدة، ومابيمسحش حاجة
create or replace function mgmt_import(p_records jsonb) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not coalesce(is_admin(), false) then raise exception 'mgmt_forbidden'; end if;
  insert into mgmt_docs(col,id,data,del,by_email)
    select x->>'col', x->>'id', x->'data', coalesce((x->>'del') in ('1','true'), false), (select email from profiles where id = auth.uid())
    from jsonb_array_elements(p_records) x
  on conflict (col,id) do update set data = excluded.data, del = excluded.del, ver = mgmt_docs.ver + 1,
    rev = nextval('mgmt_rev'), upd = now(), by_email = excluded.by_email
    where mgmt_docs.data <> excluded.data or mgmt_docs.del <> excluded.del;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on mgmt_docs, mgmt_access from anon, authenticated;
grant select on mgmt_docs to authenticated;
grant select, insert, update, delete on mgmt_access to authenticated;
revoke all on function mgmt_save(text,text,jsonb,int,boolean), mgmt_import(jsonb) from public, anon;
grant execute on function mgmt_save(text,text,jsonb,int,boolean), mgmt_import(jsonb) to authenticated;
grant execute on function mgmt_active(), mgmt_can_read(text), mgmt_can_write(text) to authenticated;
