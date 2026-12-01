import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { Avisos } from './components/Avisos'
import { BarraLateral } from './components/BarraLateral'
import { PanelRevision } from './components/PanelRevision'
import { useApp } from './estado/store'
import { Ajustes } from './views/Ajustes'
import { Alertas } from './views/Alertas'
import { Contrato } from './views/Contrato'
import { Gestion } from './views/Gestion'
import { Resumen } from './views/Resumen'
import { Senales } from './views/Senales'

const VISTAS = { resumen: Resumen, alertas: Alertas, contrato: Contrato, gestion: Gestion, senales: Senales, ajustes: Ajustes }

export function App() {
  const { ruta } = useApp()
  const Vista = VISTAS[ruta.vista]
  return (
    <MotionConfig reducedMotion="user">
      {/* las luces de la referencia: azul arriba a la derecha, roja a media altura a la derecha */}
      <div className="luces" aria-hidden="true">
        <span className="luz-tenue" />
        <span className="luz-azul" />
        <span className="luz-roja" />
      </div>
      <div className="relative flex min-h-dvh gap-4 p-3 pb-24 md:p-4 md:pb-4 xl:h-dvh xl:min-h-0">
        <BarraLateral />
        <main className="@container min-w-0 flex-1 xl:min-h-0 xl:overflow-y-auto" id="contenido">
          <AnimatePresence mode="wait">
            <motion.div
              key={ruta.vista === 'contrato' ? `contrato-${ruta.codigo}` : ruta.vista}
              className="@min-[1100px]:h-full"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.14 } }}
            >
              <Vista />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <PanelRevision />
      <Avisos />
    </MotionConfig>
  )
}
