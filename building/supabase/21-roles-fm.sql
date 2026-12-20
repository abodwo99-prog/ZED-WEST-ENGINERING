-- Building: دوري FM Dispatcher و FM Admin (خطوة 1 من 2). شغّل الملف ده لوحده الأول، وبعده 22-fm-permissions.sql
alter type user_role add value if not exists 'fm_dispatcher';
alter type user_role add value if not exists 'fm_admin';
