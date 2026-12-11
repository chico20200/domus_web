import { useEffect, useId, useRef, useState, type CSSProperties } from "react"
import { useNavigate } from "react-router-dom"
import { KeyRound, LogOut, UserRound, type LucideIcon } from "lucide-react"
import { useAuth } from "../../context/AuthContext"
import { Avatar } from "../Avatar"
import { CambiarContrasenaModal } from "../CambiarContrasenaModal"
import { inicialesCuenta } from "../../lib/texto"
import { useMiPerfil } from "../../lib/fotos"

/**
 * Menú de la cuenta en el avatar (Etapa 8, T5; revisión del 50 %): ver el perfil, cambiar
 * la contraseña y cerrar sesión, en un solo lugar. Está en la barra superior de la
 * aplicación y en la de las páginas sin menú (Mis cajas, administración), así que cerrar
 * sesión ya no depende de entrar al perfil.
 *
 * Usa la Popover API, como la campana de pendientes: el navegador lo cierra con Escape y
 * con un clic afuera.
 */

const SEPARACION = 8
const MARGEN = 16

export function MenuCuenta() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { perfil, refrescar } = useMiPerfil(user?.id ?? null)
  const botonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [abierto, setAbierto] = useState(false)
  const [posicion, setPosicion] = useState<CSSProperties>({})
  const [cambiandoContrasena, setCambiandoContrasena] = useState(false)
  const panelId = useId()

  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const alCambiar = (e: Event) => setAbierto((e as ToggleEvent).newState === "open")
    panel.addEventListener("toggle", alCambiar)
    return () => panel.removeEventListener("toggle", alCambiar)
  }, [])

  useEffect(() => {
    if (!abierto) return
    const cerrar = () => panelRef.current?.hidePopover()
    window.addEventListener("resize", cerrar)
    return () => window.removeEventListener("resize", cerrar)
  }, [abierto])

  function alternar() {
    const panel = panelRef.current
    const boton = botonRef.current
    if (!panel || !boton) return
    if (abierto) return panel.hidePopover()
    panel.showPopover()
    // Debajo del avatar, alineado a su borde derecho, sin salirse de la pantalla
    const r = boton.getBoundingClientRect()
    const left = Math.max(
      MARGEN,
      Math.min(r.right - panel.offsetWidth, window.innerWidth - panel.offsetWidth - MARGEN),
    )
    setPosicion({ top: r.bottom + SEPARACION, left })
    // El foco entra al menú, en la primera opción
    panel.querySelector("button")?.focus()
  }

  function elegir(accion: () => void) {
    panelRef.current?.hidePopover()
    accion()
  }

  const nombre = perfil?.nombre?.trim()
  const opciones: { icono: LucideIcon; texto: string; accion: () => void }[] = [
    { icono: UserRound, texto: "Ver perfil", accion: () => navigate("/perfil") },
    { icono: KeyRound, texto: "Cambiar contraseña", accion: () => setCambiandoContrasena(true) },
    { icono: LogOut, texto: "Cerrar sesión", accion: logout },
  ]

  return (
    <>
      <button
        ref={botonRef}
        type="button"
        onClick={alternar}
        aria-label="Tu cuenta"
        title={user?.email}
        aria-expanded={abierto}
        aria-controls={panelId}
        className="shrink-0 rounded-full transition-opacity max-md:flex max-md:size-9 max-md:items-center max-md:justify-center hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <Avatar
          url={perfil?.foto_url}
          texto={inicialesCuenta(perfil, user?.email)}
          tamano="sm"
          onFalla={refrescar}
        />
      </button>

      <div
        ref={panelRef}
        id={panelId}
        popover="auto"
        aria-label="Tu cuenta"
        style={posicion}
        className="fixed m-0 w-64 max-w-[calc(100vw-2rem)] flex-col rounded-xl border border-base bg-surface text-left text-primary shadow-xl open:flex"
      >
        <div className="flex min-w-0 flex-col gap-0.5 border-b border-base px-4 py-3">
          <span
            className={`truncate text-sm font-medium ${nombre ? "text-primary" : "text-muted"}`}
          >
            {nombre || "Sin nombre"}
          </span>
          <span className="truncate text-xs text-secondary">{user?.email}</span>
        </div>
        <ul className="flex flex-col py-1">
          {opciones.map(({ icono: Icono, texto, accion }) => (
            <li key={texto}>
              <button
                type="button"
                onClick={() => elegir(accion)}
                className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
              >
                <Icono size={16} className="text-secondary" aria-hidden="true" />
                {texto}
              </button>
            </li>
          ))}
        </ul>
      </div>

      {cambiandoContrasena && (
        <CambiarContrasenaModal onCerrar={() => setCambiandoContrasena(false)} />
      )}
    </>
  )
}
