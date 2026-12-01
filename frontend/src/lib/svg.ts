// Curva monótona (Fritsch–Carlson): suave y sin pasarse por debajo de 0.
export type Punto = { x: number; y: number }

export function curvaSuave(p: Punto[]): string {
  if (p.length === 0) return ''
  if (p.length === 1) return `M${p[0].x},${p[0].y}`
  if (p.length === 2) return `M${p[0].x},${p[0].y}L${p[1].x},${p[1].y}`
  const n = p.length
  const dx: number[] = []
  const m: number[] = []
  for (let i = 0; i < n - 1; i++) {
    dx[i] = p[i + 1].x - p[i].x
    m[i] = (p[i + 1].y - p[i].y) / (dx[i] || 1)
  }
  const t: number[] = [m[0]]
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) t[i] = 0
    else {
      const w1 = 2 * dx[i] + dx[i - 1]
      const w2 = dx[i] + 2 * dx[i - 1]
      t[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i])
    }
  }
  t[n - 1] = m[n - 2]
  let d = `M${p[0].x},${p[0].y}`
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3
    d += `C${p[i].x + h},${p[i].y + t[i] * h} ${p[i + 1].x - h},${p[i + 1].y - t[i + 1] * h} ${p[i + 1].x},${p[i + 1].y}`
  }
  return d
}

/** Corta la serie en tramos continuos (los vacíos no se unen: sin señal ≠ 0 km). */
export function tramos<T>(datos: T[], valido: (d: T) => boolean): { inicio: number; items: T[] }[] {
  const out: { inicio: number; items: T[] }[] = []
  let actual: { inicio: number; items: T[] } | null = null
  datos.forEach((d, i) => {
    if (valido(d)) {
      if (!actual) {
        actual = { inicio: i, items: [] }
        out.push(actual)
      }
      actual.items.push(d)
    } else actual = null
  })
  return out
}

/** Arco SVG; ángulos en grados, 0 = arriba, sentido horario. */
export function arco(cx: number, cy: number, r: number, desde: number, hasta: number): string {
  const pol = (a: number) => {
    const rad = ((a - 90) * Math.PI) / 180
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)]
  }
  const [x1, y1] = pol(desde)
  const [x2, y2] = pol(hasta)
  const grande = hasta - desde > 180 ? 1 : 0
  return `M${x1.toFixed(2)},${y1.toFixed(2)}A${r},${r} 0 ${grande} 1 ${x2.toFixed(2)},${y2.toFixed(2)}`
}
