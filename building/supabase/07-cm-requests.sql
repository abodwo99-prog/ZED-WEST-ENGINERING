-- Building: الصيانة التصحيحية (CM) — جدول طلبات الصيانة التصحيحية
-- شغّل الملف كله مرة واحدة. آمن لو اتشغل أكتر من مرة.

create table if not exists cm_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null,
  requester text not null,            -- صاحب الطلب
  phase text not null,                -- المرحلة (1..4)
  building text not null,             -- رقم العمارة / المبنى
  location text not null,             -- المكان تحديدا
  problem text not null,              -- المشكلة تحديدا
  maintenance text not null,          -- الصيانة المطلوبة
  est_cost numeric,                   -- التكلفة المبدئية
  expected_end date,                  -- وقت الانتهاء المتوقع
  status text not null default 'open' check (status in ('open', 'in_progress', 'closed'))
);
create index if not exists idx_cm_requests_created on cm_requests(created_at desc);

alter table cm_requests enable row level security;
drop policy if exists cm_requests_read on cm_requests;
create policy cm_requests_read on cm_requests for select to authenticated using (ppm_is_active());
drop policy if exists cm_requests_insert on cm_requests;
create policy cm_requests_insert on cm_requests for insert to authenticated
  with check (ppm_can_work() and created_by = auth.uid());
drop policy if exists cm_requests_delete on cm_requests;
create policy cm_requests_delete on cm_requests for delete to authenticated
  using (is_admin() or (created_by = auth.uid() and ppm_can_work()));

grant select, insert, delete on cm_requests to authenticated;
