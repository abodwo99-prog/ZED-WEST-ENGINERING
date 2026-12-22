import React, { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import Icon from './icons'

// بار البحث اللي فوق كل الشاشات: بيدوّر في كل حاجة وبيطلّع النتايج تحته
export default function SearchBar() {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState(null)
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  const { pathname } = useLocation()

  useEffect(() => { setOpen(false); setQ(''); setRows(null) }, [pathname])
  useEffect(() => {
    if (q.trim().length < 2) { setRows(null); return }
    const t = setTimeout(() => { supabase.rpc('global_search', { p_q: q }).then(({ data }) => { setRows(data || []); setOpen(true) }) }, 300)
    return () => clearTimeout(t)
  }, [q])
  useEffect(() => {
    const away = e => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [])

  return (
    <div ref={box} className="searchbar" style={{ position: 'relative', marginBottom: 12 }}>
      <div className="card" style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="log" size={16} />
        <input value={q} onChange={e => setQ(e.target.value)} onFocus={() => rows && setOpen(true)} placeholder="ابحث في كل حاجة: مبنى / وحدة / وصف / رقم / اسم"
          style={{ flex: 1, border: 'none', background: 'transparent', outline: 'none', boxShadow: 'none', margin: 0, minWidth: 0 }} />
        {q && <button type="button" className="tb-btn" aria-label="مسح" onClick={() => { setQ(''); setRows(null); setOpen(false) }}><Icon name="x" size={12} /></button>}
      </div>
      {open && rows && (
        <div className="card" style={{ position: 'absolute', insetInline: 0, top: '100%', marginTop: 4, zIndex: 30, maxHeight: 360, overflowY: 'auto', padding: 6, background: 'var(--bg-1, #fff)', border: '1px solid var(--line)', boxShadow: '0 10px 30px rgba(0,0,0,.25)', backdropFilter: 'none' }}>
          {rows.length === 0 && <div className="muted" style={{ padding: 10 }}>مفيش نتايج</div>}
          {rows.map((r, i) => (
            <Link key={i} to={r.to} style={{ textDecoration: 'none', color: 'inherit' }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 10px', borderRadius: 8 }}>
                <span className="badge pending">{r.src}</span><span style={{ flex: 1 }}>{r.label}</span>{r.sub && <span className="muted" style={{ fontSize: 12 }}>{r.sub}</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
