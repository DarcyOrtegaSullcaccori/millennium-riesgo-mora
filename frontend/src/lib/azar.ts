// Generador con semilla (mulberry32): los datos de demostración salen siempre iguales.
export function crearAzar(semilla: number) {
  let a = semilla >>> 0
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    r,
    entre: (min: number, max: number) => min + r() * (max - min),
    entero: (min: number, max: number) => Math.floor(min + r() * (max - min + 1)),
    prob: (p: number) => r() < p,
    normal: (media = 0, desv = 1) => {
      const u = Math.max(r(), 1e-9)
      const v = r()
      return media + desv * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
    },
    pesos<T>(opciones: [T, number][]): T {
      const total = opciones.reduce((s, [, w]) => s + w, 0)
      let x = r() * total
      for (const [o, w] of opciones) {
        x -= w
        if (x <= 0) return o
      }
      return opciones[opciones.length - 1][0]
    },
  }
}

export const sigmoide = (z: number) => 1 / (1 + Math.exp(-z))
export const limitar = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
