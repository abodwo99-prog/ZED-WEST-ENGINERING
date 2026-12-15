import { createClient } from '@supabase/supabase-js'

// بيانات مشروع Supabase الخاص بقسم Building & Public Maintenance (مشروع مستقل تماماً عن Paid Service).
// بتتحط كـ Secrets في GitHub: VITE_BPM_SUPABASE_URL و VITE_BPM_SUPABASE_ANON_KEY
const supabaseUrl = import.meta.env.VITE_BPM_SUPABASE_URL || 'https://YOUR-PROJECT.supabase.co'
const supabaseAnonKey = import.meta.env.VITE_BPM_SUPABASE_ANON_KEY || 'YOUR-ANON-KEY'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
