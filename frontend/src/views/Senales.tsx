import { motion } from 'motion/react'
import { Cifra } from '../components/Cifra'
import { GraficoCaptura } from '../components/GraficoCaptura'
import { SUAVE } from '../components/movimiento'
import { Tarjeta } from '../components/Tarjeta'
import { useApp } from '../estado/store'

function Leyenda({ color, nombre, trazo }: { color: string; nombre: string; trazo: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <svg width="18" height="4" aria-hidden="true">
        <line x1="0" y1="2" x2="18" y2="2" stroke={color} strokeWidth="2" strokeDasharray={trazo} />
      </svg>
      {nombre}
    </span>
  )
}

export function Senales() {
  const { dataset, enAlerta, cfg } = useApp()
  const m = dataset.metricas
  const motivos = Object.entries(
    enAlerta.reduce<Record<string, number>>((acc, a) => {
      acc[a.propuesta.motivoCorto] = (acc[a.propuesta.motivoCorto] ?? 0) + 1
      return acc
    }, {}),
  ).sort((a, b) => b[1] - a[1])
  const maxMotivo = Math.max(1, ...motivos.map(([, n]) => n))
  const top = Math.round(cfg.topPct * 100)

  return (
    <div className="grid gap-4 @min-[1100px]:h-full @min-[1100px]:grid-cols-[1.4fr_1fr] @min-[1100px]:grid-rows-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Tarjeta titulo="Qué tan bien anticipa" retraso={0.05}>
        {m.capturaModelo !== null && (
          <div className="mb-2 flex flex-wrap items-end gap-x-8 gap-y-2">
            <div>
              <div className="cifra text-[38px]">
                <Cifra valor={Math.round(m.capturaModelo * 100)} retraso={0.2} />
                <span className="ml-0.5 text-[20px] font-medium">%</span>
              </div>
              <p className="mt-1 text-[12.5px] text-texto-2">con GPS y pagos</p>
            </div>
            {m.capturaBaseline !== null && (
              <div>
                <div className="cifra text-[24px] text-tenue">
                  <Cifra valor={Math.round(m.capturaBaseline * 100)} retraso={0.3} />%
                </div>
                <p className="mt-1 text-[12.5px] text-tenue">solo pagos</p>
              </div>
            )}
            <p className="ml-auto max-w-[30ch] text-right text-[12px] text-tenue">de los atrasos nuevos, llamando al {top} % con más riesgo</p>
          </div>
        )}
        <div className="min-h-[240px] flex-1">
          <GraficoCaptura curva={m.curva} topPct={cfg.topPct} alto={270} />
        </div>
        <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-[11.5px] text-tenue">
          <Leyenda color="var(--azul-claro)" nombre="Con GPS y pagos" trazo="0" />
          <Leyenda color="var(--violeta)" nombre="Solo pagos" trazo="5 4" />
          <Leyenda color="var(--apagado)" nombre="Al azar" trazo="2 4" />
        </div>
      </Tarjeta>

      <Tarjeta titulo="Qué mira el modelo" retraso={0.12}>
        <ul className="min-h-0 flex-1 space-y-3.5 overflow-y-auto pr-1">
          {m.importancia.slice(0, 7).map((s, i) => (
            <li key={s.clave} title={s.explicacion}>
              <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
                <span className="font-medium">{s.etiqueta}</span>
                <span className="text-tenue">{Math.round(s.peso * 100)}</span>
              </div>
              <div className="mt-1.5 h-[5px] overflow-hidden rounded-full" style={{ background: 'var(--pista)' }}>
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: 'linear-gradient(90deg, #377cdb, #72c8f7)', boxShadow: '0 0 8px rgba(114,200,247,.45)' }}
                  initial={{ width: 0 }}
                  animate={{ width: `${s.peso * 100}%` }}
                  transition={{ delay: 0.3 + i * 0.07, duration: 0.9, ease: SUAVE }}
                />
              </div>
            </li>
          ))}
        </ul>
      </Tarjeta>

      <Tarjeta titulo="Por qué entra cada alerta" retraso={0.2}>
        <ul className="min-h-0 flex-1 space-y-2.5 overflow-y-auto">
          {motivos.map(([nombre, n], i) => (
            <li key={nombre} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_28px] items-center gap-3 text-[12.5px]">
              <span className="truncate text-texto-2">{nombre}</span>
              <span className="h-[5px] overflow-hidden rounded-full" style={{ background: 'var(--pista)' }}>
                <motion.span
                  className="block h-full rounded-full"
                  style={{ background: 'linear-gradient(90deg, #8a6af1, #6b9eed)' }}
                  initial={{ width: 0 }}
                  animate={{ width: `${(n / maxMotivo) * 100}%` }}
                  transition={{ delay: 0.35 + i * 0.06, duration: 0.9, ease: SUAVE }}
                />
              </span>
              <span className="text-right font-medium">{n}</span>
            </li>
          ))}
        </ul>
      </Tarjeta>

      <Tarjeta titulo="Hallazgo" retraso={0.28} className="relative overflow-hidden">
        <span aria-hidden="true" className="respira pointer-events-none absolute -right-16 -bottom-16 h-48 w-48 rounded-full blur-3xl" style={{ background: 'var(--luz-roja)', opacity: 0.35 }} />
        <p className="relative mt-auto text-[20px] leading-snug font-semibold tracking-[-0.015em]">{m.hallazgo ?? 'Aparece cuando el modelo lo comparta.'}</p>
        {dataset.fuente === 'demo' && <p className="relative mt-3 text-[11.5px] text-tenue">Calculado con datos de demostración.</p>}
      </Tarjeta>
    </div>
  )
}
