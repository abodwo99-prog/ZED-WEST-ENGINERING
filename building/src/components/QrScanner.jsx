import React, { useEffect, useRef, useState } from 'react'
import { decodeFrame } from '../lib/qrLogin'

// كاميرا لمسح كود QR (الكاميرا الخلفية على الموبايل)
export default function QrScanner({ onResult }) {
  const videoRef = useRef(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let stream = null
    let stopped = false
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (stopped) { stream.getTracks().forEach(t => t.stop()); return }
        const video = videoRef.current
        video.srcObject = stream
        await video.play()
        const tick = () => {
          if (stopped) return
          if (video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth; canvas.height = video.videoHeight
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
            const data = decodeFrame(ctx, canvas.width, canvas.height)
            if (data && onResult(data)) { stopped = true; return }
          }
          requestAnimationFrame(tick)
        }
        tick()
      } catch {
        setFailed(true)
      }
    }
    start()
    return () => { stopped = true; if (stream) stream.getTracks().forEach(t => t.stop()) }
  }, [])

  return (
    <div className="scan-stage">
      {failed
        ? <div className="scan-msg"><span className="em">🚫</span>تعذّر الوصول للكاميرا. استخدم رفع صورة بدلاً من ذلك.</div>
        : <>
            <video ref={videoRef} autoPlay playsInline muted />
            <div className="scan-frame"><span className="bk bk-tl" /><span className="bk bk-tr" /><span className="bk bk-bl" /><span className="bk bk-br" /></div>
          </>}
    </div>
  )
}
