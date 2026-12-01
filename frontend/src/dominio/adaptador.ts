// Adaptador: convierte las salidas del equipo al modelo interno del front.
// Todo se lee en esta computadora: los datos reales nunca van a un servidor externo ni al repo.
//
// Formatos que reconoce (por su contenido, no por el nombre):
//   predicciones       id_contrato | codigo_cliente, fecha_corte, probabilidad          (obligatorio)
//   alertas (.json)    [{ codigo_cliente | id_contrato, prioridad, motivo, variable, accion, … }]
//   dataset_modelo     salida de cruce_millennium.py: una fila por contrato y corte, hist_* y gps_*
//   cuotas             cuotas_limpias.csv o la hoja «Cuotas y pagos» exportada a CSV
//   gps_diario (.json) { unidad: [[fecha, km, conReporte, horasMov, horasNoche, desconexiones], …] }
//   gps_diario (.csv)  unidad | id_contrato, fecha, km [, puntos, horas_mov, horas_noche]
//   gps_semanal        gps_semanal.csv del pipeline
//   metricas (.json)   { captura_modelo, captura_baseline, curva, importancia, hallazgo }
import { cabeceras, type Fila, leerCsv, num } from '../lib/csv'
import { esIso, sumarDias } from '../lib/fecha'
import { derivarPagos, derivarUso, estadoCuota, explicarSenales, importanciaDesdeSenales } from './derivar'
import type { AlertaModelo, Contrato, Cuota, Dataset, DiaGps, Importancia, Metricas, PuntoCurva, ResumenGps, ResumenPagos, Senal } from './tipos'

export interface ArchivoCargado {
  nombre: string
  texto: string
}

export type TipoArchivo =
  | 'predicciones' | 'alertas' | 'contribuciones' | 'dataset_modelo' | 'cuotas' | 'gps_diario' | 'gps_diario_json' | 'gps_semanal' | 'metricas' | 'desconocido'

export const NOMBRE_TIPO: Record<TipoArchivo, string> = {
  predicciones: 'Predicciones',
  alertas: 'Alertas del modelo',
  contribuciones: 'Señales por contrato',
  dataset_modelo: 'Dataset del modelo',
  cuotas: 'Cuotas y pagos',
  gps_diario: 'GPS diario',
  gps_diario_json: 'GPS diario',
  gps_semanal: 'GPS semanal',
  metricas: 'Métricas',
  desconocido: 'No reconocido',
}

/** «Código de cliente» → «codigo_de_cliente» */
export const normalizar = (h: string) =>
  h.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')

const ALIAS: Record<string, string[]> = {
  codigo: ['id_contrato', 'codigo_cliente', 'cliente', 'codigo_de_cliente', 'contrato'],
  unidad: ['unidad', 'codigo_de_unidad_api', 'code', 'codigo_unidad'],
  n_cuota: ['n_cuota', 'n_de_cuota', 'numero_cuota'],
  vence: ['fecha_esperada', 'fecha_esperada_de_pago', 'vence', 'fecha_vencimiento'],
  n_pagos: ['n_pagos', 'n_de_pagos'],
  fecha_completada: ['fecha_completada', 'fecha_en_que_se_completo'],
  dias_atraso: ['dias_atraso', 'dias_de_atraso_hasta_completar'],
  comentario: ['comentario'],
}

function filasNormalizadas(texto: string): Fila[] {
  return leerCsv(texto).map((f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [normalizar(k), v])))
}

const campo = (f: Fila | Record<string, unknown>, clave: string): string | undefined => {
  for (const a of ALIAS[clave] ?? [clave]) if (f[a] !== undefined && f[a] !== null) return String(f[a])
  return undefined
}

/** Acepta 2026-09-02, «2026-09-02 00:00:00» y 02/09/2026; los textos («Sin pagos al 1 nov») son vacío. */
function fecha(v: string | undefined): string | null {
  if (!v) return null
  if (esIso(v)) return v.slice(0, 10)
  const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null
}

