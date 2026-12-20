-- Building: أدوار «مهندس» و«فني» (خطوة 1 من 2). شغّل الملف ده لوحده الأول، وبعده 11-cm-jobs.sql
alter type user_role add value if not exists 'engineer';
alter type user_role add value if not exists 'technician';
