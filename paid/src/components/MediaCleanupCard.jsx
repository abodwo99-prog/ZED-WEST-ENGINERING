import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

const pathOf = url => { try { return decodeURIComponent(String(url).split('/order-images/')[1] || '') } catch { return '' } }
const mb = b => (b / 1048576).toFixed(b > 1048576 * 10 ? 0 : 1)

// تنبيه مسح الصور والفيديوهات القديمة — بيظهر للمدير المعتمد بس، وهو اللي بيقرر
export default function MediaCleanupCard() {
  const [req, setReq] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  async function load() {
    try {
      const last = Number(localStorage.getItem('media-check') || 0)
      if (Date.now() - last > 3600000) { await supabase.rpc('media_cleanup_check'); localStorage.setItem('media-check', String(Date.now())) }
      const { data: ok } = await supabase.rpc('can_approve')
      if (!ok) return setReq(null)
      const { data } = await supabase.from('media_cleanup_requests').select('*').in('status', ['pending', 'approved']).order('created_at', { ascending: false }).limit(1)
      setReq(data?.[0] || null)
    } catch { /* مش مهم لو الجدول لسه مش موجود */ }
  }
  useEffect(() => { load() }, [])

  async function runDelete(r) {
    const { data: files, error } = await supabase.rpc('media_cleanup_files', { p_request: r.id })
    if (error) return setMsg('خطأ: ' + error.message)
    const byPath = new Map((files || []).map(f => [pathOf(f.url), f.id]).filter(([p]) => p))
    const paths = [...byPath.keys()]
    const doneIds = []
    for (let i = 0; i < paths.length; i += 50) {
      const chunk = paths.slice(i, i + 50)
      setMsg(`جاري المسح… ${Math.min(i + 50, paths.length)} / ${paths.length}`)
      const { data: removed, error: e } = await supabase.storage.from('order-images').remove(chunk)
      if (e) return setMsg('خطأ في المسح: ' + e.message)
      const gone = new Set((removed || []).map(x => x.name))
      chunk.forEach(p => { if (gone.has(p)) doneIds.push(byPath.get(p)) })
    }
    // ملفات ملهاش مسار في التخزين (متمسحة قبل كده) نعلّمها برضه
    ;(files || []).forEach(f => { if (!pathOf(f.url)) doneIds.push(f.id) })
    const { data: left, error: e2 } = await supabase.rpc('media_cleanup_finish', { p_request: r.id, p_ids: doneIds })
    if (e2) return setMsg('خطأ: ' + e2.message)
    setMsg(left ? `اتمسح ${doneIds.length} وفضل ${left} (جرّب تاني)` : `تم مسح ${doneIds.length} ملف وتحرير المساحة ✅`)
    await load()
  }

  async function decide(decision, days) {
    if (decision === 'approve' && !window.confirm(`هتمسح ${req.file_count} صورة/فيديو نهائياً (${mb(req.total_bytes)} ميجا). لا يمكن التراجع. متأكد؟`)) return
    setBusy(true); setMsg('')
    const { error } = await supabase.rpc('media_cleanup_decide', { p_request: req.id, p_decision: decision, p_days: days })
    if (error) { setBusy(false); return setMsg('خطأ: ' + error.message) }
    if (decision === 'approve') await runDelete({ ...req, status: 'approved' })
    else { setMsg(`اتأجل ${days} يوم`); setReq(null) }
    setBusy(false)
  }

  if (!req) return msg ? <div className="alert alert-amber">{msg}</div> : null
  const resume = req.status === 'approved'
  return (
    <div className="alert alert-amber" style={{ display: 'block' }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>🗑️ صور وفيديوهات عدّى عليها 6 شهور — القرار ليك</div>
      <div style={{ fontSize: 13, marginBottom: 10 }}>
        {req.file_count} ملف{req.total_bytes ? ` (حوالي ${mb(req.total_bytes)} ميجا)` : ''} من طلبات مقفولة أو ملغية. إثباتات الدفع مش داخلة. مفيش حاجة بتتمسح من غير موافقتك.
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {resume
          ? <button className="btn btn-primary btn-sm" disabled={busy} onClick={async () => { setBusy(true); await runDelete(req); setBusy(false) }}>كمّل المسح</button>
          : <>
              <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => decide('approve')}>امسح الآن</button>
              <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => decide('postpone', 30)}>أجّل 30 يوم</button>
              <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => decide('postpone', 90)}>أجّل 3 شهور</button>
              <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => decide('postpone', 180)}>احتفظ 6 شهور كمان</button>
            </>}
        {msg && <span style={{ fontSize: 13 }}>{msg}</span>}
      </div>
    </div>
  )
}
