import React, { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useTheme, ROLE_LABEL } from '../lib/theme'
import Sidebar, { NavItem, linksForRole } from './Sidebar'
import NotificationBell from './NotificationBell'
import MediaCleanupCard from './MediaCleanupCard'
import UploadStatus from './UploadStatus'
import Icon from './icons'
import ZedWestLogo from './ZedWestLogo'
import { useLang } from '../lib/i18n'
import { isProviderRole } from '../lib/roles'
import oraLogo from '../assets/ora-ivory.png'

function todayLabel() {
  return new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

// الجداول على الموبايل بتتحول لكروت: كل خلية ليها عنوانها (زي Zed East)
function enhanceTables(root) {
  if (!root) return
  root.querySelectorAll('table').forEach(t => {
    const heads = Array.from(t.querySelectorAll('thead th')).map(th => th.textContent.trim())
    if (!heads.length) return
    t.classList.add('rtable')
    t.querySelectorAll('tbody tr').forEach(tr => {
      const tds = Array.from(tr.children)
      if (tds.length === 1 && tds[0].colSpan > 1) { tr.classList.add('empty-row'); return }
      tds.forEach((td, i) => { if (!td.hasAttribute('data-label')) td.setAttribute('data-label', heads[i] || '') })
    })
  })
}

// دخول تدريجي للعناصر
function introMotion(root) {
  if (!root) return
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  root.querySelectorAll('.page-header, .stat-card, .card').forEach((el, i) => {
    if (i > 40) return
    el.style.setProperty('--i', Math.min(i, 12))
    el.classList.remove('g-rise'); void el.offsetWidth; el.classList.add('g-rise')
  })
}

export default function AppShell({ children }) {
  const { profile, signOut } = useAuth()
  const [theme, toggleTheme] = useTheme()
  const isLight = theme === 'light'
  const [lang, toggleLang] = useLang()
  const isEn = lang === 'en'
  // تغيير اللغة: نعيد رسم الصفحة عشان التواريخ والأرقام تتظبط
  function switchLang() { toggleLang(); setRefreshKey(k => k + 1) }
  const [drawer, setDrawer] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const location = useLocation()
  const bodyRef = useRef(null)
  const shellRef = useRef(null)
  const links = linksForRole(profile?.role)
  const many = links.length > 5
  const primary = many ? links.slice(0, 4) : links
  const moreActive = many && !primary.some(l => (l.to === '/' ? location.pathname === '/' : location.pathname.startsWith(l.to)))
  const name = profile?.full_name || ''
  const roleLabel = (ROLE_LABEL[profile?.role] || '') + (isProviderRole(profile?.role) && profile?.contractors?.name ? ' — ' + profile.contractors.name : '')
  const hr = new Date().getHours()

  useEffect(() => { setDrawer(false) }, [location.pathname])
  useEffect(() => { introMotion(bodyRef.current) }, [location.pathname, refreshKey])

  useEffect(() => {
    const el = shellRef.current
    if (!el) return
    enhanceTables(el)
    const mo = new MutationObserver(() => enhanceTables(el))
    mo.observe(el, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [])

  return (
    <>
      <div className="topbar">
        <button className="tb-menu" title="القائمة" onClick={() => setDrawer(true)}><Icon name="menu" size={20} stroke={2.2} /></button>
        <div className="brand">
          <div className="brand-logos">
            <img className="ora" src={oraLogo} alt="ORA" />
            <span className="sep" />
            <ZedWestLogo className="zed" />
          </div>
          <div className="brand-text"><div className="t1">Ora Engineering Department</div><div className="t2">Zed West</div></div>
        </div>
        <div className="tb-date" style={{ fontSize: 12 }}><Icon name="clock" size={13} /> {todayLabel()}</div>
        <div className="tb-right" style={{ display: 'flex', alignItems: 'center', gap: 10, position: 'relative' }}>
          <button id="lang-btn" className="tb-btn lang-btn" title={isEn ? 'العربية' : 'English (UK)'} aria-label="تغيير اللغة" onClick={switchLang} data-no-i18n>{isEn ? 'ع' : 'EN'}</button>
          <button id="theme-btn" className="tb-btn" title={isLight ? 'الوضع الداكن' : 'الوضع الفاتح'} aria-label="تبديل الثيم" onClick={toggleTheme}><Icon name={isLight ? 'moon' : 'sun'} size={15} /></button>
          <button id="refresh-btn" className="tb-btn" title="تحديث البيانات" onClick={() => setRefreshKey(k => k + 1)}><Icon name="refresh" size={15} /></button>
          <NotificationBell />
          <span className="role-badge">{ROLE_LABEL[profile?.role] || profile?.role}</span>
          <span className="tb-name" style={{ fontSize: 12 }}>{name}</span>
          <button className="tb-btn" title="تسجيل الخروج" onClick={signOut}><Icon name="x" size={13} /></button>
        </div>
      </div>

      <UploadStatus />
      <div className="shell" ref={shellRef}>
        <Sidebar links={links} />
        <div className="content tab-enter" id="tab-body" ref={bodyRef} key={location.pathname + '#' + refreshKey}>
          <div className="card greet-card" style={{ padding: '10px 14px', marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 900, fontSize: 14.5 }}>{hr < 12 ? 'صباح الخير' : 'مساء الخير'} يا {name} 👋</span>
            <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>{todayLabel()}</span>
          </div>
          {location.pathname === '/' && <MediaCleanupCard />}
          <div>{children}</div>
        </div>
      </div>

      <nav className="bottom-nav">
        {primary.map((l, i) => <NavItem key={l.to} link={l} size={20} short i={i} />)}
        {many && (
          <button id="more-btn" className={moreActive ? 'active' : ''} onClick={() => setDrawer(true)}>
            <Icon name="menu" size={20} stroke={2.2} /><span>المزيد</span>
          </button>
        )}
      </nav>

      <div className={'drawer-bg' + (drawer ? ' open' : '')} onClick={() => setDrawer(false)} />
      <aside className={'drawer' + (drawer ? ' open' : '')}>
        <div className="drawer-head">
          <div>
            <div style={{ fontWeight: 900, fontSize: 15 }}>{name}</div>
            <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>{roleLabel}</div>
          </div>
          <button className="tb-menu" style={{ display: 'inline-flex' }} onClick={() => setDrawer(false)}>✕</button>
        </div>
        <div className="drawer-list">
          {links.map((l, i) => <NavItem key={l.to} link={l} size={20} i={i} onClick={() => setDrawer(false)} />)}
        </div>
        <div className="drawer-foot">
          <button className="ghost-btn" style={{ width: '100%', justifyContent: 'center', marginBottom: 8 }} onClick={toggleTheme}>
            <Icon name={isLight ? 'moon' : 'sun'} size={15} /> {isLight ? 'الوضع الداكن' : 'الوضع الفاتح'}
          </button>
          <button className="ghost-btn" style={{ width: '100%', justifyContent: 'center', marginBottom: 8 }} onClick={switchLang} data-no-i18n>
            🌐 {isEn ? 'العربية' : 'English (UK)'}
          </button>
          <button className="ghost-btn danger" style={{ width: '100%', justifyContent: 'center' }} onClick={signOut}>تسجيل الخروج</button>
        </div>
      </aside>
    </>
  )
}
