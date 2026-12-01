import { motion } from 'motion/react'
import { useId, useState } from 'react'
import type { Contrato } from '../dominio/tipos'
import { difDias, diaSemana, fDiaMes, fLarga, rangoDias } from '../lib/fecha'
import { unoDecimal } from '../lib/formato'
import { curvaSuave, tramos } from '../lib/svg'
import { useMedida } from '../lib/useMedida'
import { COLOR_CUOTA, NOMBRE_CUOTA } from './Chips'

/**
 * Uso del vehículo y pagos en la misma línea de tiempo: así se ve si el uso cae antes que el pago.
 * Línea = promedio de 7 días (solo días con reporte). Rayado = sin señal (no es 0 km).
 * Abajo, cada cuota en su fecha de vencimiento. A la derecha del corte, las 2 cuotas que se predicen.
 */
export function GraficoUso({ c, corte, alto = 300 }: { c: Contrato; corte: string; alto?: number }) {
  const id = useId().replace(/:/g, '')
  const [ref, { w }] = useMedida<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)

  const primerDia = c.gps[0]?.fecha ?? c.cuotas[0]?.vence ?? corte
  const ultimo = c.proximas[c.proximas.length - 1] ?? corte
  const dias = rangoDias(primerDia, ultimo > corte ? ultimo : corte)
  const porFecha = new Map(c.gps.map((d) => [d.fecha, d]))
  const datos = dias.map((f) => porFecha.get(f) ?? null)

  // promedio móvil de 7 días con al menos 3 días con reporte
  const movil = dias.map((f, i) => {
    if (f > corte) return null
    const ventana = datos.slice(Math.max(0, i - 6), i + 1).filter((d) => d && d.conReporte && d.km !== null)
    return ventana.length >= 3 ? ventana.reduce((s, d) => s + (d!.km as number), 0) / ventana.length : null
  })
  const kmMax = Math.max(60, ...datos.map((d) => d?.km ?? 0), ...movil.map((v) => v ?? 0)) * 1.1

  const m = { izq: 36, der: 14, arr: 26, aba: 70 }
  const ancho = Math.max(w - m.izq - m.der, 10)
  const paso = ancho / Math.max(dias.length - 1, 1)
  const x = (i: number) => m.izq + i * paso
  const baseGraf = alto - m.aba
  const y = (v: number) => m.arr + (1 - v / kmMax) * (baseGraf - m.arr)
  const iCorte = dias.indexOf(corte)
  const yCuotas = baseGraf + 30

  const cuotasPorDia = new Map(c.cuotas.map((q) => [q.vence, q]))
  const lineas = tramos(movil.map((v, i) => ({ v, i })), (d) => d.v !== null).map((t) => curvaSuave(t.items.map((d) => ({ x: x(d.i), y: y(d.v as number) }))))
  const ref7 = c.uso.kmDiaPrevio
  const marcasY = [0, Math.round(kmMax / 2 / 50) * 50].filter((v, i, a) => a.indexOf(v) === i)

  const dHover = hover !== null ? dias[hover] : null
  const gHover = dHover ? porFecha.get(dHover) : undefined
  const qHover = dHover ? cuotasPorDia.get(dHover) : undefined

  if (!c.gps.length && !c.cuotas.length) {
    return <p className="t-sub py-10 text-center">No hay datos de uso ni de pagos para este contrato.</p>
  }

  return (
    <div ref={ref} className="relative w-full" style={{ height: alto }}>
      {w > 0 && (
        <svg
          width={w}
          height={alto}
          className="block"
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            setHover(Math.max(0, Math.min(dias.length - 1, Math.round((e.clientX - r.left - m.izq) / paso))))
          }}
          onMouseLeave={() => setHover(null)}
          role="img"
          aria-label="Kilómetros por día del vehículo y vencimientos de cuotas"
        >
          <defs>
            <pattern id={`r${id}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" strokeWidth="2" style={{ stroke: 'var(--rayado)' }} />
            </pattern>
            <linearGradient id={`a${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: 'var(--azul-claro)', stopOpacity: 0.3 }} />
              <stop offset="1" style={{ stopColor: 'var(--azul-claro)', stopOpacity: 0 }} />
            </linearGradient>
            <linearGradient id={`f${id}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" style={{ stopColor: 'var(--p-naranja)', stopOpacity: 0.02 }} />
              <stop offset="1" style={{ stopColor: 'var(--p-naranja)', stopOpacity: 0.12 }} />
            </linearGradient>
          </defs>

          {/* zona futura: lo que se predice */}
          {iCorte >= 0 && iCorte < dias.length - 1 && (
            <g>
              <rect x={x(iCorte)} y={m.arr - 18} width={x(dias.length - 1) - x(iCorte) + paso / 2} height={yCuotas + 22 - m.arr} rx={10} fill={`url(#f${id})`} />
              <text x={x(iCorte) + 8} y={m.arr - 6} fontSize="11" fontWeight="700" style={{ fill: 'var(--p-naranja)' }}>
                Lo que se predice
              </text>
            </g>
          )}

          {/* guías horizontales */}
          {marcasY.map((v) => (
            <g key={v}>
              <line x1={m.izq} x2={w - m.der} y1={y(v)} y2={y(v)} style={{ stroke: 'var(--borde)' }} />
              <text x={m.izq - 8} y={y(v) + 4} textAnchor="end" fontSize="10.5" style={{ fill: 'var(--tenue)' }}>
                {v}
              </text>
            </g>
          ))}
          <text x={m.izq - 8} y={m.arr - 6} textAnchor="end" fontSize="10.5" style={{ fill: 'var(--tenue)' }}>
            km
          </text>

          {/* sin señal */}
          {datos.map((d, i) =>
            dias[i] <= corte && (!d || !d.conReporte) ? (
              <rect key={i} x={x(i) - paso / 2} y={m.arr} width={paso} height={baseGraf - m.arr} fill={`url(#r${id})`} />
            ) : null,
          )}

          {/* km de cada día */}
          {datos.map((d, i) =>
            d && d.conReporte && d.km !== null ? (
              <motion.line
                key={i}
                x1={x(i)}
                x2={x(i)}
                y1={baseGraf}
                initial={{ y2: baseGraf }}
                animate={{ y2: y(d.km) }}
                transition={{ delay: 0.15 + i * 0.008, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                strokeWidth={Math.max(1.5, Math.min(4, paso * 0.45))}
                strokeLinecap="round"
                style={{ stroke: 'var(--azul-claro)', opacity: hover === i ? 0.7 : 0.2 }}
              />
            ) : null,
          )}

          {/* promedio previo */}
          {ref7 !== null && ref7 > 0 && (
            <g>
              <line x1={x(Math.max(iCorte - 13, 0))} x2={x(Math.max(iCorte - 7, 0))} y1={y(ref7)} y2={y(ref7)} strokeDasharray="5 5" style={{ stroke: 'var(--tenue)', opacity: 0.8 }} />
              {/* leyenda arriba a la izquierda: no se cruza con la curva */}
              <line x1={m.izq + 8} x2={m.izq + 26} y1={m.arr - 10} y2={m.arr - 10} strokeDasharray="5 4" style={{ stroke: 'var(--tenue)' }} />
              <text x={m.izq + 32} y={m.arr - 6} fontSize="10.5" style={{ fill: 'var(--tenue)' }}>
                Semana anterior: {Math.round(ref7)} km/día
              </text>
            </g>
          )}

          {/* promedio móvil */}
          {lineas.map((d, k) => (
            <g key={k}>
              <motion.path d={d} fill="none" strokeWidth={7} strokeLinecap="round" style={{ stroke: 'var(--azul-claro)', opacity: 0.25, filter: 'blur(5px)' }} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.3, duration: 1.6, ease: [0.16, 1, 0.3, 1] }} />
              <motion.path d={d} fill="none" strokeWidth={2.4} strokeLinecap="round" style={{ stroke: 'var(--azul-claro)' }} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.3, duration: 1.6, ease: [0.16, 1, 0.3, 1] }} />
            </g>
          ))}

          {/* corte */}
          {iCorte >= 0 && (
            <g>
              <line x1={x(iCorte)} x2={x(iCorte)} y1={m.arr - 18} y2={yCuotas + 4} strokeDasharray="3 4" style={{ stroke: 'var(--p-naranja)', opacity: 0.7 }} />
              <text x={x(iCorte) - 6} y={m.arr - 6} textAnchor="end" fontSize="11" fontWeight="700" style={{ fill: 'var(--texto)' }}>
                Corte {fDiaMes(corte)}
              </text>
            </g>
          )}

          {/* eje de semanas */}
          {dias.map((f, i) =>
            diaSemana(f) === 0 ? (
              <g key={f}>
                <line x1={x(i)} x2={x(i)} y1={baseGraf} y2={baseGraf + 4} style={{ stroke: 'var(--borde-fuerte)' }} />
                <text x={x(i)} y={baseGraf + 15} textAnchor="middle" fontSize="10.5" style={{ fill: 'var(--tenue)' }}>
                  {fDiaMes(f)}
                </text>
              </g>
            ) : null,
          )}

          {/* cuotas */}
          <line x1={m.izq} x2={w - m.der} y1={yCuotas} y2={yCuotas} style={{ stroke: 'var(--borde)' }} />
          {c.cuotas.map((q) => {
            const i = difDias(q.vence, dias[0])
            if (i < 0 || i >= dias.length) return null
            const color = COLOR_CUOTA[q.estado]
            const futura = q.estado === 'por_vencer'
            const hueca = futura || q.estado === 'pendiente' || q.estado === 'parcial'
            const etiqueta =
              q.estado === 'por_vencer' ? 'vence' : q.estado === 'pendiente' ? 'sin pago' : q.estado === 'parcial' ? 'parcial' : q.estado === 'refinanciada' ? 'refin.' : q.diasAtraso !== null ? (q.diasAtraso > 0 ? `+${q.diasAtraso}` : q.diasAtraso === 0 ? '0' : `${q.diasAtraso}`) : ''
            return (
              <g key={q.vence}>
                {futura && <circle cx={x(i)} cy={yCuotas} r={11} style={{ fill: color, opacity: 0.16 }} />}
                <circle
                  cx={x(i)}
                  cy={yCuotas}
                  r={futura ? 6 : 5}
                  strokeWidth={2}
                  strokeDasharray={futura ? '3 2' : undefined}
                  style={{ fill: hueca ? 'var(--fondo)' : color, stroke: color, filter: q.estado === 'a_tiempo' ? undefined : `drop-shadow(0 0 5px ${color})` }}
                />
                <text x={x(i)} y={yCuotas + 22} textAnchor="middle" fontSize="10.5" fontWeight="700" style={{ fill: q.estado === 'a_tiempo' ? 'var(--tenue)' : color }}>
                  {etiqueta}
                </text>
              </g>
            )
          })}
          <text x={m.izq - 8} y={yCuotas + 4} textAnchor="end" fontSize="10.5" style={{ fill: 'var(--tenue)' }}>
            cuota
          </text>

          {hover !== null && (
            <line x1={x(hover)} x2={x(hover)} y1={m.arr} y2={yCuotas} strokeDasharray="2 3" style={{ stroke: 'var(--borde-fuerte)' }} />
          )}
        </svg>
      )}

      {dHover && (
        <div
          className="rounded-xl border border-borde pointer-events-none absolute z-10 px-3 py-2 text-xs"
          style={{ left: Math.min(Math.max(x(hover!) - 80, 0), Math.max(w - 190, 0)), top: 0, minWidth: 170, background: 'var(--tarjeta-solida)', backdropFilter: 'blur(12px)' }}
        >
          <div className="font-bold capitalize">{fLarga(dHover)}</div>
          {dHover > corte ? (
            <div className="text-tenue">Después del corte</div>
          ) : !gHover || !gHover.conReporte ? (
            <div className="text-tenue">Sin señal del GPS: no se cuenta como 0 km</div>
          ) : (
            <div>
              {unoDecimal(gHover.km)} km
              {movil[hover!] !== null && <span className="text-tenue"> · promedio 7 días {Math.round(movil[hover!] as number)}</span>}
            </div>
          )}
          {qHover && (
            <div className="mt-1" style={{ color: COLOR_CUOTA[qHover.estado] }}>
              Cuota {qHover.n}: {NOMBRE_CUOTA[qHover.estado]}
              {qHover.diasAtraso !== null && qHover.diasAtraso > 0 ? ` (${qHover.diasAtraso} días)` : ''}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
