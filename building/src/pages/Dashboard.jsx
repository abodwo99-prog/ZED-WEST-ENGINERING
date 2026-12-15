import React from 'react'

// صفحة فاضية — هتتبني حسب شغل Building & Public Maintenance
export default function Dashboard() {
  return (
    <div>
      <div className="page-header">
        <div>
          <h1>لوحة التحكم</h1>
          <p>Building &amp; Public Maintenance</p>
        </div>
      </div>
      <div className="card card-pad">
        <div className="empty-state">النظام جاهز — لسه مفيش شاشات. ابدأ بتحديد دورة الشغل والأدوار.</div>
      </div>
    </div>
  )
}
