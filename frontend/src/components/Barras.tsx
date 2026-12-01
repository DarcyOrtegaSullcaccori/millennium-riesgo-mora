import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { SUAVE } from './movimiento'

export interface ItemBarra {
  etiqueta: string
  valor: number
  ayuda?: string
}

/**
 * Barras de «Weekly Activity»: pista oscura de lado a lado, relleno #377cdb→#72c8f7 con brillo,
 * la más alta con su globo de valor encima y su etiqueta en blanco.
 */
export function Barras({ items, alto, formato = (v) => String(v), retraso = 0 }: { items: ItemBarra[]; alto: number; formato?: (v: number) => string; retraso?: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...items.map((i) => i.valor))
  const iMax = items.findIndex((i) => i.valor === max)
  const activo = hover ?? iMax
  return (
    <div className="flex items-end justify-between gap-1" role="list">
      {items.map((it, i) => {
        const h = it.valor ? Math.max(8, (it.valor / max) * (alto - 8)) : 0
        const esActivo = i === activo
        return (
          <div
            key={it.etiqueta}
            role="listitem"
            aria-label={it.ayuda ?? `${it.etiqueta}: ${formato(it.valor)}`}
            className="flex min-w-0 flex-1 cursor-default flex-col items-center gap-2.5"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <div className="relative flex w-full justify-center" style={{ height: alto }}>
              <div className="absolute bottom-0 w-[11px] rounded-full" style={{ height: alto, background: 'var(--pista-barra)' }} />
              <motion.div
                className="absolute bottom-0 w-[11px] rounded-full"
                initial={{ height: 0 }}
                animate={{ height: h }}
                transition={{ delay: retraso + i * 0.06, duration: 0.9, ease: SUAVE }}
                style={{
                  background: esActivo ? 'linear-gradient(0deg, #3d86e6, #8fdcff)' : 'linear-gradient(0deg, #2f6fd0, #6cbdf2)',
                  boxShadow: esActivo ? '0 0 18px rgba(114,200,247,.75), 0 0 4px rgba(143,220,255,.9)' : '0 0 10px rgba(55,124,219,.35)',
                  opacity: esActivo ? 1 : 0.82,
                }}
              />
              <AnimatePresence>
                {esActivo && (
                  <motion.div
                    key={i}
                    className="absolute z-10 rounded-lg px-2 py-[3px] text-[11.5px] font-semibold whitespace-nowrap text-white"
                    style={{ bottom: h + 10, background: 'var(--globo)', border: '1px solid rgba(200,210,255,.14)' }}
                    initial={{ opacity: 0, y: 6, scale: 0.85 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.9 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 24, delay: hover === null ? retraso + 0.7 : 0 }}
                  >
                    {formato(it.valor)}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <span className={`text-[11.5px] transition-colors ${esActivo ? 'font-semibold text-texto' : 'text-tenue'}`}>{it.etiqueta}</span>
          </div>
        )
      })}
    </div>
  )
}
