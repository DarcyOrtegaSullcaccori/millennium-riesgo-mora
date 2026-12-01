// Reglas del agente de cobranza. Son configuración: cuando Millennium anuncie el cambio de regla de negocio,
// se ajusta aquí (o desde la pantalla Ajustes) sin tocar la lógica.
// Principios: hablar del vehículo y del contrato, no juzgar a la persona; proponer gestiones, nunca sanciones.
import { fLarga } from '../lib/fecha'
import { plural, signoPct } from '../lib/formato'
import type { Contrato } from '../dominio/tipos'

export interface ConfigAgente {
  umbralDias: number // atraso que se quiere anticipar (regla del reto: 7)
  horizonteDias: number // ventana de predicción (14)
  topPct: number // parte de la cartera que entra en alerta (0,2)
  caidaKm: number // caída de km por día que se considera fuerte (0,4 = 40 %)
  diasMinReporte: number // días con reporte GPS en la última semana por debajo de los cuales se revisa el equipo
  atrasoCreciente: number // días por encima de su promedio para hablar de atrasos crecientes
  pctAlta: number // parte de las alertas (las más urgentes) con prioridad alta
  pctMedia: number // la parte siguiente, con prioridad media; el resto es baja
}

export const CONFIG_INICIAL: ConfigAgente = {
  umbralDias: 7,
  horizonteDias: 14,
  topPct: 0.2,
  caidaKm: 0.4,
  diasMinReporte: 4,
  atrasoCreciente: 2,
  pctAlta: 0.3,
  pctMedia: 0.4,
}

export type Canal = 'llamada' | 'whatsapp' | 'soporte' | 'seguimiento'

export interface Contexto {
  c: Contrato
  cfg: ConfigAgente
  vence: string // «martes 3 de noviembre»
}

export interface Regla {
  id: string
  nombre: string // cómo aparece en «Por qué lo propone»
  peso: number // cuál manda cuando se disparan varias
  evidencia: (x: Contexto) => string | null // null = la regla no aplica
  motivo: string
  motivoCorto: string
  accion: (x: Contexto) => string
  accionCorta: string
  canal: Canal
  guion: (x: Contexto) => string
  whatsapp: (x: Contexto) => string
}

const saludoLlamada = 'Hola, [nombre]. Le saluda [su nombre], de Millennium, por el contrato de leasing de su vehículo.'
const saludoWsp = 'Hola, [nombre]. Le escribimos de Millennium por el contrato de leasing de su vehículo.'
const cierre = 'Si necesita apoyo, podemos revisar opciones juntos.'

