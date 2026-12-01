// Cálculos compartidos por la demo y por el adaptador de datos reales.
// Regla de oro: solo se usa información hasta la fecha de corte.
import { difDias, sumarDias } from '../lib/fecha'
import { plural } from '../lib/formato'
import type { Contrato, Cuota, DiaGps, EstadoCuota, Importancia, ResumenGps, ResumenPagos, Senal } from './tipos'

export function estadoCuota(c: {
  vence: string
  diasAtraso: number | null
  nPagos: number
  comentario: string
  corte: string
  umbral: number
}): EstadoCuota {
  if (c.vence > c.corte) return 'por_vencer'
  if (/refinanciad/i.test(c.comentario)) return 'refinanciada'
  if (c.diasAtraso === null) return c.nPagos > 0 ? 'parcial' : 'pendiente'
  if (c.diasAtraso <= 0) return 'a_tiempo'
  return c.diasAtraso >= c.umbral ? 'tarde_grave' : 'tarde'
}

const media = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)

export function derivarPagos(cuotas: Cuota[], corte: string): ResumenPagos {
  const previas = cuotas.filter((c) => c.vence <= corte).sort((a, b) => a.vence.localeCompare(b.vence))
  const completadas = previas.filter((c) => c.diasAtraso !== null && c.estado !== 'refinanciada')
  const atrasos = completadas.map((c) => c.diasAtraso as number)
  const pend = previas.filter((c) => c.estado === 'pendiente' || c.estado === 'parcial')
  const vencidas = completadas.length + pend.length
  const nTardias = atrasos.filter((a) => a > 0).length + pend.length
  const enAcuerdo = previas.find((c) => /en curso/i.test(c.comentario))
  return {
    nCuotas: previas.length,
    nCompletadas: completadas.length,
    nTardias,
    pctTardias: vencidas ? nTardias / vencidas : null,
    atrasoProm: media(atrasos),
    atrasoUlt3: media(atrasos.slice(-3)),
    atrasoMax: atrasos.length ? Math.max(...atrasos) : null,
    pendientes: pend.length,
    diasPendienteMax: pend.length ? difDias(sumarDias(corte, 1), pend[0].vence) : 0,
    fraccionadaEnCurso: !!enAcuerdo,
    cuotaEnAcuerdo: enAcuerdo?.n,
  }
}

// Igual que el pipeline del equipo: semana reciente frente a la semana anterior.
export function derivarUso(gps: DiaGps[], corte: string): ResumenGps {
  const ultimos = gps.filter((d) => d.fecha <= corte && d.fecha > sumarDias(corte, -7))
  const previos = gps.filter((d) => d.fecha <= sumarDias(corte, -7) && d.fecha > sumarDias(corte, -14))
  if (!ultimos.length) {
    return {
      disponible: false, diasConReporte7d: null, kmSemana: null, kmDiaReciente: null,
      kmDiaPrevio: null, cambioKm: null, horasNoche7d: null, desconexiones7d: 0,
    }
  }
  const con = ultimos.filter((d) => d.conReporte && d.km !== null)
  const conPrev = previos.filter((d) => d.conReporte && d.km !== null)
  const kmDiaReciente = media(con.map((d) => d.km as number))
  const kmDiaPrevio = media(conPrev.map((d) => d.km as number))
  const noche = ultimos.map((d) => d.horasNoche).filter((h): h is number => typeof h === 'number')
  return {
    disponible: true,
    diasConReporte7d: ultimos.filter((d) => d.conReporte).length,
    kmSemana: con.length ? con.reduce((s, d) => s + (d.km as number), 0) : null,
    kmDiaReciente,
    kmDiaPrevio,
    cambioKm: kmDiaReciente !== null && kmDiaPrevio !== null && kmDiaPrevio > 1 ? kmDiaReciente / kmDiaPrevio - 1 : null,
    horasNoche7d: noche.length ? noche.reduce((s, h) => s + h, 0) : null,
    desconexiones7d: ultimos.reduce((s, d) => s + (d.desconexiones ?? 0), 0),
  }
}

