import { Activity, Database, Download, Play, Siren, Headset, SquareKanban } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { Anillo } from '../components/Anillo'
import { Barras } from '../components/Barras'
import { COLOR_PRIORIDAD, Estado, Punto, Revisado } from '../components/Chips'
import { Cifra } from '../components/Cifra'
import { Curva } from '../components/Curva'
import { Menu } from '../components/Menu'
import { ola, SUAVE } from '../components/movimiento'
import { Tarjeta } from '../components/Tarjeta'
import { useApp } from '../estado/store'
import { riesgo } from '../lib/formato'
import { diaNum, fDiaMes, lunesDe, mesCorto, nombreDia, nombreDiaLargo, rangoDias, saludo, sumarDias } from '../lib/fecha'
import { exportarPredicciones } from './Alertas'

const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

function useReloj() {
  const [ahora, setAhora] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 30_000)
    return () => clearInterval(t)
  }, [])
  return ahora
}

// ───────── saludo (Good Evening, Aaru) ─────────
function Saludo() {
  const { dataset, enAlerta, cfg } = useApp()
  const ahora = useReloj()
  const corte = dataset.fechaCorte
  const serie = useMemo(() => {
    // cuotas que llegaron a 7+ días de atraso, por semana (solo semanas ya cerradas al corte)
    const semanas = new Map<string, number>()
    for (const c of dataset.contratos)
      for (const q of c.cuotas) {
        if (q.vence > corte || sumarDias(q.vence, cfg.umbralDias) > corte) continue
        const grave = q.estado === 'tarde_grave' || q.estado === 'pendiente' || q.estado === 'parcial'
        semanas.set(lunesDe(q.vence), (semanas.get(lunesDe(q.vence)) ?? 0) + (grave ? 1 : 0))
      }
    return [...semanas.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [dataset, corte, cfg.umbralDias])

  return (
    <Tarjeta etiqueta="Saludo" retraso={ola(0, 0)} className="relative overflow-hidden @min-[640px]:col-span-2" style={{ background: 'var(--saludo)' }}>
      <div className="relative z-10 flex items-start justify-between gap-4">
        <div>
          <p className="text-[15px] text-texto-2">{saludo(ahora.getHours())},</p>
          <h1 className="mt-1 text-[30px] leading-tight font-semibold tracking-[-0.025em]">Analista</h1>
          <p className="mt-3 max-w-[26ch] text-[13.5px] leading-snug text-texto-2">
            {enAlerta.length} contratos por revisar antes de que venzan.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <motion.span
            className="rounded-full px-3 py-1 text-[12px] font-medium whitespace-nowrap"
            style={{ background: 'var(--hora-fondo)', color: 'var(--hora-texto)', boxShadow: 'inset 0 0 0 1px rgba(120,160,240,.12)' }}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
          >
            {ahora.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}
          </motion.span>
          {dataset.fuente === 'demo' && <span className="text-[11px] text-tenue">Demostración</span>}
        </div>
      </div>
      {serie.length > 1 && (
        <div className="absolute right-0 bottom-0 left-[26%] h-[58%]">
          <Curva
            valores={serie.map(([, n]) => n)}
            alto={150}
            puntos
            destacarUltimo
            etiqueta="Cuotas con 7 días o más de atraso por semana"
            margen={{ izq: 4, der: 28, arr: 24, aba: 26 }}
            retraso={0.35}
            tooltip={(i) => (
              <>
                <span className="font-semibold">{serie[i][1]} cuotas</span> <span className="text-tenue">con {cfg.umbralDias}+ días de atraso</span>
                <div className="text-tenue">Semana del {fDiaMes(serie[i][0])}</div>
              </>
            )}
          />
        </div>
      )}
    </Tarjeta>
  )
}

// ───────── hoy (la tarjeta de fecha y clima) ─────────
function IconoHoy() {
  // composición del ícono del clima: un calendario claro con un sol naranja detrás
  return (
    <svg width="54" height="46" viewBox="0 0 54 46" aria-hidden="true" className="shrink-0 overflow-visible">
      <defs>
        <radialGradient id="sol" cx="0.4" cy="0.35">
          <stop offset="0" stopColor="#ffd38a" />
          <stop offset="1" stopColor="#f39a3d" />
        </radialGradient>
        <linearGradient id="cal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e8eefc" />
          <stop offset="1" stopColor="#9fb0d6" />
        </linearGradient>
      </defs>
      <motion.g style={{ originX: '37px', originY: '13px' }} animate={{ rotate: 360 }} transition={{ duration: 24, repeat: Infinity, ease: 'linear' }}>
        {Array.from({ length: 8 }, (_, k) => {
          const a = (k * Math.PI) / 4
          return <line key={k} x1={37 + Math.cos(a) * 10.5} y1={13 + Math.sin(a) * 10.5} x2={37 + Math.cos(a) * 13.5} y2={13 + Math.sin(a) * 13.5} stroke="#f6b273" strokeWidth="2" strokeLinecap="round" />
        })}
      </motion.g>
      <circle cx="37" cy="13" r="7.5" fill="url(#sol)" style={{ filter: 'drop-shadow(0 0 6px rgba(246,178,115,.8))' }} />
      <rect x="4" y="15" width="32" height="27" rx="7" fill="url(#cal)" />
      <rect x="4" y="15" width="32" height="8" rx="4" fill="#6b8fd8" opacity=".55" />
      <line x1="12" y1="12" x2="12" y2="18" stroke="#c9d4f0" strokeWidth="2.4" strokeLinecap="round" />
      <line x1="28" y1="12" x2="28" y2="18" stroke="#c9d4f0" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="14" cy="31" r="2.4" fill="#4f6fae" />
      <circle cx="22" cy="31" r="2.4" fill="#f39a3d" />
    </svg>
  )
}

function Hoy() {
  const { enAlerta, hoy } = useApp()
  const manana = sumarDias(hoy, 1)
  const vence = (f: string) => enAlerta.filter((a) => a.c.proximas.includes(f)).length
  const d = new Date(`${hoy}T12:00:00`)
  return (
    <Tarjeta etiqueta="Hoy" retraso={ola(0, 2)}>
      <p className="text-[15px] font-medium">{`${diaNum(hoy)} de ${MESES_LARGOS[d.getMonth()]}, ${d.getFullYear()}`}</p>
      <p className="mt-0.5 text-[13px] text-tenue">{capital(nombreDiaLargo(hoy))}</p>
      <div className="flex flex-1 items-center gap-3 py-3">
        <IconoHoy />
        <div>
          <div className="cifra text-[40px] font-medium">
            <Cifra valor={vence(hoy) + vence(manana)} retraso={0.3} />
          </div>
          <p className="mt-1 text-[12.5px] text-texto-2">vencen en 48 h</p>
        </div>
      </div>
      <p className="flex gap-4 text-[12.5px] text-texto-2">
        <span>Hoy: {vence(hoy)}</span>
        <span>Mañana: {vence(manana)}</span>
      </p>
    </Tarjeta>
  )
}

// ───────── anticipación (Productivity) ─────────
function Anticipacion() {
  const { dataset, cfg, cambiarCfg, alertas } = useApp()
  const { curva, capturaModelo, capturaBaseline } = dataset.metricas
  const en = (k: 'modelo' | 'baseline') => {
    if (curva.length < 2) return k === 'modelo' ? capturaModelo : capturaBaseline
    const i = curva.findIndex((p) => p.pct >= cfg.topPct - 1e-9)
    if (i <= 0) return curva[0][k]
    const a = curva[i - 1]
    const b = curva[i]
    return a[k] + ((cfg.topPct - a.pct) / (b.pct - a.pct || 1)) * (b[k] - a[k])
  }
  const m = en('modelo')
  const b = en('baseline')
  return (
    <Tarjeta
      titulo="Anticipación"
      retraso={ola(0, 3)}
      extra={
        <Menu
          etiqueta="Parte de la cartera en alerta"
          valor={Math.round(cfg.topPct * 100)}
          opciones={[10, 15, 20, 25, 30].map((v) => ({ valor: v, nombre: `Top ${v} %` }))}
          onCambio={(v) => cambiarCfg({ topPct: v / 100 })}
        />
      }
    >
      {m === null ? (
        <p className="sub mt-auto">Aparece cuando el modelo comparta su validación.</p>
      ) : (
        <div className="flex flex-1 items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="cifra text-[42px]">
              <Cifra valor={Math.round(m * 100)} retraso={0.35} />
              <span className="ml-0.5 text-[24px] font-medium">%</span>
            </div>
            <p className="mt-1.5 text-[13px] text-texto-2">atrasos anticipados</p>
            <div className="mt-4 flex gap-6">
              <div>
                <p className="sub">Solo pagos</p>
                <p className="mt-1 text-[18px] font-semibold">{b === null ? '—' : `${Math.round(b * 100)} %`}</p>
              </div>
              <div>
                <p className="sub">Contratos</p>
                <p className="mt-1 text-[18px] font-semibold">
                  <Cifra valor={alertas.length} retraso={0.4} />
                </p>
              </div>
            </div>
          </div>
          <Anillo valor={m} tam={112} grosor={10} etiqueta={`El modelo anticipa ${Math.round(m * 100)} % de los atrasos`} retraso={0.35} />
        </div>
      )}
    </Tarjeta>
  )
}

// ───────── agente (Focus Timer) ─────────
function Agente() {
  const { cola, enAlerta, abrirFoco } = useApp()
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest('input, textarea, select') || e.ctrlKey || e.metaKey) return
      if (e.key.toLowerCase() === 'r' && cola.length) {
        e.preventDefault()
        abrirFoco()
      }
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [cola.length, abrirFoco])
  return (
    <Tarjeta titulo="Agente de cobranza" retraso={ola(1, 0)}>
      <div className="flex flex-1 flex-col items-center justify-center gap-3">
        <div className="relative">
          <span className="respira pointer-events-none absolute inset-3 rounded-full blur-2xl" style={{ background: 'radial-gradient(circle, rgba(255,176,120,.28), transparent 70%)' }} aria-hidden="true" />
          <Anillo valor={cola.length / Math.max(enAlerta.length, 1)} tam={116} grosor={8} colores={['#ffeac8', '#ff9f68']} pista="rgba(82,48,92,.45)" etiqueta={`${cola.length} casos por revisar`} retraso={0.4}>
            <span className="cifra text-[30px]">
              <Cifra valor={cola.length} retraso={0.4} />
            </span>
            <span className="mt-1 text-[11.5px] text-texto-2">por revisar</span>
          </Anillo>
        </div>
        <motion.button
          type="button"
          onClick={() => abrirFoco()}
          disabled={!cola.length}
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.96 }}
          className="boton boton-pildora destello px-5"
          title="Revisar casos (R)"
        >
          <Play size={12} fill="currentColor" aria-hidden="true" /> {cola.length ? 'Revisar' : 'Todo revisado'}
        </motion.button>
      </div>
    </Tarjeta>
  )
}