export const REGLAS: Regla[] = [
  {
    id: 'vencida_y_caida',
    nombre: 'Cuota vencida y menos uso',
    peso: 0.95,
    evidencia: ({ c, cfg }) => {
      const p = c.pagos
      const u = c.uso
      if (p.pendientes === 0 || u.cambioKm === null || u.cambioKm > -cfg.caidaKm) return null
      return `${plural(p.pendientes, 'cuota vencida', 'cuotas vencidas')} y km por día ${signoPct(u.cambioKm)} frente a la semana anterior`
    },
    motivo: 'Tiene una cuota vencida y el vehículo está trabajando mucho menos',
    motivoCorto: 'Cuota vencida y menos uso',
    accion: ({ vence }) =>
      `Llamar hoy: entender qué pasó con el vehículo y acordar cómo ponerse al día (fraccionar o reprogramar) antes del ${vence}.`,
    accionCorta: 'Llamar hoy y acordar un plan',
    canal: 'llamada',
    guion: ({ vence }) =>
      `${saludoLlamada} Tenemos un saldo por completar y vimos que el vehículo está trabajando menos que antes. ¿Ha pasado algo con el auto o con el trabajo? Queremos ayudarle a ponerse al día: podemos dividir el pago o mover la fecha. La próxima cuota vence el ${vence}.`,
    whatsapp: ({ vence }) =>
      `${saludoWsp} Tiene un saldo por completar y queremos ayudarle a ponerse al día: podemos fraccionarlo o mover la fecha. ¿Cuándo podemos conversar? La próxima cuota vence el ${vence}.`,
  },
  {
    id: 'caida_uso',
    nombre: 'Caída de uso',
    peso: 0.9,
    evidencia: ({ c, cfg }) => {
      const u = c.uso
      if (u.cambioKm === null || u.cambioKm > -cfg.caidaKm) return null
      return `Km por día: ${Math.round(u.kmDiaPrevio ?? 0)} → ${Math.round(u.kmDiaReciente ?? 0)} (${signoPct(u.cambioKm)} frente a la semana anterior)`
    },
    motivo: 'El vehículo se está usando mucho menos que antes',
    motivoCorto: 'Bajó el uso del vehículo',
    accion: ({ vence }) =>
      `Llamar para entender qué pasó (taller, poca demanda, salud) y, si hace falta, ofrecer reprogramar la cuota del ${vence}.`,
    accionCorta: 'Llamar y ofrecer reprogramar',
    canal: 'llamada',
    guion: ({ vence }) =>
      `${saludoLlamada} Vimos que en los últimos días el vehículo ha recorrido menos de lo habitual y queríamos saber si todo está bien: ¿ha tenido algún problema con el auto o con el trabajo? Su próxima cuota vence el ${vence}. ${cierre}`,
    whatsapp: ({ vence }) =>
      `${saludoWsp} Notamos que el vehículo está trabajando menos que de costumbre. ¿Todo bien? Su próxima cuota vence el ${vence}. Si necesita apoyo, respóndanos y lo vemos juntos.`,
  },
  {
    id: 'cuota_vencida_auto_activo',
    nombre: 'Cuota vencida, auto activo',
    peso: 0.85,
    evidencia: ({ c, cfg }) => {
      const p = c.pagos
      const u = c.uso
      if (p.pendientes === 0) return null
      if (!u.disponible || (u.diasConReporte7d ?? 0) < cfg.diasMinReporte) return null
      if (u.cambioKm !== null && u.cambioKm <= -cfg.caidaKm / 2) return null
      return `${plural(p.pendientes, 'cuota vencida', 'cuotas vencidas')} (hace ${p.diasPendienteMax} días) y km de la semana dentro de lo normal`
    },
    motivo: 'Tiene una cuota vencida, pero el vehículo sigue trabajando con normalidad',
    motivoCorto: 'Cuota vencida, auto activo',
    accion: ({ vence }) => `Llamar para recordar la cuota vencida y ofrecer pagarla en partes antes del ${vence}.`,
    accionCorta: 'Llamar y ofrecer fraccionar',
    canal: 'llamada',
    guion: ({ c, vence }) =>
      `${saludoLlamada} Le llamo porque tenemos ${c.pagos.pendientes === 1 ? 'una cuota' : `${c.pagos.pendientes} cuotas`} por completar. Si le resulta más fácil, podemos dividir el pago en partes. ¿Qué fecha le acomoda? Le recuerdo que la próxima cuota vence el ${vence}. ${cierre}`,
    whatsapp: ({ vence }) =>
      `${saludoWsp} Tiene un saldo por completar. Si le ayuda, podemos fraccionarlo. ¿Qué fecha le acomoda? La próxima cuota vence el ${vence}.`,
  },
  {
    id: 'gps_sin_senal',
    nombre: 'GPS sin señal',
    peso: 0.7,
    evidencia: ({ c, cfg }) => {
      const u = c.uso
      if (!u.disponible) return null
      const pocos = (u.diasConReporte7d ?? 7) < cfg.diasMinReporte
      if (!pocos && u.desconexiones7d === 0) return null
      const partes = [`El GPS reportó ${u.diasConReporte7d} de los últimos 7 días`]
      if (u.desconexiones7d) partes.push(plural(u.desconexiones7d, 'desconexión del equipo', 'desconexiones del equipo'))
      return partes.join(' y ')
    },
    motivo: 'El GPS del vehículo dejó de reportar con normalidad',
    motivoCorto: 'GPS sin señal',
    accion: () =>
      'Pedir a soporte que revise el equipo GPS y luego llamar para confirmar que el vehículo esté operativo. No asumir que está parado.',
    accionCorta: 'Revisar GPS y llamar',
    canal: 'soporte',
    guion: ({ vence }) =>
      `${saludoLlamada} Estamos revisando el equipo GPS porque dejó de enviar datos estos días. ¿El vehículo está funcionando con normalidad? Si tuvo algún inconveniente, cuéntenos para ayudarle. Su próxima cuota vence el ${vence}.`,
    whatsapp: ({ vence }) =>
      `${saludoWsp} El equipo GPS dejó de enviar datos y queremos confirmar que el vehículo esté bien. ¿Nos puede indicar si tuvo algún inconveniente? Su próxima cuota vence el ${vence}.`,
  },
  {
    id: 'atrasos_crecientes',
    nombre: 'Pagos cada vez más tarde',
    peso: 0.6,
    evidencia: ({ c, cfg }) => {
      const p = c.pagos
      if (p.atrasoUlt3 === null || p.atrasoProm === null) return null
      if (p.atrasoUlt3 < 2 || p.atrasoUlt3 < p.atrasoProm + cfg.atrasoCreciente) return null
      return `Atraso promedio: ${Math.round(p.atrasoProm)} días; en sus últimas 3 cuotas: ${Math.round(p.atrasoUlt3)} días`
    },
    motivo: 'Sus pagos llegan cada vez más tarde',
    motivoCorto: 'Pagos cada vez más tarde',
    accion: ({ vence }) => `Enviar un recordatorio por WhatsApp dos días antes del ${vence} y confirmar la fecha de pago.`,
    accionCorta: 'Recordatorio previo',
    canal: 'whatsapp',
    guion: ({ vence }) =>
      `${saludoLlamada} Le llamo para recordarle que su próxima cuota vence el ${vence}. ¿Podemos confirmar la fecha en que la va a pagar? ${cierre}`,
    whatsapp: ({ vence }) =>
      `${saludoWsp} Le recordamos que su próxima cuota vence el ${vence}. ¿Nos confirma la fecha de pago? Gracias.`,
  },
  {
    id: 'acuerdo_en_curso',
    nombre: 'Acuerdo de pago en curso',
    peso: 0.55,
    evidencia: ({ c }) =>
      c.pagos.fraccionadaEnCurso
        ? `La cuota ${c.pagos.cuotaEnAcuerdo ?? ''} está en un plan de pagos con saldo al corte`.replace('  ', ' ')
        : null,
    motivo: 'Tiene un acuerdo de pago en curso con saldo pendiente',
    motivoCorto: 'Acuerdo de pago en curso',
    accion: () => 'Hacer seguimiento del acuerdo: confirmar la próxima fecha y el monto acordados.',
    accionCorta: 'Seguir el acuerdo',
    canal: 'seguimiento',
    guion: ({ vence }) =>
      `${saludoLlamada} Le llamo para dar seguimiento al acuerdo de pago que tenemos. ¿Podemos confirmar la próxima fecha y el monto? Le recuerdo también que la siguiente cuota vence el ${vence}.`,
    whatsapp: ({ vence }) =>
      `${saludoWsp} Le escribimos por el acuerdo de pago en curso. ¿Nos confirma la próxima fecha y el monto? La siguiente cuota vence el ${vence}.`,
  },
  {
    id: 'suele_pagar_tarde',
    nombre: 'Suele pagar tarde',
    peso: 0.45,
    evidencia: ({ c }) => {
      const p = c.pagos
      if (p.pctTardias === null || p.pctTardias < 0.5) return null
      return `Pagó tarde o tiene pendientes ${p.nTardias} de sus ${p.nCompletadas + p.pendientes} cuotas vencidas`
    },
    motivo: 'Suele pagar después del vencimiento',
    motivoCorto: 'Suele pagar tarde',
    accion: ({ vence }) => `Enviar un recordatorio por WhatsApp el día anterior al ${vence}.`,
    accionCorta: 'Recordatorio previo',
    canal: 'whatsapp',
    guion: ({ vence }) =>
      `${saludoLlamada} Le llamo para recordarle que su próxima cuota vence el ${vence}. ¿Hay algo que le impida pagarla a tiempo? ${cierre}`,
    whatsapp: ({ vence }) => `${saludoWsp} Le recordamos que su cuota vence el ${vence}. ¡Gracias por mantenerse al día!`,
  },
]

