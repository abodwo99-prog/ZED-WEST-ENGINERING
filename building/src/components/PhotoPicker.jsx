import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { uploadPhotos } from '../lib/bm'

// اختيار أكتر من صورة: بتتضاف على بعض، بتظهر مصغّرة، وكل واحدة تتشال لوحدها.
// الرفع والضغط بيحصلوا عند الحفظ (uploadPhotos في lib/bm).
export default function PhotoPicker({ files, onChange, max = 6, label = 'صور المشكلة', required = false }) {
  const urls = useMemo(() => files.map(f => URL.createObjectURL(f)), [files])
  useEffect(() => () => urls.forEach(u => URL.revokeObjectURL(u)), [urls])
  function add(e) {
    const picked = Array.from(e.target.files || [])
    e.target.value = ''
    if (picked.length) onChange([...files, ...picked].slice(0, max))
  }
  return (
    <div className="field">
      <label>{`${label}${required ? ' (إجباري)' : ''} — لحد ${max} صور`}</label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {files.map((f, i) => (
          <div key={i} style={{ position: 'relative' }}>
            <img src={urls[i]} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)' }} />
            <button type="button" aria-label="شيل الصورة" onClick={() => onChange(files.filter((_, j) => j !== i))}
              style={{ position: 'absolute', top: -6, insetInlineEnd: -6, width: 20, height: 20, borderRadius: 10, border: 'none', background: '#e5484d', color: '#fff', fontSize: 12, lineHeight: '20px', padding: 0, cursor: 'pointer' }}>✕</button>
          </div>
        ))}
        {files.length < max && (
          <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer', margin: 0 }}>
            {files.length ? '+ صورة كمان' : '+ إضافة صور'}
            <input type="file" accept="image/*" multiple onChange={add} style={{ display: 'none' }} />
          </label>
        )}
      </div>
    </div>
  )
}

// صور الطلب مصغّرة (الصورة بتفتح كبيرة في تاب جديد)
export function PhotoStrip({ urls, size = 56 }) {
  const list = (urls || []).filter(Boolean)
  if (!list.length) return null
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
      {list.map((u, i) => <a key={i} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" loading="lazy" style={{ width: size, height: size, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--line)' }} /></a>)}
    </div>
  )
}

// إضافة صور لطلب موجود: بترفع وبتضيف على صور الطلب من غير ما تمس الباقي
export function AddPhotos({ rpc, id, onDone, max = 6 }) {
  const [busy, setBusy] = useState(false)
  async function pick(e) {
    const picked = Array.from(e.target.files || []).slice(0, max)
    e.target.value = ''
    if (!picked.length) return
    setBusy(true)
    try {
      const urls = await uploadPhotos(picked, 'add')
      const { error } = await supabase.rpc(rpc, { p_id: id, p_photos: urls })
      if (error) throw error
      onDone && onDone()
    } catch (err) { alert('خطأ: ' + (err.message || err) + (/function|does not exist/.test(String(err.message || '')) ? ' — اتأكد إنك شغلت 33-warranty-alarm-photos.sql' : '')) }
    setBusy(false)
  }
  return (
    <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer', margin: 0 }}>
      {busy ? 'بيترفع...' : '📷 إضافة صور'}
      <input type="file" accept="image/*" multiple disabled={busy} onChange={pick} style={{ display: 'none' }} />
    </label>
  )
}