// ───────── alertas (Tasks) ─────────
function Alertas() {
  const { enAlerta, ir, abrirFoco } = useApp()
  const lista = [...enAlerta].sort((a, b) => b.propuesta.puntaje - a.propuesta.puntaje).slice(0, 7)
  return (
    <Tarjeta
      titulo="Alertas prioritarias"
      retraso={ola(1, 1)}
      className="@min-[640px]:col-span-2"
      extra={
        <button type="button" onClick={() => ir('alertas')} className="text-[12px] font-medium text-[var(--enlace)] transition-colors hover:text-texto">
          Ver todas
        </button>
      }
    >
      <ul className="-mx-2 min-h-0 flex-1 overflow-y-auto" style={{ maskImage: 'linear-gradient(#000 85%, transparent)', WebkitMaskImage: 'linear-gradient(#000 85%, transparent)' }}>
        {lista.map((a, i) => (
          <motion.li
            key={a.c.codigo}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: ola(1, 1) + 0.25 + i * 0.06, duration: 0.5, ease: SUAVE }}
            className="fila flex items-center gap-3 px-2 py-[7px]"
          >
            <button type="button" onClick={() => abrirFoco(a.c.codigo)} aria-label={`Revisar ${a.c.codigo}`} className="rounded-full">
              <Revisado hecho={a.gestion.estado !== 'por_revisar'} />
            </button>
            <button type="button" onClick={() => ir('contrato', a.c.codigo)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <span className="w-[76px] shrink-0 text-[13px] font-medium">{a.c.codigo}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-texto-2">{a.propuesta.motivoCorto}</span>
              <span className="w-10 shrink-0 text-right text-[12px] text-tenue">{riesgo(a.c.probabilidad)}%</span>
            </button>
            <span className="w-[92px] shrink-0 text-right">
              <Estado e={a.gestion.estado} />
            </span>
          </motion.li>
        ))}
      </ul>
    </Tarjeta>
  )
}

