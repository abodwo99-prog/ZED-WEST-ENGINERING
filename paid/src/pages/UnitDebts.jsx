import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'

export default function UnitDebts() {
  const { profile } = useAuth()
  const canPay = ['admin', 'fm_admin'].includes(profile?.role)
  const [rows, setRows] = useState([])
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    const { data } = await supabase.from('unit_debts').select('id, unit_number, case_number, problem_code, amount, requested_on').is('resolved_at', null).order('unit_number').range(0, 4999)
    setRows(Array.isArray(data) ? data : [])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase()
    return t ? rows.filter(r => r.unit_number?.toLowerCase().includes(t) || String(r.case_number).includes(t)) : rows
  }, [rows, q])
  const total = filtered.reduce((s, r) => s + Number(r.amount || 0), 0)
  const units = new Set(filtered.map(r => r.unit_number)).size

  async function paid(r) {
    if (!window.confirm(`تسجيل سداد البند ${r.case_number} (${Number(r.amount).toLocaleString('en-US')} ج)؟`)) return
    const { error } = await supabase.rpc('debt_mark_paid', { p_case: r.case_number })
    if (error) return alert('خطأ: ' + error.message)
    load()
  }

  return (
    <div>
      <div className="page-header"><div><h1>مديونيات الوحدات</h1><p>{units} وحدة — {filtered.length} بند — إجمالي {total.toLocaleString('en-US')} ج</p></div></div>
      <div className="filters"><input placeholder="بحث برقم الوحدة أو Case number" value={q} onChange={e => setQ(e.target.value)} /></div>
      <div className="card" style={{ padding: 0 }}>
        {loading ? <div className="empty">جارِ التحميل...</div> : (
          <table className="table">
            <thead><tr><th>الوحدة</th><th>Case number</th><th>النوع</th><th>المبلغ</th><th>تاريخ الطلب</th>{canPay && <th></th>}</tr></thead>
            <tbody>
              {filtered.map(r => (
                <tr key={r.id}>
                  <td>{r.unit_number}</td><td>{r.case_number}</td><td>{r.problem_code}</td>
                  <td>{Number(r.amount).toLocaleString('en-US')} ج</td><td>{r.requested_on || '—'}</td>
                  {canPay && <td><button className="btn btn-ghost btn-sm" onClick={() => paid(r)}>✔ تم السداد</button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
