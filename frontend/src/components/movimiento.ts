import type { MouseEvent } from 'react'

// Curvas y tiempos compartidos: todo se mueve con la misma física para que se sienta de una pieza.
export const SUAVE = [0.16, 1, 0.3, 1] as const
export const RESORTE = { type: 'spring', stiffness: 300, damping: 30 } as const
export const RESORTE_PANEL = { type: 'spring', stiffness: 240, damping: 30 } as const

/** Retraso de entrada de una tarjeta según su lugar en la cuadrícula: una ola en diagonal. */
export const ola = (fila: number, columna: number) => 0.05 + (fila + columna) * 0.07

/** El borde de la tarjeta se ilumina donde está el cursor. */
export function seguirCursor(e: MouseEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
}
