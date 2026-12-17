// تصدير CSV بترميز UTF-8 مع BOM عشان Excel يقرا العربي صح
export function downloadCsv(filename, headers, rows) {
  const esc = v => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
  }
  const text = [headers, ...rows].map(r => r.map(esc).join(',')).join('\r\n')
  const blob = new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

// بيجيب كل الصفوف على دفعات (الحد الافتراضي 1000 للطلب الواحد)
export async function fetchAll(buildQuery, pageSize = 1000, max = 20000) {
  const out = []
  for (let from = 0; from < max; from += pageSize) {
    const { data, error } = await buildQuery().range(from, from + pageSize - 1)
    if (error) throw error
    out.push(...(data || []))
    if (!data || data.length < pageSize) break
  }
  return out
}
