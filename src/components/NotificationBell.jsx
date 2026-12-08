import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'

export default function NotificationBell() {
  const { user } = useAuth()
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const navigate = useNavigate()

  async function load() {
    if (!user) return
    const { data } = await supabase.from('notifications').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(30)
    setItems(data || [])
  }

  useEffect(() => {
    load()
    if (!user) return
    const channel = supabase
      .channel('notifications-' + user.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, () => load())
      .subscribe()
    const interval = setInterval(load, 60000) // احتياطي في حال عدم توفر Realtime
    return () => { supabase.removeChannel(channel); clearInterval(interval) }
  }, [user])

  useEffect(() => {
    function onClickOutside(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [])

  const unreadCount = items.filter(i => !i.read).length

  async function markRead(item) {
    if (!item.read) {
      await supabase.from('notifications').update({ read: true }).eq('id', item.id)
      setItems(prev => prev.map(i => i.id === item.id ? { ...i, read: true } : i))
    }
    if (item.order_id) navigate(`/orders/${item.order_id}`)
    setOpen(false)
  }

  async function markAllRead() {
    const unreadIds = items.filter(i => !i.read).map(i => i.id)
    if (unreadIds.length === 0) return
    await supabase.from('notifications').update({ read: true }).in('id', unreadIds)
    setItems(prev => prev.map(i => ({ ...i, read: true })))
  }

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{ position: 'relative', background: 'rgba(255,255,255,0.08)', border: 'none', borderRadius: 8, width: 34, height: 34, cursor: 'pointer', color: '#fff', fontSize: 15 }}
        aria-label="الإشعارات"
      >
        🔔
        {unreadCount > 0 && (
          <span style={{ position: 'absolute', top: -3, insetInlineStart: -3, background: 'var(--bad)', color: '#fff', fontSize: 10, fontWeight: 700, borderRadius: 999, minWidth: 16, height: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px' }}>
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div style={{ position: 'absolute', top: 42, insetInlineEnd: 0, width: 320, maxHeight: 400, overflowY: 'auto', background: '#fff', borderRadius: 10, boxShadow: '0 12px 40px rgba(0,0,0,0.25)', zIndex: 60 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid var(--line)' }}>
            <span style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--ink)' }}>الإشعارات</span>
            {unreadCount > 0 && <button onClick={markAllRead} style={{ background: 'none', border: 'none', color: 'var(--brand)', fontSize: 12, cursor: 'pointer' }}>تعليم الكل كمقروء</button>}
          </div>
          {items.length === 0 && <div className="muted" style={{ padding: 20, fontSize: 13, textAlign: 'center' }}>لا توجد إشعارات</div>}
          {items.map(item => (
            <div
              key={item.id}
              onClick={() => markRead(item)}
              style={{ padding: '10px 14px', borderBottom: '1px solid var(--line)', cursor: 'pointer', background: item.read ? '#fff' : 'var(--info-soft)', fontSize: 13, color: 'var(--ink)' }}
            >
              <div>{item.message}</div>
              <div className="muted" style={{ fontSize: 11, marginTop: 3 }}>{new Date(item.created_at).toLocaleString('ar-EG')}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
