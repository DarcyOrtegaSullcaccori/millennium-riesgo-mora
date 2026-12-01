import { Database, FileUp, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react'
import { motion } from 'motion/react'
import { useRef, useState } from 'react'
import type { ConfigAgente } from '../agente/reglas'
import { avisar } from '../components/Avisos'
import { Punto } from '../components/Chips'
import { Tarjeta } from '../components/Tarjeta'
import { type ArchivoCargado, detectarTipo, NOMBRE_TIPO } from '../dominio/adaptador'
import { useApp } from '../estado/store'

const CAMPOS: { clave: keyof ConfigAgente; nombre: string; min: number; max: number; paso: number; formato: (v: number) => string }[] = [
  { clave: 'umbralDias', nombre: 'Atraso a anticipar', min: 1, max: 30, paso: 1, formato: (v) => `${v} días` },
  { clave: 'topPct', nombre: 'Cartera en alerta', min: 0.05, max: 0.5, paso: 0.05, formato: (v) => `${Math.round(v * 100)} %` },
  { clave: 'caidaKm', nombre: 'Caída de km que preocupa', min: 0.1, max: 0.8, paso: 0.05, formato: (v) => `${Math.round(v * 100)} %` },
  { clave: 'diasMinReporte', nombre: 'Días mínimos con GPS', min: 1, max: 7, paso: 1, formato: (v) => `${v} de 7` },
  { clave: 'atrasoCreciente', nombre: 'Atrasos crecientes desde', min: 1, max: 10, paso: 1, formato: (v) => `+${v} días` },
  { clave: 'pctAlta', nombre: 'Alertas con prioridad alta', min: 0.1, max: 0.6, paso: 0.05, formato: (v) => `${Math.round(v * 100)} %` },
]

export function Ajustes() {
  const { cfg, cambiarCfg, restablecerCfg, dataset, cargarArchivos, usarDemo, reiniciarGestion, recargar, cargando } = useApp()
  const [archivos, setArchivos] = useState<ArchivoCargado[]>([])
  const [mensajes, setMensajes] = useState<string[]>([])
  const [arrastrando, setArrastrando] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const leer = async (lista: FileList | null) => {
    if (!lista) return
    const nuevos = await Promise.all([...lista].map(async (f) => ({ nombre: f.name, texto: await f.text() })))
    setArchivos((prev) => [...prev.filter((p) => !nuevos.some((n) => n.nombre === p.nombre)), ...nuevos])
    setMensajes([])
  }

  return (
    <div className="grid gap-4 @min-[1100px]:h-full @min-[1100px]:grid-cols-2">
      <Tarjeta
        titulo="Reglas del agente"
        retraso={0.05}
        extra={
          <button type="button" className="boton h-8 px-3" onClick={restablecerCfg}>
            <RotateCcw size={13} aria-hidden="true" /> Restablecer
          </button>
        }
      >
        <p className="sub -mt-1 mb-4">Si Millennium cambia una regla de negocio, se ajusta aquí.</p>
        <div className="min-h-0 space-y-5 overflow-y-auto pr-1">
          {CAMPOS.map((c, i) => (
            <motion.label key={c.clave} className="block" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.05 }}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[13px] font-medium">{c.nombre}</span>
                <motion.span key={cfg[c.clave]} initial={{ y: -4, opacity: 0.4 }} animate={{ y: 0, opacity: 1 }} className="text-[13px] font-semibold text-azul-claro">
                  {c.formato(cfg[c.clave])}
                </motion.span>
              </div>
              <input
                type="range"
                min={c.min}
                max={c.max}
                step={c.paso}
                value={cfg[c.clave]}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  cambiarCfg(c.clave === 'pctAlta' ? { pctAlta: v, pctMedia: Math.min(cfg.pctMedia, 1 - v) } : { [c.clave]: v })
                }}
                className="mt-2 w-full accent-[#4f8ff7]"
              />
            </motion.label>
          ))}
        </div>
      </Tarjeta>

      <div className="flex min-h-0 flex-col gap-4">
        <Tarjeta
          titulo="Datos"
          retraso={0.12}
          extra={
            <button type="button" className="boton h-8 px-3" onClick={recargar} disabled={cargando}>
              <motion.span animate={cargando ? { rotate: 360 } : { rotate: 0 }} transition={cargando ? { repeat: Infinity, duration: 1, ease: 'linear' } : {}}>
                <RefreshCw size={13} aria-hidden="true" />
              </motion.span>
              Buscar de nuevo
            </button>
          }
        >
          <p className="flex items-center gap-2 text-[13px]">
            <Punto color={dataset.fuente === 'demo' ? 'var(--p-naranja)' : 'var(--verde)'} />
            {dataset.origen}
            <span className="text-tenue">{dataset.contratos.length} contratos</span>
          </p>
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setArrastrando(true)
            }}
            onDragLeave={() => setArrastrando(false)}
            onDrop={(e) => {
              e.preventDefault()
              setArrastrando(false)
              leer(e.dataTransfer.files)
            }}
            className="mt-4 flex flex-col items-center gap-2 rounded-[14px] border border-dashed p-5 text-center transition-colors"
            style={{ borderColor: arrastrando ? 'var(--azul)' : 'var(--borde-fuerte)', background: arrastrando ? 'var(--hueco-2)' : 'var(--hueco)' }}
          >
            <motion.span animate={arrastrando ? { y: -4, scale: 1.1 } : { y: 0, scale: 1 }}>
              <FileUp size={22} className="text-azul-claro" aria-hidden="true" />
            </motion.span>
            <p className="text-[13px] font-medium">Arrastra los archivos del equipo</p>
            <p className="sub">predicciones.csv, alertas.json, dataset_modelo.csv, cuotas_limpias.csv</p>
            <input ref={input} type="file" multiple accept=".csv,.json" className="hidden" onChange={(e) => leer(e.target.files)} />
            <button type="button" className="boton mt-1 h-8 px-3" onClick={() => input.current?.click()}>
              Elegir archivos
            </button>
          </div>
          {archivos.length > 0 && (
            <ul className="mt-3 space-y-1 text-[12px]">
              {archivos.map((a) => {
                const t = detectarTipo(a)
                return (
                  <li key={a.nombre} className="flex items-center gap-2">
                    <Database size={12} className={t === 'desconocido' ? 'text-tenue' : 'text-verde'} aria-hidden="true" />
                    <span className="truncate">{a.nombre}</span>
                    <span className="ml-auto text-tenue">{NOMBRE_TIPO[t]}</span>
                  </li>
                )
              })}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className="boton boton-primario"
              disabled={!archivos.length}
              onClick={() => {
                const r = cargarArchivos(archivos)
                setMensajes(r.errores)
                if (r.dataset) avisar(`${r.dataset.contratos.length} contratos cargados`)
              }}
            >
              Usar estos archivos
            </button>
            <button
              type="button"
              className="boton"
              onClick={() => {
                usarDemo()
                setArchivos([])
                avisar('Usando la demostración')
              }}
            >
              Usar demostración
            </button>
          </div>
          {mensajes.map((m) => (
            <p key={m} className="mt-2 text-[12px] text-naranja">
              {m}
            </p>
          ))}
        </Tarjeta>

        <Tarjeta titulo="Privacidad" retraso={0.2}>
          <div className="flex gap-3">
            <ShieldCheck size={18} className="mt-0.5 shrink-0 text-verde" aria-hidden="true" />
            <ul className="space-y-1 text-[12.5px] text-texto-2">
              <li>Los datos se leen solo en esta computadora.</li>
              <li>Sin coordenadas ni domicilios.</li>
              <li>Ninguna acción se aplica sin una persona.</li>
            </ul>
          </div>
          <button
            type="button"
            className="boton mt-4 h-8 self-start px-3"
            onClick={() => {
              reiniciarGestion()
              avisar('Gestión borrada')
            }}
          >
            Borrar la gestión guardada
          </button>
        </Tarjeta>
      </div>
    </div>
  )
}
