import { ArrowLeft, Check, ChevronLeft, ChevronRight, Pencil, Headset } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Anillo } from '../components/Anillo'
import { avisar } from '../components/Avisos'
import { ChipPrioridad, COLOR_CUOTA, Estado, NOMBRE_CUOTA, Punto } from '../components/Chips'
import { Cifra } from '../components/Cifra'
import { GraficoUso } from '../components/GraficoUso'
import { SUAVE } from '../components/movimiento'
import { Propuesta } from '../components/Propuesta'
import { Tarjeta } from '../components/Tarjeta'
import type { EstadoGestion } from '../estado/gestion'
import { type Alerta, useApp } from '../estado/store'
import { fCorta } from '../lib/fecha'
import { entero, riesgo, signoPct, unoDecimal } from '../lib/formato'

function Dato({ nombre, valor, nota, alerta, retraso }: { nombre: string; valor: string; nota: string; alerta?: boolean; retraso: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: retraso, duration: 0.5, ease: SUAVE }}
      className="min-w-0 rounded-[14px] border border-borde bg-hueco px-3 py-2.5"
    >
      <p className="sub truncate">{nombre}</p>
      <p className="mt-1 text-[19px] font-semibold tracking-[-0.02em]" style={alerta ? { color: 'var(--p-naranja)' } : undefined}>
        {valor}
      </p>
      <p className="truncate text-[11.5px] text-tenue">{nota}</p>
    </motion.div>
  )
}

const RESULTADOS: { estado: EstadoGestion | null; nombre: string }[] = [
  { estado: 'contactado', nombre: 'Contactado' },
  { estado: 'promesa', nombre: 'Promesa de pago' },
  { estado: null, nombre: 'No contestó' },
  { estado: 'escalado', nombre: 'Escalar' },
  { estado: 'cerrado', nombre: 'Pagó' },
]

function AgenteContrato({ a }: { a: Alerta }) {
  const { aprobar, mover, registrar } = useApp()
  const [editando, setEditando] = useState(false)
  const g = a.gestion
  return (
    <Tarjeta etiqueta="Propuesta del agente" retraso={0.15} className="@min-[1100px]:row-span-3">
      <header className="mb-5 flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl" style={{ background: 'linear-gradient(135deg, #ffc09c, #e0794a)', boxShadow: '0 0 20px -4px rgba(255,160,110,.75)' }}>
          <Headset size={16} className="text-[#2a1206]" aria-hidden="true" />
        </span>
        <h2 className="titulo flex-1">Agente de cobranza</h2>
        <Estado e={g.estado} />
      </header>
      <div className="-mr-2 min-h-0 flex-1 space-y-6 overflow-y-auto pr-2">
        <Propuesta key={a.c.codigo} a={a} editando={editando} setEditando={setEditando} />

        <AnimatePresence mode="wait" initial={false}>
          {!editando && g.estado === 'por_revisar' ? (
            <motion.div key="aprobar" className="flex gap-2" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
              <button type="button" className="boton flex-1" onClick={() => setEditando(true)}>
                <Pencil size={13} aria-hidden="true" /> Editar
              </button>
              <motion.button
                whileTap={{ scale: 0.95 }}
                type="button"
                className="boton boton-primario flex-[2]"
                onClick={() => {
                  aprobar(a.c.codigo)
                  avisar(`${a.c.codigo} pasa a «Por contactar»`)
                }}
              >
                <Check size={14} aria-hidden="true" /> Aprobar
              </motion.button>
            </motion.div>
          ) : !editando ? (
            <motion.section key="resultado" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} aria-label="Resultado de la gestión">
              <h3 className="sub mb-2">Resultado</h3>
              <div className="flex flex-wrap gap-1.5">
                {RESULTADOS.map((r) => (
                  <motion.button
                    key={r.nombre}
                    whileTap={{ scale: 0.94 }}
                    type="button"
                    className="boton h-8 px-3 text-[12px]"
                    onClick={() => {
                      if (r.estado) mover(a.c.codigo, r.estado)
                      else registrar(a.c.codigo, 'No contestó')
                      avisar(`Registrado: ${r.nombre}`)
                    }}
                  >
                    {r.nombre}
                  </motion.button>
                ))}
              </div>
            </motion.section>
          ) : null}
        </AnimatePresence>

        {g.historial.length > 0 && (
          <section aria-label="Historial">
            <h3 className="sub mb-2">Historial</h3>
            <ol className="space-y-1.5">
              <AnimatePresence initial={false}>
                {[...g.historial]
                  .reverse()
                  .slice(0, 4)
                  .map((h) => (
                    <motion.li key={h.ts} layout initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} className="flex gap-3 text-[12px]">
                      <span className="w-[74px] shrink-0 text-tenue">{new Date(h.ts).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                      <span className="text-texto-2">{h.texto}</span>
                    </motion.li>
                  ))}
              </AnimatePresence>
            </ol>
          </section>
        )}
      </div>
    </Tarjeta>
  )
}

