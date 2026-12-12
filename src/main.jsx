import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App.jsx'
import './index.css'
import { capturePendingQr } from './lib/qrLogin'
import { startI18n } from './lib/i18n'

// لو الصفحة اتفتحت من لينك كود QR (?qr=...)
capturePendingQr()
// لغة الواجهة (عربي / English)
startI18n()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </React.StrictMode>,
)
