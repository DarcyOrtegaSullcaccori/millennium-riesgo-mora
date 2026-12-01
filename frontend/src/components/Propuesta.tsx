import { ClipboardCopy } from 'lucide-react'
import { motion } from 'motion/react'
import { type ReactNode, useEffect, useState } from 'react'
import { type Alerta, useApp } from '../estado/store'
import { avisar, copiar } from './Avisos'
import { IconoCanal, NOMBRE_CANAL, Punto } from './Chips'
import { SUAVE } from './movimiento'

const paso = {
  oculto: { opacity: 0, y: 10 },
  visible: (i: number) => ({ opacity: 1, y: 0, transition: { delay: 0.08 + i * 0.09, duration: 0.5, ease: SUAVE } }),
}

function Paso({ n, titulo, extra, children, ultimo }: { n: number; titulo: string; extra?: ReactNode; children: ReactNode; ultimo?: boolean }) {
  return (
    <motion.li custom={n} variants={paso} initial="oculto" animate="visible" className="relative grid grid-cols-[22px_1fr] gap-3">
      {!ultimo && (
        <motion.span
          aria-hidden="true"
          className="absolute top-7 bottom-[-12px] left-[10.5px] w-px origin-top"
          style={{ background: 'linear-gradient(180deg, var(--borde-fuerte), transparent)' }}
          initial={{ scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={{ delay: 0.25 + n * 0.1, duration: 0.5 }}
        />
      )}
      <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border border-borde bg-hueco-2 text-[11px] font-semibold text-texto-2">{n}</span>
      <div className="min-w-0">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="sub">{titulo}</span>
          {extra}
        </div>
        {children}
      </div>
    </motion.li>
  )
}

/** Motivo → acción → qué decir: lo que el agente propone para una alerta. Una persona lo aprueba o lo edita. */
export function Propuesta({ a, editando, setEditando }: { a: Alerta; editando: boolean; setEditando: (v: boolean) => void }) {
  const { editar } = useApp()
  const p = a.propuesta
  const g = a.gestion
  const [canal, setCanal] = useState<'llamada' | 'whatsapp'>(p.canal === 'whatsapp' ? 'whatsapp' : 'llamada')
  const accion = g.accionEditada ?? p.accion
  const guion = g.guionEditado ?? p.guion
  const texto = canal === 'llamada' ? guion : p.whatsapp
  const [bAccion, setBAccion] = useState(accion)
  const [bGuion, setBGuion] = useState(guion)
  useEffect(() => {
    if (editando) {
      setBAccion(accion)
      setBGuion(guion)
    }
  }, [editando, accion, guion])

  return (
    <div className="space-y-5">
      <ol className="space-y-4">
        <Paso n={1} titulo="Motivo">
          <p className="text-[16px] leading-snug font-semibold tracking-[-0.01em]">{p.motivo}</p>
        </Paso>
        <Paso
          n={2}
          titulo="Acción"
          extra={
            <span className="inline-flex items-center gap-1.5 text-[11.5px] text-tenue">
              <IconoCanal canal={p.canal} size={12} /> {NOMBRE_CANAL[p.canal]}
            </span>
          }
        >
          {editando ? (
            <textarea aria-label="Acción" className="campo h-auto min-h-[64px] w-full py-2 leading-snug" value={bAccion} onChange={(e) => setBAccion(e.target.value)} />
          ) : (
            <p className="text-[13.5px] leading-snug text-texto-2">{accion}</p>
          )}
        </Paso>
        <Paso n={3} titulo="Qué decir" ultimo>
          {editando ? (
            <textarea aria-label="Guion de llamada" className="campo h-auto min-h-[130px] w-full py-2 leading-relaxed" value={bGuion} onChange={(e) => setBGuion(e.target.value)} />
          ) : (
            <div className="overflow-hidden rounded-[14px] border border-borde bg-hueco">
              <div className="flex items-center gap-1 border-b border-borde p-1.5" role="tablist" aria-label="Canal">
                {(['llamada', 'whatsapp'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={canal === k}
                    onClick={() => setCanal(k)}
                    className={`relative rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors ${canal === k ? 'text-texto' : 'text-tenue hover:text-texto'}`}
                  >
                    {canal === k && <motion.span layoutId={`tab-${a.c.codigo}`} className="absolute inset-0 rounded-lg bg-hueco-2" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                    <span className="relative">{k === 'llamada' ? 'Llamada' : 'WhatsApp'}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="ml-auto flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] font-medium text-azul-claro hover:bg-hueco-2"
                  onClick={() => copiar(texto, canal === 'llamada' ? 'Guion copiado' : 'Mensaje copiado')}
                >
                  <ClipboardCopy size={13} aria-hidden="true" /> Copiar
                </button>
              </div>
              <motion.p key={canal} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="p-3 text-[13px] leading-relaxed text-texto-2">
                {texto}
              </motion.p>
            </div>
          )}
        </Paso>
      </ol>

      {editando && (
        <div className="flex justify-end gap-2">
          <button type="button" className="boton" onClick={() => setEditando(false)}>
            Cancelar
          </button>
          <button
            type="button"
            className="boton boton-primario"
            onClick={() => {
              editar(a.c.codigo, { accion: bAccion.trim(), guion: bGuion.trim() })
              setEditando(false)
              avisar('Cambios guardados')
            }}
          >
            Guardar cambios
          </button>
        </div>
      )}

      <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45 }} aria-label="Por qué">
        <h3 className="sub mb-2">Por qué</h3>
        <ul className="space-y-1.5">
          {p.reglas.slice(0, 3).map((r) => (
            <li key={r.id} className="flex gap-2.5 text-[12.5px] leading-snug">
              <span className="flex h-[18px] shrink-0 items-center">
                <Punto color="var(--azul-claro)" tam={5} />
              </span>
              <span className="text-texto-2">{r.evidencia}</span>
            </li>
          ))}
        </ul>
      </motion.section>
    </div>
  )
}
