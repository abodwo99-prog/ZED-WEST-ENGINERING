import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App.jsx'
import './index.css'
import { startI18n } from './lib/i18n'
import { capturePendingQr } from './lib/qrLogin'

// لو الصفحة اتفتحت من لينك كود QR (?qr=...)
capturePendingQr()
startI18n()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </React.StrictMode>,
)
