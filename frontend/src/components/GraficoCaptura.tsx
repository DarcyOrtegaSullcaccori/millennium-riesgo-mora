import { motion } from 'motion/react'
import { useId } from 'react'
import type { PuntoCurva } from '../dominio/tipos'
import { curvaSuave } from '../lib/svg'
import { useMedida } from '../lib/useMedida'

/** Curva de captura: si cobranza contacta al x % con más riesgo, ¿qué parte de los atrasos anticipa? */
export function GraficoCaptura({ curva, alto = 300, topPct }: { curva: PuntoCurva[]; alto?: number; topPct: number }) {
  const id = useId().replace(/:/g, '')
  const [ref, { w }] = useMedida<HTMLDivElement>()
  const m = { izq: 42, der: 16, arr: 16, aba: 40 }
  const x = (v: number) => m.izq + v * (w - m.izq - m.der)
  const y = (v: number) => m.arr + (1 - v) * (alto - m.arr - m.aba)
  const linea = (k: 'modelo' | 'baseline') => curvaSuave(curva.map((p) => ({ x: x(p.pct), y: y(p[k]) })))
  const interp = (k: 'modelo' | 'baseline') => {
    const i = curva.findIndex((p) => p.pct >= topPct)
    if (i <= 0) return curva[0]?.[k] ?? 0
    const a = curva[i - 1]
    const b = curva[i]
    return a[k] + ((topPct - a.pct) / (b.pct - a.pct || 1)) * (b[k] - a[k])
  }
  const vm = interp('modelo')
  const vb = interp('baseline')
  const ticks = [0, 0.2, 0.4, 0.6, 0.8, 1]

  return (
    <div ref={ref} className="relative w-full" style={{ height: alto }}>
      {w > 0 && curva.length > 1 && (
        <svg width={w} height={alto} role="img" aria-label={`Con el ${Math.round(topPct * 100)} % de contratos de mayor riesgo, el modelo anticipa ${Math.round(vm * 100)} % de los atrasos y el modelo de solo pagos ${Math.round(vb * 100)} %`}>
          <defs>
            <linearGradient id={`a${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: 'var(--azul-claro)', stopOpacity: 0.25 }} />
              <stop offset="1" style={{ stopColor: 'var(--azul-claro)', stopOpacity: 0 }} />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={m.izq} x2={w - m.der} y1={y(t)} y2={y(t)} style={{ stroke: 'var(--borde)' }} />
              <text x={m.izq - 8} y={y(t) + 4} textAnchor="end" fontSize="10.5" style={{ fill: 'var(--tenue)' }}>
                {Math.round(t * 100)} %
              </text>
              <text x={x(t)} y={alto - m.aba + 16} textAnchor="middle" fontSize="10.5" style={{ fill: 'var(--tenue)' }}>
                {Math.round(t * 100)} %
              </text>
            </g>
          ))}
          <text x={(m.izq + w - m.der) / 2} y={alto - 4} textAnchor="middle" fontSize="11" style={{ fill: 'var(--tenue)' }}>
            Contratos contactados, de mayor a menor riesgo
          </text>

          {/* al azar */}
          <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} strokeDasharray="2 5" style={{ stroke: 'var(--apagado)' }} />

          {/* zona del top */}
          <rect x={x(0)} y={m.arr} width={x(topPct) - x(0)} height={alto - m.arr - m.aba} style={{ fill: 'var(--p-naranja)', opacity: 0.06 }} />
          <line x1={x(topPct)} x2={x(topPct)} y1={m.arr} y2={alto - m.aba} strokeDasharray="3 4" style={{ stroke: 'var(--p-naranja)', opacity: 0.8 }} />

          <path d={`${linea('modelo')}L${x(1)},${y(0)}L${x(0)},${y(0)}Z`} fill={`url(#a${id})`} />
          <path d={linea('baseline')} fill="none" strokeWidth={2} strokeDasharray="6 5" style={{ stroke: 'var(--violeta)' }} />
          <motion.path initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.8, delay: 0.2, ease: [0.16, 1, 0.3, 1] }} d={linea('modelo')} fill="none" strokeWidth={7} style={{ stroke: 'var(--azul-claro)', opacity: 0.25, filter: 'blur(5px)' }} />
          <motion.path d={linea('modelo')} fill="none" strokeWidth={2.6} style={{ stroke: 'var(--azul-claro)' }} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.8, delay: 0.2, ease: [0.16, 1, 0.3, 1] }} />

          <circle cx={x(topPct)} cy={y(vb)} r={4.5} strokeWidth={2} style={{ fill: 'var(--fondo)', stroke: 'var(--violeta)' }} />
          <circle cx={x(topPct)} cy={y(vm)} r={5} style={{ fill: 'var(--azul-claro)', filter: 'drop-shadow(0 0 6px var(--azul-claro))' }} />
          <text x={x(topPct) + 10} y={y(vm) - 6} fontSize="12" fontWeight="700" style={{ fill: 'var(--azul-claro)', paintOrder: 'stroke', stroke: 'var(--fondo)', strokeWidth: 5, strokeLinejoin: 'round' }}>
            Con GPS: {Math.round(vm * 100)} %
          </text>
          <text x={x(topPct) + 10} y={y(vb) + 16} fontSize="12" fontWeight="700" style={{ fill: 'var(--violeta)', paintOrder: 'stroke', stroke: 'var(--fondo)', strokeWidth: 5, strokeLinejoin: 'round' }}>
            Solo pagos: {Math.round(vb * 100)} %
          </text>
        </svg>
      )}
      {curva.length <= 1 && (
        <div className="flex h-full items-center justify-center text-center">
          <p className="t-sub max-w-xs">La curva aparece cuando el equipo de modelo comparta sus métricas de validación (metricas.json).</p>
        </div>
      )}
    </div>
  )
}
