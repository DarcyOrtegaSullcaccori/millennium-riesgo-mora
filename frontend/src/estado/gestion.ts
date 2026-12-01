// Estados de gestión de una alerta: la persona decide cada paso.
export type EstadoGestion = 'por_revisar' | 'por_contactar' | 'contactado' | 'promesa' | 'escalado' | 'cerrado'

export const ESTADOS: { id: EstadoGestion; nombre: string; ayuda: string }[] = [
  { id: 'por_revisar', nombre: 'Por revisar', ayuda: 'El agente propuso; falta que una persona lo revise' },
  { id: 'por_contactar', nombre: 'Por contactar', ayuda: 'Propuesta aprobada, falta llamar o escribir' },
  { id: 'contactado', nombre: 'Contactado', ayuda: 'Se habló con el cliente' },
  { id: 'promesa', nombre: 'Promesa o acuerdo', ayuda: 'Hay fecha de pago o acuerdo' },
  { id: 'escalado', nombre: 'Escalado', ayuda: 'Lo revisa el supervisor' },
  { id: 'cerrado', nombre: 'Cerrado', ayuda: 'Pagó o se resolvió' },
]

export const nombreEstado = (e: EstadoGestion) => ESTADOS.find((x) => x.id === e)?.nombre ?? e

export interface EventoGestion {
  ts: string // ISO con hora
  texto: string
}

export interface Gestion {
  estado: EstadoGestion
  accionEditada?: string
  guionEditado?: string
  historial: EventoGestion[]
}

export const gestionInicial = (): Gestion => ({ estado: 'por_revisar', historial: [] })
