import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { hoyDeTrabajo, priorizar, type Propuesta, proponer } from '../agente/agente'
import { CONFIG_INICIAL, type ConfigAgente } from '../agente/reglas'
import { type ArchivoCargado, construirDataset, type Resultado } from '../dominio/adaptador'
import { cargarFuentes } from '../dominio/fuentes'
import { generarDemo } from '../dominio/demo'
import type { Contrato, Dataset } from '../dominio/tipos'
import { guardar, leer } from './almacen'
import { type EstadoGestion, type Gestion, gestionInicial, nombreEstado } from './gestion'

export type Vista = 'resumen' | 'alertas' | 'contrato' | 'gestion' | 'senales' | 'ajustes'
const VISTAS: Vista[] = ['resumen', 'alertas', 'contrato', 'gestion', 'senales', 'ajustes']

export interface Ruta {
  vista: Vista
  codigo: string | null
}

function leerRuta(): Ruta {
  const [v, codigo] = window.location.hash.replace(/^#\/?/, '').split('/')
  return { vista: VISTAS.includes(v as Vista) ? (v as Vista) : 'resumen', codigo: codigo ? decodeURIComponent(codigo) : null }
}

export interface Alerta {
  c: Contrato
  rank: number
  enAlerta: boolean
  propuesta: Propuesta
  gestion: Gestion
}

export type Tema = 'oscuro' | 'claro'

interface Valor {
  dataset: Dataset
  cfg: ConfigAgente
  cambiarCfg: (parcial: Partial<ConfigAgente>) => void
  restablecerCfg: () => void
  hoy: string
  alertas: Alerta[] // toda la cartera, de mayor a menor probabilidad
  enAlerta: Alerta[] // el top configurado (20 %)
  buscar: (codigo: string | null | undefined) => Alerta | undefined
  cola: Alerta[] // por revisar, en orden de prioridad (los saltados al final)
  mover: (codigo: string, estado: EstadoGestion, nota?: string) => void
  aprobar: (codigo: string) => void
  saltar: (codigo: string) => void
  registrar: (codigo: string, texto: string) => void
  editar: (codigo: string, cambios: { accion?: string; guion?: string }) => void
  reiniciarGestion: () => void
  foco: { abierto: boolean; codigo: string | null }
  abrirFoco: (codigo?: string) => void
  cerrarFoco: () => void
  ruta: Ruta
  ir: (vista: Vista, codigo?: string) => void
  tema: Tema
  alternarTema: () => void
  cargando: boolean
  recargar: () => void
  cargarArchivos: (archivos: ArchivoCargado[]) => Resultado
  usarDemo: () => void
}

const Ctx = createContext<Valor | null>(null)

export function useApp() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp fuera de <Proveedor>')
  return v
}

const ahora = () => new Date().toISOString()

