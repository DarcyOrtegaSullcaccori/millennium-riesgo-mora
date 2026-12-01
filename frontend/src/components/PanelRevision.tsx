import { Check, Pencil, SkipForward, Headset, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { useApp } from '../estado/store'
import { riesgo } from '../lib/formato'
import { Anillo } from './Anillo'
import { avisar } from './Avisos'
import { ChipPrioridad, Estado } from './Chips'
import { Cifra } from './Cifra'
import { RESORTE_PANEL, SUAVE } from './movimiento'
import { Propuesta } from './Propuesta'

const escribiendo = (e: KeyboardEvent) =>
  !!(e.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable="true"]') || e.ctrlKey || e.metaKey || e.altKey

/** Revisión caso por caso: entra desde la derecha. A aprueba, S salta, E edita, Esc cierra. */
export function PanelRevision() {
  const { foco, cola, buscar, enAlerta, aprobar, saltar, abrirFoco, cerrarFoco, ir } = useApp()
  const a = foco.abierto ? (buscar(foco.codigo) ?? cola[0]) : undefined
  const [editando, setEditando] = useState(false)
  const [salida, setSalida] = useState<'aprobado' | 'saltado'>('saltado')
  const revisados = enAlerta.filter((x) => x.gestion.estado !== 'por_revisar').length
  const enCola = a?.gestion.estado === 'por_revisar'

  const siguienteDe = (codigo: string) => cola.find((x) => x.c.codigo !== codigo)?.c.codigo
  const onAprobar = () => {
    if (!a || !enCola) return
    const sig = siguienteDe(a.c.codigo)
    setSalida('aprobado')
    aprobar(a.c.codigo)
    avisar(`${a.c.codigo} pasa a «Por contactar»`)
    setEditando(false)
    if (sig) abrirFoco(sig)
    else cerrarFoco()
  }
  const onSaltar = () => {
    if (!a) return
    const sig = siguienteDe(a.c.codigo)
    setSalida('saltado')
    if (enCola) saltar(a.c.codigo)
    setEditando(false)
    if (sig) abrirFoco(sig)
  }

  useEffect(() => {
    if (!foco.abierto) return
    const f = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editando) setEditando(false)
        else cerrarFoco()
        return
      }
      if (escribiendo(e) || editando) return
      const k = e.key.toLowerCase()
      if (k === 'a') onAprobar()
      else if (k === 's') onSaltar()
      else if (k === 'e') setEditando(true)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  })

  return (
    <AnimatePresence>
      {foco.abierto && (
        <>
          <motion.div
            key="fondo"
            className="fixed inset-0 z-40"
            style={{ background: 'rgba(1,2,7,.55)', backdropFilter: 'blur(3px)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={cerrarFoco}
          />
          <motion.aside
            key="panel"
            aria-label="Revisión de casos"
            className="tarjeta fixed top-3 right-3 bottom-3 z-50 flex w-[min(500px,calc(100vw-24px))] flex-col overflow-hidden"
            style={{ background: 'var(--panel)' }}
            initial={{ x: '108%' }}
            animate={{ x: 0 }}
            exit={{ x: '108%' }}
            transition={RESORTE_PANEL}
          >
            {/* la luz roja de la referencia también se cuela en el panel */}
            <span aria-hidden="true" className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full opacity-40 blur-3xl" style={{ background: 'var(--luz-roja)' }} />

            <header className="relative flex items-center gap-3 p-5 pb-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: 'linear-gradient(135deg, #ffc09c, #e0794a)', boxShadow: '0 0 22px -4px rgba(255,160,110,.8)' }}>
                <Headset size={18} className="text-[#2a1206]" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="titulo">Revisión de casos</h2>
                <p className="sub">
                  Quedan <Cifra valor={cola.length} className="font-semibold text-texto" />
                </p>
              </div>
              <button type="button" onClick={cerrarFoco} className="icono-boton" aria-label="Cerrar (Esc)" title="Cerrar (Esc)">
                <X size={18} />
              </button>
            </header>
            <div className="relative mx-5 h-1 overflow-hidden rounded-full" style={{ background: 'var(--pista)' }} role="progressbar" aria-valuemin={0} aria-valuemax={enAlerta.length} aria-valuenow={revisados} aria-label="Casos revisados">
              <motion.div
                className="h-full rounded-full"
                style={{ background: 'linear-gradient(90deg, #ffeac8, #ffc09c, #f08a52)', boxShadow: '0 0 10px rgba(255,170,120,.8)' }}
                initial={false}
                animate={{ width: `${(revisados / Math.max(enAlerta.length, 1)) * 100}%` }}
                transition={{ duration: 0.6, ease: SUAVE }}
              />
            </div>

            <div className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
              <AnimatePresence mode="wait" initial={false}>
                {a ? (
                  <motion.div
                    key={a.c.codigo}
                    className="p-5"
                    initial={{ opacity: 0, x: 48 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={salida === 'aprobado' ? { opacity: 0, x: -60, scale: 0.96, filter: 'blur(4px)' } : { opacity: 0, x: -40 }}
                    transition={{ duration: 0.35, ease: SUAVE }}
                  >
                    <div className="mb-6 flex items-center gap-4">
                      <div className="min-w-0 flex-1">
                        <button type="button" onClick={() => { cerrarFoco(); ir('contrato', a.c.codigo) }} className="text-[24px] leading-none font-semibold tracking-[-0.02em] hover:text-azul-claro">
                          {a.c.codigo}
                        </button>
                        <div className="mt-2.5 flex items-center gap-3">
                          <ChipPrioridad p={a.propuesta.prioridad} />
                          <Estado e={a.gestion.estado} />
                        </div>
                      </div>
                      <Anillo valor={a.c.probabilidad} tam={74} grosor={7} colores={['#ffeac8', '#f08a52']} etiqueta={`Probabilidad ${riesgo(a.c.probabilidad)} %`}>
                        <span className="cifra text-[18px]">
                          <Cifra valor={riesgo(a.c.probabilidad)} />
                          <span className="text-[11px] text-tenue">%</span>
                        </span>
                      </Anillo>
                    </div>
                    <Propuesta a={a} editando={editando} setEditando={setEditando} />
                  </motion.div>
                ) : (
                  <motion.div key="vacio" className="flex h-full flex-col items-center justify-center p-8 text-center" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}>
                    <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 14 }} className="flex h-14 w-14 items-center justify-center rounded-full" style={{ background: 'color-mix(in srgb, var(--verde) 20%, transparent)' }}>
                      <Check size={26} className="text-verde" />
                    </motion.span>
                    <p className="mt-4 text-[16px] font-semibold">Todo revisado</p>
                    <button type="button" className="boton mt-4" onClick={() => { cerrarFoco(); ir('gestion') }}>
                      Ver gestión
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {a && !editando && (
              <footer className="relative flex items-center gap-2 border-t border-borde p-4">
                <button type="button" className="boton" onClick={onSaltar} disabled={cola.length <= 1 && enCola}>
                  <SkipForward size={14} aria-hidden="true" /> Saltar <span className="tecla">S</span>
                </button>
                <button type="button" className="boton" onClick={() => setEditando(true)}>
                  <Pencil size={13} aria-hidden="true" /> Editar <span className="tecla">E</span>
                </button>
                <motion.button whileTap={{ scale: 0.95 }} type="button" className="boton boton-primario ml-auto" onClick={onAprobar} disabled={!enCola}>
                  <Check size={15} aria-hidden="true" /> {enCola ? 'Aprobar' : 'Revisado'} {enCola && <span className="tecla">A</span>}
                </motion.button>
              </footer>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
