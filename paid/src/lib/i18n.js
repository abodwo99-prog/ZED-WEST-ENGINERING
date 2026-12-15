import { useEffect, useState } from 'react'
import { EN, PARTS } from './i18n-en'

// لغة الواجهة: ar (العربي المصري — الافتراضي) أو en (English - UK)
// الترجمة بتحصل على النصوص الظاهرة بس (DOM) — مفيش أي تغيير في المنطق أو القيم أو البيانات.
const KEY = 'zw_lang'
const AR = /[؀-ۿ]/
const norm = s => s.replace(/\s+/g, ' ').trim()

const DICT = new Map(Object.entries(EN).map(([k, v]) => [norm(k), v]))
const PARTS_RE = PARTS.map(p => [
  new RegExp('(^|[^\\u0621-\\u064A])' + norm(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\u0621-\\u064A])', 'g'),
  DICT.get(norm(p)),
]).filter(([, en]) => en != null)

export function readLang() {
  try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'ar' } catch { return 'ar' }
}

let lang = readLang()
const listeners = new Set()

function tr(s) {
  if (!s || !AR.test(s)) return s
  const t = norm(s)
  let out = DICT.get(t)
  if (out == null) {
    out = t
    for (const [re, en] of PARTS_RE) out = out.replace(re, (m, pre) => pre + en)
    if (out === t) return s
  }
  const lead = /^\s/.test(s) && !/^[,.;:)!?]/.test(out) ? ' ' : ''
  const trail = /\s$/.test(s) ? ' ' : ''
  return lead + out + trail
}

export function t(s) { return lang === 'en' ? tr(s) : s }

// ---------- ترجمة الصفحة ----------
const origText = new WeakMap(), lastText = new WeakMap()
const origAttr = new WeakMap()
const ATTRS = ['placeholder', 'title', 'aria-label']
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'NOSCRIPT'])

function doText(node) {
  const p = node.parentNode
  if (!p || SKIP.has(p.nodeName) || (p.closest && p.closest('[data-no-i18n]'))) return
  const cur = node.nodeValue
  if (lastText.get(node) !== cur) origText.set(node, cur)
  const orig = origText.get(node)
  const next = lang === 'en' ? tr(orig) : orig
  if (next !== cur) node.nodeValue = next
  lastText.set(node, next)
}

function doAttrs(el) {
  if (!el.getAttribute) return
  let m = origAttr.get(el)
  for (const a of ATTRS) {
    const cur = el.getAttribute(a)
    if (cur == null) continue
    if (!m) { m = {}; origAttr.set(el, m) }
    const rec = m[a]
    if (!rec || rec.last !== cur) m[a] = { orig: cur }
    const next = lang === 'en' ? tr(m[a].orig) : m[a].orig
    if (next !== cur) el.setAttribute(a, next)
    m[a].last = next
  }
}

function walk(root) {
  if (!root) return
  if (root.nodeType === 3) return doText(root)
  if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return
  if (root.nodeType === 1) doAttrs(root)
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  let n
  while ((n = w.nextNode())) n.nodeType === 3 ? doText(n) : doAttrs(n)
}

function applyDir() {
  const h = document.documentElement
  h.setAttribute('lang', lang === 'en' ? 'en-GB' : 'ar')
  h.setAttribute('dir', lang === 'en' ? 'ltr' : 'rtl')
}

// التواريخ والأرقام: لو الكود طالب 'ar-EG' والواجهة إنجليزي نعرضها en-GB
function patchLocales() {
  const fix = loc => (lang === 'en' && (loc == null || /^ar/i.test(String(loc)))) ? 'en-GB' : loc
  for (const m of ['toLocaleDateString', 'toLocaleString', 'toLocaleTimeString']) {
    const o = Date.prototype[m]
    Date.prototype[m] = function (loc, opt) { return o.call(this, fix(loc), opt) }
  }
  const n = Number.prototype.toLocaleString
  Number.prototype.toLocaleString = function (loc, opt) { return n.call(this, fix(loc), opt) }
  for (const f of ['alert', 'confirm', 'prompt']) {
    const o = window[f]
    if (typeof o === 'function') window[f] = function (msg, ...rest) { return o.call(window, t(String(msg ?? '')), ...rest) }
  }
}

let started = false
export function startI18n() {
  if (started) return
  started = true
  patchLocales()
  applyDir()
  const mo = new MutationObserver(list => {
    for (const r of list) {
      if (r.type === 'characterData') doText(r.target)
      else if (r.type === 'attributes') doAttrs(r.target)
      else r.addedNodes.forEach(walk)
    }
  })
  mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
  walk(document.body)
}

export function setLang(next) {
  lang = next === 'en' ? 'en' : 'ar'
  try { localStorage.setItem(KEY, lang) } catch { /* ignore */ }
  applyDir()
  walk(document.body)
  listeners.forEach(f => f(lang))
}

export function useLang() {
  const [l, setL] = useState(lang)
  useEffect(() => { listeners.add(setL); return () => listeners.delete(setL) }, [])
  return [l, () => setLang(l === 'en' ? 'ar' : 'en')]
}
