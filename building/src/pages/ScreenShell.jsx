import React, { useState } from 'react'

// شاشة قسم: عنوان + (اختياري) تابات فرعية + حالة "هتتحدد بنودها بعدين"
export default function ScreenShell({ title, subtitle, tabs, note }) {
  const [tab, setTab] = useState(tabs ? tabs[0].key : null)
  const cur = tabs ? tabs.find(x => x.key === tab) : null
  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>
      {tabs && (
        <div className="tabs" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          {tabs.map(x => (
            <button key={x.key} type="button" className={tab === x.key ? 'active' : ''} onClick={() => setTab(x.key)}>{x.label}</button>
          ))}
        </div>
      )}
      {cur && cur.render ? (
        <div className="tab-enter" key={tab}>{cur.render()}</div>
      ) : (
      <div className="card card-pad tab-enter" key={tab || 'main'}>
        <div className="empty-state">
          {cur && <h3 style={{ margin: '0 0 6px' }}>{cur.label}</h3>}
          <div>{(cur && cur.note) || note || 'الشاشة جاهزة — البنود والجداول هنتفق عليها بعدين.'}</div>
        </div>
      </div>
      )}
    </div>
  )
}
