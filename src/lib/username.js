// كل الحسابات في النظام بتستخدم دومين واحد: اسم المستخدم + @orasys.com
// المستخدم يكتب اسم المستخدم بس (مثلاً: esamy) والنظام يحوّله لبريد كامل.
export const LOGIN_DOMAIN = 'orasys.com'

// "esamy" -> "esamy@orasys.com" (ولو كتب بريد كامل يتساب زي ما هو)
export function toLoginEmail(input) {
  const v = String(input || '').trim().toLowerCase()
  if (!v) return ''
  return v.includes('@') ? v : `${v}@${LOGIN_DOMAIN}`
}

// "esamy@orasys.com" -> "esamy" (للعرض فقط)
export function toUsername(email) {
  const v = String(email || '')
  const suffix = `@${LOGIN_DOMAIN}`
  return v.toLowerCase().endsWith(suffix) ? v.slice(0, -suffix.length) : v
}
