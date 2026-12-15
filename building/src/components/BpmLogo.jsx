import React from 'react'

// شعار نصي مؤقت للقسم — غيّره بشعارك لما يجهز
export default function BpmLogo({ className = '' }) {
  return (
    <span className={'zw-logo ' + className} role="img" aria-label="Building & Public Maintenance" data-no-i18n>
      <span>BUILDING</span><span style={{ opacity: .6 }}>&amp;</span><span>PUBLIC MAINTENANCE</span>
    </span>
  )
}
