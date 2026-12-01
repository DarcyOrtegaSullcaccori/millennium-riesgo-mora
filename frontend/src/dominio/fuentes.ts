// De dónde salen los datos, en este orden:
//   1. La API del equipo (backend/app.py, vía el proxy /api de Vite): predicciones y alertas oficiales.
//   2. Los archivos locales del pipeline (../salida y el caché GPS, vía /local/): dataset, cuotas y GPS.
//   3. Si no hay nada, la demostración.
// El servidor de desarrollo publica /local/indice.json con lo que existe: no se piden archivos que no están.
import { escribirCsv } from '../lib/csv'
import { type ArchivoCargado, construirDataset, type Resultado } from './adaptador'

async function traer(url: string): Promise<Response | null> {
  try {
    const r = await fetch(url, { cache: 'no-store' })
    return r.ok ? r : null
  } catch {
    return null
  }
}

async function paginas<T>(ruta: string): Promise<T[]> {
  const out: T[] = []
  for (let offset = 0; ; ) {
    const r = await traer(`${ruta}${ruta.includes('?') ? '&' : '?'}limit=200&offset=${offset}`)
    if (!r) break
    const j = (await r.json()) as { total: number; items: T[] }
    out.push(...j.items)
    offset += j.items.length
    if (!j.items.length || offset >= j.total) break
  }
  return out
}

async function desdeApi(): Promise<ArchivoCargado[]> {
  const r = await traer('/api/v1/resumen')
  if (!r || !(r.headers.get('content-type') ?? '').includes('json')) return []
  const { fecha_corte_mas_reciente: corte } = (await r.json()) as { fecha_corte_mas_reciente: string }
  const [preds, alertas] = await Promise.all([
    paginas<{ id_contrato: string; fecha_corte: string; probabilidad: number }>(`/api/v1/predicciones?fecha_corte=${corte}`),
    paginas<Record<string, unknown>>(`/api/v1/alertas?fecha_corte=${corte}`),
  ])
  if (!preds.length) return []
  return [
    { nombre: 'predicciones.csv', texto: escribirCsv(preds, ['id_contrato', 'fecha_corte', 'probabilidad']) },
    { nombre: 'alertas.json', texto: JSON.stringify(alertas) },
  ]
}

async function desdeArchivos(nombres: string[]): Promise<ArchivoCargado[]> {
  const leidos = await Promise.all(
    nombres.map(async (nombre) => {
      const r = await traer(`${import.meta.env.BASE_URL}local/${nombre}`)
      return r ? { nombre, texto: await r.text() } : null
    }),
  )
  return leidos.filter((a): a is ArchivoCargado => a !== null)
}

export async function cargarFuentes(umbral: number): Promise<Resultado | null> {
  const r = await traer(`${import.meta.env.BASE_URL}local/indice.json`)
  if (!r || !(r.headers.get('content-type') ?? '').includes('json')) return null // sin servidor local: demostración
  const indice = (await r.json()) as { archivos: string[]; api: boolean }
  const [api, locales] = await Promise.all([indice.api ? desdeApi() : Promise.resolve([]), desdeArchivos(indice.archivos)])
  const archivos = api.length ? [...api, ...locales.filter((a) => a.nombre !== 'predicciones.csv' && a.nombre !== 'alertas.json')] : locales
  if (!archivos.some((a) => a.nombre === 'predicciones.csv')) return null
  const origen = api.length ? (locales.length ? 'API del equipo y archivos locales' : 'API del equipo') : 'Archivos locales'
  return construirDataset(archivos, umbral, origen)
}