/** Señales en lenguaje de negocio, con un efecto aproximado para ordenarlas. */
export function explicarSenales(p: ResumenPagos, u: ResumenGps, umbral: number): Senal[] {
  const s: Senal[] = []
  if (p.pendientes > 0) {
    s.push({
      clave: 'cuotas_vencidas',
      etiqueta: 'Cuotas vencidas',
      texto: `Tiene ${plural(p.pendientes, 'cuota vencida', 'cuotas vencidas')} sin completar; la más antigua venció hace ${p.diasPendienteMax} días`,
      efecto: 0.9 + 0.15 * Math.min(p.pendientes, 3),
    })
  }
  if (u.cambioKm !== null && u.kmDiaPrevio !== null && u.kmDiaReciente !== null) {
    const pctAbs = Math.abs(Math.round(u.cambioKm * 100))
    if (u.cambioKm <= -0.15) {
      s.push({
        clave: 'caida_uso',
        etiqueta: 'Caída de uso',
        texto: `${pctAbs} % menos km por día que la semana anterior (${Math.round(u.kmDiaPrevio)} → ${Math.round(u.kmDiaReciente)} km)`,
        efecto: 1.7 * -u.cambioKm,
      })
    } else if (u.cambioKm >= 0.1) {
      s.push({ clave: 'uso_estable', etiqueta: 'Uso en alza', texto: `Usa el vehículo ${pctAbs} % más que la semana anterior`, efecto: -0.25 })
    } else {
      s.push({ clave: 'uso_estable', etiqueta: 'Uso estable', texto: `Usa el vehículo como de costumbre (unos ${Math.round(u.kmDiaReciente)} km por día)`, efecto: -0.15 })
    }
  }
  if (u.disponible && u.diasConReporte7d !== null && u.diasConReporte7d < 4) {
    const extra = u.desconexiones7d ? ` y registró ${plural(u.desconexiones7d, 'desconexión', 'desconexiones')} del equipo` : ''
    s.push({
      clave: 'gps_sin_senal',
      etiqueta: 'GPS sin señal',
      texto: `El GPS reportó solo ${u.diasConReporte7d} de los últimos 7 días${extra}`,
      efecto: 0.45,
    })
  }
  if (p.atrasoUlt3 !== null) {
    if (p.atrasoUlt3 >= 2) {
      s.push({
        clave: 'atrasos_recientes',
        etiqueta: 'Atrasos recientes',
        texto: `Sus últimas 3 cuotas se completaron con ${Math.round(p.atrasoUlt3)} días de atraso en promedio`,
        efecto: Math.min(1, 0.12 * p.atrasoUlt3),
      })
    } else if (p.atrasoUlt3 <= 0 && p.nCompletadas >= 3 && p.pendientes === 0) {
      s.push({ clave: 'paga_a_tiempo', etiqueta: 'Paga a tiempo', texto: 'Completó a tiempo sus últimas 3 cuotas', efecto: -0.4 })
    }
  }
  if (p.pctTardias !== null && p.pctTardias >= 0.4) {
    const vencidas = p.nCompletadas + p.pendientes
    s.push({
      clave: 'historial_atrasos',
      etiqueta: 'Historial de atrasos',
      texto: `Pagó tarde o tiene pendientes ${p.nTardias} de sus ${vencidas} cuotas vencidas`,
      efecto: 0.8 * (p.pctTardias - 0.2),
    })
  }
  if (p.fraccionadaEnCurso) {
    s.push({ clave: 'acuerdo_en_curso', etiqueta: 'Acuerdo en curso', texto: 'Tiene un acuerdo de pago con saldo pendiente al corte', efecto: 0.5 })
  }
  if (p.atrasoMax !== null && p.atrasoMax >= umbral) {
    s.push({ clave: 'atraso_previo', etiqueta: `Atraso de ${umbral}+ días antes`, texto: `Ya tuvo una cuota con ${p.atrasoMax} días de atraso`, efecto: 0.3 })
  }
  return s.sort((a, b) => b.efecto - a.efecto)
}

const EXPLICACION: Record<string, string> = {
  cuotas_vencidas: 'Una cuota vencida sin completar es la señal más directa de que la siguiente también puede atrasarse.',
  caida_uso: 'Si el auto trabaja menos, el conductor gana menos y le cuesta más pagar la cuota. Suele verse antes del atraso.',
  uso_estable: 'Un uso normal del vehículo indica que el conductor sigue generando ingresos.',
  gps_sin_senal: 'Que el GPS no reporte no significa que el auto esté parado: puede ser el equipo. Hay que verificarlo, no castigarlo.',
  atrasos_recientes: 'Cuando las últimas cuotas llegan cada vez más tarde, la tendencia suele continuar.',
  paga_a_tiempo: 'Un historial reciente al día reduce el riesgo.',
  historial_atrasos: 'La proporción de cuotas pagadas tarde resume el hábito de pago del contrato.',
  acuerdo_en_curso: 'Un acuerdo con saldo pendiente necesita seguimiento para no convertirse en atraso.',
  atraso_previo: 'Un atraso grave en el pasado aumenta la probabilidad de repetirlo.',
}

export function importanciaDesdeSenales(contratos: Contrato[]): Importancia[] {
  const suma = new Map<string, { etiqueta: string; total: number }>()
  for (const c of contratos)
    for (const s of c.senales) {
      const actual = suma.get(s.clave) ?? { etiqueta: s.etiqueta, total: 0 }
      actual.total += Math.abs(s.efecto)
      suma.set(s.clave, actual)
    }
  const max = Math.max(...[...suma.values()].map((v) => v.total), 1)
  return [...suma.entries()]
    .map(([clave, v]) => ({
      clave,
      etiqueta: clave === 'uso_estable' ? 'Uso del vehículo' : clave === 'atraso_previo' ? 'Atraso grave previo' : v.etiqueta,
      peso: v.total / max,
      explicacion: EXPLICACION[clave] ?? '',
    }))
    .sort((a, b) => b.peso - a.peso)
}

/** Curva de captura: si contacto al x % con mayor puntaje, ¿qué % de los atrasos cae dentro? */
export function curvaCaptura(puntajes: { modelo: number; baseline: number; evento: boolean }[]) {
  const total = puntajes.filter((p) => p.evento).length || 1
  const porModelo = [...puntajes].sort((a, b) => b.modelo - a.modelo)
  const porBase = [...puntajes].sort((a, b) => b.baseline - a.baseline)
  const capt = (orden: typeof puntajes, k: number) => orden.slice(0, k).filter((p) => p.evento).length / total
  const curva = []
  for (let i = 0; i <= 20; i++) {
    const pct = i / 20
    const k = Math.round(pct * puntajes.length)
    curva.push({ pct, modelo: capt(porModelo, k), baseline: capt(porBase, k) })
  }
  return curva
}
