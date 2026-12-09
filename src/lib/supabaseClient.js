import { createClient } from '@supabase/supabase-js'
import { buildWhatsAppLink } from './whatsapp'

// ضع بيانات مشروعك من Supabase Dashboard > Project Settings > API
// الأفضل نقلها إلى متغيرات بيئة (.env) قبل النشر: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://YOUR-PROJECT.supabase.co'
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'YOUR-ANON-KEY'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// إرسال إشعار + واتساب (اختياري)
export async function sendNotification(userId, message, orderId = null, type = 'info', phone = null) {
  try {
    await supabase.from('notifications').insert({
      user_id: userId,
      message,
      order_id: orderId,
      type,
    })
    // إرسال واتساب لو فيه رقم تليفون
    if (phone) {
      const link = buildWhatsAppLink(phone, message)
      if (link) {
        window.open(link, '_blank')
      }
    }
  } catch (e) {
    console.error('notification failed', e)
  }
}

// تسجيل عملية في سجل التدقيق (Audit Log)
export async function logAction(actorId, action, details = {}, orderId = null) {
  try {
    await supabase.from('audit_log').insert({
      order_id: orderId,
      actor_id: actorId,
      action,
      details,
    })
  } catch (e) {
    console.error('audit log failed', e)
  }
}
