// ضغط الصور والفيديوهات قبل الرفع عشان نوفر مساحة التخزين.
// لو أي حاجة فشلت بنرفع الملف الأصلي زي ما هو (الضغط محاولة بس).

function status(text) {
  try { window.dispatchEvent(new CustomEvent('upload-status', { detail: text })) } catch { /* ignore */ }
}

async function compressImage(file, { maxSide = 1600, quality = 0.6 } = {}) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) || file.size < 150 * 1024) return file
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w; canvas.height = h
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h)
    ctx.drawImage(bmp, 0, 0, w, h)
    bmp.close?.()
    const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', quality))
    if (!blob || blob.size >= file.size * 0.9) return file
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' })
  } catch { return file }
}

const VIDEO_MIMES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']

// إعادة تسجيل الفيديو بدقة 720 وبت ريت قليل (بيشتغل بسرعة التشغيل العادية)
async function compressVideo(file) {
  if (!file.type.startsWith('video/') || file.size < 1.5 * 1024 * 1024) return file
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return file
  const mime = VIDEO_MIMES.find(t => MediaRecorder.isTypeSupported(t))
  if (!mime) return file
  const url = URL.createObjectURL(file)
  try {
    const video = document.createElement('video')
    video.src = url; video.playsInline = true; video.preload = 'auto'; video.muted = false
    await new Promise((res, rej) => { video.onloadedmetadata = res; video.onerror = () => rej(new Error('load')) })
    if (!isFinite(video.duration) || video.duration > 300) return file
    const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight))
    const w = Math.round(video.videoWidth * scale / 2) * 2, h = Math.round(video.videoHeight * scale / 2) * 2
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h
    const ctx = canvas.getContext('2d')
    const stream = canvas.captureStream(24)
    let actx = null
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)()
      const src = actx.createMediaElementSource(video)
      const dest = actx.createMediaStreamDestination()   // مش موصّل بالسماعات: الصوت بيتسجل من غير ما يتسمع
      src.connect(dest)
      dest.stream.getAudioTracks().forEach(t => stream.addTrack(t))
    } catch { /* من غير صوت */ }
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 800000, audioBitsPerSecond: 64000 })
    const chunks = []
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
    const done = new Promise(res => { rec.onstop = res })
    let raf = 0
    const draw = () => {
      ctx.drawImage(video, 0, 0, w, h)
      status(`جاري ضغط الفيديو… ${Math.min(99, Math.round((video.currentTime / video.duration) * 100))}%`)
      raf = requestAnimationFrame(draw)
    }
    const finished = new Promise((res, rej) => {
      video.onended = res; video.onerror = () => rej(new Error('play'))
      setTimeout(() => rej(new Error('timeout')), (video.duration * 2 + 20) * 1000)
    })
    rec.start(1000)
    await video.play()
    draw()
    try { await finished } finally { cancelAnimationFrame(raf); if (rec.state !== 'inactive') rec.stop() }
    await done
    actx?.close?.()
    const blob = new Blob(chunks, { type: mime.split(';')[0] })
    if (!blob.size || blob.size >= file.size * 0.9) return file
    return new File([blob], 'video.' + (mime.startsWith('video/mp4') ? 'mp4' : 'webm'), { type: blob.type })
  } catch { return file } finally { URL.revokeObjectURL(url); status('') }
}

export async function prepareFile(file, opts) {
  if (file.type.startsWith('image/')) {
    status('جاري ضغط الصورة…')
    const out = await compressImage(file, opts); status(''); return out
  }
  if (file.type.startsWith('video/')) return compressVideo(file)
  return file
}
