import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Proveedor } from './estado/store'
import './index.css'

// el tema se aplica antes de pintar para evitar un destello
try {
  document.documentElement.dataset.tema = JSON.parse(localStorage.getItem('radar.tema') ?? '"oscuro"')
} catch {
  document.documentElement.dataset.tema = 'oscuro'
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Proveedor>
      <App />
    </Proveedor>
  </StrictMode>,
)
