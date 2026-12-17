// تحويل عرض السعر (عنصر HTML) لملف PDF — بيتحمّل وقت الاستخدام بس
export async function elementToPdfBlob(el) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
  const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true })
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const w = 210
  const h = (canvas.height * w) / canvas.width
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, Math.min(h, 297))
  return pdf.output('blob')
}
