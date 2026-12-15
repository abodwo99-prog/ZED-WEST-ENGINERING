import React, { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { toLoginEmail } from '../lib/username'
import { useLoginScreen } from '../lib/theme'
import { parseQrToken, loginWithQrToken, decodeQrFromFile, takePendingQr } from '../lib/qrLogin'
import QrScanner from '../components/QrScanner'
import BpmLogo from '../components/BpmLogo'
import { useLang } from '../lib/i18n'
import oraLogo from '../assets/ora-ivory.png'
import '../lib/oraAuthFx'

function fxCard() { return document.querySelector('.login-card') }
async function fxOk() { try { const c = fxCard(); if (c) await window.OraAuthFx.ok(c) } catch (e) { /* ignore */ } }
async function fxBad(msg) { try { const c = fxCard(); if (c) await window.OraAuthFx.bad(c, { sub: msg || '' }) } catch (e) { /* ignore */ } }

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
  const [hold, setHold] = useState(false) // يمسك التحويل لحد ما حركة الدخول تخلص
  useLoginScreen(!session || hold)
  const [lang, toggleLang] = useLang()

  // دخول من لينك الكود (?qr=...)
  useEffect(() => {
    const t = takePendingQr()
    if (t) qrLogin(t, true)
  }, [])

  if (session && !hold) return <Navigate to="/" replace />

  async function handleSubmit(e) {
    e.preventDefault()
    if (!username.trim() || !password) { setError('اكتب اسم المستخدم والباسورد'); return }
    setBusy(true)
    setError('')
    setHold(true)
    const err = await signIn(toLoginEmail(username), password)
    if (err) {
      const msg = translateAuthError(err.message)
      await fxBad(msg)
      setHold(false)
      setError(msg)
    } else {
      await fxOk()
      setHold(false)
    }
    setBusy(false)
  }

  async function qrLogin(token, silent) {
    setScan(false); setBusy(true); setError(''); setInfo('جارِ تسجيل الدخول بالـ QR…')
    if (!silent) setHold(true)
    try {
      await loginWithQrToken(token)
      if (!silent) { await fxOk(); setHold(false) }
    } catch (e) {
      const msg = (e && e.message) || 'تعذّر تسجيل الدخول بالكود'
      if (!silent) { setInfo(''); await fxBad(msg); setHold(false) }
      setError(msg)
    }
    setInfo(''); setBusy(false)
  }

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

  return (
    <div className="login-wrap">
      <button type="button" className="login-lang" onClick={toggleLang} aria-label="تغيير اللغة" data-no-i18n>🌐 {lang === 'en' ? 'العربية' : 'English (UK)'}</button>
      <form className="login-card" onSubmit={handleSubmit}>
        <div className="login-head">
          <div className="login-logos">
            <img className="ora" src={oraLogo} alt="ORA" />
            <span className="login-sep" />
            <BpmLogo className="zed" />
          </div>
          <div className="login-title">Ora Engineering Department</div>
          <div className="login-sub">Building &amp; Public Maintenance</div>
          <span className="opm-chip">OPM — Ora Property Management</span>
        </div>
        <h3 className="login-h">تسجيل الدخول</h3>
        <div className="form-row">
          <label>اسم المستخدم</label>
          <input id="auth-email" type="text" dir="ltr" autoComplete="username" autoCapitalize="none" value={username} onChange={e => setUsername(e.target.value)} autoFocus />
        </div>
        <div className="form-row">
          <label>الباسورد</label>
          <input id="auth-password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
        </div>
        {info && <div className="auth-info">{info}</div>}
        {error && <div className="login-error">{error}</div>}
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
        <div className="login-note">
          الحسابات بتتعمل من الإدارة بس — لو معاكش حساب كلّم مدير النظام.
        </div>
      </form>
    </div>
  )
}
