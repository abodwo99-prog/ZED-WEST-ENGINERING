import React, { useEffect, useState } from 'react'
import { supabase, logAction } from '../lib/supabaseClient'
import WorkerActions from '../components/WorkerActions'
import { useAuth } from '../context/AuthContext'
import { isProviderRole, hasAnyRole } from '../lib/roles'

const today = () => new Date().toISOString().slice(0, 10)

export default function Attendance() {
  const { profile } = useAuth()
  const [workers, setWorkers] = useState([])
  const [attendance, setAttendance] = useState({}) // worker_id -> row
  const [loading, setLoading] = useState(true)
  const [specialties, setSpecialties] = useState([])
  const canEdit = hasAnyRole(profile?.role, ['admin', 'provider_admin'])

  async function load() {
    setLoading(true)
    let query = supabase.from('workers').select('id, name, code, specialty_id, specialties(name), contractor_id, contractors(name)').eq('active', true)
    if (isProviderRole(profile?.role)) query = query.eq('contractor_id', profile.contractor_id)
    const { data: w } = await query
    setWorkers(w || [])
    const { data: sp } = await supabase.from('specialties').select('id, name').eq('active', true).order('name')
    setSpecialties(sp || [])

    const { data: a } = await supabase.from('attendance').select('*').eq('attendance_date', today())
    const map = {}
    ;(a || []).forEach(row => { map[row.worker_id] = row })
    setAttendance(map)
    setLoading(false)
  }

  useEffect(() => { load() }, [profile])

  async function setStatus(workerId, status) {
    const existing = attendance[workerId]
    const payload = {
      worker_id: workerId,
      attendance_date: today(),
      status,
      confirmed_at: new Date().toISOString(),
      confirmed_by: profile.id,
    }
    const { data, error } = existing
      ? await supabase.from('attendance').update(payload).eq('id', existing.id).select().single()
      : await supabase.from('attendance').upsert(payload, { onConflict: 'worker_id,attendance_date' }).select().single()

    if (!error) {
      setAttendance(prev => ({ ...prev, [workerId]: data }))
      // تحديث حالة تشغيل العامل تلقائياً بناءً على الحضور
      await supabase.from('workers').update({
        work_status: status === 'present' ? 'available' : 'unavailable',
      }).eq('id', workerId).eq('work_status', status === 'present' ? 'unavailable' : 'available')
      logAction(profile.id, 'attendance_confirmed', { worker_id: workerId, status })
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>الحضور اليومي</h1>
          <p>{new Date().toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>العامل</th><th>التخصص</th>{profile?.role === 'admin' && <th>المقاول</th>}<th>الحالة</th><th>وقت التأكيد</th><th></th></tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={6} className="muted" style={{ padding: 20 }}>جارِ التحميل...</td></tr>}
              {!loading && workers.length === 0 && <tr><td colSpan={6}><div className="empty-state">لا يوجد عمال</div></td></tr>}
              {workers.map(w => {
                const a = attendance[w.id]
                return (
                  <tr key={w.id}>
                    <td style={{ fontWeight: 600 }}>{w.name}</td>
                    <td>{w.specialties?.name}</td>
                    {profile?.role === 'admin' && <td>{w.contractors?.name}</td>}
                    <td>
                      {a?.status === 'present' && <span className="badge badge-capacity-green">حاضر</span>}
                      {a?.status === 'absent' && <span className="badge badge-capacity-red">غائب</span>}
                      {(!a || a.status === 'not_recorded') && <span className="badge" style={{ background: 'var(--sand)', color: 'var(--text-dim)' }}>لم يُسجل</span>}
                    </td>
                    <td className="muted">{a?.confirmed_at ? new Date(a.confirmed_at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                    <td style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button className="btn btn-sm btn-ghost" style={{ borderColor: 'var(--good)', color: 'var(--good)' }} onClick={() => setStatus(w.id, 'present')}>حاضر</button>
                      <button className="btn btn-sm btn-ghost" style={{ borderColor: 'var(--bad)', color: 'var(--bad)' }} onClick={() => setStatus(w.id, 'absent')}>غائب</button>
                      {canEdit && <WorkerActions worker={w} specialties={specialties} onDone={load} />}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
