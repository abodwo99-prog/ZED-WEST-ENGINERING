import { supabase } from './supabaseClient'
import { prepareFile } from './media'

export const PRIORITIES = {
  emergency: { label: 'طوارئ — تسريب / سلامة', sla: 'ساعتين', short: 'طوارئ' },
  p1: { label: 'أولوية 1 — كهرباء', sla: '12 ساعة', short: 'أولوية 1' },
  p2: { label: 'أولوية 2 — نجارة وأعمال عامة', sla: '24 ساعة', short: 'أولوية 2' },
  long: { label: 'طويل المدى — دهانات وتجميلي', sla: '30 يوم', short: 'طويل المدى' },
}

// رفع صورة لـ bucket الصور (ppm-photos) وإرجاع الرابط
export async function uploadPhoto(file, prefix, opts) {
  const f = await prepareFile(file, opts)
  if (f.size > 10 * 1024 * 1024) throw new Error('أقصى حجم للصورة 10 ميجا')
  const ext = (f.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '').slice(0, 5)
  const path = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`
  const { error } = await supabase.storage.from('ppm-photos').upload(path, f)
  if (error) throw error
  return supabase.storage.from('ppm-photos').getPublicUrl(path).data.publicUrl
}

// رفع أكتر من صورة (بضغط أقوى عشان المساحة) وإرجاع قايمة الروابط بالترتيب
export async function uploadPhotos(files, prefix) {
  const out = []
  for (const f of files) out.push(await uploadPhoto(f, prefix, { maxSide: 1280, quality: 0.55 }))
  return out
}

// تاريخ النهارده بتوقيت القاهرة (YYYY-MM-DD)
export function cairoToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date())
}
export function addDays(ymd, n) {
  const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
// بداية الأسبوع (الأحد)
export function weekStart(ymd) {
  const d = new Date(ymd + 'T12:00:00Z')
  return addDays(ymd, -d.getUTCDay())
}

export const FLOORS = ['بيزمنت 2', 'بيزمنت 1', 'الأرضي', ...Array.from({ length: 20 }, (_, i) => String(i + 1)), 'السطح']
