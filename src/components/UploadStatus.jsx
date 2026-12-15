import React, { useEffect, useState } from 'react'

// شريط صغير بيظهر أثناء ضغط الصور/الفيديو قبل الرفع
export default function UploadStatus() {
  const [text, setText] = useState('')
  useEffect(() => {
    const h = e => setText(e.detail || '')
    window.addEventListener('upload-status', h)
    return () => window.removeEventListener('upload-status', h)
  }, [])
  if (!text) return null
  return (
    <div role="status" style={{ position: 'fixed', bottom: 90, left: '50%', transform: 'translateX(-50%)', zIndex: 9999, background: 'var(--ink, #222)', color: '#fff', padding: '10px 18px', borderRadius: 999, fontSize: 13, boxShadow: '0 6px 24px rgba(0,0,0,.3)' }}>
      ⏳ {text}
    </div>
  )
}
