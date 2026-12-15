import React, { useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { uploadOrderFile } from '../lib/upload'

// FM Admin: الطلب مشي بدون دفع، ولما العميل يدفع يرفع إثبات الدفع ويأكد
export default function PaymentPanel({ order, images, onDone }) {
  const { profile } = useAuth()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const can = ['admin', 'fm_admin'].includes(profile?.role) && order.payment_status === 'unpaid'
    && ['ready', 'execution', 'verifying', 'closed'].includes(order.stage)
  if (!can) return null
  const pops = images.filter(i => i.kind === 'pop')

  async function onFile(e) {
    const file = e.target.files[0]
    if (!file) return
    setBusy(true)
    const err = await uploadOrderFile(order.id, file, { stage: 'before', kind: 'pop', actorId: profile.id })
    setBusy(false)
    e.target.value = ''
    if (err) return alert('فشل رفع الملف: ' + err)
    onDone()
  }
  async function confirm() {
    setBusy(true)
    const { error } = await supabase.rpc('confirm_payment', { p_order_id: order.id, p_note: note || null })
    setBusy(false)
    if (error) return alert('خطأ: ' + error.message)
    onDone()
  }

  return (
    <div className="alert alert-amber" style={{ display: 'block', marginTop: 12 }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>⏳ الطلب ده ماشي بدون دفع</div>
      <div style={{ fontSize: 13, marginBottom: 10 }}>لو العميل دفع: ارفع إثبات الدفع (POP) واضغط «تأكيد الدفع» وهتتحول الحالة لـ «مدفوع».</div>
      <div className="field">
        <label>إثبات الدفع POP {pops.length > 0 && '✅ مرفوع'}</label>
        <input type="file" accept="image/*,application/pdf" disabled={busy} onChange={onFile} />
        {pops.map(p => <div key={p.id}><a href={p.url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>عرض الإثبات المرفوع</a></div>)}
      </div>
      <div className="field"><label>ملاحظة (اختياري)</label><textarea rows={2} value={note} onChange={e => setNote(e.target.value)} /></div>
      <button type="button" className="btn btn-primary" disabled={busy || pops.length === 0} onClick={confirm}>تأكيد الدفع</button>
    </div>
  )
}
