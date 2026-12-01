import { animate, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { SUAVE } from './movimiento'

/** Número que cuenta hasta su valor (y vuelve a contar cuando cambia). */
export function Cifra({ valor, decimales = 0, retraso = 0, className }: { valor: number; decimales?: number; retraso?: number; className?: string }) {
  const reducir = useReducedMotion()
  const [v, setV] = useState(reducir ? valor : 0)
  const previo = useRef(reducir ? valor : 0)
  useEffect(() => {
    if (reducir) {
      setV(valor)
      return
    }
    const c = animate(previo.current, valor, { duration: 1.2, delay: retraso, ease: SUAVE, onUpdate: setV })
    previo.current = valor
    return () => c.stop()
  }, [valor, retraso, reducir])
  return (
    <span className={className}>
      {v.toLocaleString('es-PE', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })}
    </span>
  )
}
