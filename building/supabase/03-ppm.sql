-- Building: الصيانة الدورية (PPM) — جداول + دوال توليد المهام اليومية
-- شغّل الملف كله مرة واحدة (بعد setup.sql و 02-accounts.sql). آمن لو اتشغل أكتر من مرة.
-- بعده شغّل 04-ppm-data.sql (بيانات الـ 22 مبنى + توليد مهام 2027).

create table if not exists ppm_buildings (
  code text primary key,
  name text not null,
  sort int not null default 0
);

-- بنود الصيانة لكل مبنى. weeks = أرقام الأسابيع المستحقة في السنة (0..47): شهر×4 + (W1=0 .. W4=3)
create table if not exists ppm_items (
  id uuid primary key default gen_random_uuid(),
  building text not null references ppm_buildings(code) on delete cascade,
  item_no int,
  system_type text,
  area text,
  equipment text not null,
  qty int,
  activity text,
  frequency text,
  duration text,
  weeks int[] not null default '{}'
);
create index if not exists idx_ppm_items_building on ppm_items(building);

-- المهام اليومية (بتتولّد من البنود لكل سنة)
create table if not exists ppm_tasks (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references ppm_items(id) on delete cascade,
  building text not null references ppm_buildings(code) on delete cascade,
  year int not null,
  week_idx int not null,
  due_date date not null,
  status text not null default 'pending' check (status in ('pending', 'done', 'not_done')),
  note text,
  photo_url text,
  done_by uuid references profiles(id) on delete set null,
  done_at timestamptz,
  unique (item_id, year, week_idx)
);
create index if not exists idx_ppm_tasks_due on ppm_tasks(due_date);
create index if not exists idx_ppm_tasks_building_due on ppm_tasks(building, due_date);

-- مين يقدر يشتغل على المهام: أي مستخدم نشط غير المشاهد (أدوار التنفيذ هتتضاف بعدين وهتشتغل تلقائي)
create or replace function ppm_can_work() returns boolean as $$
  select exists (select 1 from profiles where id = auth.uid() and active and role <> 'viewer');
$$ language sql stable security definer set search_path = public;

create or replace function ppm_is_active() returns boolean as $$
  select exists (select 1 from profiles where id = auth.uid() and active);
$$ language sql stable security definer set search_path = public;

alter table ppm_buildings enable row level security;
alter table ppm_items enable row level security;
alter table ppm_tasks enable row level security;
drop policy if exists ppm_buildings_read on ppm_buildings;
create policy ppm_buildings_read on ppm_buildings for select to authenticated using (ppm_is_active());
drop policy if exists ppm_items_read on ppm_items;
create policy ppm_items_read on ppm_items for select to authenticated using (ppm_is_active());
drop policy if exists ppm_tasks_read on ppm_tasks;
create policy ppm_tasks_read on ppm_tasks for select to authenticated using (ppm_is_active());

grant select on ppm_buildings, ppm_items, ppm_tasks to authenticated;
grant execute on function ppm_can_work() to authenticated;
grant execute on function ppm_is_active() to authenticated;

-- (للاستيراد) مسح بنود مبنى وإعادة إدخالها. صف البند: [رقم, نوع النظام, المنطقة, المعدة, الكمية, النشاط, التكرار, المدة, "أسابيع مفصولة بفاصلة"]
create or replace function ppm_import_building(p_code text, p_rows jsonb) returns int as $$
declare n int;
begin
  insert into ppm_buildings (code, name, sort) values (p_code, 'Building ' || p_code, (select count(*) from ppm_buildings))
  on conflict (code) do nothing;
  delete from ppm_items where building = p_code;
  insert into ppm_items (building, item_no, system_type, area, equipment, qty, activity, frequency, duration, weeks)
  select p_code,
         nullif(r ->> 0, '')::int, nullif(r ->> 1, ''), nullif(r ->> 2, ''), r ->> 3,
         nullif(r ->> 4, '')::int, nullif(r ->> 5, ''), nullif(r ->> 6, ''), nullif(r ->> 7, ''),
         string_to_array(r ->> 8, ',')::int[]
  from jsonb_array_elements(p_rows) r;
  get diagnostics n = row_count;
  return n;