// ───────── uso de la flota (Current Mood) ─────────
function Flota() {
  const { dataset, enAlerta } = useApp()
  const corte = dataset.fechaCorte
  const datos = useMemo(() => {
    // 6 días extra para que el promedio de 7 días cubra las 3 semanas completas
    const dias = rangoDias(sumarDias(corte, -26), corte)
    let total = 0
    let sinSenal = 0
    const diaria = dias.map((f) => {
      const kms: number[] = []
      for (const a of enAlerta) {
        const d = a.c.gps.find((g) => g.fecha === f)
        if (!d) continue
        total++
        if (!d.conReporte) sinSenal++
        else if (d.km !== null) kms.push(d.km)
      }
      return kms.length >= 3 ? kms.reduce((s, k) => s + k, 0) / kms.length : null
    })
    // promedio de 7 días: la onda suave de la referencia
    const suave = diaria.map((_, i) => {
      if (i < 6) return null
      const v = diaria.slice(i - 6, i + 1).filter((x): x is number => x !== null)
      return v.length >= 4 ? v.reduce((s, x) => s + x, 0) / v.length : null
    })
    const cambios = enAlerta.map((a) => a.c.uso.cambioKm).filter((v): v is number => v !== null).sort((a, b) => a - b)
    return { dias: dias.slice(6), suave: suave.slice(6), pctSinSenal: total ? sinSenal / total : null, mediana: cambios.length ? cambios[Math.floor(cambios.length / 2)] : null }
  }, [corte, enAlerta])
  const hay = datos.suave.some((v) => v !== null)
  const tendencia = datos.mediana === null ? 'Sin datos' : datos.mediana <= -0.1 ? 'Bajando' : datos.mediana >= 0.1 ? 'Subiendo' : 'Estable'
  return (
    <Tarjeta titulo="Uso de la flota" retraso={ola(1, 3)}>
      <p className="-mt-1.5 flex items-baseline gap-2">
        <span className="text-[14.5px] font-semibold" style={{ color: tendencia === 'Bajando' ? 'var(--p-naranja)' : 'var(--azul-claro)' }}>
          {tendencia}
        </span>
        {datos.mediana !== null && <span className="text-[12px] text-tenue">{`${datos.mediana > 0 ? '+' : '−'}${Math.abs(Math.round(datos.mediana * 100))} % km`}</span>}
      </p>
      {hay ? (
        <div className="-mx-5 flex flex-1 items-center">
          <Curva
            valores={datos.suave}
            alto={96}
            degradado={['#1d4fae', '#8fd0ff']}
            yMin={Math.min(...datos.suave.filter((v): v is number => v !== null)) * 0.9}
            yMax={Math.max(...datos.suave.filter((v): v is number => v !== null)) * 1.04}
            destacarUltimo
            margen={{ izq: 0, der: 18, arr: 14, aba: 10 }}
            etiqueta="Km por día de los vehículos con alerta"
            retraso={0.5}
            tooltip={(i) => (
              <>
                <span className="font-semibold">{Math.round(datos.suave[i] ?? 0)} km</span> <span className="text-tenue">por día</span>
                <div className="text-tenue">{fDiaMes(datos.dias[i])}</div>
              </>
            )}
          />
        </div>
      ) : (
        <p className="sub mt-auto">Sin datos de GPS.</p>
      )}
      <div className="mt-2">
        <p className="text-[12px] text-texto-2">Sin señal</p>
        <p className="text-[12.5px] font-semibold text-verde">{datos.pctSinSenal === null ? '—' : `${Math.round(datos.pctSinSenal * 100)} % de los días`}</p>
      </div>
    </Tarjeta>
  )
}

