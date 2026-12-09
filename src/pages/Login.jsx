import React, { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { toLoginEmail } from '../lib/username'
import { useLoginScreen } from '../lib/theme'
import { parseQrToken, loginWithQrToken, decodeQrFromFile, takePendingQr } from '../lib/qrLogin'
import QrScanner from '../components/QrScanner'
import zedLogo from '../assets/zed-west.png'
import oraLogo from '../assets/ora.png'

function translateAuthError(msg = '') {
  if (/invalid login credentials/i.test(msg)) return 'اسم المستخدم أو الباسورد غلط'
  if (/email not confirmed/i.test(msg)) return 'الحساب ده لسه مش متفعّل — كلّم مدير النظام'
  if (/fetch|network/i.test(msg)) return 'مفيش اتصال بالسيرفر، اتأكد من النت وجرّب تاني'
  return 'حصل خطأ: ' + msg
}

export default function Login() {
  const { session, signIn } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [scan, setScan] = useState(false)
  const [info, setInfo] = useState('')
  useLoginScreen(!session)

  async function qrLogin(token) {
    setScan(false); setBusy(true); setError(''); setInfo('جارِ تسجيل الدخول بالـ QR…')
    try {
      await loginWithQrToken(token)
    } catch (e) {
      setError((e && e.message) || 'تعذّر تسجيل الدخول بالكود')
    }
    setInfo(''); setBusy(false)
  }

  // دخول من لينك الكود (?qr=...)
  useEffect(() => {
    const t = takePendingQr()
    if (t) qrLogin(t)
  }, [])

  function onScan(text) {
    const tok = parseQrToken(text)
    if (!tok) return false
    qrLogin(tok)
    return true
  }

  async function onQrFile(e) {
    const file = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!file) return
    const data = await decodeQrFromFile(file)
    const tok = data ? parseQrToken(data) : null
    if (tok) qrLogin(tok)
    else setError('الصورة مفيهاش كود دخول صالح — جرّب صورة أوضح للكود')
  }

  if (session) return <Navigate to="/" replace />

  async function handleSubmit(e) {
    e.preventDefault()
    if (!username.trim() || !password) { setError('اكتب اسم المستخدم والباسورد'); return }
    setBusy(true)
    setError('')
    const err = await signIn(toLoginEmail(username), password)
    if (err) setError(translateAuthError(err.message))
    setBusy(false)
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={handleSubmit}>
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div className="login-logos">
            <img src={zedLogo} alt="ZED West" />
            <span className="login-sep" />
            <img className="ora" src={oraLogo} alt="ORA" />
          </div>
          <div style={{ fontFamily: 'Cairo', fontWeight: 900, fontSize: 16, color: 'var(--ink)', marginTop: 14 }}>ORA SOFT SERVICES</div>
          <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>Operations</div>
          <span className="opm-chip">OPM — Ora Property Management</span>
        </div>
        <h3 style={{ textAlign: 'center', margin: '0 0 16px', fontSize: 16 }}>تسجيل الدخول</h3>
        <div className="form-row">
          <label>اسم المستخدم</label>
          <input id="auth-email" type="text" dir="ltr" autoComplete="username" autoCapitalize="none" value={username} onChange={e => setUsername(e.target.value)} autoFocus />
        </div>
        <div className="form-row">
          <label>الباسورد</label>
          <input id="auth-password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
        </div>
        {info && <div className="auth-info">{info}</div>}
        {error && <div style={{ background: 'var(--coral-light)', color: 'var(--coral)', padding: '9px 12px', borderRadius: 9, fontSize: 12.5, marginBottom: 10 }}>{error}</div>}
        <button className="primary-btn" style={{ width: '100%', justifyContent: 'center' }} disabled={busy}>
          {busy ? '...' : 'دخول'}
        </button>
        {!busy && (
          <>
            <div className="qr-or"><span>أو</span></div>
            {scan ? (
              <>
                <QrScanner onResult={onScan} />
                <label className="ghost-btn file-btn" style={{ display: 'block', textAlign: 'center', marginTop: 10 }}>
                  ⬆️ أو ارفع صورة للكود
                  <input type="file" accept="image/*" onChange={onQrFile} />
                </label>
                <button type="button" className="ghost-btn" style={{ width: '100%', marginTop: 8 }} onClick={() => setScan(false)}>إلغاء</button>
              </>
            ) : (
              <button type="button" className="ghost-btn" style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }} onClick={() => { setError(''); setScan(true) }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><path d="M14 14h3v3M21 14v.01M14 21h7v-4" /></svg>
                الدخول بكود QR
              </button>
            )}
          </>
        )}
        <div style={{ textAlign: 'center', marginTop: 14, fontSize: 12, color: 'var(--text-dim)' }}>
          الحسابات بتتعمل من الإدارة بس — لو معاكش حساب كلّم مدير النظام.
        </div>
      </form>
    </div>
  )
}
