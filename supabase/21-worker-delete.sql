-- ========================================================================
-- تحديث (21): Provider Admin يقدر يحذف فنيين المقاول بتاعه
-- (ماعدا الفني المتخصص على طلب شغال)
-- Supabase > SQL Editor > New query > الصق الملف كله > Run — آمن للإعادة.
-- ========================================================================
drop policy if exists workers_delete_provider on workers;
create policy workers_delete_provider on workers for delete using (
  current_role_name()::text = 'provider_admin'
  and contractor_id = my_provider_contractor()
  and not worker_has_open_order(id)
);
