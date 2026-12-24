import React from 'react'

// جدول مديونيات وحدة بند بند + الإجمالي
export default function DebtTable({ debts, title }) {
  const list = Array.isArray(debts) ? debts : []
  if (!list.length) return null
  const total = list.reduce((s, d) => s + Number(d.amount || 0), 0)
  return (
    <div className="alert alert-bad" style={{ marginBottom: 14 }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>💰 {title || 'الوحدة دي عليها مديونية قديمة'} — الإجمالي {total.toLocaleString('en-US')} ج</div>
      <table style={{ width: '100%', fontSize: 13 }}>
        <thead><tr><th style={{ textAlign: 'start' }}>Case number (SR)</th><th style={{ textAlign: 'start' }}>النوع</th><th style={{ textAlign: 'start' }}>المبلغ</th><th style={{ textAlign: 'start' }}>تاريخ الطلب</th></tr></thead>
        <tbody>
          {list.map(d => (
            <tr key={d.id}>
              <td>{d.case_number}</td><td>{d.problem_code}</td>
              <td>{Number(d.amount).toLocaleString('en-US')} ج</td><td>{d.requested_on || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