export function Contrato() {
  const { ruta, buscar, enAlerta, ir, dataset } = useApp()
  const a = buscar(ruta.codigo)
  useEffect(() => {
    // solo si de verdad estamos en Contrato (mientras la vista sale, la ruta ya es otra)
    if (ruta.vista === 'contrato' && !a && enAlerta[0]) ir('contrato', enAlerta[0].c.codigo)
  }, [ruta.vista, a, enAlerta, ir])
  if (!a) return null

  const { c, propuesta: p } = a
  const i = enAlerta.findIndex((x) => x.c.codigo === c.codigo)
  const anterior = i > 0 ? enAlerta[i - 1] : undefined
  const siguiente = i >= 0 && i < enAlerta.length - 1 ? enAlerta[i + 1] : undefined
  const maxEfecto = Math.max(0.01, ...c.senales.map((s) => Math.abs(s.efecto)))
  const u = c.uso
  const pg = c.pagos

  return (
    <div className="grid gap-4 @min-[1100px]:h-full @min-[1100px]:grid-cols-[minmax(0,1fr)_380px] @min-[1100px]:grid-rows-[auto_auto_minmax(0,1fr)]">
      {/* cabecera */}
      <Tarjeta etiqueta="Contrato" className="py-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <button type="button" className="icono-boton border border-borde" onClick={() => ir('alertas')} aria-label="Volver a alertas">
            <ArrowLeft size={16} />
          </button>
          <div>
            <h1 className="text-[26px] leading-none font-semibold tracking-[-0.025em]">{c.codigo}</h1>
            <div className="mt-2 flex items-center gap-3">
              {a.enAlerta && <ChipPrioridad p={p.prioridad} />}
              <span className="text-[12px] text-tenue">Vence {c.proximas.length ? c.proximas.map((f) => fCorta(f)).join(' y ') : '—'}</span>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <Anillo valor={c.probabilidad} tam={66} grosor={6} colores={['#ffeac8', '#f08a52']} etiqueta={`Probabilidad ${Math.round(c.probabilidad * 100)} %`} retraso={0.2}>
              <span className="cifra text-[16px]">
                <Cifra valor={riesgo(c.probabilidad)} retraso={0.2} />%
              </span>
            </Anillo>
            <p className="max-w-[92px] text-[11.5px] leading-snug text-tenue">riesgo de atraso de 7+ días</p>
          </div>
          <div className="flex gap-1">
            <button type="button" className="icono-boton border border-borde disabled:opacity-30" disabled={!anterior} onClick={() => anterior && ir('contrato', anterior.c.codigo)} aria-label="Alerta anterior">
              <ChevronLeft size={16} />
            </button>
            <button type="button" className="icono-boton border border-borde disabled:opacity-30" disabled={!siguiente} onClick={() => siguiente && ir('contrato', siguiente.c.codigo)} aria-label="Alerta siguiente">
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </Tarjeta>

      <AgenteContrato a={a} />

      {/* uso y pagos */}
      <Tarjeta
        titulo="Uso y pagos"
        retraso={0.08}
        extra={
          <div className="hidden flex-wrap justify-end gap-x-3 gap-y-1 text-[11px] text-tenue @min-[900px]:flex">
            {(['a_tiempo', 'tarde', 'tarde_grave', 'por_vencer'] as const).map((e) => (
              <span key={e} className="flex items-center gap-1.5">
                <Punto color={COLOR_CUOTA[e]} tam={6} brillo={e !== 'a_tiempo'} />
                {NOMBRE_CUOTA[e]}
              </span>
            ))}
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: 'repeating-linear-gradient(45deg, var(--rayado) 0 2px, transparent 2px 4px)' }} /> Sin señal
            </span>
          </div>
        }
      >
        <GraficoUso c={c} corte={dataset.fechaCorte} alto={250} />
      </Tarjeta>

      {/* señales y números */}
      <div className="grid min-h-0 gap-4 @min-[900px]:grid-cols-[1.15fr_1fr]">
        <Tarjeta titulo="Por qué está en riesgo" retraso={0.16}>
          <ul className="min-h-0 flex-1 space-y-3.5 overflow-y-auto">
            {c.senales.slice(0, 4).map((s, k) => {
              const sube = s.efecto > 0
              return (
                <li key={s.clave}>
                  <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
                    <span className="font-medium">{s.etiqueta}</span>
                    <span className="text-[11px]" style={{ color: sube ? 'var(--p-naranja)' : 'var(--verde)' }}>
                      {sube ? 'sube' : 'baja'}
                    </span>
                  </div>
                  <div className="mt-1.5 h-[5px] overflow-hidden rounded-full" style={{ background: 'var(--pista)' }}>
                    <motion.div
                      className="h-full rounded-full"
                      style={{ background: sube ? 'linear-gradient(90deg, #f6b273, #ff9f68)' : 'var(--verde)', boxShadow: `0 0 8px ${sube ? 'rgba(246,178,115,.6)' : 'rgba(111,220,180,.5)'}` }}
                      initial={{ width: 0 }}
                      animate={{ width: `${(Math.abs(s.efecto) / maxEfecto) * 100}%` }}
                      transition={{ delay: 0.3 + k * 0.08, duration: 0.9, ease: SUAVE }}
                    />
                  </div>
                  <p className="mt-1 truncate text-[11.5px] text-tenue" title={s.texto}>
                    {s.texto}
                  </p>
                </li>
              )
            })}
            {!c.senales.length && c.alertaModelo && <li className="text-[12.5px] text-texto-2">{c.alertaModelo.motivo}</li>}
          </ul>
        </Tarjeta>
        <Tarjeta titulo="En números" retraso={0.22}>
          <div className="grid grid-cols-2 gap-2">
            <Dato nombre="Cuotas vencidas" valor={String(pg.pendientes)} nota={pg.pendientes ? `hace ${pg.diasPendienteMax} días` : 'al día'} alerta={pg.pendientes > 0} retraso={0.3} />
            <Dato nombre="Atraso promedio" valor={pg.atrasoProm === null ? '—' : `${unoDecimal(pg.atrasoProm)} d`} nota={`últimas 3: ${pg.atrasoUlt3 === null ? '—' : `${unoDecimal(pg.atrasoUlt3)} d`}`} retraso={0.36} />
            <Dato nombre="Km por día" valor={entero(u.kmDiaReciente)} nota={`${signoPct(u.cambioKm)} vs. semana anterior`} alerta={(u.cambioKm ?? 0) <= -0.4} retraso={0.42} />
            <Dato nombre="Días con señal" valor={u.diasConReporte7d === null ? '—' : `${u.diasConReporte7d} de 7`} nota={u.desconexiones7d ? `${u.desconexiones7d} desconexiones` : 'sin desconexiones'} retraso={0.48} />
          </div>
        </Tarjeta>
      </div>
    </div>
  )
}
