import { Handshake, MessageCircle, Phone, Wrench } from 'lucide-react'
import { motion } from 'motion/react'
import type { Prioridad } from '../agente/agente'
import type { Canal } from '../agente/reglas'
import type { EstadoCuota } from '../dominio/tipos'
import { type EstadoGestion, nombreEstado } from '../estado/gestion'

// Los tres puntos de «Upcoming Events» de la referencia: naranja, azul, verde.
export const COLOR_PRIORIDAD: Record<Prioridad, string> = {
  alta: 'var(--p-naranja)',
  media: 'var(--p-azul)',
  baja: 'var(--p-verde)',
}
export const NOMBRE_PRIORIDAD: Record<Prioridad, string> = { alta: 'Alta', media: 'Media', baja: 'Baja' }

export function Punto({ color, brillo = true, tam = 7 }: { color: string; brillo?: boolean; tam?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block shrink-0 rounded-full"
      style={{ width: tam, height: tam, background: color, boxShadow: brillo ? `0 0 8px ${color}` : undefined }}
    />
  )
}

export function ChipPrioridad({ p }: { p: Prioridad }) {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-borde bg-hueco px-2.5 text-[11.5px] font-semibold">
      <Punto color={COLOR_PRIORIDAD[p]} tam={6} />
      {NOMBRE_PRIORIDAD[p]}
    </span>
  )
}

// Estado como texto de color, igual que «Completed / In Progress / Pending» en la referencia.
export const COLOR_ESTADO: Record<EstadoGestion, string> = {
  por_revisar: 'var(--tenue)',
  por_contactar: 'var(--naranja)',
  contactado: 'var(--p-azul)',
  promesa: 'var(--verde)',
  escalado: 'var(--durazno)',
  cerrado: 'var(--apagado)',
}

export function Estado({ e, className = '' }: { e: EstadoGestion; className?: string }) {
  return (
    <motion.span
      key={e}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className={`text-[12px] font-medium whitespace-nowrap ${className}`}
      style={{ color: COLOR_ESTADO[e] }}
    >
      {nombreEstado(e)}
    </motion.span>
  )
}

/** El círculo de «Tasks»: vacío si falta revisar; azul con check animado si una persona ya lo revisó. */
export function Revisado({ hecho, tam = 18 }: { hecho: boolean; tam?: number }) {
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: tam, height: tam }} aria-label={hecho ? 'Revisado' : 'Sin revisar'}>
      <motion.span
        className="absolute inset-0 rounded-full"
        initial={false}
        animate={{
          backgroundColor: hecho ? '#4f8ff7' : 'rgba(0,0,0,0)',
          borderColor: hecho ? '#4f8ff7' : 'rgba(150,162,205,.45)',
          boxShadow: hecho ? '0 0 10px rgba(79,143,247,.7)' : '0 0 0 rgba(0,0,0,0)',
        }}
        style={{ borderWidth: 1.5, borderStyle: 'solid' }}
        transition={{ duration: 0.3 }}
      />
      <svg viewBox="0 0 24 24" width={tam * 0.62} height={tam * 0.62} className="relative" aria-hidden="true">
        <motion.path
          d="M5 12.5l4.2 4.2L19 7"
          fill="none"
          stroke="white"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{ pathLength: hecho ? 1 : 0, opacity: hecho ? 1 : 0 }}
          transition={{ duration: 0.35, delay: hecho ? 0.1 : 0 }}
        />
      </svg>
    </span>
  )
}

export function IconoCanal({ canal, size = 14 }: { canal: Canal; size?: number }) {
  const props = { size, 'aria-hidden': true, strokeWidth: 2.1 }
  if (canal === 'llamada') return <Phone {...props} />
  if (canal === 'whatsapp') return <MessageCircle {...props} />
  if (canal === 'soporte') return <Wrench {...props} />
  return <Handshake {...props} />
}

export const NOMBRE_CANAL: Record<Canal, string> = {
  llamada: 'Llamada',
  whatsapp: 'WhatsApp',
  soporte: 'Soporte técnico',
  seguimiento: 'Seguimiento',
}

export const COLOR_CUOTA: Record<EstadoCuota, string> = {
  a_tiempo: 'var(--verde)',
  tarde: 'var(--violeta)',
  tarde_grave: 'var(--p-naranja)',
  pendiente: 'var(--p-naranja)',
  parcial: 'var(--p-naranja)',
  refinanciada: 'var(--tenue)',
  por_vencer: 'var(--azul-claro)',
}

export const NOMBRE_CUOTA: Record<EstadoCuota, string> = {
  a_tiempo: 'A tiempo',
  tarde: 'Con atraso',
  tarde_grave: '7 días o más',
  pendiente: 'Sin pago',
  parcial: 'Pago parcial',
  refinanciada: 'Refinanciada',
  por_vencer: 'Por vencer',
}