end;
$$ language plpgsql set search_path = public;

-- توليد مهام سنة كاملة. كل أسبوع مستحق بيتقسم على أيام الشغل (round-robin) جوه كل مبنى.
-- W1 = أيام 1–7، W2 = 8–14، W3 = 15–21، W4 = من 22 لآخر الشهر. أيام الشغل الافتراضية: الأحد–الخميس (0=الأحد).
-- آمنة تتكرر: المهام الموجودة ما بتتغيرش.
create or replace function ppm_generate_year(p_year int, p_workdays int[] default '{0,1,2,3,4}') returns int as $$
declare n int;
begin
  if auth.uid() is not null and not is_admin() then
    raise exception 'تحتاج صلاحية مدير';
  end if;
  with due as (
    select i.id as item_id, i.building, w as widx,
           row_number() over (partition by i.building, w order by i.system_type, i.area nulls first, i.item_no) - 1 as rn
    from ppm_items i, unnest(i.weeks) w
  ), rng as (
    select d.*,
           make_date(p_year, d.widx / 4 + 1, 1) + (d.widx % 4) * 7 as s_date,
           case when d.widx % 4 = 3
                then (make_date(p_year, d.widx / 4 + 1, 1) + interval '1 month' - interval '1 day')::date
                else make_date(p_year, d.widx / 4 + 1, 1) + (d.widx % 4) * 7 + 6 end as e_date
    from due d
  ), days as (
    select r.*, array(
             select g::date from generate_series(r.s_date, r.e_date, interval '1 day') g
             where extract(dow from g)::int = any (p_workdays) order by 1) as wd
    from rng r
  )
  insert into ppm_tasks (item_id, building, year, week_idx, due_date)
  select item_id, building, p_year, widx,
         case when cardinality(wd) = 0 then s_date else wd[1 + (rn % cardinality(wd))::int] end
  from days
  on conflict (item_id, year, week_idx) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function ppm_generate_year(int, int[]) to authenticated;

-- تسجيل نتيجة مهمة (تم / لم يتم / إعادة فتح) + ملاحظة + صورة
create or replace function ppm_set_task(p_id uuid, p_status text, p_note text default null, p_photo text default null) returns void as $$
begin
  if not ppm_can_work() then raise exception 'مش مسموحلك تسجل نتيجة المهام'; end if;
  if p_status not in ('pending', 'done', 'not_done') then raise exception 'حالة غير صالحة'; end if;
  update ppm_tasks
  set status = p_status,
      note = nullif(btrim(coalesce(p_note, '')), ''),
      photo_url = coalesce(p_photo, photo_url),
      done_by = case when p_status = 'pending' then null else auth.uid() end,
      done_at = case when p_status = 'pending' then null else now() end
  where id = p_id;
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function ppm_set_task(uuid, text, text, text) to authenticated;

-- نقل مهمة ليوم تاني
create or replace function ppm_move_task(p_id uuid, p_date date) returns void as $$
begin
  if not ppm_can_work() then raise exception 'مش مسموحلك تنقل المهام'; end if;
  update ppm_tasks set due_date = p_date where id = p_id;
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function ppm_move_task(uuid, date) to authenticated;

-- تخزين صور المهام
insert into storage.buckets (id, name, public, file_size_limit) values ('ppm-photos', 'ppm-photos', true, 10485760)
on conflict (id) do nothing;
drop policy if exists "ppm photos public read" on storage.objects;
create policy "ppm photos public read" on storage.objects for select using (bucket_id = 'ppm-photos');
drop policy if exists "ppm photos upload" on storage.objects;
create policy "ppm photos upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'ppm-photos' and ppm_can_work());
