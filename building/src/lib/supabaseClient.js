import { createClient } from '@supabase/supabase-js'

// مشروع Supabase الخاص بقسم Building & Public Maintenance (مستقل تماماً عن Paid Service).
// الـ URL ومفتاح anon عامّين بالتصميم (بيظهروا في أي موقع بيستخدم Supabase) والحماية بقواعد RLS جوه قاعدة البيانات.
// ممكن تتغيّر من GitHub Secrets: VITE_BPM_SUPABASE_URL و VITE_BPM_SUPABASE_ANON_KEY
const supabaseUrl = import.meta.env.VITE_BPM_SUPABASE_URL || 'https://aoutyafrchecgpafsdnf.supabase.co'
const supabaseAnonKey = import.meta.env.VITE_BPM_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFvdXR5YWZyY2hlY2dwYWZzZG5mIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIzNTMzNDEsImV4cCI6MjEwNzkyOTM0MX0.b6DwnZxaJCNf87Xk40_tjCd8xqcRmHMK_ElP9Q58B9Q'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
