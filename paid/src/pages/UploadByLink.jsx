import React, { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { prepareFile } from '../lib/media'

// صفحة الفني — من غير تسجيل دخول. الملفات بتروح لموافقة Provider Admin الأول
export default function UploadByLink() {
  const { token } = useParams()
  const [orderNo, setOrderNo] = useState(undefined)   // undefined = بيحمّل، null = لينك غير صالح
  const [items, setItems] = useState([])               // {name, state: 'up'|'done'|'err', msg}
  const input = useRef(null)

  useEffect(() => {
    supabase.rpc('link_order_number', { p_token: token }).then(({ data, error }) => setOrderNo(error || !data ? null : data))
  }, [token])

  const patch = (i, p) => setItems(list => list.map((x, k) => (k === i ? { ...x, ...p } : x)))

  async function onPick(e) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    const base = items.length
    setItems(list => [...list, ...files.map(f => ({ name: f.name, state: 'up' }))])
    for (let n = 0; n < files.length; n++) {
      const i = base + n
      try {
        const file = await prepareFile(files[n])
        if (file.size > 50 * 1024 * 1024) { patch(i, { state: 'err', msg: 'أقصى حجم للملف 50 ميجا' }); continue }
        const ext = (file.name.split('.').pop() || 'bin').replace(/[^a-zA-Z0-9]/g, '').slice(0, 5)
        const path = `link/${token}/${Date.now()}-${n}.${ext}`
        const { error } = await supabase.storage.from('order-images').upload(path, file)
        if (error) { patch(i, { state: 'err', msg: error.message }); continue }
        const { data } = supabase.storage.from('order-images').getPublicUrl(path)
        const { error: e2 } = await supabase.rpc('register_link_upload', { p_token: token, p_url: data.publicUrl, p_kind: file.type.startsWith('video/') ? 'video' : 'image' })
        patch(i, e2 ? { state: 'err', msg: e2.message } : { state: 'done' })
      } catch (err) {
        patch(i, { state: 'err', msg: String(err?.message || err) })
      }
    }
  }

  const busy = items.some(x => x.state === 'up')
  return (
    <div style={{ minHeight: '100vh', background: '#12161d', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, fontFamily: "'IBM Plex Sans Arabic', sans-serif" }} dir="rtl">
      <div style={{ width: '100%', maxWidth: 400, background: '#fff', borderRadius: 14, padding: '28px 24px', boxShadow: '0 20px 60px rgba(0,0,0,.35)', color: '#111' }}>
        {orderNo === undefined && <div style={{ textAlign: 'center', color: '#6b7280' }}>جارِ التحميل...</div>}
        {orderNo === null && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 32 }}>⚠️</div>
            <div style={{ color: '#d0453a', fontSize: 14, marginTop: 8 }}>اللينك ده منتهي أو غير صالح. اطلب لينك جديد من Provider Admin.</div>
          </div>
        )}
        {orderNo && (
          <>
            <div style={{ fontWeight: 800, fontSize: 18 }}>رفع صور / فيديو</div>
            <div style={{ color: '#6b7280', fontSize: 13, margin: '4px 0 18px' }}>طلب رقم #{orderNo} — الملفات بتتراجع من Provider Admin قبل ما تظهر لباقي الفريق.</div>
            <input ref={input} type="file" accept="image/*,video/*" multiple onChange={onPick} style={{ display: 'none' }} />
            <button type="button" disabled={busy} onClick={() => input.current?.click()}
              style={{ width: '100%', padding: '14px', fontSize: 16, fontWeight: 700, borderRadius: 10, border: 'none', background: '#e8742a', color: '#fff', cursor: 'pointer' }}>
              {busy ? 'جارِ الرفع... لا تقفل الصفحة' : '📷 اختار صور أو فيديو'}
            </button>
            <div style={{ marginTop: 16 }}>
              {items.map((x, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, padding: '6px 0', borderTop: '1px solid #eee' }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 220 }}>{x.name}</span>
                  <span style={{ color: x.state === 'err' ? '#d0453a' : x.state === 'done' ? '#1f9d55' : '#6b7280' }}>
                    {x.state === 'up' ? 'جارِ الرفع…' : x.state === 'done' ? '✅ اترفع — بانتظار الموافقة' : '❌ ' + (x.msg || 'فشل')}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
