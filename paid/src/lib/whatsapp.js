import { refOf } from './orderRef'
// إرسال واتساب عن طريق رابط wa.me — يفتح واتساب (ويب أو موبايل) برسالة جاهزة
// يقدر المستخدم يراجعها قبل الإرسال. الطريقة دي مش محتاجة أي مفتاح API،
// وشغالة فوراً. لو حبيت إرسال تلقائي بالكامل من غير تدخل بشري، ده محتاج
// حساب WhatsApp Business API (زي Twilio) — راجع ملاحظة README.

export function normalizePhone(phone) {
  if (!phone) return null
  let digits = phone.replace(/[^\d+]/g, '')
  if (digits.startsWith('00')) digits = '+' + digits.slice(2)
  if (!digits.startsWith('+')) {
    // افتراض: أرقام مصرية محلية بدون كود الدولة (تبدأ بـ 0)
    if (digits.startsWith('0')) digits = '+2' + digits
    else digits = '+' + digits
  }
  return digits
}

export function buildWhatsAppLink(phone, message) {
  const normalized = normalizePhone(phone)
  if (!normalized) return null
  const phoneDigits = normalized.replace('+', '')
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`
}

export const WHATSAPP_TEMPLATES = {
  orderCreated: (order) =>
    `مرحباً ${order.customer_name}،\nتم استلام طلب الخدمة المدفوعة الخاص بوحدتكم رقم ${order.unit_number} برقم متابعة ${refOf(order)}.\nسيتم التواصل معكم لتحديد موعد التنفيذ.`,
  orderAssigned: (order) =>
    `مرحباً ${order.customer_name}،\nجاري العمل على طلب الخدمة المدفوعة رقم ${refOf(order)} الخاص بوحدتكم ${order.unit_number}.\nنشكر تعاونكم.`,
  ratingRequest: (order, ratingUrl) =>
    `مرحباً ${order.customer_name}،\nتم الانتهاء من طلب الخدمة الخاص بوحدتكم رقم ${order.unit_number} (طلب ${refOf(order)}).\nنسعد بتقييمكم للخدمة من خلال الرابط التالي:\n${ratingUrl}`,
}
