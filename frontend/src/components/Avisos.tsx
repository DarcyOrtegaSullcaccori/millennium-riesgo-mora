import { Check } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'

export function avisar(texto: string) {
  window.dispatchEvent(new CustomEvent<string>('radar:aviso', { detail: texto }))
}

export async function copiar(texto: string, aviso = 'Copiado') {
  try {
    await navigator.clipboard.writeText(texto)
    avisar(aviso)
  } catch {
    avisar('No se pudo copiar. Selecciona el texto y usa Ctrl+C')
  }
}

/** Confirmación breve de lo que acaba de pasar. */
export function Avisos() {
  const [aviso, setAviso] = useState<{ id: number; texto: string } | null>(null)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const f = (e: Event) => {
      setAviso({ id: Date.now(), texto: (e as CustomEvent<string>).detail })
      clearTimeout(t)
      t = setTimeout(() => setAviso(null), 2200)
    }
    window.addEventListener('radar:aviso', f)
    return () => {
      window.removeEventListener('radar:aviso', f)
      clearTimeout(t)
    }
  }, [])
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-[70] flex justify-center">
      <AnimatePresence>
        {aviso && (
          <motion.div
            key={aviso.id}
            initial={{ opacity: 0, y: 16, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="flex items-center gap-2 rounded-full border border-borde px-4 py-2.5 text-[13px] font-medium shadow-2xl"
            style={{ background: 'var(--tarjeta-solida)' }}
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full" style={{ background: 'color-mix(in srgb, var(--verde) 22%, transparent)' }}>
              <Check size={13} className="text-verde" aria-hidden="true" />
            </span>
            {aviso.texto}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
