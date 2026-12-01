import { motion } from 'motion/react'
import { type ReactNode, useId, useState } from 'react'
import { curvaSuave, tramos } from '../lib/svg'
import { useMedida } from '../lib/useMedida'
import { SUAVE } from './movimiento'

interface Props {
  valores: (number | null)[]
  alto: number
  degradado?: [string, string] // izquierda → derecha (la onda de la referencia se enciende hacia la derecha)
  area?: boolean
  puntos?: boolean
  destacarUltimo?: boolean
  yMin?: number
  yMax?: number
  margen?: { izq: number; der: number; arr: number; aba: number }
  tooltip?: (i: number) => ReactNode
  etiqueta: string
  retraso?: number
}

/** Onda con brillo que se dibuja de izquierda a derecha. Los vacíos se respetan (sin señal ≠ 0). */
export function Curva({ valores, alto, degradado = ['#2a5bb0', '#90d7ff'], area, puntos, destacarUltimo, yMin, yMax, margen, tooltip, etiqueta, retraso = 0 }: Props) {
  const id = useId().replace(/:/g, '')
  const [ref, { w }] = useMedida<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const m = margen ?? { izq: 6, der: 10, arr: 12, aba: 6 }
  const n = Math.max(valores.length, 2)
  const nums = valores.filter((v): v is number => v !== null)
  const min = yMin ?? Math.min(...nums, 0)
  const max = yMax ?? Math.max(...nums, 1)
  const rango = max - min || 1
  const paso = Math.max(w - m.izq - m.der, 10) / (n - 1)
  const x = (i: number) => m.izq + i * paso
  const y = (v: number) => m.arr + (1 - (v - min) / rango) * (alto - m.arr - m.aba)
  const ult = valores.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0).pop()

  return (
    <div ref={ref} className="relative w-full" style={{ height: alto }}>
      {w > 0 && (
        <svg
          width={w}
          height={alto}
          className="block overflow-visible"
          role="img"
          aria-label={etiqueta}
          onMouseMove={(e) => {
            if (!tooltip) return
            const r = e.currentTarget.getBoundingClientRect()
            const i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left - m.izq) / paso)))
            setHover(valores[i] === null ? null : i)
          }}
          onMouseLeave={() => setHover(null)}
        >
          <defs>
            <linearGradient id={`l${id}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" style={{ stopColor: degradado[0], stopOpacity: 0.55 }} />
              <stop offset="1" style={{ stopColor: degradado[1] }} />
            </linearGradient>
            <linearGradient id={`a${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: degradado[1], stopOpacity: 0.22 }} />
              <stop offset="1" style={{ stopColor: degradado[1], stopOpacity: 0 }} />
            </linearGradient>
          </defs>
          {tramos(valores.map((v, i) => ({ v, i })), (d) => d.v !== null).map((t, k) => {
            const pts = t.items.map((d) => ({ x: x(d.i), y: y(d.v as number) }))
            const d = curvaSuave(pts)
            return (
              <g key={k}>
                {area && pts.length > 1 && (
                  <motion.path
                    d={`${d}L${pts[pts.length - 1].x},${alto}L${pts[0].x},${alto}Z`}
                    fill={`url(#a${id})`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: retraso + 0.9, duration: 0.8 }}
                  />
                )}
                <motion.path
                  d={d}
                  fill="none"
                  stroke={`url(#l${id})`}
                  strokeWidth={7}
                  strokeLinecap="round"
                  style={{ opacity: 0.35, filter: 'blur(6px)' }}
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ delay: retraso, duration: 1.6, ease: SUAVE }}
                />
                <motion.path
                  d={d}
                  fill="none"
                  stroke={`url(#l${id})`}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ delay: retraso, duration: 1.6, ease: SUAVE }}
                />
                {puntos &&
                  pts.map((p, q) => (
                    <motion.circle
                      key={q}
                      cx={p.x}
                      cy={p.y}
                      r={3.2}
                      style={{ fill: degradado[1], filter: `drop-shadow(0 0 5px ${degradado[1]})` }}
                      initial={{ scale: 0, opacity: 0 }}
                      animate={{ scale: 1, opacity: 0.35 + (0.65 * p.x) / Math.max(w, 1) }}
                      transition={{ delay: retraso + 0.25 + (1.3 * p.x) / Math.max(w, 1), type: 'spring', stiffness: 400, damping: 18 }}
                    />
                  ))}
              </g>
            )
          })}
          {destacarUltimo && ult !== undefined && (
            <g>
              <motion.circle
                cx={x(ult)}
                cy={y(valores[ult] as number)}
                r={10}
                style={{ fill: degradado[1] }}
                initial={{ opacity: 0, scale: 0.4 }}
                animate={{ opacity: [0.28, 0.05, 0.28], scale: [1, 1.7, 1] }}
                transition={{ delay: retraso + 1.6, duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
              />
              <motion.circle
                cx={x(ult)}
                cy={y(valores[ult] as number)}
                r={4.2}
                style={{ fill: degradado[1], filter: `drop-shadow(0 0 8px ${degradado[1]})` }}
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: retraso + 1.5, type: 'spring', stiffness: 380, damping: 16 }}
              />
            </g>
          )}
          {hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={m.arr} y2={alto - m.aba} strokeDasharray="2 3" style={{ stroke: 'var(--borde-fuerte)' }} />
              <circle cx={x(hover)} cy={y(valores[hover] as number)} r={4.5} strokeWidth={2} style={{ fill: 'var(--fondo)', stroke: degradado[1] }} />
            </g>
          )}
        </svg>
      )}
      {hover !== null && tooltip && (
        <div
          className="pointer-events-none absolute z-20 rounded-xl px-3 py-2 text-[12px] whitespace-nowrap shadow-xl"
          style={{
            left: Math.min(Math.max(x(hover) - 70, 0), Math.max(w - 160, 0)),
            top: y(valores[hover] as number) - 12,
            transform: 'translateY(-100%)',
            background: 'var(--tarjeta-solida)',
            border: '1px solid var(--borde-fuerte)',
          }}
        >
          {tooltip(hover)}
        </div>
      )}
    </div>
  )
}
