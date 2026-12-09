import jsQR from 'jsqr'
import QRCode from 'qrcode'
import { supabase } from './supabaseClient'

// الدخول بكود QR (نفس فكرة Zed East) — من غير Edge Functions:
// الدالة qr_login في قاعدة البيانات بترجع كود لمرة واحدة، وبعدين verifyOtp بيفتح الجلسة.

// لينك الكود: <رابط الموقع>?qr=TOKEN (يشتغل على GitHub Pages)
export function qrUrl(token) {
  return window.location.origin + window.location.pathname + '?qr=' + token
}

export function parseQrToken(text) {
  const t = String(text || '').trim()
  try {
    const u = new URL(t)
    const q = u.searchParams.get('qr')
    if (q && /^[a-f0-9]{64}$/i.test(q)) return q.toLowerCase()
  } catch { /* مش لينك */ }
  if (/^[a-f0-9]{64}$/i.test(t)) return t.toLowerCase()
  return null
}

// كود جاي من اللينك (?qr=...) — بيتشال من شريط العنوان فوراً
let pendingQr = null
export function capturePendingQr() {
  try {
    const params = new URLSearchParams(window.location.search)
    const q = params.get('qr')
    if (q) {
      pendingQr = parseQrToken(q) || 'invalid'
      params.delete('qr')
      const rest = params.toString()
      window.history.replaceState(null, '', window.location.pathname + (rest ? '?' + rest : '') + (window.location.hash || '#/login'))
    }
  } catch { /* ignore */ }
}
export function hasPendingQr() { return !!pendingQr }
export function takePendingQr() { const t = pendingQr; pendingQr = null; return t }

export async function loginWithQrToken(token) {
  if (!token || token === 'invalid') throw new Error('كود الدخول غير صالح')
  const { data, error } = await supabase.rpc('qr_login', { p_token: token })
  if (error) throw new Error(error.message || 'تعذّر تسجيل الدخول بالكود')
  const row = Array.isArray(data) ? data[0] : data
  if (!row?.email || !row?.otp) throw new Error('تعذّر تسجيل الدخول بالكود')
  let r = await supabase.auth.verifyOtp({ email: row.email, token: row.otp, type: 'magiclink' })
  if (r.error) r = await supabase.auth.verifyOtp({ email: row.email, token: row.otp, type: 'email' })
  if (r.error) throw new Error('الكود اتقرى بس تسجيل الدخول فشل، جرّب تاني')
  return r.data
}

// قراءة كود من صورة (بأكتر من مقاس عشان الصور الكبيرة أو الصغيرة)
export function decodeQrFromFile(file) {
  return new Promise(resolve => {
    if (!file) { resolve(null); return }
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const tryScale = maxSide => {
        const k = Math.min(1, maxSide / Math.max(img.width, img.height))
        const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k))
        const c = document.createElement('canvas'); c.width = w; c.height = h
        const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, w, h)
        const d = ctx.getImageData(0, 0, w, h)
        const code = jsQR(d.data, w, h)
        return code && code.data ? code.data : null
      }
      let out = null
      for (const side of [1600, 1000, 640, 2400]) { try { out = tryScale(side) } catch { out = null } if (out) break }
      URL.revokeObjectURL(url); resolve(out)
    }
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null) }
    img.src = url
  })
}

export function decodeFrame(ctx, w, h) {
  const img = ctx.getImageData(0, 0, w, h)
  const code = jsQR(img.data, w, h)
  return code && code.data ? code.data : null
}

export function qrDataUrl(text, size = 320) {
  return QRCode.toDataURL(text, { width: size, margin: 1, color: { dark: '#0E3A6E', light: '#ffffff' } })
}
