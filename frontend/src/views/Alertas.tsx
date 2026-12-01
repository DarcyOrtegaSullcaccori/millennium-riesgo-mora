import { ChevronRight, Download, Search } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Prioridad } from '../agente/agente'
import { COLOR_PRIORIDAD, Estado, Punto, Revisado } from '../components/Chips'
import { Cifra } from '../components/Cifra'
import { Menu } from '../components/Menu'
import { SUAVE } from '../components/movimiento'
import { Tarjeta } from '../components/Tarjeta'
import { ESTADOS, type EstadoGestion, nombreEstado } from '../estado/gestion'
import { useApp } from '../estado/store'
import { riesgo } from '../lib/formato'
import { descargar, escribirCsv } from '../lib/csv'
import { fCorta, sumarDias } from '../lib/fecha'

/** Archivo obligatorio del reto: codigo_cliente, fecha_corte, probabilidad (todas las filas). */
export function exportarPredicciones(contratos: { codigo: string; probabilidad: number }[], fechaCorte: string, demo: boolean) {
  const csv = escribirCsv(
    contratos.map((c) => ({ codigo_cliente: c.codigo, fecha_corte: fechaCorte, probabilidad: c.probabilidad.toFixed(6) })),
    ['codigo_cliente', 'fecha_corte', 'probabilidad'],
  )
  descargar(demo ? 'predicciones_DEMO.csv' : 'predicciones.csv', csv)
}

