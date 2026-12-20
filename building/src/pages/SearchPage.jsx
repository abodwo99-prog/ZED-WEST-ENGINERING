import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'

export default function SearchPage() {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState(null)
  useEffect(() => {
    if (q.trim().length < 2) { setRows(null); return }
    const t = setTimeout(() => { supabase.rpc('global_search', { p_q: q }).then(({ data }) => setRows(data || [])) }, 300)
    return () => clearTimeout(t)
  }, [q])
  return (
    <div>
      <div className="page-header"><div><h1>بحث</h1><p>ابحث في كل حاجة: شغلانات، حالات، أوامر، دفع، عروض، تراكر، مخزون</p></div></div>
      <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="اكتب حرفين على الأقل: مبنى / وحدة / وصف / رقم / اسم" style={{ maxWidth: 420, marginBottom: 12 }} />
      {rows && rows.length === 0 && <div className="card card-pad muted">مفيش نتايج</div>}
      {(rows || []).map((r, i) => (
        <Link key={i} to={r.to} style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="card card-pad" style={{ marginBottom: 6, display: 'flex', gap: 10, alignItems: 'center' }}>
            <span className="badge pending">{r.src}</span><span style={{ flex: 1 }}>{r.label}</span>{r.sub && <span className="muted" style={{ fontSize: 12 }}>{r.sub}</span>}
          </div>
        </Link>
      ))}
    </div>
  )
}
