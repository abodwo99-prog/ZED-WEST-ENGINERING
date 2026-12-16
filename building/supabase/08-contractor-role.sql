-- Building: دور «مقاول» (خطوة 1 من 2). شغّل الملف ده لوحده الأول، وبعده 09-contractors.sql
alter type user_role add value if not exists 'contractor';
