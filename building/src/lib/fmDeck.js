// مولّد تقرير FM الشهري (PowerPoint) — نفس تصميم تقرير Soft Services (كحلي + دهبي + كروت كريمي)
// بيستخدم نفسه في الموقع (بيانات حية) وفي توليد النسخة الفاضية (data = null).
const NAVY = '14213D', GOLD = 'B8924A', BLUE = '2F4B7C', GREEN = '3E8E7E', RED = 'C0504D', CREAM = 'F4F1EA', GREY = '555555', MUTE = '7A8CA5', PALE = 'C9D1E0'
const FONT = 'Calibri'
const ACCENTS = [GOLD, BLUE, GREEN, GOLD, RED, BLUE]

const PRIORITY = { emergency: 'Emergency', p1: 'Priority 1', p2: 'Priority 2', long: 'Long term' }
const STATUS = {
  not_started: 'Not started', in_progress: 'In progress', case_study: 'Case study', pending_customer: 'Pending customer', pending_approval: 'Pending approval',
  pending_cm: 'Pending CM', approved_cm: 'Approved CM', pending_sub: 'Pending sub.', needs_confirm: 'Needs confirm', done: 'Done', verified: 'Verified', closed: 'Closed',
}
const SOURCE = { 'فحص CM': 'CM inspection', 'قسم تاني': 'Other dept.', 'عميل': 'Client', 'حضور شخصي': 'Walk-in', 'كول سنتر': 'Call center', 'تليفون': 'Phone', 'تطبيق الموبايل': 'Mobile app' }
const PAYSTAGE = { not_submitted: 'Not submitted', pr: 'PR', po_draft: 'PO draft', po_confirmed: 'PO confirmed', invoiced: 'Invoiced', submitted: 'Submitted', paid: 'Paid' }
const QSTAGE = { request: 'Request', quoted: 'Quoted', approved: 'Approved', pr: 'PR', po_draft: 'PO draft', po_confirmed: 'PO confirmed', executing: 'Executing', invoiced: 'Invoiced', paid: 'Paid' }
const REASON = { customer_access: 'customer access', material: 'material unavailable', approval: 'awaiting approval', contractor: 'contractor delay', manpower: 'manpower', quotation: 'quotation delay', dependency: 'CM / DLP dependency', wrong_class: 'wrong classification', other: 'other' }

const pl = (n, w, ws) => `${n} ${Number(n) === 1 ? w : (ws || w + 's')}`
const n0 = v => Number(v || 0)
const fmt = v => n0(v).toLocaleString('en-US', { maximumFractionDigits: 0 })
const pct = (a, b) => (n0(b) > 0 ? Math.round((n0(a) / n0(b)) * 100) : null)
const pctTxt = v => (v == null ? '—' : v + '%')
const monthName = d => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

const blankCats = (n, prefix = 'Item') => Array.from({ length: n }, (_, i) => `${prefix} ${i + 1}`)
const toChart = (rows, key = 'k', val = 'n', map = x => x, fallback = 4) =>
  rows && rows.length ? { labels: rows.map(r => map(r[key])), values: rows.map(r => n0(r[val])) } : { labels: blankCats(fallback), values: Array(fallback).fill(0) }

