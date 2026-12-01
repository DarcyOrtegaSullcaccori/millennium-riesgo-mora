import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * Datos locales del pipeline (solo en desarrollo, solo desde esta computadora).
 * Lee ../salida y ../datos/cache_gps del repo del equipo. Nada de esto entra al build ni a Git.
 */
const RAIZ = path.resolve(__dirname, '..')
const BASE = fs.existsSync(path.join(RAIZ, 'hackathon-cis')) ? path.join(RAIZ, 'hackathon-cis') : RAIZ
const SALIDA = path.join(BASE, 'salida')
const CACHE_GPS = path.join(BASE, 'datos', 'cache_gps')
const PERMITIDOS = ['predicciones.csv', 'alertas.json', 'dataset_modelo.csv', 'cuotas_limpias.csv', 'gps_semanal.csv', 'metricas.json']

type DiaCache = { puntos?: number; km?: number | null; horas_mov?: number; horas_noche?: number; eventos?: Record<string, number> }

let memoGps: { clave: string; json: string } | null = null
function gpsDiario(): string | null {
  if (!fs.existsSync(CACHE_GPS)) return null
  const archivos = fs.readdirSync(CACHE_GPS).filter((f) => f.endsWith('.json.gz'))
  if (!archivos.length) return null
  const clave = `${archivos.length}:${fs.statSync(CACHE_GPS).mtimeMs}`
  if (memoGps?.clave === clave) return memoGps.json
  // { unidad: [[fecha, km|null, conReporte, horasMov, horasNoche, desconexiones], ...] }  — sin coordenadas
  const salida: Record<string, (string | number | null)[][]> = {}
  for (const a of archivos) {
    try {
      const d = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(CACHE_GPS, a))).toString('utf8')) as { unidad: string; dias: Record<string, DiaCache> }
      const lista = (salida[d.unidad] ??= [])
      for (const [fecha, v] of Object.entries(d.dias)) {
        const con = (v.puntos ?? 0) > 0
        const ev = v.eventos ?? {}
        lista.push([fecha, con && v.km != null ? Math.round(v.km * 10) / 10 : null, con ? 1 : 0, v.horas_mov ?? null, v.horas_noche ?? null, (ev.unplugged ?? 0) + (ev.energia_desconectada ?? 0)])
      }
    } catch {
      /* archivo a medias: se ignora */
    }
  }
  for (const l of Object.values(salida)) l.sort((x, y) => String(x[0]).localeCompare(String(y[0])))
  memoGps = { clave, json: JSON.stringify(salida) }
  return memoGps.json
}

function datosLocales(): Plugin {
  const servir = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = (req.url ?? '').split('?')[0]
    if (!url.startsWith('/local/')) return next()
    const ip = req.socket.remoteAddress ?? ''
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip)) {
      res.statusCode = 403
      return res.end()
    }
    const nombre = decodeURIComponent(url.slice('/local/'.length))
    res.setHeader('Cache-Control', 'no-store')
    if (nombre === 'indice.json') {
      // qué hay disponible: así el front no pide archivos que no existen
      const archivos = PERMITIDOS.filter((f) => fs.existsSync(path.join(SALIDA, f)))
      if (fs.existsSync(CACHE_GPS) && fs.readdirSync(CACHE_GPS).some((f) => f.endsWith('.json.gz'))) archivos.push('gps_diario.json')
      fetch('http://127.0.0.1:8000/salud', { signal: AbortSignal.timeout(700) })
        .then((r) => r.ok)
        .catch(() => false)
        .then((api) => {
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify({ archivos, api }))
        })
      return
    }
    if (nombre === 'gps_diario.json') {
      const json = gpsDiario()
      if (!json) {
        res.statusCode = 404
        return res.end()
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      return res.end(json)
    }
    const ruta = path.join(SALIDA, nombre)
    if (!PERMITIDOS.includes(nombre) || !fs.existsSync(ruta)) {
      res.statusCode = 404
      return res.end()
    }
    res.setHeader('Content-Type', nombre.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8')
    fs.createReadStream(ruta).pipe(res)
  }
  return {
    name: 'datos-locales',
    configureServer: (server) => void server.middlewares.use(servir),
    configurePreviewServer: (server) => void server.middlewares.use(servir),
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), datosLocales()],
  server: {
    host: '127.0.0.1', // los datos del reto no se exponen en la red
    port: 5173,
    // API de predicciones del equipo (backend/app.py): uvicorn backend.app:app --port 8000
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
  preview: { host: '127.0.0.1' },
})
