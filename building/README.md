# Building & Public Maintenance (قسم داخل نفس الريبو)

صفحة مستقلة على `/building/` بمشروع Supabase خاص بيها (مفيش أي ربط بقاعدة بيانات Paid Service).
دلوقتي هيكل فاضي: تسجيل دخول + التصميم + شاشة رئيسية.

## الإعداد (مرة واحدة)
1. **Supabase**: مشروع جديد باسم `Building and Public Maintenance`، وفي SQL Editor شغّل `building/supabase/setup.sql`.
2. **أول مستخدم**: Authentication → Users → Add user بإيميل `اسمك@orasys.com` (Auto Confirm). أول مستخدم بيبقى admin تلقائي.
3. **GitHub Secrets** (Settings → Secrets and variables → Actions):
   - `VITE_BPM_SUPABASE_URL` = Project URL بتاع المشروع الجديد
   - `VITE_BPM_SUPABASE_ANON_KEY` = anon / publishable key بتاعه
   (الخدمات المدفوعة بتستخدم `VITE_SUPABASE_URL` و`VITE_SUPABASE_ANON_KEY` زي ما هي.)
4. أي merge على `main` بينشر الموقع كله.