// ───────── vencimientos (Weekly Activity) ─────────
function Vencimientos() {
  const { enAlerta, hoy } = useApp()
  const [semana, setSemana] = useState<0 | 1>(0)
  const lunes = sumarDias(lunesDe(hoy), semana * 7)
  const items = rangoDias(lunes, sumarDias(lunes, 6)).map((f) => ({
    etiqueta: capital(nombreDia(f)),
    valor: enAlerta.filter((a) => a.c.proximas.includes(f)).length,
    ayuda: `${nombreDia(f)} ${diaNum(f)}`,
  }))
  return (
    <Tarjeta
      titulo="Vencimientos"
      retraso={ola(2, 0)}
      extra={<Menu etiqueta="Semana" valor={semana} opciones={[{ valor: 0, nombre: 'Esta semana' }, { valor: 1, nombre: 'Próxima' }]} onCambio={(v) => setSemana(v as 0 | 1)} />}
    >
      <div className="mt-auto pt-4">
        <Barras key={semana} items={items} alto={104} formato={(v) => String(v)} retraso={ola(2, 0) + 0.2} />
      </div>
    </Tarjeta>
  )
}

// ───────── accesos (Shortcuts) ─────────
function Accesos() {
  const { ir, abrirFoco, dataset } = useApp()
  const accesos = [
    { nombre: 'Alertas', Icono: Siren, accion: () => ir('alertas') },
    { nombre: 'Gestión', Icono: SquareKanban, accion: () => ir('gestion') },
    { nombre: 'Señales', Icono: Activity, accion: () => ir('senales') },
    { nombre: 'Revisar', Icono: Headset, accion: () => abrirFoco() },
    { nombre: 'Exportar', Icono: Download, accion: () => exportarPredicciones(dataset.contratos, dataset.fechaCorte, dataset.fuente === 'demo') },
    { nombre: 'Datos', Icono: Database, accion: () => ir('ajustes') },
  ]
  return (
    <Tarjeta titulo="Accesos" retraso={ola(2, 1)}>
      <div className="grid flex-1 grid-cols-3 content-center gap-x-2 gap-y-3">
        {accesos.map(({ nombre, Icono, accion }, i) => (
          <motion.button
            key={nombre}
            type="button"
            onClick={accion}
            className="group flex flex-col items-center gap-1.5"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: ola(2, 1) + 0.25 + i * 0.05, type: 'spring', stiffness: 380, damping: 20 }}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.92 }}
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-[14px] border transition-shadow group-hover:shadow-[0_0_18px_-2px_rgba(140,170,255,.55)]" style={{ background: 'var(--azulejo)', borderColor: 'var(--borde)' }}>
              <Icono size={18} strokeWidth={1.9} style={{ color: 'var(--icono-azulejo)' }} />
            </span>
            <span className="text-[11px] text-texto-2">{nombre}</span>
          </motion.button>
        ))}
      </div>
    </Tarjeta>
  )
}

