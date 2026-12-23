import React from 'react'
import { NavLink } from 'react-router-dom'
import Icon from './icons'
import { ROLES, hasAnyRole } from '../lib/roles'

export const LINKS = [
  { to: '/', label: 'لوحة التحكم', icon: 'home', roles: ROLES },
  { group: 'Home Maintenance Services', to: '/orders', label: 'طلبات الخدمة المدفوعة', icon: 'orders', roles: ROLES },
  { group: 'Home Maintenance Services', to: '/leakage', label: 'Leakage Compensations', icon: 'capacity', roles: ['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin', 'opm_site_eng', 'zone_owner'] },
  { group: 'Home Maintenance Services', to: '/units', label: 'سجل الوحدات', icon: 'home', roles: ['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'opm_site_eng'] },
  { group: 'Home Maintenance Services', to: '/unit-debts', label: 'مديونيات الوحدات', icon: 'log', roles: ['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'opm_site_eng'] },
  { group: 'Home Maintenance Services', to: '/zone', label: 'شاشة Zone Owner', icon: 'workers', roles: ['admin', 'zone_owner'], flag: 'zone_access' },
  { group: 'Home Maintenance Services', to: '/order-log', label: 'سجل الطلبات', icon: 'log', roles: ['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'opm_site_eng'] },
  { to: '/capacity', label: 'الطاقة الاستيعابية', icon: 'capacity', roles: ['admin', 'viewer', 'fm_dispatcher', 'provider_dispatcher', 'provider_admin'] },
  { to: '/attendance', label: 'الحضور اليومي', icon: 'attendance', roles: ['admin', 'provider_admin'] },
  { to: '/workers', label: 'العمال', icon: 'workers', roles: ['admin', 'viewer', 'provider_dispatcher', 'provider_admin'] },
  { to: '/contractors', label: 'المقاولون', icon: 'contractors', roles: ['admin', 'viewer'] },
  { to: '/reports', label: 'التقارير', icon: 'reports', roles: ['admin', 'viewer', 'opm_site_eng', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher'] },
  { to: '/specialties', label: 'التخصصات', icon: 'specialties', roles: ['admin'] },
  { to: '/holidays', label: 'الإجازات الرسمية', icon: 'attendance', roles: ['admin'] },
  { to: '/accounts', label: 'الحسابات', icon: 'accounts', roles: ['admin'] },
]

// عنوان القسم بيظهر قبل أول شاشة فيه (الشاشات المتجمعة لازم تكون ورا بعض في LINKS) — بيتفتح ويتقفل بالضغط عليه
const readClosed = () => { try { return JSON.parse(localStorage.getItem('nav-closed') || '[]') } catch { return [] } }

export function NavList({ links, size, onClick, short = false }) {
  const [closed, setClosed] = React.useState(readClosed)
  const toggle = g => setClosed(prev => {
    const next = prev.includes(g) ? prev.filter(x => x !== g) : [...prev, g]
    try { localStorage.setItem('nav-closed', JSON.stringify(next)) } catch { /* ignore */ }
    return next
  })
  const out = []
  let k = 0
  while (k < links.length) {
    const g = links[k].group
    if (!g) { out.push(<NavItem key={links[k].to} link={links[k]} size={size} i={k} short={short} onClick={onClick} />); k++; continue }
    const start = k
    while (k < links.length && links[k].group === g) k++
    const isOpen = !closed.includes(g)
    out.push(
      <div key={'g-' + g} className="nav-block">
        <button type="button" className="nav-group" aria-expanded={isOpen} onClick={() => toggle(g)}>
          <span className="nav-chev" style={{ transform: isOpen ? 'rotate(0deg)' : 'rotate(90deg)' }}>⌄</span>
          <span className="nav-group-title">{g}</span>
          <Icon name="workers" size={size} />
        </button>
        {isOpen && (
          <div className="nav-sub">
            {links.slice(start, k).map((l, n) => <NavItem key={l.to} link={l} size={size} i={start + n} short={short} onClick={onClick} />)}
          </div>
        )}
      </div>
    )
  }
  return out
}

export function linksForRole(role, profile) {
  return LINKS.filter(l => hasAnyRole(role, l.roles) || (l.flag && profile?.[l.flag]))
}

const cls = ({ isActive }) => (isActive ? 'active' : '')

export function NavItem({ link, size = 16, short = false, onClick, i = 0 }) {
  // الاختصار بقى بالـ CSS (عشان الترجمة تشتغل على الاسم الكامل)
  const label = link.label
  return (
    <NavLink to={link.to} end={link.to === '/'} className={cls} onClick={onClick} style={{ '--i': Math.min(i, 16) }}>
      <Icon name={link.icon} size={size} />
      <span className={short ? 'nav-short' : undefined}>{label}</span>
    </NavLink>
  )
}

export default function Sidebar({ links }) {
  return (
    <nav className="sidebar">
      <NavList links={links} />
    </nav>
  )
}
