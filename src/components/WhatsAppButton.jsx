import React from 'react'
import { buildWhatsAppLink } from '../lib/whatsapp'

export default function WhatsAppButton({ phone, message, label = 'إرسال واتساب', small = false }) {
  const link = buildWhatsAppLink(phone, message)
  if (!link) return null
  return (
    <a
      href={link}
      target="_blank"
      rel="noreferrer"
      className={`btn ${small ? 'btn-sm' : ''}`}
      style={{ background: '#e7f8ee', color: '#1e8e5a', textDecoration: 'none' }}
    >
      🟢 {label}
    </a>
  )
}
