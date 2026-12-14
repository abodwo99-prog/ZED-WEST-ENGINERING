-- ========================================================================
-- تحديث (18): الأدوار الجديدة وحالة "ملغي"
-- شغّل الملف ده لوحده الأول، وبعدين شغّل 19-workflow.sql في New query تانية.
-- (Postgres مابيسمحش باستخدام قيمة جديدة في نفس التشغيلة اللي اتضافت فيها)
-- آمن للإعادة.
-- ========================================================================
alter type user_role add value if not exists 'fm_dispatcher';
alter type user_role add value if not exists 'fm_admin';
alter type user_role add value if not exists 'provider_dispatcher';
alter type user_role add value if not exists 'provider_admin';
alter type user_role add value if not exists 'provider_site_manager';
alter type user_role add value if not exists 'opm_site_eng';
alter type order_status add value if not exists 'cancelled';