function leerJson(texto: string): unknown {
  try {
    return JSON.parse(texto)
  } catch {
    return undefined
  }
}

export function detectarTipo(a: ArchivoCargado): TipoArchivo {
  if (a.nombre.toLowerCase().endsWith('.json')) {
    const j = leerJson(a.texto)
    if (Array.isArray(j)) return j.length && typeof j[0] === 'object' && j[0] && 'prioridad' in j[0] ? 'alertas' : 'desconocido'
    if (j && typeof j === 'object') {
      if ('curva' in j || 'captura_modelo' in j || 'capturaModelo' in j || 'hallazgo' in j) return 'metricas'
      const v = Object.values(j)[0]
      if (Array.isArray(v) && Array.isArray(v[0])) return 'gps_diario_json'
    }
    return 'desconocido'
  }
  const h = cabeceras(a.texto).map(normalizar)
  const tiene = (...xs: string[]) => xs.some((x) => h.includes(x))
  const tieneCodigo = tiene(...ALIAS.codigo)
  if (tieneCodigo && tiene('probabilidad', 'prob', 'score') && !tiene('conjunto')) return 'predicciones'
  if (tieneCodigo && tiene('senal') && tiene('efecto', 'contribucion', 'shap')) return 'contribuciones'
  if (tiene('conjunto') && h.some((x) => x.startsWith('hist_'))) return 'dataset_modelo'
  if (tiene(...ALIAS.vence) && tiene(...ALIAS.dias_atraso, ...ALIAS.n_pagos)) return 'cuotas'
  if (tiene('semana_inicio') && tiene('km')) return 'gps_semanal'
  if (tiene('fecha') && tiene('km')) return 'gps_diario'
  return 'desconocido'
}

const pagosVacios: ResumenPagos = {
  nCuotas: 0, nCompletadas: 0, nTardias: 0, pctTardias: null, atrasoProm: null, atrasoUlt3: null,
  atrasoMax: null, pendientes: 0, diasPendienteMax: 0, fraccionadaEnCurso: false,
}
const usoVacio: ResumenGps = {
  disponible: false, diasConReporte7d: null, kmSemana: null, kmDiaReciente: null, kmDiaPrevio: null,
  cambioKm: null, horasNoche7d: null, desconexiones7d: 0,
}

