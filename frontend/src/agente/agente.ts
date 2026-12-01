// Agente de cobranza v1 (determinista): recibe una alerta ya calculada y devuelve
// motivo en lenguaje claro, acción sugerida, guion de llamada, mensaje de WhatsApp y prioridad.
// Propone; una persona decide. Si Millennium aprueba un LLM, esta interfaz se mantiene y solo cambia la redacción.
import { difDias, fCorta, sumarDias } from '../lib/fecha'
import type { Contrato } from '../dominio/tipos'
import { type Canal, type ConfigAgente, type Contexto, fechaParaGuion, PALABRAS_PROHIBIDAS, REGLA_GENERAL, REGLAS } from './reglas'

export type Prioridad = 'alta' | 'media' | 'baja'

export interface ReglaDisparada {
  id: string
  nombre: string
  evidencia: string
}

export interface Propuesta {
  motivo: string
  motivoCorto: string
  accion: string
  accionCorta: string
  canal: Canal
  guion: string
  whatsapp: string
  prioridad: Prioridad
  puntaje: number
  porQuePrioridad: string
  reglas: ReglaDisparada[]
  proximoVence: string | null
}

/**
 * Señal principal del modelo (variable de salida/alertas.json) → regla de cobranza que la explica.
 * Las variables de conducción (velocidad, choques, maniobras) no se usan: el reto pide perfilar
 * el vehículo y el contrato, no la conducta personal del titular.
 */
const REGLA_POR_VARIABLE: Record<string, string> = {
  hist_n_pendientes: 'cuota_vencida_auto_activo',
  hist_dias_pendiente_max: 'cuota_vencida_auto_activo',
  gps_cambio_km: 'caida_uso',
  gps_km_7d: 'caida_uso',
  gps_horas_mov_7d: 'caida_uso',
  gps_km_por_dia_previo: 'caida_uso',
  gps_dias_con_reporte_7d: 'gps_sin_senal',
  gps_ev_unplugged_7d: 'gps_sin_senal',
  gps_ev_offline_duration_7d: 'gps_sin_senal',
  gps_ev_energia_desconectada_7d: 'gps_sin_senal',
  hist_atraso_prom_ult3: 'atrasos_crecientes',
  hist_atraso_ultima: 'atrasos_crecientes',
  hist_pct_tardias: 'suele_pagar_tarde',
  hist_atraso_prom: 'suele_pagar_tarde',
  hist_n_tardias_7d_o_mas: 'suele_pagar_tarde',
  hist_atraso_max: 'suele_pagar_tarde',
}

/** «3 cuotas anteriores pendientes al corte. Este valor elevó…» → «3 cuotas anteriores pendientes al corte» */
const primeraFrase = (t: string) => t.split('. ')[0].replace(/\.$/, '')

export function proponer(c: Contrato, cfg: ConfigAgente, hoy: string): Propuesta {
  const proximo = c.proximas.find((f) => f >= hoy) ?? c.proximas[0] ?? null
  const x: Contexto = { c, cfg, vence: fechaParaGuion(proximo ?? undefined) }
  const delModelo = c.alertaModelo?.variable ? REGLA_POR_VARIABLE[c.alertaModelo.variable] : undefined

  // la regla que coincide con la señal principal del modelo gana peso
  const peso = (r: (typeof REGLAS)[number]) => r.peso + (r.id === delModelo ? 0.5 : 0)
  const disparadas = REGLAS.map((r) => ({ r, ev: r.evidencia(x) }))
    .filter((d): d is { r: (typeof REGLAS)[number]; ev: string } => d.ev !== null)
    .sort((a, b) => peso(b.r) - peso(a.r))

  // sin datos de detalle, el agente se apoya en la señal que entregó el modelo
  if (!disparadas.length && delModelo && c.alertaModelo) {
    const r = REGLAS.find((q) => q.id === delModelo)
    if (r) disparadas.push({ r, ev: primeraFrase(c.alertaModelo.motivo) })
  }
  const principal = disparadas[0]?.r ?? REGLA_GENERAL
  const reglas: ReglaDisparada[] = disparadas.length
    ? disparadas.map((d) => ({ id: d.r.id, nombre: d.r.nombre, evidencia: d.ev }))
    : [{ id: REGLA_GENERAL.id, nombre: REGLA_GENERAL.nombre, evidencia: c.alertaModelo ? primeraFrase(c.alertaModelo.motivo) : (REGLA_GENERAL.evidencia(x) ?? '') }]
  if (c.alertaModelo && delModelo && disparadas[0]?.r.id !== delModelo) {
    reglas.push({ id: 'modelo', nombre: 'Señal del modelo', evidencia: primeraFrase(c.alertaModelo.motivo) })
  }

  // Puntaje = probabilidad + urgencia del vencimiento + gravedad de la regla principal.
  // La prioridad final (alta/media/baja) se asigna por orden de puntaje dentro de las alertas: ver priorizar().
  const diasAlVence = proximo ? difDias(proximo, hoy) : 14
  const urgencia = diasAlVence <= 2 ? 1 : diasAlVence <= 6 ? 0.6 : 0.3
  const puntaje = 0.65 * c.probabilidad + 0.2 * urgencia + 0.15 * principal.peso
  const prioridad: Prioridad = 'baja'
  const cuando = proximo
    ? diasAlVence <= 0
      ? 'vence hoy'
      : diasAlVence === 1
        ? 'vence mañana'
        : `vence el ${fCorta(proximo)}`
    : 'sin vencimientos próximos'

  const propuesta: Propuesta = {
    motivo: principal.motivo,
    motivoCorto: principal.motivoCorto,
    accion: principal.accion(x),
    accionCorta: principal.accionCorta,
    canal: principal.canal,
    guion: principal.guion(x),
    whatsapp: principal.whatsapp(x),
    prioridad,
    puntaje,
    porQuePrioridad: `${Math.round(c.probabilidad * 100)} % de probabilidad y ${cuando}`,
    reglas,
    proximoVence: proximo,
  }

  // Salvaguarda: si alguna plantilla se edita mal y propone una sanción, se reemplaza por una gestión neutra.
  if (PALABRAS_PROHIBIDAS.test(`${propuesta.accion} ${propuesta.guion} ${propuesta.whatsapp}`)) {
    propuesta.accion = 'Revisar el caso con el supervisor antes de contactar.'
    propuesta.accionCorta = 'Revisar con supervisor'
    propuesta.guion = REGLA_GENERAL.guion(x)
    propuesta.whatsapp = REGLA_GENERAL.whatsapp(x)
  }
  return propuesta
}

/** Reparte la prioridad entre las alertas: el pctAlta más urgente es alta, el pctMedia siguiente media, el resto baja. */
export function priorizar(codigosEnAlerta: { codigo: string; puntaje: number }[], cfg: ConfigAgente): Map<string, Prioridad> {
  const orden = [...codigosEnAlerta].sort((a, b) => b.puntaje - a.puntaje)
  const nAlta = Math.round(cfg.pctAlta * orden.length)
  const nMedia = Math.round(cfg.pctMedia * orden.length)
  return new Map(orden.map((x, i) => [x.codigo, i < nAlta ? 'alta' : i < nAlta + nMedia ? 'media' : 'baja']))
}

/** «Hoy» para el analista: el lunes siguiente al corte del domingo. */
export const hoyDeTrabajo = (fechaCorte: string) => sumarDias(fechaCorte, 1)