// ───────── vencen pronto (Upcoming Events) ─────────
function Proximos() {
  const { enAlerta, ir } = useApp()
  const lista = enAlerta
    .filter((a) => a.propuesta.proximoVence && a.gestion.estado !== 'cerrado')
    .sort((a, b) => (a.propuesta.proximoVence as string).localeCompare(b.propuesta.proximoVence as string) || b.propuesta.puntaje - a.propuesta.puntaje)
    .slice(0, 3)
  return (
    <Tarjeta
      titulo="Vencen pronto"
      retraso={ola(2, 2)}
      extra={
        <button type="button" onClick={() => ir('alertas')} className="text-[12px] font-medium text-[var(--enlace)] transition-colors hover:text-texto">
          Ver todas
        </button>
      }
    >
      <ul className="flex flex-1 flex-col justify-center divide-y divide-[var(--borde)]">
        {lista.map((a, i) => {
          const f = a.propuesta.proximoVence as string
          return (
            <motion.li key={a.c.codigo} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: ola(2, 2) + 0.25 + i * 0.08, duration: 0.5, ease: SUAVE }}>
              <button type="button" onClick={() => ir('contrato', a.c.codigo)} className="fila -mx-2 flex w-[calc(100%+16px)] items-center gap-3 px-2 py-2 text-left">
                <span className="w-8 shrink-0 text-center leading-none">
                  <span className="block text-[16px] font-semibold">{String(diaNum(f)).padStart(2, '0')}</span>
                  <span className="mt-1 block text-[9.5px] font-medium tracking-wide text-tenue uppercase">{mesCorto(f)}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium">{a.c.codigo}</span>
                  <span className="block truncate text-[11.5px] text-tenue">{a.propuesta.motivoCorto}</span>
                </span>
                <Punto color={COLOR_PRIORIDAD[a.propuesta.prioridad]} tam={6} />
              </button>
            </motion.li>
          )
        })}
      </ul>
    </Tarjeta>
  )
}

