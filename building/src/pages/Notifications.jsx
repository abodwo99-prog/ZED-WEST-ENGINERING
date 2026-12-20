import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { WORKERS } from '../lib/roles'

export default function Notifications() {
  const { role, user } = useAuth()
  const canWork = WORKERS.includes(role)
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(false)
  async function load() {
    const { data } = await supabase.from('notif_queue').select('*').in('status', ['queued', 'copied']).order('created_at', { ascending: false }).limit(100)
    setRows(data || [])
  }
  useEffect(() => { load() }, [])
  async function gen() {
    setBusy(true)
    const { data, error } = await supabase.rpc('gen_chase_queue')
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return }
    alert(`اتولّدت ${data} رسالة`); load()
  }
  async function mark(n, status, channel) {
    const { error } = await supabase.from('notif_queue').update({ status, channel: channel || null, handled_by: user?.id, handled_at: new Date().toISOString() }).eq('id', n.id)
    if (error) { alert('خطأ: ' + error.message); return }
    load()
  }
  async function copy(n) {
    try { await navigator.clipboard.writeText(n.message) } catch { prompt('انسخ:', n.message) }
    if (n.status === 'queued') mark(n, 'copied')
  }
  return (
    <div>
      <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>رسائل جاهزة للنسخ. النظام مبيبعتش حاجة لوحده: انسخ الرسالة وابعتها بنفسك، وبعدين علّمها «اتبعتت».</div>
      {canWork && <button className="btn btn-primary" disabled={busy} style={{ marginBottom: 12 }} onClick={gen}>{busy ? 'بيولّد...' : 'ولّد رسائل المتابعة'}</button>}
      {rows.length === 0 && <div className="card card-pad muted">الطابور فاضي — اضغط «ولّد رسائل المتابعة»</div>}
      {rows.map(n => (
        <div key={n.id} className="card card-pad" style={{ marginBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{n.ref_label}</b><span className={'badge ' + (n.status === 'copied' ? 'done' : 'pending')}>{n.status === 'copied' ? 'اتنسخت' : 'في الطابور'}</span></div>
          <div style={{ marginTop: 4, fontSize: 14 }}>{n.message}</div>
          {canWork && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              <button className="btn btn-primary btn-sm" onClick={() => copy(n)}>نسخ</button>
              <button className="btn btn-ghost btn-sm" onClick={() => mark(n, 'sent', 'WhatsApp')}>اتبعتت واتساب</button>
              <button className="btn btn-ghost btn-sm" onClick={() => mark(n, 'sent', 'Email')}>اتبعتت إيميل</button>
              <button className="btn btn-ghost btn-sm" onClick={() => mark(n, 'dismissed')}>تجاهل</button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
