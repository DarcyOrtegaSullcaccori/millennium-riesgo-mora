// Modelo interno del front. Todo lo que llegue (demo o datos reales) se convierte a esto en el adaptador.

export type EstadoCuota =
  | 'a_tiempo' // pagada hasta el día del vencimiento
  | 'tarde' // pagada con 1 a 6 días de atraso
  | 'tarde_grave' // pagada con 7 días o más de atraso
  | 'pendiente' // vencida y sin pagos al corte
  | 'parcial' // con pagos, pero con saldo al corte
  | 'refinanciada' // sin pagos, pero pagó la siguiente: no es impaga
  | 'por_vencer' // vence después del corte (2–15 nov)

export interface Cuota {
  n: number
  vence: string // ISO
  diasAtraso: number | null // null si no se completó al corte
  nPagos: number
  estado: EstadoCuota
  comentario: string
}

export interface DiaGps {
  fecha: string
  km: number | null // null = sin señal (no es 0 km)
  conReporte: boolean
  horasMov?: number | null
  horasNoche?: number | null
  desconexiones?: number // eventos de desconexión o corte de energía del equipo
}

export interface ResumenPagos {
  nCuotas: number
  nCompletadas: number
  nTardias: number // pagadas tarde o aún pendientes
  pctTardias: number | null
  atrasoProm: number | null
  atrasoUlt3: number | null
  atrasoMax: number | null
  pendientes: number
  diasPendienteMax: number
  fraccionadaEnCurso: boolean
  cuotaEnAcuerdo?: number
}

export interface ResumenGps {
  disponible: boolean
  diasConReporte7d: number | null
  kmSemana: number | null
  kmDiaReciente: number | null // km por día con reporte, últimos 7 días
  kmDiaPrevio: number | null // km por día con reporte, 21 días anteriores
  cambioKm: number | null // relativo: −0,4 = 40 % menos
  horasNoche7d: number | null
  desconexiones7d: number
}

export interface Senal {
  clave: string
  etiqueta: string // nombre corto para el analista
  texto: string // la señal en lenguaje de negocio
  efecto: number // > 0 sube el riesgo; < 0 lo baja
}

/** Alerta tal como la entrega el modelo de Darcy (salida/alertas.json o /api/v1/alertas). */
export interface AlertaModelo {
  prioridad: number
  motivo: string // texto técnico del modelo
  variable: string | null // la señal con mayor aporte al riesgo
  accion: string
}

export interface Contrato {
  codigo: string // código de cliente (= contrato)
  alertaModelo?: AlertaModelo | null
  unidad?: string
  probabilidad: number
  probBaseline?: number | null
  perfil?: string | null
  cuotas: Cuota[] // historia + las 2 por vencer
  proximas: string[] // vencimientos del 2 al 15 nov
  gps: DiaGps[]
  pagos: ResumenPagos
  uso: ResumenGps
  senales: Senal[] // ordenadas por efecto, de mayor a menor
  senalesDelModelo: boolean // true si vienen del modelo (contribuciones), false si son observadas
}

export interface PuntoCurva {
  pct: number // % de la cartera contactada (0–1)
  modelo: number // % de atrasos capturados
  baseline: number
}

export interface Importancia {
  clave: string
  etiqueta: string
  peso: number // 0–1
  explicacion: string
}

export interface Metricas {
  capturaModelo: number | null
  capturaBaseline: number | null
  curva: PuntoCurva[]
  importancia: Importancia[]
  hallazgo: string | null
}

export type Fuente = 'demo' | 'real'

export interface Dataset {
  fuente: Fuente
  origen: string // «API del equipo», «Archivos locales», «Demostración»
  fechaCorte: string
  generado: string
  contratos: Contrato[]
  metricas: Metricas
  notas: string[] // qué archivos se cargaron, avisos
}