const etiquetaDeClave = (k: string) => {
  const t = k.replace(/^(hist|gps)_/, '').replace(/_/g, ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export interface Resultado {
  dataset: Dataset | null
  errores: string[]
  notas: string[]
}

export function construirDataset(archivos: ArchivoCargado[], umbral: number, origen = 'Archivos locales'): Resultado {
  const errores: string[] = []
  const notas: string[] = []
  const porTipo = new Map<TipoArchivo, ArchivoCargado>()
  for (const a of archivos) {
    const t = detectarTipo(a)
    if (t === 'desconocido') notas.push(`${a.nombre}: no se reconoció`)
    else {
      porTipo.set(t, a)
      notas.push(`${a.nombre}: ${NOMBRE_TIPO[t]}`)
    }
  }

  const pred = porTipo.get('predicciones')
  if (!pred) {
    errores.push('Falta el archivo de predicciones (id_contrato o codigo_cliente, y probabilidad).')
    return { dataset: null, errores, notas }
  }
  const conProb = filasNormalizadas(pred.texto).filter((f) => num(f.probabilidad ?? f.prob ?? f.score) !== null)
  if (!conProb.length) {
    errores.push('La columna probabilidad está vacía. ¿Es la plantilla sin completar?')
    return { dataset: null, errores, notas }
  }
  // si hay varios cortes, se usa el más reciente
  const fechaCorte = conProb.map((f) => fecha(f.fecha_corte) ?? '').sort().pop() || '2026-11-01'
  const delCorte = conProb.filter((f) => (fecha(f.fecha_corte) ?? fechaCorte) === fechaCorte)
  const horizonte = sumarDias(fechaCorte, 14)

  // ----- alertas del modelo -----
  const alertaPor = new Map<string, AlertaModelo>()
  const al = porTipo.get('alertas')
  if (al) {
    const lista = leerJson(al.texto) as Record<string, unknown>[]
    for (const a of lista) {
      const codigo = campo(a, 'codigo')
      if (!codigo || (a.fecha_corte && fecha(String(a.fecha_corte)) !== fechaCorte)) continue
      alertaPor.set(codigo, {
        prioridad: Number(a.prioridad),
        motivo: String(a.motivo ?? ''),
        variable: a.variable ? String(a.variable) : null,
        accion: String(a.accion ?? ''),
      })
    }
  }

  // ----- cuotas por contrato -----
  const cuotasPor = new Map<string, Cuota[]>()
  const unidadPor = new Map<string, string>()
  const cuotasArch = porTipo.get('cuotas')
  if (cuotasArch) {
    for (const f of filasNormalizadas(cuotasArch.texto)) {
      const codigo = campo(f, 'codigo')
      const vence = fecha(campo(f, 'vence'))
      if (!codigo || !vence) continue
      const comentario = campo(f, 'comentario') ?? ''
      const nPagos = num(campo(f, 'n_pagos')) ?? 0
      // «No completada al 1 nov» (o vacío) = todavía no hay atraso medido
      const textoCompletada = campo(f, 'fecha_completada')
      let diasAtraso = textoCompletada !== undefined && !fecha(textoCompletada) ? null : num(campo(f, 'dias_atraso'))
      if (vence > fechaCorte) diasAtraso = null
      const lista = cuotasPor.get(codigo) ?? []
      lista.push({
        n: num(campo(f, 'n_cuota')) ?? lista.length + 1,
        vence,
        diasAtraso,
        nPagos,
        comentario,
        estado: estadoCuota({ vence, diasAtraso, nPagos, comentario, corte: fechaCorte, umbral }),
      })
      cuotasPor.set(codigo, lista)
      const u = campo(f, 'unidad')
      if (u) unidadPor.set(codigo, u)
    }
    for (const l of cuotasPor.values()) l.sort((a, b) => a.vence.localeCompare(b.vence))
  }

  // ----- dataset del modelo: las variables que ve el modelo al corte -----
  const varsPor = new Map<string, Fila>()
  const ds = porTipo.get('dataset_modelo')
  if (ds) {
    for (const f of filasNormalizadas(ds.texto)) {
      if (f.conjunto !== 'prediccion') continue
      const codigo = campo(f, 'codigo')
      if (!codigo) continue
      const previa = varsPor.get(codigo)
      if (!previa || (fecha(previa.fecha_corte) ?? '') < (fecha(f.fecha_corte) ?? '')) varsPor.set(codigo, f)
      const u = campo(f, 'unidad')
      if (u) unidadPor.set(codigo, u)
    }
  }

  // ----- GPS -----
  const gpsPor = new Map<string, DiaGps[]>() // por unidad o por código
  const gj = porTipo.get('gps_diario_json')
  const gd = porTipo.get('gps_diario')
  const gs = porTipo.get('gps_semanal')
  if (gj) {
    const j = leerJson(gj.texto) as Record<string, (string | number | null)[][]>
    for (const [unidad, filas] of Object.entries(j)) {
      gpsPor.set(
        unidad,
        filas
          .filter((r) => String(r[0]) <= fechaCorte)
          .map((r) => ({
            fecha: String(r[0]),
            km: r[2] ? (r[1] as number | null) : null,
            conReporte: !!r[2],
            horasMov: r[3] as number | null,
            horasNoche: r[4] as number | null,
            desconexiones: Number(r[5] ?? 0),
          })),
      )
    }
  } else if (gd) {
    for (const f of filasNormalizadas(gd.texto)) {
      const clave = campo(f, 'unidad') ?? campo(f, 'codigo')
      const dia = fecha(f.fecha)
      if (!clave || !dia || dia > fechaCorte) continue
      const km = num(f.km)
      const puntos = num(f.puntos)
      const conReporte = puntos !== null ? puntos > 0 : f.con_reporte !== undefined ? /^(1|true|si|sí)$/i.test(f.con_reporte) : km !== null
      const desconexiones = ['ev_unplugged', 'ev_energia_desconectada', 'desconexiones'].reduce((s, k) => s + (num(f[k]) ?? 0), 0)
      const lista = gpsPor.get(clave) ?? []
      lista.push({ fecha: dia, km: conReporte ? km : null, conReporte, horasMov: num(f.horas_mov), horasNoche: num(f.horas_noche), desconexiones })
      gpsPor.set(clave, lista)
    }
  } else if (gs) {
    // Aproximación: el total semanal se reparte entre los días con reporte (el orden dentro de la semana no se conoce).
    for (const f of filasNormalizadas(gs.texto)) {
      const clave = campo(f, 'unidad') ?? campo(f, 'codigo')
      const lunes = fecha(f.semana_inicio)
      if (!clave || !lunes) continue
      const dias = num(f.dias_con_reporte) ?? 0
      const km = num(f.km)
      const lista = gpsPor.get(clave) ?? []
      for (let d = 0; d < 7; d++) {
        const dia = sumarDias(lunes, d)
        if (dia > fechaCorte) break
        const con = d < dias
        lista.push({ fecha: dia, km: con && km !== null ? km / Math.max(dias, 1) : null, conReporte: con, desconexiones: d === 0 ? (num(f.ev_unplugged) ?? 0) + (num(f.ev_energia_desconectada) ?? 0) : 0 })
      }
      gpsPor.set(clave, lista)
    }
    notas.push('GPS semanal: el gráfico muestra promedios por día.')
  }
  for (const l of gpsPor.values()) l.sort((a, b) => a.fecha.localeCompare(b.fecha))

  // ----- señales del modelo por contrato (opcional) -----
  const senalesPor = new Map<string, Senal[]>()
  const co = porTipo.get('contribuciones')
  if (co) {
    for (const f of filasNormalizadas(co.texto)) {
      const codigo = campo(f, 'codigo')
      const efecto = num(f.efecto ?? f.contribucion ?? f.shap)
      if (!codigo || efecto === null || !f.senal) continue
      const etiqueta = f.etiqueta || etiquetaDeClave(f.senal)
      const lista = senalesPor.get(codigo) ?? []
      lista.push({ clave: f.senal, etiqueta, texto: f.texto || `${etiqueta}: ${f.valor ?? ''}`.replace(/: $/, ''), efecto })
      senalesPor.set(codigo, lista)
    }
  }

  // ----- contratos -----
  const contratos: Contrato[] = delCorte.map((f) => {
    const codigo = campo(f, 'codigo') as string
    const cuotas = cuotasPor.get(codigo) ?? []
    const v = varsPor.get(codigo)
    const unidad = unidadPor.get(codigo) ?? (v ? campo(v, 'unidad') : undefined)
    const gps = (unidad && gpsPor.get(unidad)) || gpsPor.get(codigo) || []

    let pagos: ResumenPagos = cuotas.length ? derivarPagos(cuotas, fechaCorte) : pagosVacios
    let uso: ResumenGps = gps.length ? derivarUso(gps, fechaCorte) : usoVacio
    if (v) {
      // Las variables del pipeline mandan: son las mismas que ve el modelo.
      const n = (k: string) => num(v[k])
      const completadas = n('hist_n_completadas') ?? 0
      const pendientes = n('hist_n_pendientes') ?? 0
      const pctT = n('hist_pct_tardias')
      pagos = {
        ...pagos,
        nCuotas: n('hist_n_cuotas') ?? pagos.nCuotas,
        nCompletadas: completadas,
        nTardias: pctT !== null ? Math.round(pctT * (completadas + pendientes)) : pagos.nTardias,
        pctTardias: pctT,
        atrasoProm: n('hist_atraso_prom'),
        atrasoUlt3: n('hist_atraso_prom_ult3'),
        atrasoMax: n('hist_atraso_max'),
        pendientes,
        diasPendienteMax: n('hist_dias_pendiente_max') ?? 0,
      }
      if (n('gps_disponible') === 1) {
        const dias = n('gps_dias_con_reporte_7d')
        const km7 = n('gps_km_7d')
        uso = {
          disponible: true,
          diasConReporte7d: dias,
          kmSemana: km7,
          kmDiaReciente: km7 !== null && dias ? km7 / dias : null,
          kmDiaPrevio: n('gps_km_por_dia_previo'),
          cambioKm: n('gps_cambio_km'),
          horasNoche7d: n('gps_horas_noche_7d'),
          desconexiones7d: (n('gps_ev_unplugged_7d') ?? 0) + (n('gps_ev_energia_desconectada_7d') ?? 0),
        }
      }
    }
    const proximas = cuotas.filter((c) => c.vence > fechaCorte && c.vence <= horizonte).map((c) => c.vence)
    const delModelo = senalesPor.get(codigo)
    return {
      codigo,
      unidad,
      alertaModelo: alertaPor.get(codigo) ?? null,
      probabilidad: num(f.probabilidad ?? f.prob ?? f.score) as number,
      probBaseline: num(f.prob_baseline ?? f.probabilidad_baseline),
      perfil: f.perfil || null,
      cuotas,
      proximas,
      gps,
      pagos,
      uso,
      senales: delModelo ? [...delModelo].sort((a, b) => b.efecto - a.efecto) : explicarSenales(pagos, uso, umbral),
      senalesDelModelo: !!delModelo,
    }
  })

  // ----- métricas -----
  let metricas: Metricas = { capturaModelo: null, capturaBaseline: null, curva: [], importancia: importanciaDesdeSenales(contratos), hallazgo: null }
  const me = porTipo.get('metricas')
  if (me) {
    const j = leerJson(me.texto) as Record<string, unknown> | undefined
    if (!j) errores.push(`${me.nombre} no es un JSON válido; se ignoran las métricas.`)
    else {
      const curva: PuntoCurva[] = Array.isArray(j.curva)
        ? (j.curva as Record<string, number>[]).map((p) => ({ pct: p.pct, modelo: p.modelo, baseline: p.baseline }))
        : []
      const importancia: Importancia[] | null = Array.isArray(j.importancia)
        ? (j.importancia as Record<string, string | number>[]).map((i) => ({
            clave: String(i.clave ?? i.senal),
            etiqueta: String(i.etiqueta ?? etiquetaDeClave(String(i.clave ?? i.senal))),
            peso: Number(i.peso),
            explicacion: String(i.explicacion ?? ''),
          }))
        : null
      metricas = {
        capturaModelo: (j.captura_modelo ?? j.capturaModelo ?? null) as number | null,
        capturaBaseline: (j.captura_baseline ?? j.capturaBaseline ?? null) as number | null,
        curva,
        importancia: importancia ?? metricas.importancia,
        hallazgo: (j.hallazgo ?? null) as string | null,
      }
    }
  }

  if (!cuotasArch && !ds) notas.push('Sin cuotas: el detalle no muestra el historial de pagos.')
  if (!gj && !gd && !gs && !ds) notas.push('Sin GPS: el detalle no muestra el uso del vehículo.')

  return {
    dataset: { fuente: 'real', origen, fechaCorte, generado: new Date().toISOString(), contratos, metricas, notas },
    errores,
    notas,
  }
}
