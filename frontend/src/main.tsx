import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "@fontsource-variable/bricolage-grotesque/opsz.css"
import "./index.css"
import App from "./App.tsx"

// Los menús emergentes (cuenta, campana y ayuda) usan la Popover API, que llegó en
// Chrome 114. Chrome 109, el último para Windows 7, no la tiene: sin el polyfill los
// paneles se ven siempre abiertos y al pulsarlos falla hidePopover (revisión del 11 dic).
// Se carga solo donde falta, antes de dibujar la aplicación.
if (!("popover" in HTMLElement.prototype)) {
  const { apply } = await import("@oddbird/popover-polyfill/fn")
  apply()
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
