// Datos de DEMOSTRACIÓN generados con semilla fija.
// No son datos de Millennium: imitan la forma del Excel de cuotas y del GPS para poder construir sin esperar.
import { crearAzar, limitar, sigmoide } from '../lib/azar'
import { rangoDias, sumarDias } from '../lib/fecha'
import { curvaCaptura, derivarPagos, derivarUso, estadoCuota, explicarSenales, importanciaDesdeSenales } from './derivar'
import type { Contrato, Cuota, Dataset, DiaGps } from './tipos'

const CORTE = '2026-11-01'
const INICIO = '2026-08-31' // lunes de la primera semana con datos
const N_CONTRATOS = 492
const UMBRAL = 7

// caida_temprana: paga a tiempo, pero el auto ya trabaja mucho menos. Solo el GPS lo ve: es la hipótesis del reto.
type Arquetipo = 'cumplidor' | 'tardio' | 'deterioro' | 'caida_temprana' | 'sin_senal' | 'acuerdo' | 'pendiente_activo' | 'recuperado'

export function generarDemo(semilla = 20261101): Dataset {
  const az = crearAzar(semilla)
  const dias = rangoDias(INICIO, CORTE)

  // códigos CLI9xxxx (los reales son CLI1xxxx: así nunca se confunden)
  const numeros = Array.from({ length: 9000 }, (_, i) => 1000 + i)
  for (let i = numeros.length - 1; i > 0; i--) {
    const j = Math.floor(az.r() * (i + 1))
    ;[numeros[i], numeros[j]] = [numeros[j], numeros[i]]
  }
  const letras = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

  const contratos: Contrato[] = []
  const verdad: { modelo: number; baseline: number; evento: boolean; caida: boolean }[] = []

  for (let i = 0; i < N_CONTRATOS; i++) {
    const arq = az.pesos<Arquetipo>([
      ['cumplidor', 50], ['tardio', 15], ['deterioro', 6], ['caida_temprana', 11], ['sin_senal', 6],
      ['acuerdo', 5], ['pendiente_activo', 4], ['recuperado', 4],
    ])
    const diaVence = az.pesos<number>([[0, 29], [1, 101], [2, 91], [3, 95], [4, 93], [5, 79], [6, 4]])
    const nInicial = az.entero(4, 140)

    // ---------- cuotas ----------
    const cuotas: Cuota[] = []
    const refinanciaEn = az.prob(0.03) ? az.entero(2, 6) : -1
    for (let k = 0; k < 11; k++) {
      const vence = sumarDias(INICIO, diaVence + 7 * k)
      let atraso: number
      let comentario = ''
      switch (arq) {
        case 'cumplidor': atraso = az.pesos([[-1, 8], [0, 72], [1, 12], [2, 6], [4, 2]]); break
        case 'tardio': atraso = az.prob(0.1) ? az.entero(7, 9) : az.entero(1, 5); break
        case 'deterioro': atraso = k < 5 ? az.entero(0, 2) : 2 + (k - 5) * 2 + az.entero(0, 3); break
        case 'caida_temprana': atraso = az.pesos([[0, 70], [1, 20], [2, 10]]); break
        case 'sin_senal': atraso = az.entero(0, 4); break
        case 'acuerdo': atraso = k < 6 ? az.entero(0, 3) : az.entero(5, 12); break
        case 'pendiente_activo': atraso = k < 7 ? az.entero(0, 3) : 30; break
        case 'recuperado': atraso = k < 5 ? az.entero(4, 10) : az.entero(-1, 1); break
      }
      if (arq === 'acuerdo' && k === 6) comentario = 'Fraccionada (acuerdo de pago), completada'
      if (arq === 'acuerdo' && k === 8) comentario = 'Fraccionada (acuerdo de pago), en curso al 1 nov'
      if (arq === 'deterioro' && k === 8 && az.prob(0.5)) atraso = 30

      let diasAtraso: number | null = atraso
      let nPagos = atraso > 3 && az.prob(0.3) ? 2 : 1
      if (k === refinanciaEn) {
        comentario = 'Refinanciada'
        diasAtraso = null
        nPagos = 0
      } else if (vence > CORTE) {
        diasAtraso = null
        nPagos = az.prob(0.06) && arq === 'cumplidor' ? 1 : 0 // algún pago adelantado
      } else if (comentario.includes('en curso')) {
        diasAtraso = null
        nPagos = az.entero(1, 2)
      } else if (sumarDias(vence, atraso) > CORTE) {
        diasAtraso = null
        nPagos = az.prob(0.3) ? 1 : 0
      }
      cuotas.push({
        n: nInicial + k,
        vence,
        diasAtraso,
        nPagos,
        comentario,
        estado: estadoCuota({ vence, diasAtraso, nPagos, comentario, corte: CORTE, umbral: UMBRAL }),
      })
    }

    // ---------- GPS diario ----------
    const base = az.entre(140, 235)
    const inicioCaida = dias.length - az.entero(8, 12)
    const pisoCaida = az.entre(0.3, 0.55)
    const sinSenalDesde = dias.length - az.entero(4, 9)
    const tallerDesde = az.prob(0.05) ? az.entero(10, 45) : -1
    const gps: DiaGps[] = dias.map((fecha, d) => {
      const dow = (d + 0) % 7 // INICIO es lunes
      let f = dow === 6 ? 0.7 : dow === 5 ? 0.95 : 1
      f *= az.entre(0.85, 1.15)
      if ((arq === 'deterioro' || arq === 'caida_temprana') && d >= inicioCaida) f *= 1 - (1 - pisoCaida) * Math.min(1, (d - inicioCaida + 1) / 7)
      if (arq === 'recuperado' && d < 28) f *= 0.72
      if (arq === 'acuerdo' && d >= dias.length - 14) f *= 0.8
      const sinSenal = (arq === 'sin_senal' && d >= sinSenalDesde) || az.prob(0.015)
      if (sinSenal) {
        return { fecha, km: null, conReporte: false, horasMov: null, desconexiones: arq === 'sin_senal' && d === sinSenalDesde ? az.entero(1, 2) : 0 }
      }
      const enTaller = tallerDesde >= 0 && d >= tallerDesde && d < tallerDesde + 5
      const libre = az.prob(0.09)
      const km = enTaller ? 0 : libre ? az.entre(0, 6) : base * f
      const horasMov = km / az.entre(22, 30)
      return {
        fecha,
        km: Math.round(km * 10) / 10,
        conReporte: true,
        horasMov: Math.round(horasMov * 10) / 10,
        horasNoche: Math.round(horasMov * az.entre(0.05, 0.3) * 10) / 10,
        desconexiones: 0,
      }
    })

    // ---------- resúmenes, riesgo y verdad sintética ----------
    const pagos = derivarPagos(cuotas, CORTE)
    const uso = derivarUso(gps, CORTE)
    const senales = explicarSenales(pagos, uso, UMBRAL)
    // Riesgo verdadero (sintético) = pagos + uso. El modelo «con GPS» ve ambos; el baseline solo los pagos.
    const gpsMudo = uso.diasConReporte7d !== null && uso.diasConReporte7d < 4
    const zPagos =
      -4.2 +
      1.7 * Math.min(pagos.pendientes, 2) +
      0.22 * limitar(pagos.atrasoUlt3 ?? 0, -1, 10) +
      0.9 * (pagos.pctTardias ?? 0) +
      (pagos.fraccionadaEnCurso ? 0.8 : 0)
    const zUso = 10 * Math.max(0, -(uso.cambioKm ?? 0) - 0.1) + (gpsMudo ? 0.8 : 0)
    const evento = az.r() < sigmoide(zPagos + zUso + az.normal(0, 0.3))
    const probabilidad = sigmoide(zPagos + zUso + az.normal(0, 0.3))
    const probBaseline = sigmoide(zPagos + 0.6 + az.normal(0, 0.3))

    const unidad = Array.from({ length: 6 }, () => letras[az.entero(0, 25)]).join('') + String(az.entero(1000, 9999))
    contratos.push({
      codigo: `CLI9${numeros[i]}`,
      unidad,
      probabilidad: Math.round(probabilidad * 1000) / 1000,
      probBaseline: Math.round(probBaseline * 1000) / 1000,
      perfil: null,
      cuotas,
      proximas: cuotas.filter((c) => c.vence > CORTE).map((c) => c.vence),
      gps,
      pagos,
      uso,
      senales,
      senalesDelModelo: false,
    })
    verdad.push({ modelo: probabilidad, baseline: probBaseline, evento, caida: (uso.cambioKm ?? 0) <= -0.4 })
  }

  const curva = curvaCaptura(verdad)
  const en20 = curva.find((p) => Math.abs(p.pct - 0.2) < 1e-9)!
  const tasa = (xs: typeof verdad) => (xs.length ? xs.filter((v) => v.evento).length / xs.length : 0)
  const conCaida = verdad.filter((v) => v.caida)
  const veces = tasa(conCaida) / Math.max(tasa(verdad.filter((v) => !v.caida)), 0.01)

  return {
    fuente: 'demo',
    origen: 'Demostración',
    fechaCorte: CORTE,
    generado: new Date().toISOString(),
    contratos,
    metricas: {
      capturaModelo: en20.modelo,
      capturaBaseline: en20.baseline,
      curva,
      importancia: importanciaDesdeSenales(contratos),
      hallazgo: `Cuando un auto baja 40 % o más sus km, su contrato se atrasa ${veces.toFixed(1).replace('.', ',')} veces más.`,
    },
    notas: ['Datos de demostración generados en el navegador. No son datos de Millennium.'],
  }
}
