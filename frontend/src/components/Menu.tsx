import { ChevronDown } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'

/** El «Today ⌄» de la referencia: texto tenue con flecha que abre opciones. */
export function Menu<T extends string | number>({ valor, opciones, onCambio, etiqueta }: { valor: T; opciones: { valor: T; nombre: string }[]; onCambio: (v: T) => void; etiqueta: string }) {
  const [abierto, setAbierto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const f = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setAbierto(false)
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false)
    window.addEventListener('mousedown', f)
    window.addEventListener('keydown', k)
    return () => {
      window.removeEventListener('mousedown', f)
      window.removeEventListener('keydown', k)
    }
  }, [abierto])
  const actual = opciones.find((o) => o.valor === valor)
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-label={`${etiqueta}: ${actual?.nombre}`}
        onClick={() => setAbierto((v) => !v)}
        className="flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11.5px] text-tenue transition-colors hover:text-texto"
      >
        {actual?.nombre}
        <motion.span animate={{ rotate: abierto ? 180 : 0 }} transition={{ duration: 0.25 }}>
          <ChevronDown size={13} />
        </motion.span>
      </button>
      <AnimatePresence>
        {abierto && (
          <motion.ul
            role="listbox"
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.18 }}
            className="absolute top-full right-0 z-40 mt-1 min-w-[140px] origin-top-right rounded-xl border border-borde p-1 shadow-2xl"
            style={{ background: 'var(--tarjeta-solida)' }}
          >
            {opciones.map((o) => (
              <li key={String(o.valor)}>
                <button
                  type="button"
                  role="option"
                  aria-selected={o.valor === valor}
                  onClick={() => {
                    onCambio(o.valor)
                    setAbierto(false)
                  }}
                  className={`w-full rounded-lg px-3 py-1.5 text-left text-[12.5px] transition-colors hover:bg-hueco-2 ${o.valor === valor ? 'text-cian' : 'text-texto-2'}`}
                >
                  {o.nombre}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}
