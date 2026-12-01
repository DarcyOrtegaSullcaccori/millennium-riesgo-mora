// Lector de CSV pequeño: comillas, saltos de línea dentro de comillas y separador «,» o «;».
export type Fila = Record<string, string>

export function leerCsv(texto: string): Fila[] {
  const limpio = texto.replace(/^﻿/, '')
  const fin = limpio.indexOf('\n')
  const primera = fin === -1 ? limpio : limpio.slice(0, fin)
  const sep = (primera.match(/;/g)?.length ?? 0) > (primera.match(/,/g)?.length ?? 0) ? ';' : ','

  const filas: string[][] = []
  let campo = ''
  let fila: string[] = []
  let enComillas = false
  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i]
    if (enComillas) {
      if (c === '"') {
        if (limpio[i + 1] === '"') {
          campo += '"'
          i++
        } else enComillas = false
      } else campo += c
    } else if (c === '"') enComillas = true
    else if (c === sep) {
      fila.push(campo)
      campo = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && limpio[i + 1] === '\n') i++
      fila.push(campo)
      campo = ''
      if (fila.some((v) => v !== '')) filas.push(fila)
      fila = []
    } else campo += c
  }
  fila.push(campo)
  if (fila.some((v) => v !== '')) filas.push(fila)
  if (!filas.length) return []

  const cab = filas[0].map((h) => h.trim())
  return filas.slice(1).map((f) => Object.fromEntries(cab.map((h, i) => [h, (f[i] ?? '').trim()])))
}

export function cabeceras(texto: string): string[] {
  const linea = texto.replace(/^﻿/, '').split(/\r?\n/)[0] ?? ''
  return linea.split(/[;,]/).map((h) => h.trim().replace(/^"|"$/g, ''))
}

export function escribirCsv(filas: Record<string, string | number | null | undefined>[], columnas: string[]): string {
  const celda = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [columnas.join(','), ...filas.map((f) => columnas.map((c) => celda(f[c])).join(','))].join('\n') + '\n'
}

export function descargar(nombre: string, contenido: string, tipo = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }))
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function num(v: string | undefined): number | null {
  if (v === undefined || v === '' || v.toLowerCase() === 'nan') return null
  const n = Number(v.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
