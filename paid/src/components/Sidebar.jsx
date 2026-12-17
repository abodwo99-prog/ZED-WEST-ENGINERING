import React from 'react'
import { NavLink } from 'react-router-dom'
import Icon from './icons'
import { ROLES } from '../lib/roles'

export const LINKS = [
  { to: '/', label: 'لوحة التحكم', icon: 'home', roles: ROLES },
  { group: 'Home Maintenance Services', to: '/orders', label: 'طلبات الخدمة المدفوعة', icon: 'orders', roles: ROLES },
  { group: 'Home Maintenance Services', to: '/leakage', label: 'Leakage Compensations', icon: 'capacity', roles: ['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'provider_dispatcher', 'provider_admin', 'opm_site_eng', 'zone_owner'] },
  { to: '/units', label: 'سجل الوحدات', icon: 'home', roles: ['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'opm_site_eng'] },
  { to: '/zone', label: 'شاشة Zone Owner', icon: 'workers', roles: ['admin', 'zone_owner'] },
  { to: '/unpaid-report', label: 'تقرير غير المدفوع', icon: 'reports', roles: ['admin', 'viewer', 'fm_dispatcher', 'fm_admin'] },
  { to: '/capacity', label: 'الطاقة الاستيعابية', icon: 'capacity', roles: ['admin', 'viewer', 'fm_dispatcher', 'provider_dispatcher', 'provider_admin'] },
  { to: '/attendance', label: 'الحضور اليومي', icon: 'attendance', roles: ['admin', 'provider_admin'] },
  { to: '/workers', label: 'العمال', icon: 'workers', roles: ['admin', 'viewer', 'provider_dispatcher', 'provider_admin'] },
  { to: '/contractors', label: 'المقاولون', icon: 'contractors', roles: ['admin', 'viewer'] },
  { to: '/reports', label: 'التقارير', icon: 'reports', roles: ['admin', 'viewer', 'opm_site_eng'] },
  { to: '/order-log', label: 'سجل الطلبات', icon: 'log', roles: ['admin', 'viewer', 'fm_dispatcher', 'fm_admin', 'opm_site_eng'] },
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
  let last = null
  return links.map((l, i) => {
    const isOpen = !l.group || !closed.includes(l.group)
    const head = l.group && l.group !== last
      ? <button key={'g-' + l.group} type="button" className="nav-group" aria-expanded={isOpen} onClick={() => toggle(l.group)}>
          <span>{l.group}</span><span className="nav-chev" style={{ transform: isOpen ? 'rotate(90deg)' : 'none' }}>‹</span>
        </button>
      : null
    last = l.group || null
    return <React.Fragment key={l.to}>{head}{isOpen && <NavItem link={l} size={size} i={i} short={short} onClick={onClick} />}</React.Fragment>
  })
}

export function linksForRole(role) {
  return LINKS.filter(l => l.roles.includes(role))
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
