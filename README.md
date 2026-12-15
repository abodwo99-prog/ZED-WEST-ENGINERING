## هيكل الريبو (قسمين، Supabase لكل قسم)
- `index.html` — شاشة اختيار القسم (`/`)
- `paid/` — الخدمات المدفوعة (`/paid/`) — Supabase الأصلي، المتغيرات `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`
- `building/` — المباني والصيانة العامة (`/building/`) — Supabase مستقل، المتغيرات `VITE_BPM_SUPABASE_URL` / `VITE_BPM_SUPABASE_ANON_KEY` (التفاصيل في `building/README.md`)
- روابط الـ QR والصفحات القديمة (`?qr=` أو `#/...` على الجذر) بتتحوّل تلقائي لـ `/paid/`.

# نظام إدارة ومتابعة طلبات الإصلاح والصيانة

تطبيق ويب (React + Vite + Supabase) لإدارة طلبات إصلاح الوحدات: الطلبات، المقاولين، العمال، التخصصات، الحضور، الطاقة الاستيعابية، التقارير (Excel / PDF)، الإشعارات اللحظية، تقييم العميل عبر واتساب، سجل الطلبات، وإدارة الحسابات.

الأدوار: **مدير (admin)** · **مقاول (contractor)** · **مشاهد (viewer)**

## التشغيل — 3 خطوات بس

### 1) قاعدة البيانات (مرة واحدة)
1. Supabase > **SQL Editor** > New query
2. الصق محتوى `supabase/setup.sql` كله واضغط **Run**.
   ده بيعمل كل حاجة: الجداول، RLS، الـ Triggers، الإشعارات، التقييم، الـ Storage bucket، الـ Realtime، والـ GRANTs.
   آمن للإعادة (ممكن تشغّله تاني من غير ما يمسح بيانات).
3. من **Authentication > Providers > Email**: اقفل "Allow new users to sign up" (الحسابات بتتعمل من جوه النظام بس).

### 2) أول مدير
- لو المستخدم `esamy@orasys.com` موجود في Authentication، الملف بيخليه مدير تلقائياً.
- لو عايز مدير تاني: غيّر `v_username` في آخر جزء من `setup.sql`، أو أنشئه من SQL Editor:
  ```sql
  select _create_auth_user('admin', 'كلمة-مرور-قوية', 'المدير');
  ```
  وبعدين شغّل آخر بلوك في `setup.sql` بنفس اسم المستخدم.

### 3) التطبيق
```bash
npm install
cp .env.example .env      # وحط فيه Project URL و anon key من Project Settings > API
npm run dev
```
### النشر على GitHub Pages (تلقائي)
1. Settings > Pages > Source: اختار **GitHub Actions**.
2. Settings > Secrets and variables > Actions > New repository secret: ضيف
   `VITE_SUPABASE_URL` و `VITE_SUPABASE_ANON_KEY`.
3. أي push على `main` بيبني الموقع وينشره لوحده (ملف `.github/workflows/deploy.yml`).

## تسجيل الدخول
كل المستخدمين بيدخلوا **باسم مستخدم بس** (مثلاً `esamy`)، والنظام بيحوّله لـ `esamy@orasys.com`.
الحسابات الجديدة بتتعمل من صفحة **الحسابات** (للمدير) بنفس الطريقة — من غير Edge Functions ومن غير أي حاجة برا.

## هيكل المشروع
```
src/
  lib/supabaseClient.js   اتصال Supabase + الإشعارات + سجل العمليات
  lib/username.js         تحويل اسم المستخدم ⇄ username@orasys.com
  context/AuthContext.jsx الجلسة والدور
  components/             Sidebar، الشارات، جرس الإشعارات، الرسوم البيانية
  pages/                  Login, Dashboard, Orders, OrderDetail, Capacity, Attendance,
                          Workers, Contractors, Specialties, Reports, OrderLog,
                          Accounts, PublicRating (/rate/:token)
supabase/setup.sql        قاعدة البيانات كاملة في ملف واحد
```

## ملاحظات
- تحويل الطلبات لـ "متأخر" تلقائياً كل 5 دقايق: فعّل `pg_cron` من Database > Extensions وبعدين أعد تشغيل `setup.sql` (بيجدول الفحص لوحده).
- ملف `.env` عمره ما يترفع على GitHub (موجود في `.gitignore`).
