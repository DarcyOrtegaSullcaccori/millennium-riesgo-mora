const vacio = (x: number | null | undefined): x is null | undefined => x === null || x === undefined || Number.isNaN(x)

export const pct = (x: number | null | undefined, dec = 0) => (vacio(x) ? '—' : `${(x * 100).toFixed(dec)} %`)

/** Probabilidad para mostrar: nunca «100 %» ni «0 %», que no son creíbles en un modelo. */
export const riesgo = (p: number) => Math.min(99, Math.max(1, Math.round(p * 100)))

export const entero = (x: number | null | undefined) => (vacio(x) ? '—' : Math.round(x).toLocaleString('es-PE'))

/** −0,46 → «−46 %» */
export const signoPct = (x: number | null | undefined) =>
  vacio(x) ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(Math.round(x * 100))} %`

/** 0,72 → «7 de 10» */
export const deCada10 = (x: number) => `${Math.round(x * 10)} de 10`

export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

export const unoDecimal = (x: number | null | undefined) =>
  vacio(x) ? '—' : x.toLocaleString('es-PE', { maximumFractionDigits: 1, minimumFractionDigits: 0 })
