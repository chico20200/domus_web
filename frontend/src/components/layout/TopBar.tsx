import { Sun, Moon } from "lucide-react"
import { useTheme } from "../../context/ThemeContext"
import { useCaja } from "../../context/CajaContext"
import { CampanaPendientes } from "./CampanaPendientes"
import { BotonIcono } from "./BotonIcono"
import { MenuCuenta } from "./MenuCuenta"

interface TopBarProps {
  titulo: string
}

export function TopBar({ titulo }: TopBarProps) {
  const { isDark, toggleTheme } = useTheme()
  const { cajaActiva } = useCaja()

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-base bg-surface px-6">
      <h1 className="min-w-0 flex-1 truncate text-xl font-semibold text-primary">{titulo}</h1>

      <div className="flex items-center gap-2">
        <BotonIcono
          icono={isDark ? Sun : Moon}
          etiqueta={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          onClick={toggleTheme}
        />

        {/* Pendientes de la caja activa (T29, §13.4) */}
        {cajaActiva && <CampanaPendientes cajaId={cajaActiva.id} />}

        {/* Ver perfil, cambiar contraseña y cerrar sesión (Etapa 8, T5) */}
        <MenuCuenta />
      </div>
    </header>
  )
}
