import { motion } from 'motion/react'
import type { CSSProperties, ReactNode } from 'react'
import { SUAVE, seguirCursor } from './movimiento'

interface Props {
  titulo?: ReactNode
  extra?: ReactNode
  retraso?: number
  className?: string
  style?: CSSProperties
  children?: ReactNode
  etiqueta?: string
}

/** Tarjeta de vidrio oscuro con la proporción de la referencia: radio 18, título 14,5 semibold, padding 20. */
export function Tarjeta({ titulo, extra, retraso = 0, className = '', style, children, etiqueta }: Props) {
  return (
    <motion.section
      aria-label={etiqueta ?? (typeof titulo === 'string' ? titulo : undefined)}
      className={`tarjeta flex min-h-0 min-w-0 flex-col p-5 ${className}`}
      style={style}
      initial={{ opacity: 0, y: 22, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: retraso, duration: 0.75, ease: SUAVE }}
      onMouseMove={seguirCursor}
    >
      {(titulo || extra) && (
        <header className="mb-3 flex items-center justify-between gap-3">
          {titulo && <h2 className="titulo truncate">{titulo}</h2>}
          {extra}
        </header>
      )}
      {children}
    </motion.section>
  )
}
