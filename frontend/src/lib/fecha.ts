// Fechas como texto ISO (AAAA-MM-DD) y cálculos en UTC para evitar saltos de zona horaria.
const DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']
const DIAS_LARGOS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic']
const MESES_LARGOS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre',
]

export function aFecha(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

export function aIso(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export function esIso(texto: string | undefined | null): boolean {
  return !!texto && /^\d{4}-\d{2}-\d{2}/.test(texto)
}

export function sumarDias(iso: string, n: number): string {
  const d = aFecha(iso)
  d.setUTCDate(d.getUTCDate() + n)
  return aIso(d)
}

/** a − b en días */
export function difDias(a: string, b: string): number {
  return Math.round((aFecha(a).getTime() - aFecha(b).getTime()) / 86_400_000)
}

/** 0 = lunes … 6 = domingo */
export function diaSemana(iso: string): number {
  return (aFecha(iso).getUTCDay() + 6) % 7
}

export function lunesDe(iso: string): string {
  return sumarDias(iso, -diaSemana(iso))
}

export function rangoDias(desde: string, hasta: string): string[] {
  const out: string[] = []
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) out.push(f)
  return out
}

export const nombreDia = (iso: string) => DIAS[diaSemana(iso)]
export const nombreDiaLargo = (iso: string) => DIAS_LARGOS[diaSemana(iso)]
export const diaNum = (iso: string) => aFecha(iso).getUTCDate()
export const mesCorto = (iso: string) => MESES[aFecha(iso).getUTCMonth()]

/** «mar 3 nov» */
export function fCorta(iso: string): string {
  return `${nombreDia(iso)} ${diaNum(iso)} ${mesCorto(iso)}`
}

/** «3 nov» */
export function fDiaMes(iso: string): string {
  return `${diaNum(iso)} ${mesCorto(iso)}`
}

/** «martes 3 de noviembre» */
export function fLarga(iso: string): string {
  const d = aFecha(iso)
  return `${DIAS_LARGOS[diaSemana(iso)]} ${d.getUTCDate()} de ${MESES_LARGOS[d.getUTCMonth()]}`
}

export function saludo(hora: number): string {
  if (hora < 12) return 'Buenos días'
  if (hora < 19) return 'Buenas tardes'
  return 'Buenas noches'
}
