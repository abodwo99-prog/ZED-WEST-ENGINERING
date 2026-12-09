import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { qrUrl, qrDataUrl } from '../lib/qrLogin'

const ROLE = { admin: 'مدير', contractor: 'مقاول', viewer: 'مشاهد' }

// كود الدخول السريع لمستخدم (عرض / طباعة / تجديد / إلغاء) — للمدير بس
export default function UserQrModal({ account, onClose }) {
  const [row, setRow] = useState(null)
  const [img, setImg] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function load() {
    setLoading(true); setErr('')
    const { data, error } = await supabase.from('user_qr_tokens').select('token, created_at, last_used_at').eq('user_id', account.id).maybeSingle()
    if (error) setErr(error.message)
    setRow(data || null)
    setLoading(false)
  }
  useEffect(() => { load() }, [account.id])
  useEffect(() => {
    if (row?.token) qrDataUrl(qrUrl(row.token), 420).then(setImg)
    else setImg('')
  }, [row?.token])

  async function generate(confirmMsg) {
    if (confirmMsg && !window.confirm(confirmMsg)) return
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('admin_qr_generate', { p_user_id: account.id })
    if (error) setErr(error.message)
    await load(); setBusy(false)
  }

  async function revoke() {
    if (!window.confirm('إلغاء الكود هيمنع صاحبه من الدخول بيه. تكمّل؟')) return
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('admin_qr_revoke', { p_user_id: account.id })
    if (error) setErr(error.message)
    await load(); setBusy(false)
  }

  function print() {
    const w = window.open('', '_blank')
    if (!w) { alert('المتصفح منع فتح نافذة الطباعة'); return }
    const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
    w.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>كود الدخول — ${esc(account.full_name)}</title></head>
      <body style="margin:0"><div style="font-family:Arial,sans-serif;text-align:center;padding:40px;direction:rtl;">
      <div style="font-weight:bold;font-size:18px;margin-bottom:6px;">Ora Soft Services — Operations</div>
      <div style="font-size:13px;color:#555;margin-bottom:24px;">كود الدخول السريع</div>
      <img src="${img}" style="width:320px;height:320px;">
      <div style="font-weight:bold;font-size:22px;margin-top:20px;">${esc(account.full_name)}</div>
      <div style="font-size:14px;color:#555;margin-top:4px;">${esc(ROLE[account.role] || account.role)}</div>
      <div style="font-size:12px;color:#888;margin-top:24px;">الكود ده شخصي — ما تشاركوش مع حد.</div>
      </div><script>window.onload=function(){setTimeout(function(){window.print()},200)}<\/script></body></html>`)
    w.document.close()
  }

  const used = row?.last_used_at ? ' · آخر دخول بالكود: ' + new Date(row.last_used_at).toLocaleString('ar-EG') : ''

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header"><h3>كود دخول: {account.full_name}</h3><button className="modal-close" onClick={onClose}>×</button></div>
        <div className="modal-body" style={{ textAlign: 'center' }}>
          {err && <div className="alert alert-bad" style={{ textAlign: 'right' }}>{err}</div>}
          {loading ? <div className="muted" style={{ padding: 20 }}>جارِ التحميل...</div> : row ? (
            <>
              {img && <img className="uqr-img" src={img} alt="QR" />}
              <div style={{ fontFamily: 'Cairo', fontWeight: 800 }}>{account.full_name}</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-dim)', margin: '4px 0 12px' }}>{ROLE[account.role] || account.role}{used}</div>
              <div style={{ background: 'var(--amber-light)', color: 'var(--amber)', borderRadius: 9, padding: '9px 12px', fontSize: 12, textAlign: 'right', marginBottom: 12, lineHeight: 1.7 }}>
                الكود ده زي باسورد دائم: أي حد معاه الكود يدخل بحساب {account.full_name}. اطبعه وسلّمه لصاحبه بس، ولو اتسرّب اضغط تجديد أو إلغاء.
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={print} disabled={busy || !img}>🖨 طباعة</button>
                <button className="btn btn-ghost" onClick={() => generate('تجديد الكود هيبطّل الكود القديم فورًا. تكمّل؟')} disabled={busy}>تجديد</button>
                <button className="btn btn-danger" onClick={revoke} disabled={busy}>إلغاء الكود</button>
              </div>
            </>
          ) : (
            <>
              <div className="muted" style={{ margin: '10px 0 16px' }}>الحساب ده لسه مالوش كود دخول.</div>
              <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} onClick={() => generate()} disabled={busy}>{busy ? '...' : 'إنشاء كود QR'}</button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
