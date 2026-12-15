import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import Icon from './icons'

// صوت تنبيه بسيط (من غير ملف صوت) — المتصفح بيسمح بيه بعد أول ضغطة من المستخدم في الصفحة
let audioCtx = null
function beep() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    audioCtx = audioCtx || new AC()
    if (audioCtx.state === 'suspended') audioCtx.resume()
    const t = audioCtx.currentTime
    ;[880, 1175].forEach((freq, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain()
      o.type = 'sine'; o.frequency.value = freq
      g.gain.setValueAtTime(0.0001, t + i * 0.18)
      g.gain.exponentialRampToValueAtTime(0.35, t + i * 0.18 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.3)
      o.connect(g); g.connect(audioCtx.destination)
      o.start(t + i * 0.18); o.stop(t + i * 0.18 + 0.32)
    })
  } catch (e) { /* الصوت اختياري */ }
}
const soundOn = () => { try { return localStorage.getItem('notif-sound') !== 'off' } catch { return true } }

export default function NotificationBell() {
  const { user } = useAuth()
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const seen = useRef(null)          // أرقام الإشعارات اللي شفناها (null = أول تحميل)
  const [toast, setToast] = useState(null)
  const [sound, setSound] = useState(soundOn())
  const navigate = useNavigate()

  async function load() {
    if (!user) return
    const { data } = await supabase.from('notifications').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(30)
    const rows = data || []
    setItems(rows)
    if (seen.current === null) { seen.current = new Set(rows.map(r => r.id)); return }
    const fresh = rows.filter(r => !r.read && !seen.current.has(r.id))
    rows.forEach(r => seen.current.add(r.id))
    if (fresh.length) {
      if (soundOn()) beep()
      setToast(fresh[0].message + (fresh.length > 1 ? ` (+${fresh.length - 1})` : ''))
      try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('Zed West', { body: fresh[0].message }) } catch (e) { /* اختياري */ }
    }
  }

  useEffect(() => {
    load()
    if (!user) return
    const channel = supabase
      .channel('notifications-' + user.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` }, () => load())
      .subscribe()
    const interval = setInterval(load, 15000) // احتياطي في حال عدم توفر Realtime
    const onVisible = () => { if (!document.hidden) load() }
    document.addEventListener('visibilitychange', onVisible)
    // فتح الصوت وطلب إذن إشعارات المتصفح عند أول ضغطة
    const unlock = () => {
      try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume() } catch (e) { /* اختياري */ }
      try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission() } catch (e) { /* اختياري */ }
    }
    document.addEventListener('click', unlock, { once: true })
    return () => { supabase.removeChannel(channel); clearInterval(interval); document.removeEventListener('visibilitychange', onVisible); document.removeEventListener('click', unlock) }
  }, [user])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 8000)
    return () => clearTimeout(t)
  }, [toast])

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
      {toast && (
        <div role="alert" onClick={() => { setToast(null); setOpen(true) }}
          style={{ position: 'fixed', top: 80, insetInlineStart: 20, zIndex: 200, maxWidth: 320, padding: '12px 16px', borderRadius: 14, cursor: 'pointer', background: 'var(--sheet-bg)', border: '1px solid var(--brand)', boxShadow: '0 12px 40px rgba(0,0,0,0.35)', fontSize: 13.5, fontWeight: 700, color: 'var(--ink)' }}>
          🔔 {toast}
        </div>
      )}
      <button
        id="bell-btn"
        className="tb-btn"
        onClick={() => setOpen(o => !o)}
        title="الإشعارات"
        aria-label="الإشعارات"
      >
        <Icon name="bell" size={15} />
        {unreadCount > 0 && (
          <span style={{ position: 'absolute', top: -3, left: -3, background: 'var(--coral)', color: '#fff', fontSize: 9, fontWeight: 900, width: 16, height: 16, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div style={{ position: 'absolute', top: 42, left: 0, width: 300, maxWidth: '86vw', maxHeight: 380, overflowY: 'auto', background: 'var(--sheet-bg)', border: '1px solid var(--line)', backdropFilter: 'blur(18px)', borderRadius: 14, textAlign: 'right', boxShadow: '0 12px 40px rgba(0,0,0,0.25)', zIndex: 60 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid var(--line)' }}>
            <span style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--ink)' }}>الإشعارات</span>
            <button type="button" onClick={() => { const v = !sound; setSound(v); try { localStorage.setItem('notif-sound', v ? 'on' : 'off') } catch (e) { /* اختياري */ } if (v) beep() }} title="صوت الإشعارات" style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 15 }}>{sound ? '🔊' : '🔇'}</button>
            {unreadCount > 0 && <button onClick={markAllRead} style={{ background: 'none', border: 'none', color: 'var(--brand)', fontSize: 12, cursor: 'pointer' }}>تعليم الكل كمقروء</button>}
          </div>
          {items.length === 0 && <div className="muted" style={{ padding: 20, fontSize: 13, textAlign: 'center' }}>لا توجد إشعارات</div>}
          {items.map(item => (
            <div
              key={item.id}
              onClick={() => markRead(item)}
              style={{ padding: '10px 14px', borderBottom: '1px solid var(--line)', cursor: 'pointer', background: item.read ? 'transparent' : 'var(--mint-light)', fontSize: 12.5, fontWeight: 700, color: 'var(--text)' }}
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
