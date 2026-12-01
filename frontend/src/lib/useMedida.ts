import { useLayoutEffect, useRef, useState } from 'react'

/** Mide el contenedor para dibujar el SVG a su tamaño real (así los círculos no se deforman). */
export function useMedida<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [medida, setMedida] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width)
      const h = Math.round(e.contentRect.height)
      setMedida((m) => (m.w === w && m.h === h ? m : { w, h }))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, medida] as const
}
