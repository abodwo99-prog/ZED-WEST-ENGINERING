import React, { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { toLoginEmail } from '../lib/username'

export default function Login() {
  const { session, signIn } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (session) return <Navigate to="/" replace />

  async function handleSubmit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const err = await signIn(toLoginEmail(username), password)
    if (err) setError('بيانات الدخول غير صحيحة، حاول مرة أخرى.')
    setBusy(false)
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="display">نظام إدارة طلبات الإصلاح</div>
        <div className="amber-rule" />
        {error && <div className="alert alert-bad">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label>اسم المستخدم</label>
            <input type="text" dir="ltr" autoComplete="username" autoCapitalize="none" value={username} onChange={e => setUsername(e.target.value)} required autoFocus />
          </div>
          <div className="field">
            <label>كلمة المرور</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} required />
          </div>
          <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={busy}>
            {busy ? 'جارِ الدخول...' : 'تسجيل الدخول'}
          </button>
        </form>
      </div>
    </div>
  )
}
