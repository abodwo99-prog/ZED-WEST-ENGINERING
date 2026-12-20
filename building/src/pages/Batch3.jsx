import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'

const SQL_HINT = ' — اتأكد إنك شغلت 26-batch3.sql'
function useRpc(name, args, deps = []) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const load = () => { supabase.rpc(name, args).then(({ data, error }) => { if (error) setErr(error.message); else { setErr(''); setD(data) } }) }
  useEffect(load, deps) // eslint-disable-line
  return [d, err, load]
}
const Wait = ({ err }) => err
  ? <div className="card card-pad" style={{ color: 'var(--danger, #e5484d)' }}>{'خطأ: ' + err + SQL_HINT}</div>
  : <div className="card card-pad muted">بيحمّل...</div>
const H = ({ children }) => <div style={{ fontWeight: 800, margin: '14px 0 8px' }}>{children}</div>
const money = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })
const dt = s => (s ? new Date(s).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }) : '—')

// ---------- صندوق الاستثناءات ----------
const EX_PATH = { maintenance: '/maintenance', cases: '/service-requests', payments: '/payments' }
export function ExceptionInbox() {
  const [rows, err] = useRpc('exceptions')
  const [open, setOpen] = useState('')
  if (!rows) return <Wait err={err} />
  return (
    <div>
      <H>بيانات ناقصة بتعطّل الدورة</H>
      {rows.length === 0 && <div className="card card-pad">✅ مفيش استثناءات. البيانات كاملة.</div>}
      {rows.map(g => (
        <div key={g.kind} className="card card-pad" style={{ marginBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', cursor: 'pointer', fontWeight: 700 }} onClick={() => setOpen(open === g.kind ? '' : g.kind)}>
            <span>{g.kind}</span><span>{g.n} {open === g.kind ? '▲' : '▼'}</span>
          </div>
          {open === g.kind && (
            <div style={{ marginTop: 8, fontSize: 13 }}>
              {g.rows.map(r => <div key={r.id} style={{ padding: '3px 0' }}>{r.label}</div>)}
              {g.n > g.rows.length && <div className="muted">و {g.n - g.rows.length} كمان...</div>}
              <Link className="btn btn-ghost btn-sm" to={EX_PATH[g.to] || '/'} style={{ marginTop: 6, display: 'inline-block' }}>افتح الشاشة</Link>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

// ---------- دفتر الخامات ----------
export function MaterialLedger() {
  const [m, err] = useRpc('material_ledger')
  if (!m) return <Wait err={err} />
  return (
    <div>
      <H>تكلفة الخامات من الشغلانات المقفولة</H>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10, marginBottom: 12 }}>
        {[['قبل الضريبة', money(m.total_before)], ['بعد الضريبة 14%', money(m.total_after)], ['اتقفلت بخامات', m.material_closures], ['اتقفلت بعمالة', m.manpower_closures]].map(([l, v]) => (
          <div key={l} className="card card-pad" style={{ textAlign: 'center' }}><div style={{ fontSize: 24, fontWeight: 800 }}>{v}</div><div className="muted" style={{ fontSize: 12 }}>{l}</div></div>
        ))}
      </div>
      <H>لكل مبنى</H>
      {m.by_building.length === 0 && <div className="card card-pad muted">لسه مفيش شغلانات اتقفلت بخامات. التكاليف هتظهر هنا مع القفل.</div>}
      {m.by_building.map(b => (
        <div key={b.building} className="card card-pad" style={{ marginBottom: 6, display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
          <b>{b.building}</b><span>{money(b.after)} جنيه (قبل الضريبة {money(b.before)}) · {b.closures} قفل</span>
        </div>
      ))}
    </div>
  )
}

// ---------- Pipeline ----------
const STAGE_LABEL = {
  not_started: 'لم يبدأ', in_progress: 'جاري', case_study: 'دراسة', pending_customer: 'مستني العميل', pending_approval: 'مستني موافقة', pending_cm: 'مستني CM',
  approved_cm: 'CM موافق', pending_sub: 'مستني مقاول', needs_confirm: 'محتاج تأكيد', done: 'تمت', verified: 'اتحقق', closed: 'مقفول',
  not_submitted: 'لم يُقدَّم', pr: 'PR', po_draft: 'PO مسودة', po_confirmed: 'PO مؤكد', invoiced: 'فاتورة', submitted: 'مُقدَّم', paid: 'مدفوع',
  request: 'طلب', quoted: 'اتسعّر', approved: 'موافق', executing: 'تنفيذ', open: 'مفتوح',
}
const PIPE_PATH = { leak: '/leakages', sr: '/service-requests', pqa: '/dlp-pqa', dlp: '/dlp-pqa', pay: '/payments', quote: '/payments', cm: '/maintenance' }
export function PipelineView() {
  const [p, err] = useRpc('pipeline')
  if (!p) return <Wait err={err} />
  return (
    <div>
      <H>الشغل واقف فين وبيعلق فين</H>
      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>الأحمر = بنود عدّت مهلة المرحلة (حالات 14 يوم بدون حركة، عروض 7 أيام، الدفع حسب مهلة كل مرحلة، CM بعد ميعاده).</div>
      {p.map(pl => {
        const stages = pl.stages.filter(s => s.count > 0 || ['pay', 'quote', 'cm'].includes(pl.key))
        const max = Math.max(1, ...pl.stages.map(s => s.count))
        const stuck = pl.stages.reduce((a, s) => a + s.stuck, 0)
        const worst = pl.stages.filter(s => s.stuck > 0).sort((a, b) => b.stuck - a.stuck)[0]
        return (
          <div key={pl.key} className="card card-pad" style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
              <Link to={PIPE_PATH[pl.key]} style={{ fontWeight: 800, color: 'inherit' }}>{pl.title} ({pl.total}) ›</Link>
              <span style={{ fontSize: 13, color: stuck ? '#e5484d' : 'inherit' }}>{stuck ? `${stuck} عالق` : '✓ مفيش عالق'}</span>
            </div>
            {worst && <div className="muted" style={{ fontSize: 12, margin: '4px 0' }}>أكتر مرحلة بتعلّق فيها: {STAGE_LABEL[worst.key] || worst.key} ({worst.stuck}، متوسط الانتظار {worst.avg_wait} يوم)</div>}
            {stages.length === 0 && <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>لا يوجد بنود.</div>}
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingTop: 8 }}>
              {stages.map((s, i) => (
                <React.Fragment key={s.key}>
                  {i > 0 && <span className="muted" style={{ alignSelf: 'center' }}>←</span>}
                  <div style={{ minWidth: 84, textAlign: 'center', padding: 8, borderRadius: 8, background: 'rgba(255,255,255,.04)', outline: s.stuck ? '1px solid rgba(229,72,77,.6)' : 'none' }}>
                    <div style={{ fontSize: 11 }} className="muted">{STAGE_LABEL[s.key] || s.key}</div>
                    <div style={{ fontSize: 22, fontWeight: 800 }}>{s.count}</div>
                    <div style={{ height: 4, borderRadius: 2, background: s.stuck ? '#e5484d' : 'var(--accent, #f08a3c)', width: Math.max(4, (s.count / max) * 100) + '%', margin: '0 auto' }} />
                    {s.stuck > 0 && <div style={{ fontSize: 11, color: '#e5484d' }}>{s.stuck} عالق</div>}
                  </div>
                </React.Fragment>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ---------- سبب خرق المهلة ----------
const REASONS = { customer_access: 'العميل مش متاح', material: 'خامة غير متوفرة', approval: 'مستني موافقة', contractor: 'تأخير مقاول', manpower: 'نقص عمالة', quotation: 'تأخير عرض سعر', dependency: 'مرتبط بـ CM / DLP', wrong_class: 'تصنيف غلط', other: 'أخرى' }
const TYPE_LABEL = { cm: 'CM', case: 'حالة', pay: 'دفع', quote: 'عرض سعر' }
export function BreachReasons() {
  const [d, err, load] = useRpc('breach_list')
  const [sel, setSel] = useState({})
  const [note, setNote] = useState({})
  const [msg, setMsg] = useState('')
  if (!d) return <Wait err={err} />
  const save = async it => {
    const key = it.type + it.id
    if (!sel[key]) { setMsg('اختار السبب الأول'); return }
    const { data, error } = await supabase.rpc('save_breach', { p_type: it.type, p_id: it.id, p_reason: sel[key], p_note: note[key] || null })
    setMsg(error ? error.message : `اتسجّل. الخطوة الجاية: ${data}`)
    if (!error) load()
  }
  return (
    <div>
      <H>المتأخر دلوقتي — اختار السبب والنظام يقولك الخطوة الجاية</H>
      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>● عدّى المهلة · ●● ضعف المهلة · ●●● ثلاث أضعاف المهلة (الأخطر فوق)</div>
      {msg && <div className="card card-pad" style={{ marginBottom: 8 }}>{msg}</div>}
      {d.items.length === 0 && <div className="card card-pad">✅ مفيش حاجة متأخرة.</div>}
      {d.items.map(it => {
        const key = it.type + it.id
        return (
          <div key={key} className="card card-pad" style={{ marginBottom: 8 }}>
            <div style={{ fontWeight: 700, fontSize: 13 }}><span style={{ color: it.tier >= 3 ? '#e5484d' : it.tier === 2 ? '#f08a3c' : 'inherit' }}>{'●'.repeat(it.tier)}</span> [{TYPE_LABEL[it.type]}] {it.label}</div>
            <div className="muted" style={{ fontSize: 12 }}>ميعاده: {dt(it.due)}</div>
            {it.reason && <div style={{ fontSize: 13, marginTop: 4 }}>آخر سبب: <b>{REASONS[it.reason]}</b> ← {it.route}{it.note ? ` (${it.note})` : ''}</div>}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              <select value={sel[key] || ''} onChange={e => setSel({ ...sel, [key]: e.target.value })} style={{ width: 170 }}>
                <option value="">— السبب —</option>
                {Object.entries(REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <input placeholder="ملاحظة (إجبارية لـ أخرى)" value={note[key] || ''} onChange={e => setNote({ ...note, [key]: e.target.value })} style={{ flex: 1, minWidth: 140 }} />
              <button className="btn btn-primary btn-sm" onClick={() => save(it)}>حفظ</button>
            </div>
          </div>
        )
      })}
      {d.by_reason.length > 0 && (<><H>الأسباب الأكتر تكراراً</H>
        {d.by_reason.map(r => <div key={r.reason} className="card card-pad" style={{ marginBottom: 6, display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><span>{REASONS[r.reason]}</span><b>{r.n}</b></div>)}</>)}
    </div>
  )
}

// ---------- مراجعة SR ----------
const DECISIONS = { keep: 'ما زالت سارية', escalate: 'تصعيد', close_candidate: 'خلصانة ومحتاجة قفل', needs_info: 'مستنية العميل', needs_visit: 'محتاجة زيارة', duplicate: 'مكررة', out_of_scope: 'خارج نطاقنا', wrong_category: 'تصنيف غلط' }
const KIND = { leak: 'تسريب', sr: 'SR', pqa: 'PQA', dlp: 'DLP' }
export function ReviewQueue() {
  const [kind, setKind] = useState('sr')
  const [rows, err, load] = useRpc('review_queue', { p_kind: kind || null }, [kind])
  const [sel, setSel] = useState({})
  const [note, setNote] = useState({})
  const [msg, setMsg] = useState('')
  if (!rows) return <Wait err={err} />
  const save = async c => {
    if (!sel[c.id]) { setMsg('اختار قرار المراجعة'); return }
    const { error } = await supabase.rpc('case_review', { p_id: c.id, p_decision: sel[c.id], p_note: note[c.id] || null })
    setMsg(error ? error.message : 'اتسجّلت المراجعة')
    if (!error) load()
  }
  return (
    <div>
      <H>الحالات المفتوحة اللي محتاجة مراجعة (ما اتراجعتش من أسبوع)</H>
      <select value={kind} onChange={e => setKind(e.target.value)} style={{ width: 150, marginBottom: 10 }}>
        <option value="">الكل</option>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      {msg && <div className="card card-pad" style={{ marginBottom: 8 }}>{msg}</div>}
      {rows.length === 0 && <div className="card card-pad">✅ كله اتراجع.</div>}
      {rows.map(c => (
        <div key={c.id} className="card card-pad" style={{ marginBottom: 8 }}>
          <div style={{ fontWeight: 700, fontSize: 13 }}>{KIND[c.kind]}-{c.case_no} — {c.building || '—'} {c.unit || ''}</div>
          <div style={{ fontSize: 13 }}>{c.description}</div>
          <div className="muted" style={{ fontSize: 12 }}>عمرها {c.age_days} يوم · واقفة {c.waiting_days} يوم{c.next_action ? ` · الخطوة: ${c.next_action}` : ''}{c.awaiting ? ` · مستني: ${c.awaiting}` : ''}{c.review_status ? ` · آخر قرار: ${DECISIONS[c.review_status]}` : ''}</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            <select value={sel[c.id] || ''} onChange={e => setSel({ ...sel, [c.id]: e.target.value })} style={{ width: 160 }}>
              <option value="">— قرار المراجعة —</option>{Object.entries(DECISIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input placeholder="ملاحظة" value={note[c.id] || ''} onChange={e => setNote({ ...note, [c.id]: e.target.value })} style={{ flex: 1, minWidth: 140 }} />
            <button className="btn btn-primary btn-sm" onClick={() => save(c)}>حفظ</button>
          </div>
        </div>
      ))}
    </div>
  )
}

// ---------- سجل التعديلات ----------
const TABLES = { cm_requests: 'شغلانات CM', fm_cases: 'الحالات (تسريب/SR/PQA/DLP)', pay_requests: 'طلبات الدفع', quotations: 'عروض الأسعار', tracker_items: 'التراكر', work_orders: 'أوامر الشغل' }
const ACT = { insert: 'إضافة', update: 'تعديل', delete: 'حذف' }
const SKIP = ['stage_since', 'last_movement_at']
export function AuditHistory() {
  const [t, setT] = useState('fm_cases')
  const [rows, err] = useRpc('recent_changes', { p_table: t }, [t])
  return (
    <div>
      <H>مين غيّر إيه ومتى</H>
      <select value={t} onChange={e => setT(e.target.value)} style={{ width: 240, marginBottom: 10 }}>
        {Object.entries(TABLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      {!rows ? <Wait err={err} /> : rows.length === 0 ? <div className="card card-pad muted">مفيش تعديلات متسجّلة لسه. بتتسجّل من لحظة تشغيل الملف 26.</div> : rows.map((r, i) => {
        const keys = Object.keys(r.new || r.old || {}).filter(k => !SKIP.includes(k)).slice(0, 8)
        return (
          <div key={i} className="card card-pad" style={{ marginBottom: 6, fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{ACT[r.action]} — {r.by}</b><span className="muted">{dt(r.at)}</span></div>
            {r.action === 'update' && keys.map(k => <div key={k} className="muted" style={{ fontSize: 12 }}>{k}: {String(r.old?.[k] ?? '—')} ← {String(r.new?.[k] ?? '—')}</div>)}
            {r.action === 'insert' && <div className="muted" style={{ fontSize: 12 }}>سجل جديد</div>}
            {r.action === 'delete' && <div className="muted" style={{ fontSize: 12 }}>اتحذف</div>}
          </div>
        )
      })}
    </div>
  )
}

// ---------- نشاط آخر 14 يوم + تقادم الفواتير ----------
export function ActivityInvoices() {
  const [a, err] = useRpc('activity_14d')
  const [inv, err2] = useRpc('invoice_aging')
  if (!a || !inv) return <Wait err={err || err2} />
  const series = [['cm_new', 'شغلانات CM جديدة'], ['cm_closed', 'CM اتقفل'], ['case_moves', 'حركات الحالات'], ['ppm_done', 'PPM اتنفذ'], ['paid', 'مدفوعات']]
  const max = Math.max(1, ...a.map(d => d.cm_new + d.cm_closed + d.case_moves + d.ppm_done + d.paid))
  return (
    <div>
      <H>النشاط في آخر 14 يوم</H>
      <div className="card card-pad" style={{ marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 110 }}>
          {a.map(d => {
            const t = d.cm_new + d.cm_closed + d.case_moves + d.ppm_done + d.paid
            return <div key={d.day} title={`${d.day}: ${t}`} style={{ flex: 1, textAlign: 'center' }}>
              <div style={{ height: Math.max(3, (t / max) * 90), background: 'var(--accent, #f08a3c)', borderRadius: 3 }} />
              <div className="muted" style={{ fontSize: 10 }}>{d.day.slice(8)}</div></div>
          })}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10 }}>
        {series.map(([k, l]) => <div key={k} className="card card-pad" style={{ textAlign: 'center' }}><div style={{ fontSize: 22, fontWeight: 800 }}>{a.reduce((x, d) => x + d[k], 0)}</div><div className="muted" style={{ fontSize: 12 }}>{l}</div></div>)}
      </div>
      <H>تقادم الفواتير (مفوتر ولسه مدفعش)</H>
      {inv.buckets.length === 0 && <div className="card card-pad muted">مفيش فواتير معلّقة.</div>}
      {inv.buckets.map(b => <div key={b.bucket} className="card card-pad" style={{ marginBottom: 6, display: 'flex', justifyContent: 'space-between', fontSize: 13 }}><b>{b.bucket}</b><span>{b.n} فاتورة · {money(b.amount)} جنيه</span></div>)}
      {inv.total_n > 0 && <div className="muted" style={{ fontSize: 12 }}>الإجمالي: {inv.total_n} فاتورة — {money(inv.total_amount)} جنيه بعد الضريبة</div>}
    </div>
  )
}
