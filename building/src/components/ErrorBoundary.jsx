import React from 'react'

// لو أي شاشة وقعت، نعرض رسالة بدل الشاشة السودة
export default class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null } }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error, info) { console.error('UI crash', error, info?.componentStack) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div style={{ padding: 40, maxWidth: 560, margin: '60px auto', textAlign: 'center', color: 'var(--ink, #fff)' }} role="alert">
        <h2>حصلت مشكلة في عرض الصفحة</h2>
        <p style={{ opacity: 0.8 }}>صوّر الشاشة دي وابعتها لنا:</p>
        <pre dir="ltr" style={{ textAlign: 'left', whiteSpace: 'pre-wrap', fontSize: 12, opacity: 0.8 }}>{String(this.state.error?.message || this.state.error)}</pre>
        <button type="button" className="btn btn-primary" onClick={() => { window.location.hash = '#/'; window.location.reload() }}>الرجوع للرئيسية</button>
      </div>
    )
  }
}
