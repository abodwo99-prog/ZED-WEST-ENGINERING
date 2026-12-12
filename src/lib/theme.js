import { useEffect, useState } from 'react'

// ثيمين بس: dark (الافتراضي) و light — بيتحفظ في المتصفح
const KEY = 'zw_theme'

export function readTheme() {
  try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark' } catch { return 'dark' }
}

export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme)
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', theme === 'light' ? '#f8f3ea' : '#0f0d0b')
}

export function useTheme() {
  const [theme, setTheme] = useState(readTheme)
  useEffect(() => { applyTheme(theme) }, [theme])
  function toggle() {
    setTheme(t => {
      const next = t === 'light' ? 'dark' : 'light'
      try { localStorage.setItem(KEY, next) } catch { /* ignore */ }
      return next
    })
  }
  return [theme, toggle]
}

// علامة شاشة الدخول على الـ body
export function useLoginScreen(active) {
  useEffect(() => {
    applyTheme(readTheme())
    document.body.classList.toggle('on-login', !!active)
    return () => document.body.classList.remove('on-login')
  }, [active])
}

export const ROLE_LABEL = { admin: 'مدير النظام', contractor: 'مقاول', viewer: 'مشاهد' }
