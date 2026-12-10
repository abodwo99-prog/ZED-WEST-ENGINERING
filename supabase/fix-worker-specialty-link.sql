-- ==================================================================
-- ربط تخصص العامل بالمقاول تلقائياً
-- أي عامل يتضاف أو يتعدل تخصصه، تخصصه بيتسجل على المقاول بتاعه
-- (في contractor_specialties) علشان المقاول يظهر في الطلبات بالتخصص ده.
-- آمن إنك تشغله أكتر من مرة.
-- ==================================================================
create or replace function trg_workers_link_contractor_specialty() returns trigger as $$
begin
  if new.contractor_id is not null and new.specialty_id is not null then
    insert into contractor_specialties (contractor_id, specialty_id)
    values (new.contractor_id, new.specialty_id)
    on conflict do nothing;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists workers_link_contractor_specialty on workers;
create trigger workers_link_contractor_specialty
after insert or update of contractor_id, specialty_id on workers
for each row execute function trg_workers_link_contractor_specialty();

-- ربط العمال الموجودين حالياً
insert into contractor_specialties (contractor_id, specialty_id)
select distinct contractor_id, specialty_id from workers
where contractor_id is not null and specialty_id is not null
on conflict do nothing;