// ───────── datos (System Status) ─────────
function Datos() {
  const { alertas } = useApp()
  const n = alertas.length || 1
  const conGps = alertas.filter((a) => a.c.uso.disponible)
  const gps = conGps.length ? conGps.reduce((s, a) => s + (a.c.uso.diasConReporte7d ?? 0), 0) / (conGps.length * 7) : 0
  const pagos = alertas.filter((a) => a.c.pagos.nCuotas > 0).length / n
  const filas = [
    { nombre: 'GPS', valor: gps },
    { nombre: 'Pagos', valor: pagos },
    { nombre: 'Modelo', valor: 1 },
  ]
  const total = filas.reduce((s, f) => s + f.valor, 0) / filas.length
  return (
    <Tarjeta titulo="Datos" retraso={ola(2, 3)}>
      <div className="flex flex-1 items-center justify-center">
        <Anillo valor={total} tam={92} grosor={6} colores={['#85c4fa', '#4f8ff7']} etiqueta={`Calidad de datos ${Math.round(total * 100)} %`} retraso={0.6}>
          <span className="cifra text-[19px]">
            <Cifra valor={Math.round(total * 100)} retraso={0.6} />%
          </span>
          <span className="mt-1 text-[10.5px] text-tenue">{total >= 0.85 ? 'Óptimo' : 'Revisar'}</span>
        </Anillo>
      </div>
      <ul className="mt-3 space-y-2">
        {filas.map((f, i) => (
          <li key={f.nombre} className="grid grid-cols-[52px_1fr_36px] items-center gap-2 text-[11.5px]">
            <span className="text-texto-2">{f.nombre}</span>
            <span className="h-[4px] overflow-hidden rounded-full" style={{ background: 'var(--pista-fina)' }}>
              <motion.span
                className="block h-full rounded-full"
                style={{ background: 'linear-gradient(90deg, #4a74c8, #74a2ee)', boxShadow: '0 0 8px rgba(98,141,220,.6)' }}
                initial={{ width: 0 }}
                animate={{ width: `${f.valor * 100}%` }}
                transition={{ delay: ola(2, 3) + 0.4 + i * 0.1, duration: 1, ease: SUAVE }}
              />
            </span>
            <span className="text-right text-texto-2">{Math.round(f.valor * 100)}%</span>
          </li>
        ))}
      </ul>
    </Tarjeta>
  )
}

/** Las diez tarjetas de la referencia, en horizontal: 4 columnas × 3 filas que llenan la pantalla. */
export function Resumen() {
  return (
    <div className="grid grid-flow-row-dense auto-rows-[minmax(232px,auto)] grid-cols-[minmax(0,1fr)] gap-4 @min-[640px]:grid-cols-[repeat(2,minmax(0,1fr))] @min-[1100px]:h-full @min-[1100px]:min-h-[660px] @min-[1100px]:grid-cols-[repeat(4,minmax(0,1fr))] @min-[1100px]:grid-rows-[repeat(3,minmax(0,1fr))]">
      <Saludo />
      <Hoy />
      <Anticipacion />
      <Agente />
      <Alertas />
      <Flota />
      <Vencimientos />
      <Accesos />
      <Proximos />
      <Datos />
    </div>
  )
}
