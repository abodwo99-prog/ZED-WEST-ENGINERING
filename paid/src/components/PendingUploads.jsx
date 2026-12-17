import React, { useState } from 'react'
import { supabase } from '../lib/supabaseClient'

// ملفات الفني المرفوعة بالرابط — Provider Admin يراجع ويوافق أو يرفض
export default function PendingUploads({ images, onDone }) {
  const [busy, setBusy] = useState(null)
  const pending = (images || []).filter(i => i.review_status === 'pending')
  if (!pending.length) return null
  async function review(id, approve) {
    setBusy(id)
    const { error } = await supabase.rpc('review_upload', { p_image_id: id, p_approve: approve })
    setBusy(null)
    if (error) return alert('خطأ: ' + error.message)
    onDone()
  }
  return (
    <div className="card card-pad" style={{ marginTop: 16, borderColor: 'var(--amber)' }}>
      <div className="section-title" style={{ marginTop: 0 }}>ملفات بانتظار موافقتك ({pending.length})</div>
      <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>اتشاف المحتوى الأول: لو تمام بيظهر لكل الفريق ويتبعتلهم إشعار.</div>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        {pending.map(img => (
          <div key={img.id} style={{ width: 170 }}>
            <a href={img.url} target="_blank" rel="noreferrer">
              {img.kind === 'video'
                ? <video src={img.url} controls preload="metadata" style={{ width: 170, height: 130, objectFit: 'cover', borderRadius: 8, background: '#000' }} />
                : <img src={img.url} alt="" style={{ width: 170, height: 130, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)' }} />}
            </a>
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <button className="btn btn-primary btn-sm" disabled={busy === img.id} onClick={() => review(img.id, true)}>موافقة</button>
              <button className="btn btn-danger btn-sm" disabled={busy === img.id} onClick={() => review(img.id, false)}>رفض</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