function Exportar({ lista, todo }: { lista: () => void; todo: () => void }) {
  const [abierto, setAbierto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const f = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setAbierto(false)
    window.addEventListener('mousedown', f)
    return () => window.removeEventListener('mousedown', f)
  }, [abierto])
  return (
    <div ref={ref} className="relative">
      <button type="button" className="boton" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}>
        <Download size={14} aria-hidden="true" /> Exportar
      </button>
      <AnimatePresence>
        {abierto && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="absolute right-0 z-30 mt-1.5 w-56 origin-top-right rounded-xl border border-borde p-1 shadow-2xl"
            style={{ background: 'var(--tarjeta-solida)' }}
          >
            {[
              { nombre: 'Esta lista', ayuda: 'Con motivo, acción y estado', f: lista },
              { nombre: 'CSV del reto', ayuda: 'Todas las predicciones', f: todo },
            ].map((o) => (
              <button
                key={o.nombre}
                type="button"
                onClick={() => {
                  o.f()
                  setAbierto(false)
                }}
                className="block w-full rounded-lg px-3 py-2 text-left hover:bg-hueco-2"
              >
                <span className="block text-[12.5px] font-medium">{o.nombre}</span>
                <span className="block text-[11.5px] text-tenue">{o.ayuda}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function Alertas() {
  const { enAlerta, alertas, ir, abrirFoco, hoy, dataset } = useApp()
  const [texto, setTexto] = useState('')
  const [prioridad, setPrioridad] = useState<Prioridad | 'todas'>('todas')
  const [motivo, setMotivo] = useState('todos')
  const [vence, setVence] = useState<'todas' | 'semana1' | 'semana2'>('todas')
  const [estado, setEstado] = useState<EstadoGestion | 'todos'>('todos')
  const [cartera, setCartera] = useState(false)

  const base = cartera ? alertas : enAlerta
  const motivos = useMemo(() => [...new Set(base.map((a) => a.propuesta.motivoCorto))].sort(), [base])
  const finS1 = sumarDias(hoy, 6)
  const filtradas = useMemo(
    () =>
      base
        .filter((a) => !texto || a.c.codigo.toLowerCase().includes(texto.trim().toLowerCase()))
        .filter((a) => prioridad === 'todas' || (a.enAlerta && a.propuesta.prioridad === prioridad))
        .filter((a) => motivo === 'todos' || a.propuesta.motivoCorto === motivo)
        .filter((a) => estado === 'todos' || a.gestion.estado === estado)
        .filter((a) => {
          const f = a.propuesta.proximoVence
          if (vence === 'todas') return true
          if (!f) return false
          return vence === 'semana1' ? f <= finS1 : f > finS1
        })
        .sort((a, b) => (cartera ? b.c.probabilidad - a.c.probabilidad : b.propuesta.puntaje - a.propuesta.puntaje)),
    [base, texto, prioridad, motivo, estado, vence, finS1, cartera],
  )

  const exportarLista = () =>
    descargar(
      `alertas_${dataset.fechaCorte}${dataset.fuente === 'demo' ? '_DEMO' : ''}.csv`,
      escribirCsv(
        filtradas.map((a) => ({
          codigo_cliente: a.c.codigo,
          probabilidad: a.c.probabilidad.toFixed(4),
          prioridad: a.propuesta.prioridad,
          motivo: a.propuesta.motivo,
          accion: a.gestion.accionEditada ?? a.propuesta.accion,
          proximo_vencimiento: a.propuesta.proximoVence ?? '',
          estado: nombreEstado(a.gestion.estado),
        })),
        ['codigo_cliente', 'probabilidad', 'prioridad', 'motivo', 'accion', 'proximo_vencimiento', 'estado'],
      ),
    )

  return (
    <Tarjeta etiqueta="Alertas" className="@min-[1100px]:h-full">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[24px] font-semibold tracking-[-0.02em]">Alertas</h1>
          <span className="text-[13px] text-tenue">
            <Cifra valor={filtradas.length} /> de {base.length}
          </span>
        </div>
        <Exportar lista={exportarLista} todo={() => exportarPredicciones(dataset.contratos, dataset.fechaCorte, dataset.fuente === 'demo')} />
      </header>

      <div className="mt-4 flex flex-wrap items-center gap-2" role="search">
        <label className="relative">
          <span className="sr-only">Buscar contrato</span>
          <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-tenue" aria-hidden="true" />
          <input className="campo w-[170px] pl-8" placeholder="Buscar código" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
        <div className="flex h-[34px] items-center gap-0.5 rounded-[11px] border border-borde bg-hueco p-0.5" role="radiogroup" aria-label="Prioridad">
          {(['todas', 'alta', 'media', 'baja'] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={prioridad === p}
              onClick={() => setPrioridad(p)}
              className={`relative flex h-full items-center gap-1.5 rounded-[9px] px-3 text-[12px] font-medium transition-colors ${prioridad === p ? 'text-texto' : 'text-tenue hover:text-texto'}`}
            >
              {prioridad === p && <motion.span layoutId="filtro-prioridad" className="absolute inset-0 rounded-[9px] bg-hueco-2" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              {p !== 'todas' && <span className="relative h-1.5 w-1.5 rounded-full" style={{ background: COLOR_PRIORIDAD[p] }} />}
              <span className="relative">{p === 'todas' ? 'Todas' : p === 'alta' ? 'Alta' : p === 'media' ? 'Media' : 'Baja'}</span>
            </button>
          ))}
        </div>
        <Menu etiqueta="Motivo" valor={motivo} opciones={[{ valor: 'todos', nombre: 'Todos los motivos' }, ...motivos.map((m) => ({ valor: m, nombre: m }))]} onCambio={setMotivo} />
        <Menu etiqueta="Vencimiento" valor={vence} opciones={[{ valor: 'todas', nombre: 'Cualquier fecha' }, { valor: 'semana1', nombre: 'Esta semana' }, { valor: 'semana2', nombre: 'La próxima' }]} onCambio={setVence} />
        <Menu etiqueta="Estado" valor={estado} opciones={[{ valor: 'todos', nombre: 'Todos los estados' }, ...ESTADOS.map((e) => ({ valor: e.id, nombre: e.nombre }))]} onCambio={setEstado} />
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-[12px] text-tenue">
          <input type="checkbox" checked={cartera} onChange={(e) => setCartera(e.target.checked)} className="h-3.5 w-3.5 accent-[#4f8ff7]" />
          Toda la cartera
        </label>
      </div>

      <div className="-mx-2 mt-3 min-h-[280px] flex-1 overflow-auto">
        <ul className="min-w-[760px]">
          <li className="sticky top-0 z-10 grid grid-cols-[34px_96px_150px_minmax(0,1fr)_96px_110px_20px] items-center gap-3 rounded-xl px-2 py-2 text-[11.5px] text-tenue" style={{ background: 'color-mix(in srgb, var(--tarjeta-solida) 82%, transparent)', backdropFilter: 'blur(10px)' }}>
            <span />
            <span>Contrato</span>
            <span>Riesgo</span>
            <span>Motivo</span>
            <span>Vence</span>
            <span>Estado</span>
            <span />
          </li>
          <AnimatePresence initial={false}>
            {filtradas.map((a, i) => (
              <motion.li
                key={a.c.codigo}
                layout="position"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 18) * 0.025, duration: 0.4, ease: SUAVE } }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                className="fila grid cursor-pointer grid-cols-[34px_96px_150px_minmax(0,1fr)_96px_110px_20px] items-center gap-3 px-2 py-2.5 text-[13px]"
                tabIndex={0}
                onClick={() => ir('contrato', a.c.codigo)}
                onKeyDown={(e) => e.key === 'Enter' && ir('contrato', a.c.codigo)}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    abrirFoco(a.c.codigo)
                  }}
                  aria-label={`Revisar ${a.c.codigo}`}
                  className="flex justify-center rounded-full"
                >
                  <Revisado hecho={a.gestion.estado !== 'por_revisar'} />
                </button>
                <span className="flex items-center gap-2 font-medium">
                  {a.enAlerta && <Punto color={COLOR_PRIORIDAD[a.propuesta.prioridad]} tam={6} />}
                  {a.c.codigo}
                </span>
                <span className="flex items-center gap-2.5">
                  <span className="h-[5px] w-20 overflow-hidden rounded-full" style={{ background: 'var(--pista)' }}>
                    <motion.span
                      className="block h-full rounded-full"
                      style={{ background: 'linear-gradient(90deg, #6b9eed, #f6b273)' }}
                      initial={{ width: 0 }}
                      animate={{ width: `${a.c.probabilidad * 100}%` }}
                      transition={{ delay: 0.15 + Math.min(i, 18) * 0.025, duration: 0.8, ease: SUAVE }}
                    />
                  </span>
                  <span className="text-[12px] text-texto-2">{riesgo(a.c.probabilidad)}%</span>
                </span>
                <span className="truncate text-texto-2" title={a.propuesta.motivo}>
                  {a.propuesta.motivoCorto}
                </span>
                <span className="text-[12px] text-tenue">{a.propuesta.proximoVence ? fCorta(a.propuesta.proximoVence) : '—'}</span>
                <Estado e={a.gestion.estado} />
                <ChevronRight size={15} className="text-tenue" aria-hidden="true" />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        {!filtradas.length && <p className="sub py-12 text-center">Ningún contrato con estos filtros.</p>}
      </div>
    </Tarjeta>
  )
}
