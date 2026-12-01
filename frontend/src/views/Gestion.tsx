import { LayoutGroup, motion } from 'motion/react'
import { Anillo } from '../components/Anillo'
import { COLOR_ESTADO, COLOR_PRIORIDAD, Punto } from '../components/Chips'
import { Cifra } from '../components/Cifra'
import { SUAVE } from '../components/movimiento'
import { Tarjeta } from '../components/Tarjeta'
import { ESTADOS, type EstadoGestion } from '../estado/gestion'
import { useApp } from '../estado/store'
import { riesgo } from '../lib/formato'
import { fCorta } from '../lib/fecha'

export function Gestion() {
  const { enAlerta, ir, mover, abrirFoco } = useApp()
  const revisados = enAlerta.filter((a) => a.gestion.estado !== 'por_revisar').length
  const cuenta = (e: EstadoGestion) => enAlerta.filter((a) => a.gestion.estado === e).length

  return (
    <div className="flex flex-col gap-4 @min-[1100px]:h-full">
      <Tarjeta etiqueta="Gestión de la semana" className="py-4">
        <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
          <div className="flex items-center gap-4">
            <Anillo valor={revisados / Math.max(enAlerta.length, 1)} tam={58} grosor={6} etiqueta={`${revisados} de ${enAlerta.length} revisados`} />
            <div>
              <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Gestión</h1>
              <p className="sub">
                <Cifra valor={revisados} className="font-semibold text-texto" /> de {enAlerta.length} revisados por una persona
              </p>
            </div>
          </div>
          <dl className="ml-auto flex gap-8">
            {(['por_contactar', 'promesa', 'escalado', 'cerrado'] as const).map((e) => (
              <div key={e}>
                <dt className="sub flex items-center gap-1.5">
                  <Punto color={COLOR_ESTADO[e]} tam={6} />
                  {ESTADOS.find((x) => x.id === e)!.nombre}
                </dt>
                <dd className="mt-1 text-[20px] font-semibold">
                  <Cifra valor={cuenta(e)} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </Tarjeta>

      <div className="min-h-0 flex-1 overflow-x-auto pb-1">
        <LayoutGroup>
          <div className="grid h-full min-h-[420px] auto-cols-[minmax(200px,1fr)] grid-flow-col gap-3">
            {ESTADOS.map((col, ci) => {
              const items = enAlerta.filter((a) => a.gestion.estado === col.id).sort((a, b) => b.propuesta.puntaje - a.propuesta.puntaje)
              return (
                <motion.section
                  key={col.id}
                  aria-label={col.nombre}
                  className="tarjeta flex min-h-0 flex-col p-3"
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.08 + ci * 0.06, duration: 0.6, ease: SUAVE }}
                >
                  <header className="mb-3 flex items-center gap-2 px-1">
                    <Punto color={COLOR_ESTADO[col.id]} brillo={col.id !== 'por_revisar' && col.id !== 'cerrado'} />
                    <h2 className="text-[13px] font-semibold">{col.nombre}</h2>
                    <motion.span key={items.length} initial={{ scale: 1.4, opacity: 0.4 }} animate={{ scale: 1, opacity: 1 }} className="ml-auto text-[12px] font-semibold text-tenue">
                      {items.length}
                    </motion.span>
                  </header>
                  <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
                    {items.slice(0, 40).map((a) => (
                      <motion.li
                        key={a.c.codigo}
                        layoutId={`g-${a.c.codigo}`}
                        layout
                        transition={{ type: 'spring', stiffness: 320, damping: 32 }}
                        className="rounded-[14px] border border-borde bg-hueco p-3"
                      >
                        <div className="flex items-center gap-2">
                          <Punto color={COLOR_PRIORIDAD[a.propuesta.prioridad]} tam={6} />
                          <button type="button" className="text-[13px] font-medium hover:text-azul-claro" onClick={() => ir('contrato', a.c.codigo)}>
                            {a.c.codigo}
                          </button>
                          <span className="ml-auto text-[11.5px] text-tenue">{riesgo(a.c.probabilidad)}%</span>
                        </div>
                        <p className="mt-1.5 text-[12px] leading-snug text-texto-2">{a.propuesta.motivoCorto}</p>
                        {a.propuesta.proximoVence && <p className="mt-0.5 text-[11px] text-tenue">Vence {fCorta(a.propuesta.proximoVence)}</p>}
                        <div className="mt-2.5">
                          {col.id === 'por_revisar' ? (
                            <button type="button" className="boton h-7 w-full text-[12px]" onClick={() => abrirFoco(a.c.codigo)}>
                              Revisar
                            </button>
                          ) : (
                            <select className="campo h-7 w-full pl-2 text-[12px]" value={a.gestion.estado} onChange={(e) => mover(a.c.codigo, e.target.value as EstadoGestion)} aria-label={`Mover ${a.c.codigo}`}>
                              {ESTADOS.filter((e) => e.id !== 'por_revisar').map((e) => (
                                <option key={e.id} value={e.id}>
                                  {e.nombre}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </motion.li>
                    ))}
                    {items.length > 40 && <li className="py-2 text-center text-[11.5px] text-tenue">y {items.length - 40} más</li>}
                    {!items.length && <li className="py-8 text-center text-[12px] text-apagado">Vacío</li>}
                  </ul>
                </motion.section>
              )
            })}
          </div>
        </LayoutGroup>
      </div>
    </div>
  )
}