export function buildDeck(PptxGenJS, data, opts = {}) {
  const blank = !data
  const d = data || {}
  const cur = d.cur || {}, prev = d.prev || {}
  const ppm = cur.ppm || {}, cm = cur.cm || {}, sr = cur.sr || {}, leak = cur.leak || {}, cs = cur.csat || {}
  const month = d.month || opts.month || new Date().toISOString().slice(0, 8) + '01'
  const label = blank ? 'Month YYYY' : monthName(month)
  const generated = blank ? 'DD Month YYYY' : new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const dash = v => (blank ? '—' : v)

  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_16x9'
  pptx.title = `FM Monthly Report — ${label}`
  pptx.company = 'ORA'
  let no = 0

  const slide = (title, takeaway) => {
    const s = pptx.addSlide(); no += 1
    s.background = { color: 'FFFFFF' }
    s.addShape('rect', { x: 0, y: 0, w: 10, h: 0.75, fill: { color: NAVY }, line: { color: NAVY, width: 0 } })
    s.addShape('rect', { x: 0, y: 0.75, w: 10, h: 0.03, fill: { color: GOLD }, line: { color: GOLD, width: 0 } })
    s.addText(title, { x: 0.5, y: 0.12, w: 9, h: 0.5, fontFace: FONT, fontSize: 20, bold: true, color: 'FFFFFF', margin: 0, valign: 'middle' })
    if (takeaway !== undefined) {
      s.addShape('rect', { x: 0.5, y: 4.55, w: 9, h: 0.55, fill: { color: NAVY }, line: { color: NAVY, width: 0 } })
      s.addText(blank ? 'Key takeaway for the month (generated automatically from system data).' : takeaway, { x: 0.7, y: 4.55, w: 8.6, h: 0.55, fontFace: FONT, fontSize: 11, color: 'FFFFFF', margin: 0, valign: 'middle' })
    }
    s.addText(`ORA | Building & Public Maintenance | ${label}`, { x: 0.5, y: 5.28, w: 6, h: 0.25, fontFace: FONT, fontSize: 8, color: MUTE, margin: 0 })
    s.addText(String(no), { x: 9, y: 5.28, w: 0.5, h: 0.25, fontFace: FONT, fontSize: 8, color: MUTE, align: 'right', margin: 0 })
    return s
  }
  const card = (s, x, y, w, h, accent, value, text, vs = 26, ls = 11) => {
    s.addShape('rect', { x, y, w, h, fill: { color: CREAM }, line: { color: CREAM, width: 0 } })
    s.addShape('rect', { x, y, w: 0.07, h, fill: { color: accent }, line: { color: accent, width: 0 } })
    s.addText(String(value), { x: x + 0.2, y: y + 0.1, w: w - 0.3, h: h * 0.5, fontFace: FONT, fontSize: vs, bold: true, color: NAVY, margin: 0, valign: 'middle', fit: 'shrink' })
    s.addText(text, { x: x + 0.2, y: y + h * 0.58, w: w - 0.3, h: h * 0.38, fontFace: FONT, fontSize: ls, color: GREY, margin: 0, valign: 'top', fit: 'shrink' })
  }
  const heading = (s, text, x, w) => s.addText(text, { x, y: 0.95, w, h: 0.3, fontFace: FONT, fontSize: 11, bold: true, color: NAVY, margin: 0 })
  const bar = (s, x, w, labels, series, o = {}) => {
    const data2 = series.map(se => ({ name: se.name, labels, values: se.values }))
    s.addChart(pptx.charts.BAR, data2, {
      x, y: 1.25, w, h: 3.2, barDir: 'col', barGrouping: 'clustered', chartColors: series.map(se => se.color),
      showLegend: series.length > 1, legendPos: 'b', legendFontSize: 9, legendFontFace: FONT,
      showValue: true, dataLabelFontSize: 8, dataLabelFontFace: FONT, dataLabelColor: '333333',
      catAxisLabelFontSize: labels.length > 10 ? 7 : 9, catAxisLabelFontFace: FONT, valAxisLabelFontSize: 8, valAxisLabelFontFace: FONT,
      valGridLine: { color: 'E7E7E7', size: 0.5 }, catGridLine: { style: 'none' }, barGapWidthPct: 60,
      valAxisMinVal: 0, ...(o.max ? { valAxisMaxVal: o.max } : {}), ...(o.fmt ? { dataLabelFormatCode: o.fmt, valAxisLabelFormatCode: o.fmt } : {}),
    })
  }
  const nonEmpty = (labels, vals) => (blank ? true : vals.some(v => v > 0))

  // 1) الغلاف
  {
    const s = pptx.addSlide(); no += 1
    s.background = { color: NAVY }
    s.addShape('rect', { x: 0, y: 0, w: 0.18, h: 5.625, fill: { color: GOLD }, line: { color: GOLD, width: 0 } })
    s.addText('BUILDING & PUBLIC MAINTENANCE', { x: 0.9, y: 1.6, w: 8.5, h: 0.7, fontFace: FONT, fontSize: 36, bold: true, color: 'FFFFFF', margin: 0, fit: 'shrink' })
    s.addText(`Monthly Performance Report – ${label}`, { x: 0.9, y: 2.35, w: 8, h: 0.5, fontFace: FONT, fontSize: 20, color: PALE, margin: 0 })
    s.addShape('rect', { x: 0.9, y: 3.0, w: 1.2, h: 0.04, fill: { color: GOLD }, line: { color: GOLD, width: 0 } })
    s.addText(`Facility Management Presentation  |  ${generated}`, { x: 0.9, y: 3.2, w: 8, h: 0.35, fontFace: FONT, fontSize: 11, color: PALE, margin: 0 })
  }

  // 2) الملخص التنفيذي
  const ppmPct = pct(ppm.done, ppm.total), slaPct = pct(cm.sla_met, cm.sla_total), srPct = pct(sr.resolved, sr.received)
  const open = d.open_now || {}
  const openCases = n0(open.leak) + n0(open.dlp) + n0(open.pqa)
  {
    const s = slide('Executive Summary',
      `PPM completion ${pctTxt(ppmPct)}, SLA compliance ${pctTxt(slaPct)}; ${pl(n0(cm.still_open), 'corrective job')} still open and ${pl(n0(open.pending_customer), 'case')} pending customer.`)
    const items = [
      [dash(pctTxt(ppmPct)), blank ? 'PPM tasks completed (done of scheduled)' : `PPM tasks completed (${n0(ppm.done)} of ${n0(ppm.total)})`],
      [dash(fmt(cm.opened)), blank ? 'Corrective jobs opened (closed count)' : `Corrective jobs opened (${n0(cm.closed)} closed)`],
      [dash(pctTxt(slaPct)), 'Corrective jobs closed within SLA'],
      [dash(fmt(sr.received)), blank ? 'Service requests received (% resolved)' : `Service requests received, ${pctTxt(srPct)} resolved`],
      [dash(fmt(openCases)), 'Open leak, DLP and PQA cases'],
      [dash(cs.satisfied_pct == null ? '—' : cs.satisfied_pct + '%'), blank ? 'Customer satisfaction (responses)' : `Customer satisfaction (${n0(cs.responses)} responses)`],
    ]
    items.forEach(([v, t], i) => card(s, [0.5, 3.55, 6.6][i % 3], i < 3 ? 1.3 : 2.85, 2.85, 1.35, ACCENTS[i], v, t))
  }

  // 3) الصيانة الدورية
  {
    const pb = d.ppm_by_building || [], pw = d.ppm_by_week || []
    const s = slide('Preventive Maintenance (PPM)', `${n0(ppm.done)} of ${n0(ppm.total)} scheduled tasks completed (${pctTxt(ppmPct)}); ${n0(ppm.not_done)} marked not done, ${n0(ppm.pending)} still pending.`)
    heading(s, 'Completion rate by building (%)', 0.5, 4.4)
    const b = blank || !pb.length ? { labels: blankCats(6, 'Building'), values: Array(6).fill(0) } : { labels: pb.map(x => x.k), values: pb.map(x => pct(x.done, x.total) || 0) }
    bar(s, 0.5, 4.4, b.labels, [{ name: 'Completion %', values: b.values, color: GOLD }], { max: 100 })
    heading(s, 'Tasks by week – done vs scheduled', 5.1, 4.4)
    const w = blank || !pw.length ? { labels: ['W1', 'W2', 'W3', 'W4', 'W5'], done: Array(5).fill(0), total: Array(5).fill(0) } : { labels: pw.map(x => x.k), done: pw.map(x => n0(x.done)), total: pw.map(x => n0(x.total)) }
    bar(s, 5.1, 4.4, w.labels, [{ name: 'Done', values: w.done, color: GOLD }, { name: 'Scheduled', values: w.total, color: NAVY }])
  }

  // 4) الصيانة التصحيحية
  {
    const cp = d.cm_by_priority || [], wo = d.wo_by_contractor || []
    const s = slide('Corrective Maintenance (CM)', `${pl(n0(cm.opened), 'corrective job')} opened, ${n0(cm.closed)} closed; SLA compliance ${pctTxt(slaPct)}; ${pl(n0(cm.late_open), 'open job')} past ${n0(cm.late_open) === 1 ? 'its' : 'their'} deadline.`)
    heading(s, 'Jobs by priority – opened vs closed', 0.5, 4.4)
    const a = blank || !cp.length ? { labels: ['Emergency', 'Priority 1', 'Priority 2', 'Long term'], o: [0, 0, 0, 0], c: [0, 0, 0, 0] } : { labels: cp.map(x => PRIORITY[x.k] || x.k), o: cp.map(x => n0(x.opened)), c: cp.map(x => n0(x.closed)) }
    bar(s, 0.5, 4.4, a.labels, [{ name: 'Opened', values: a.o, color: NAVY }, { name: 'Closed', values: a.c, color: GOLD }])
    heading(s, 'Contractor work orders – opened vs closed', 5.1, 4.4)
    const c = blank || !wo.length ? { labels: blankCats(3, 'Contractor'), o: [0, 0, 0], c: [0, 0, 0] } : { labels: wo.map(x => x.k), o: wo.map(x => n0(x.opened)), c: wo.map(x => n0(x.closed)) }
    bar(s, 5.1, 4.4, c.labels, [{ name: 'Opened', values: c.o, color: NAVY }, { name: 'Closed', values: c.c, color: GOLD }])
  }

  // 5) طلبات الخدمة
  {
    const s = slide('Service Requests', `${pl(n0(sr.received), 'request')} received, ${n0(sr.resolved)} resolved (${pctTxt(srPct)}); ${pl(n0(open.sr), 'service request')} open now.`)
    heading(s, 'Service requests – by status', 0.5, 4.4)
    const a = toChart(d.sr_by_status, 'k', 'n', k => STATUS[k] || k)
    bar(s, 0.5, 4.4, a.labels, [{ name: 'Requests', values: a.values, color: GOLD }])
    heading(s, 'Number of requests – by source', 5.1, 4.4)
    const b = toChart(d.sr_by_source, 'k', 'n', k => SOURCE[k] || k)
    bar(s, 5.1, 4.4, b.labels, [{ name: 'Requests', values: b.values, color: BLUE }])
  }

  // 6) التسريبات والضمان
  {
    const s = slide('Leakage Compensations, DLP & PQA', `${pl(n0(leak.opened), 'leak case')} opened this month (${n0(leak.closed)} completed); ${pl(openCases, 'leak, DLP or PQA case')} open overall.`)
    heading(s, 'Leakage cases – by status', 0.5, 4.4)
    const a = toChart(d.leak_by_status, 'k', 'n', k => STATUS[k] || k)
    bar(s, 0.5, 4.4, a.labels, [{ name: 'Cases', values: a.values, color: GOLD }])
    heading(s, 'DLP / PQA – by status', 5.1, 4.4)
    const b = toChart(d.dlp_pqa_by_status, 'k', 'n', k => { const [kind, st] = String(k).split(' · '); return `${kind.toUpperCase()} ${STATUS[st] || st || ''}` })
    bar(s, 5.1, 4.4, b.labels, [{ name: 'Items', values: b.values, color: BLUE }])
  }

  // 7) المرور اليومي
  {
    const wk = d.walk || {}, at = d.attendance || {}
    const s = slide('Daily Monitoring & Attendance', `${pl(n0(wk.rounds), 'walkthrough round')}, ${pl(n0(wk.faults), 'fault')} found; attendance present ${n0(at.present)}, absent ${n0(at.absent)}, leave ${n0(at.leave)}.`)
    heading(s, 'Walkthrough rounds and faults – by week', 0.5, 4.4)
    const w = d.walk_by_week || []
    const a = blank || !w.length ? { labels: ['W1', 'W2', 'W3', 'W4', 'W5'], r: Array(5).fill(0), f: Array(5).fill(0) } : { labels: w.map(x => x.k), r: w.map(x => n0(x.rounds)), f: w.map(x => n0(x.faults)) }
    bar(s, 0.5, 4.4, a.labels, [{ name: 'Rounds', values: a.r, color: NAVY }, { name: 'Faults', values: a.f, color: RED }])
    heading(s, 'Top fault categories', 5.1, 4.4)
    const b = toChart(d.fault_categories)
    bar(s, 5.1, 4.4, b.labels, [{ name: 'Faults', values: b.values, color: GOLD }])
  }

  // 8) الخامات والمخزون
  {
    const sb = d.cm_solved_by || {}, inv = d.inventory || {}
    const s = slide('Materials & Inventory', `Material cost on closed jobs EGP ${fmt(sb.cost_after)} after VAT; ${pl(n0(inv.low), 'stock item')} at or below minimum level.`)
    s.addText(dash(`${fmt(sb.cost_after)} EGP`), { x: 0.5, y: 1.0, w: 5, h: 0.7, fontFace: FONT, fontSize: 30, bold: true, color: NAVY, margin: 0 })
    s.addText('Material cost on closed jobs (after 14% VAT)', { x: 0.5, y: 1.7, w: 5, h: 0.3, fontFace: FONT, fontSize: 11, color: GREY, margin: 0 })
    card(s, 0.5, 2.15, 2.35, 1.05, GOLD, dash(`${fmt(sb.cost_before)} EGP`), 'Before VAT', 18, 10)
    card(s, 3.0, 2.15, 2.35, 1.05, BLUE, dash(fmt(sb.material)), 'Jobs closed with material', 18, 10)
    card(s, 0.5, 3.35, 2.35, 1.05, GOLD, dash(fmt(sb.manpower)), 'Jobs closed with manpower only', 18, 10)
    card(s, 3.0, 3.35, 2.35, 1.05, RED, dash(fmt(inv.low)), 'Items at or below minimum stock', 18, 10)
    heading(s, 'Material cost by building (EGP, after VAT)', 5.7, 3.8)
    const b = toChart(d.material_by_building, 'k', 'v')
    bar(s, 5.7, 3.8, b.labels, [{ name: 'EGP', values: b.values, color: GOLD }], { fmt: '#,##0' })
  }

  // 9) الدفع وعروض الأسعار
  {
    const pay = d.pay || {}
    const s = slide('Payments & Quotations', `EGP ${fmt(pay.paid_amount)} paid this month; EGP ${fmt(pay.outstanding)} outstanding; ${pl(n0(pay.late), 'payment request')} past ${n0(pay.late) === 1 ? 'its' : 'their'} stage deadline.`)
    heading(s, 'Payment requests – by stage (count)', 0.5, 4.4)
    const a = toChart(d.pay_by_stage, 'k', 'n', k => PAYSTAGE[k] || k, 6)
    bar(s, 0.5, 4.4, a.labels, [{ name: 'Requests', values: a.values, color: NAVY }])
    heading(s, 'Quotations – by stage (count)', 5.1, 4.4)
    const b = toChart(d.quote_by_stage, 'k', 'n', k => QSTAGE[k] || k, 6)
    bar(s, 5.1, 4.4, b.labels, [{ name: 'Quotations', values: b.values, color: GOLD }])
  }

  // 10) المقارنة بالشهر الماضي
  {
    const rows = [
      ['PPM completion', pct(prev.ppm?.done, prev.ppm?.total), ppmPct],
      ['CM within SLA', pct(prev.cm?.sla_met, prev.cm?.sla_total), slaPct],
      ['SR resolved', pct(prev.sr?.resolved, prev.sr?.received), srPct],
      ['Leak cases completed', pct(prev.leak?.closed, prev.leak?.opened), pct(leak.closed, leak.opened)],
      ['Customer satisfaction', prev.csat?.satisfied_pct ?? null, cs.satisfied_pct ?? null],
    ]
    const s = slide('Monthly Scores – Previous vs Current', blank ? '' : `Compared with the previous month, ${rows.filter(r => r[1] != null && r[2] != null && r[2] > r[1]).length} of ${rows.length} indicators improved.`)
    heading(s, 'Monthly score – previous vs current month (%)', 0.5, 5.6)
    bar(s, 0.5, 5.6, rows.map(r => r[0]), [{ name: 'Previous', values: rows.map(r => r[1] ?? 0), color: NAVY }, { name: 'Current', values: rows.map(r => r[2] ?? 0), color: GOLD }], { max: 100 })
    const H = t => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, fontFace: FONT, fontSize: 9 } })
    const C = (t, b) => ({ text: String(t), options: { bold: !!b, color: '222222', fontFace: FONT, fontSize: 9, align: b ? 'left' : 'center' } })
    s.addTable([[H('Indicator'), H('Prev'), H('Now')], ...rows.map(r => [C(r[0], true), C(blank ? '—' : pctTxt(r[1])), C(blank ? '—' : pctTxt(r[2]))])],
      { x: 6.3, y: 1.3, w: 3.2, colW: [1.7, 0.75, 0.75], rowH: 0.32, border: { type: 'solid', color: 'D9D9D9', pt: 0.5 } })
  }

  // 11) نقاط للإدارة
  {
    const pay = d.pay || {}, inv = d.inventory || {}
    const list = []
    if (n0(cm.late_open) > 0) list.push([`${pl(cm.late_open, 'corrective job')} overdue`, 'Open jobs past their SLA deadline.'])
    if (n0(open.pending_customer) > 0) list.push([`${pl(open.pending_customer, 'case')} pending customer`, 'Waiting for customer response or access.'])
    if (n0(open.wrong_or_dup) > 0) list.push([`${pl(open.wrong_or_dup, 'wrong, duplicate or out-of-scope request')}`, 'Review decisions to correct or close.'])
    if (n0(pay.late) > 0) list.push([`${pl(pay.late, 'payment request')} past deadline`, `EGP ${fmt(pay.outstanding)} outstanding.`])
    if (n0(inv.low) > 0) list.push([`${pl(inv.low, 'stock item')} at or below minimum`, 'Reorder to avoid job delays.'])
    if (n0(ppm.pending) > 0) list.push([`${pl(ppm.pending, 'PPM task')} still pending`, 'Scheduled tasks not yet completed this month.'])
    if (cs.satisfied_pct != null && cs.satisfied_pct < 80) list.push([`Customer satisfaction ${cs.satisfied_pct}%`, 'Below the 80% target; review low scores.'])
    if (d.top_breach) list.push([`Top delay reason: ${REASON[d.top_breach] || d.top_breach}`, 'Most frequent reason logged for overdue items.'])
    const items = blank ? Array.from({ length: 5 }, (_, i) => [`Attention point ${i + 1}`, 'Generated automatically from system data.']) : list.slice(0, 5)
    if (!items.length) items.push(['No critical points this month', 'All monitored indicators are within their targets.'])
    const s = slide('Points for Management Attention')
    items.forEach(([t, sub], i) => {
      const x = i % 2 === 0 ? 0.5 : 5.2, y = 1.0 + Math.floor(i / 2) * 1.2
      card(s, x, y, 4.3, 1.05, ACCENTS[i % ACCENTS.length], t, sub, 12, 10)
    })
  }

  return pptx
}

export async function downloadDeck(data) {
  const mod = await import('pptxgenjs')
  const P = mod.default || mod
  const pptx = buildDeck(P, data)
  const m = (data?.month || '').slice(0, 7) || 'report'
  await pptx.writeFile({ fileName: `FM Monthly Report ${m}.pptx` })
}