/** Cuando ninguna regla aplica: el riesgo viene de la combinación de señales del modelo. */
export const REGLA_GENERAL: Regla = {
  id: 'riesgo_combinado',
  nombre: 'Riesgo combinado',
  peso: 0.3,
  evidencia: ({ c }) => (c.senales[0] ? c.senales[0].texto : 'El modelo ve riesgo por la combinación de señales'),
  motivo: 'El modelo ve riesgo por la combinación de sus señales',
  motivoCorto: 'Riesgo combinado',
  accion: ({ vence }) => `Enviar un recordatorio amable antes del ${vence}.`,
  accionCorta: 'Recordatorio amable',
  canal: 'whatsapp',
  guion: ({ vence }) => `${saludoLlamada} Le llamamos para recordarle que su próxima cuota vence el ${vence}. ${cierre}`,
  whatsapp: ({ vence }) => `${saludoWsp} Le recordamos que su próxima cuota vence el ${vence}. Gracias.`,
}

export const fechaParaGuion = (iso: string | undefined) => (iso ? fLarga(iso) : 'la próxima fecha de pago')

/** Palabras que el agente nunca debe usar: las acciones son gestiones, no sanciones. */
export const PALABRAS_PROHIBIDAS = /bloque|sanci|embarg|multa|penalid|denunci|recuper(ar|o) el veh|apagar el motor/i
