import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

const TYPE = { quote: 'عرض سعر', tracker: 'تراكر', pay: 'دفع', case: 'حالة' }
export default function FollowupLog() {
  const [rows, setRows] = useState(null)
  useEffect(() => { supabase.from('followups').select('*').order('created_at', { ascending: false }).limit(200).then(({ data }) => setRows(data || [])) }, [])
  if (!rows) return <div className="card card-pad muted">بيحمّل...</div>
  return (
    <div>
      {rows.length === 0 && <div className="card card-pad muted">مفيش متابعات مسجلة لسه</div>}
      {rows.map(r => (
        <div key={r.id} className="card card-pad" style={{ marginBottom: 6, fontSize: 13 }}>
          <span className="badge pending">{TYPE[r.ref_type] || r.ref_type}</span>{` ${r.ref_label || ''} — `}<b>{r.action}</b>{r.note ? ` — ${r.note}` : ''}
          <span className="muted" dir="ltr">{` — ${String(r.created_at).slice(0, 16).replace('T', ' ')}`}</span>
        </div>
      ))}
    </div>
  )
}
