import { useEffect, useState } from 'react'

// المظهر الزجاجي (زي Zed East) — شغّال افتراضياً ويتحفظ في المتصفح
const KEY = 'zw_glass'

function readGlass() {
  try { return localStorage.getItem(KEY) !== '0' } catch { return true }
}

export function applyGlass(on) {
  document.body.classList.toggle('glass', on)
}

export function useGlass() {
  const [glass, setGlass] = useState(readGlass)
  useEffect(() => { applyGlass(glass) }, [glass])
  function toggle() {
    setGlass(g => {
      const next = !g
      try { localStorage.setItem(KEY, next ? '1' : '0') } catch { /* ignore */ }
      return next
    })
  }
  return [glass, toggle]
}

// خلفية شاشة الدخول
export function useLoginScreen(active) {
  useEffect(() => {
    applyGlass(readGlass())
    document.body.classList.toggle('on-login', !!active)
    return () => document.body.classList.remove('on-login')
  }, [active])
}

export const ROLE_LABEL = { admin: 'مدير النظام', contractor: 'مقاول', viewer: 'مشاهد' }
