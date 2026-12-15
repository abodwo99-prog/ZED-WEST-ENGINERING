import React, { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { toLoginEmail } from '../lib/username'
import { useLoginScreen } from '../lib/theme'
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
  const [hold, setHold] = useState(false) // يمسك التحويل لحد ما حركة الدخول تخلص
  useLoginScreen(!session || hold)
  const [lang, toggleLang] = useLang()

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
        {error && <div className="login-error">{error}</div>}
        <button className="primary-btn" style={{ width: '100%', justifyContent: 'center' }} disabled={busy}>
          {busy ? '...' : 'دخول'}
        </button>
        <div className="login-note">
          الحسابات بتتعمل من الإدارة بس — لو معاكش حساب كلّم مدير النظام.
        </div>
      </form>
    </div>
  )
}
