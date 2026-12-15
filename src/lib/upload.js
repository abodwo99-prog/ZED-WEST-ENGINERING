import { supabase } from './supabaseClient'
import { prepareFile } from './media'

// رفع ملف (صورة / فيديو / إثبات دفع) وربطه بالطلب. بيرجع رسالة الخطأ أو null
export async function uploadOrderFile(orderId, original, { stage, kind = null, actorId }) {
  const file = await prepareFile(original)   // ضغط الصور والفيديو لتوفير المساحة
  if (file.size > 50 * 1024 * 1024) return 'أقصى حجم للملف 50 ميجا'
  // أسماء الملفات العربي بيرفضها التخزين، فبنستخدم الامتداد بس
  const ext = (file.name.split('.').pop() || 'bin').replace(/[^a-zA-Z0-9]/g, '').slice(0, 5)
  const path = `${orderId}/${kind || stage}-${Date.now()}.${ext}`
  const { error } = await supabase.storage.from('order-images').upload(path, file)
  if (error) return error.message
  const { data } = supabase.storage.from('order-images').getPublicUrl(path)
  const { error: e2 } = await supabase.from('order_images').insert({ order_id: orderId, stage, kind, url: data.publicUrl, uploaded_by: actorId })
  return e2 ? e2.message : null
}