export function Proveedor({ children }: { children: ReactNode }) {
  const [dataset, setDataset] = useState<Dataset>(() => generarDemo())
  const [cfg, setCfg] = useState<ConfigAgente>(() => ({ ...CONFIG_INICIAL, ...leer<Partial<ConfigAgente>>('radar.cfg.v2', {}) }))
  // la gestión se guarda por fuente (demo y real no se mezclan); se guarda junto a su clave para no cruzarlas
  const claveGestion = `radar.gestion.v1.${dataset.fuente}`
  const [gest, setGest] = useState(() => ({ clave: claveGestion, datos: leer<Record<string, Gestion>>(claveGestion, {}) }))
  const gestiones = gest.clave === claveGestion ? gest.datos : {}
  const [saltados, setSaltados] = useState<string[]>([])
  const [foco, setFoco] = useState<{ abierto: boolean; codigo: string | null }>({ abierto: false, codigo: null })
  const [ruta, setRuta] = useState<Ruta>(leerRuta)
  const [tema, setTema] = useState<Tema>(() => leer<Tema>('radar.tema', 'oscuro'))
  const [cargando, setCargando] = useState(true)

  // ---- tema ----
  useEffect(() => {
    document.documentElement.dataset.tema = tema
    guardar('radar.tema', tema)
  }, [tema])

  // ---- ruta (hash) ----
  useEffect(() => {
    const f = () => setRuta(leerRuta())
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  const ir = useCallback((vista: Vista, codigo?: string) => {
    window.location.hash = `/${vista}${codigo ? `/${encodeURIComponent(codigo)}` : ''}`
  }, [])

  // ---- datos del equipo: API de predicciones y archivos locales del pipeline; si no hay, la demo ----
  const recargar = useCallback(() => {
    setCargando(true)
    cargarFuentes(cfg.umbralDias)
      .then((r) => {
        if (r?.dataset) setDataset(r.dataset)
      })
      .finally(() => setCargando(false))
  }, [cfg.umbralDias])
  useEffect(() => recargar(), []) // solo al abrir

  useEffect(() => {
    if (gest.clave !== claveGestion) {
      setGest({ clave: claveGestion, datos: leer(claveGestion, {}) })
      setSaltados([])
    }
  }, [claveGestion, gest.clave])
  useEffect(() => guardar(gest.clave, gest.datos), [gest])
  useEffect(() => guardar('radar.cfg.v2', cfg), [cfg])

  const hoy = hoyDeTrabajo(dataset.fechaCorte)

  const propuestas = useMemo(() => {
    const m = new Map<string, Propuesta>()
    for (const c of dataset.contratos) m.set(c.codigo, proponer(c, cfg, hoy))
    return m
  }, [dataset, cfg, hoy])

  const alertas = useMemo<Alerta[]>(() => {
    const orden = [...dataset.contratos].sort((a, b) => b.probabilidad - a.probabilidad)
    const corte = Math.round(cfg.topPct * orden.length)
    const prioridades = priorizar(
      orden.slice(0, corte).map((c) => ({ codigo: c.codigo, puntaje: propuestas.get(c.codigo)!.puntaje })),
      cfg,
    )
    return orden.map((c, i) => {
      const p = propuestas.get(c.codigo)!
      return {
        c,
        rank: i + 1,
        enAlerta: i < corte,
        propuesta: { ...p, prioridad: prioridades.get(c.codigo) ?? 'baja' },
        gestion: gestiones[c.codigo] ?? gestionInicial(),
      }
    })
  }, [dataset, cfg, propuestas, gestiones])

  const enAlerta = useMemo(() => alertas.filter((a) => a.enAlerta), [alertas])
  const indice = useMemo(() => new Map(alertas.map((a) => [a.c.codigo, a])), [alertas])
  const buscar = useCallback((codigo: string | null | undefined) => (codigo ? indice.get(codigo) : undefined), [indice])

  const cola = useMemo(() => {
    const pend = enAlerta.filter((a) => a.gestion.estado === 'por_revisar').sort((a, b) => b.propuesta.puntaje - a.propuesta.puntaje)
    return [...pend.filter((a) => !saltados.includes(a.c.codigo)), ...pend.filter((a) => saltados.includes(a.c.codigo))]
  }, [enAlerta, saltados])

  const actualizar = useCallback((codigo: string, f: (g: Gestion) => Gestion) => {
    setGest((prev) => ({ ...prev, datos: { ...prev.datos, [codigo]: f(prev.datos[codigo] ?? gestionInicial()) } }))
  }, [])

  const mover = useCallback(
    (codigo: string, estado: EstadoGestion, nota?: string) =>
      actualizar(codigo, (g) => ({
        ...g,
        estado,
        historial: [...g.historial, { ts: ahora(), texto: nota ? `${nombreEstado(estado)}: ${nota}` : `Pasó a «${nombreEstado(estado)}»` }],
      })),
    [actualizar],
  )

  const aprobar = useCallback(
    (codigo: string) => {
      const p = propuestas.get(codigo)
      actualizar(codigo, (g) => ({
        ...g,
        estado: 'por_contactar',
        historial: [...g.historial, { ts: ahora(), texto: `Propuesta aprobada: ${g.accionEditada ?? p?.accionCorta ?? ''}` }],
      }))
      setSaltados((s) => s.filter((x) => x !== codigo))
    },
    [actualizar, propuestas],
  )

  const saltar = useCallback((codigo: string) => setSaltados((s) => [...s.filter((x) => x !== codigo), codigo]), [])

  const registrar = useCallback(
    (codigo: string, texto: string) => actualizar(codigo, (g) => ({ ...g, historial: [...g.historial, { ts: ahora(), texto }] })),
    [actualizar],
  )

  const editar = useCallback(
    (codigo: string, cambios: { accion?: string; guion?: string }) =>
      actualizar(codigo, (g) => ({
        ...g,
        accionEditada: cambios.accion ?? g.accionEditada,
        guionEditado: cambios.guion ?? g.guionEditado,
        historial: [...g.historial, { ts: ahora(), texto: 'Se editó la propuesta del agente' }],
      })),
    [actualizar],
  )

  const valor: Valor = {
    dataset,
    cfg,
    cambiarCfg: (p) => setCfg((c) => ({ ...c, ...p })),
    restablecerCfg: () => setCfg(CONFIG_INICIAL),
    hoy,
    alertas,
    enAlerta,
    buscar,
    cola,
    mover,
    aprobar,
    saltar,
    registrar,
    editar,
    reiniciarGestion: () => {
      setGest((prev) => ({ ...prev, datos: {} }))
      setSaltados([])
    },
    foco,
    abrirFoco: (codigo) => setFoco({ abierto: true, codigo: codigo ?? null }),
    cerrarFoco: () => setFoco({ abierto: false, codigo: null }),
    ruta,
    ir,
    tema,
    alternarTema: () => setTema((t) => (t === 'oscuro' ? 'claro' : 'oscuro')),
    cargando,
    recargar,
    cargarArchivos: (archivos) => {
      const r = construirDataset(archivos, cfg.umbralDias, 'Archivos cargados a mano')
      if (r.dataset) {
        setDataset(r.dataset)
        setFoco({ abierto: false, codigo: null })
      }
      return r
    },
    usarDemo: () => {
      setDataset(generarDemo())
      setFoco({ abierto: false, codigo: null })
    },
  }

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}
