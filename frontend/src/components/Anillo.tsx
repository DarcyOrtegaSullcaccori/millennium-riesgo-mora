import { motion } from 'motion/react'
import { type ReactNode, useId } from 'react'
import { SUAVE } from './movimiento'

interface Props {
  valor: number // 0–1
  tam?: number
  grosor?: number
  colores?: [string, string] // arriba → abajo, como el degradado de la referencia
  pista?: string
  etiqueta: string
  retraso?: number
  brillo?: boolean
  children?: ReactNode
}

/** Anillo que se dibuja desde arriba en sentido horario (Productividad / Focus Timer de la referencia). */
export function Anillo({ valor, tam = 112, grosor = 10, colores = ['var(--azul-claro)', 'var(--violeta)'], pista = 'var(--pista)', etiqueta, retraso = 0, brillo = true, children }: Props) {
  const id = useId().replace(/:/g, '')
  const c = tam / 2
  const r = c - grosor / 2 - 5
  // círculo como trazo que empieza arriba y gira a la derecha
  const d = `M ${c} ${c - r} A ${r} ${r} 0 1 1 ${c - 0.01} ${c - r}`
  const v = Math.max(0.001, Math.min(1, valor))
  return (
    <div className="relative shrink-0" style={{ width: tam, height: tam }}>
      <svg width={tam} height={tam} viewBox={`0 0 ${tam} ${tam}`} role="img" aria-label={etiqueta} className="overflow-visible">
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0" style={{ stopColor: colores[0] }} />
            <stop offset="1" style={{ stopColor: colores[1] }} />
          </linearGradient>
        </defs>
        <circle cx={c} cy={c} r={r} fill="none" strokeWidth={grosor} style={{ stroke: pista }} />
        <motion.path
          d={d}
          fill="none"
          stroke={`url(#g${id})`}
          strokeWidth={grosor}
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: v }}
          transition={{ duration: 1.5, delay: retraso, ease: SUAVE }}
          style={brillo ? { filter: `drop-shadow(0 0 7px color-mix(in srgb, ${colores[0]} 70%, transparent))` } : undefined}
        />
      </svg>
      {children && <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>}
    </div>
  )
}
