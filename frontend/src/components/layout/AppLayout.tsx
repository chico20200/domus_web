import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react"
import { Lock, Trash2 } from "lucide-react"
import { useCaja } from "../../context/CajaContext"
import { conPunto } from "../../lib/texto"
import { fecha } from "../../lib/format"
import { Sidebar } from "./Sidebar"
import { TopBar } from "./TopBar"

/**
 * Marco de las páginas con sesión y caja: barra lateral, barra superior y contenido.
 * Las páginas no lo usan directamente: van dentro de PageShell, que fija el ancho.
 *
 * Bajo 768 px (`md`, E9-T10) la barra lateral no ocupa lugar: la barra superior muestra
 * "Abrir menú", que abre la barra completa en un panel sobre un fondo oscurecido. El panel
 * es un <dialog> abierto con showModal(), como Modal: el foco queda adentro y vuelve al
 * botón al cerrar. Se cierra con Escape, con un clic en el fondo, con "Cerrar menú" y al
 * elegir una sección. Desde 768 px todo sigue como antes.
 */

/** Ancho desde el cual la barra lateral va fija (`md` de Tailwind) */
const ESCRITORIO = "(min-width: 768px)"

interface AppLayoutProps {
  children: ReactNode
  /** Título de la página actual; la barra superior lo muestra como <h1> */
  titulo: string
}

export function AppLayout({ children, titulo }: AppLayoutProps) {
  const [sidebarAbierto, setSidebarAbierto] = useState(true)
  const [menuMovil, setMenuMovil] = useState(false)
  const { cajaActiva } = useCaja()
  const panelRef = useRef<HTMLDialogElement>(null)
  const anterior = useRef<HTMLElement | null>(null)
  const panelId = useId()

  // Abrir y cerrar el panel según el estado; al cerrar, el foco vuelve a "Abrir menú"
  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    if (menuMovil && !panel.open) {
      anterior.current = document.activeElement as HTMLElement | null
      panel.showModal()
    } else if (!menuMovil && panel.open) {
      panel.close()
    }
  }, [menuMovil])

  // Escape dispara "cancel": se cierra por el estado. "close" cubre un cierre del navegador.
  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const alCancelar = (e: Event) => {
      e.preventDefault()
      setMenuMovil(false)
    }
    const alCerrar = () => {
      anterior.current?.focus()
      anterior.current = null
      setMenuMovil(false)
    }
    panel.addEventListener("cancel", alCancelar)
    panel.addEventListener("close", alCerrar)
    return () => {
      panel.removeEventListener("cancel", alCancelar)
      panel.removeEventListener("close", alCerrar)
    }
  }, [])

  // Si la ventana se ensancha con el panel abierto, se cierra: ahí ya está la barra fija
  useEffect(() => {
    if (!menuMovil) return
    const consulta = window.matchMedia(ESCRITORIO)
    const alCambiar = () => {
      if (consulta.matches) setMenuMovil(false)
    }
    consulta.addEventListener("change", alCambiar)
    return () => consulta.removeEventListener("change", alCambiar)
  }, [menuMovil])

  // El panel mide lo mismo que la barra: un clic cuyo destino es el <dialog> cayó en el fondo
  function alClicPanel(e: MouseEvent<HTMLDialogElement>) {
    if (e.target === e.currentTarget) setMenuMovil(false)
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-base">
      <div className="hidden md:flex">
        <Sidebar abierto={sidebarAbierto} onToggle={() => setSidebarAbierto((prev) => !prev)} />
      </div>

      <dialog
        ref={panelRef}
        id={panelId}
        aria-label="Menú"
        onClick={alClicPanel}
        className="m-0 h-dvh max-h-none w-56 max-w-none border-0 bg-transparent p-0 text-primary backdrop:bg-black/50"
      >
        {menuMovil && <Sidebar movil onCerrar={() => setMenuMovil(false)} />}
      </dialog>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          titulo={titulo}
          menu={{ abierto: menuMovil, controla: panelId, onAbrir: () => setMenuMovil(true) }}
        />
        {/* Caja bloqueada por el administrador (T10): se lee, pero la base rechaza todo
            registro. El aviso explica por qué antes de que un formulario falle. */}
        {cajaActiva?.estado === "bloqueada" && (
          <div
            role="status"
            className="flex items-start gap-3 border-b border-base border-l-[3px] border-l-destructivo bg-surface-2 px-4 py-3 text-sm md:px-6"
          >
            <Lock size={18} className="mt-0.5 shrink-0 text-destructivo" aria-hidden="true" />
            <p className="text-primary">
              <span className="font-medium">El administrador de DOMUS bloqueó esta caja.</span>{" "}
              Puedes consultar sus datos, pero no registrar nada nuevo.
              {cajaActiva.estado_motivo && (
                <span className="text-secondary">
                  {" "}
                  Motivo: {conPunto(cajaActiva.estado_motivo)}
                </span>
              )}
            </p>
          </div>
        )}
        {/* Caja eliminada por su coordinador (Etapa 7, T11): igual, solo consulta */}
        {cajaActiva?.estado === "eliminada" && (
          <div
            role="status"
            className="flex items-start gap-3 border-b border-base border-l-[3px] border-l-destructivo bg-surface-2 px-4 py-3 text-sm md:px-6"
          >
            <Trash2 size={18} className="mt-0.5 shrink-0 text-destructivo" aria-hidden="true" />
            <p className="text-primary">
              <span className="font-medium">
                Esta caja fue eliminada
                {cajaActiva.estado_cambiado_en ? ` el ${fecha(cajaActiva.estado_cambiado_en)}` : ""}
                .
              </span>{" "}
              Puedes consultar su historia, pero no registrar nada nuevo. Desde Mis cajas puedes
              quitarla de tu lista.
            </p>
          </div>
        )}
        {/* relative: el <main> es el bloque contenedor de lo que va con position:absolute
            (por ejemplo `sr-only`). Sin esto, esos elementos se ubican respecto al documento,
            salen del overflow-hidden y la ventana gana una segunda barra de desplazamiento. */}
        <main className="relative flex-1 overflow-y-auto p-4 md:p-6">{children}</main>
      </div>
    </div>
  )
}
