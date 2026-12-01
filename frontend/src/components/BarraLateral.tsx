import { Activity, ChevronRight, House, type LucideIcon, Moon, Siren, SlidersHorizontal, SquareKanban, Sun } from 'lucide-react'
import { motion } from 'motion/react'
import { useApp, type Vista } from '../estado/store'
import { SUAVE } from './movimiento'

const NAV: { vista: Vista; nombre: string; Icono: LucideIcon }[] = [
  { vista: 'resumen', nombre: 'Resumen', Icono: House },
  { vista: 'alertas', nombre: 'Alertas', Icono: Siren },
  { vista: 'gestion', nombre: 'Gestión', Icono: SquareKanban },
  { vista: 'senales', nombre: 'Señales', Icono: Activity },
  { vista: 'ajustes', nombre: 'Ajustes', Icono: SlidersHorizontal },
]

/** Columna de íconos de la referencia: ícono activo cian #86e3fe sobre #0b2152, tema y usuario abajo. */
export function BarraLateral() {
  const { ruta, ir, tema, alternarTema } = useApp()
  const activa = ruta.vista === 'contrato' ? 'alertas' : ruta.vista
  return (
    <motion.nav
      aria-label="Navegación principal"
      initial={{ opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.7, ease: SUAVE }}
      className="tarjeta fixed inset-x-3 bottom-3 z-30 flex items-center justify-around px-2 py-2 md:static md:inset-auto md:h-full md:w-[68px] md:flex-col md:justify-start md:gap-3 md:px-0 md:py-5"
      style={{ background: 'var(--lateral)' }}
    >
      {NAV.map(({ vista, nombre, Icono }) => {
        const esta = activa === vista
        return (
          <button
            key={vista}
            type="button"
            onClick={() => ir(vista)}
            aria-label={nombre}
            aria-current={esta ? 'page' : undefined}
            className={`group relative flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${esta ? 'text-cian' : 'text-tenue hover:text-texto'}`}
          >
            {esta && (
              <motion.span
                layoutId="nav-activo"
                className="absolute inset-0 rounded-xl"
                style={{ background: 'linear-gradient(180deg, #0f2a64, #0b2152)', boxShadow: 'inset 0 0 0 1px rgba(110,170,255,.28), 0 0 22px -2px rgba(64,140,255,.55)' }}
                transition={{ type: 'spring', stiffness: 380, damping: 32 }}
              />
            )}
            <Icono size={19} strokeWidth={2} className="relative" style={esta ? { filter: 'drop-shadow(0 0 6px rgba(134,227,254,.8))' } : undefined} />
            <span className="pointer-events-none absolute left-full z-50 ml-3 hidden rounded-lg border border-borde px-2.5 py-1 text-[12px] font-medium whitespace-nowrap text-texto opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 md:block" style={{ background: 'var(--tarjeta-solida)' }}>
              {nombre}
            </span>
          </button>
        )
      })}

      <div className="mt-auto hidden flex-col items-center gap-5 md:flex">
        <button type="button" onClick={alternarTema} className="flex flex-col items-center gap-1.5 text-tenue transition-colors hover:text-texto" aria-label={tema === 'oscuro' ? 'Usar tema claro' : 'Usar tema oscuro'}>
          <motion.span key={tema} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} transition={{ duration: 0.5, ease: SUAVE }}>
            {tema === 'oscuro' ? <Sun size={19} /> : <Moon size={19} />}
          </motion.span>
          <span className="text-[11px] font-medium">{tema === 'oscuro' ? 'Claro' : 'Oscuro'}</span>
        </button>
        <div className="flex flex-col items-center gap-1.5">
          <span className="h-8 w-8 rounded-full" style={{ background: 'radial-gradient(circle at 35% 30%, #2a3f86, #121c48 70%)', boxShadow: 'inset 0 0 0 1px rgba(140,170,255,.2)' }} aria-hidden="true" />
          <span className="flex items-center text-[11px] font-medium text-texto-2">
            Analista <ChevronRight size={12} />
          </span>
        </div>
      </div>
    </motion.nav>
  )
}
