import { useCallback, useState } from "react"
import { Panel } from "../../components/Panel"
import { Button } from "../../components/Button"
import { Form } from "../../components/Form"
import { TextField } from "../../components/TextField"
import { LoadingState } from "../../components/LoadingState"
import { useNotif } from "../../context/NotifContext"
import { creditosService } from "../../api/creditos.service"
import { moneda, porcentaje } from "../../lib/format"
import { useDatos } from "../../lib/useDatos"

/**
 * Reglas de crédito de la caja: la tasa de interés anual (037, revisión del 11 dic; 12 %
 * por defecto) y el monto máximo de un crédito (T12; vacío es sin límite). Solo la ve el
 * coordinador. La base aplica las dos en cada solicitud nueva, así que valen aunque
 * alguien la haga sin pasar por esta pantalla; los créditos ya solicitados no cambian.
 */

type Errores = Partial<Record<"tasa" | "monto", string>>
export function CreditoCaja({ cajaId }: { cajaId: string }) {
  const { toast } = useNotif()
  const cargar = useCallback(() => creditosService.getConfig(cajaId), [cajaId])
  const { datos, cargando, error: errorCarga, recargar } = useDatos(cargar)

  const [editando, setEditando] = useState(false)
  const [tasa, setTasa] = useState("")
  const [monto, setMonto] = useState("")
  const [errores, setErrores] = useState<Errores>({})
  const [guardando, setGuardando] = useState(false)

  const maximo = datos?.monto_maximo_credito ?? null
  const tasaActual = datos?.tasa_interes ?? null

  function editar() {
    setTasa(tasaActual === null ? "" : String(tasaActual))
    setMonto(maximo === null ? "" : String(maximo))
    setErrores({})
    setEditando(true)
  }

  async function guardar() {
    const t = Number(tasa.trim())
    const texto = monto.trim()
    const m = Number(texto)
    // Los mismos límites que el backend y la base (037 y 008)
    const e: Errores = {}
    if (tasa.trim() === "" || !(t > 0)) e.tasa = "Indica una tasa mayor que 0"
    else if (t > 100) e.tasa = "La tasa anual llega hasta 100 %"
    else if (Math.round(t * 100) / 100 !== t) e.tasa = "Usa hasta dos decimales"
    if (texto !== "" && !(m > 0))
      e.monto = "Indica un monto mayor que 0, o déjalo vacío para no poner límite"
    else if (texto !== "" && Math.round(m * 100) / 100 !== m) e.monto = "Usa hasta dos decimales"
    setErrores(e)
    if (Object.keys(e).length > 0) return

    setGuardando(true)
    try {
      const r = await creditosService.guardarConfig(cajaId, {
        tasa_interes: t,
        monto_maximo_credito: texto === "" ? null : m,
      })
      await recargar()
      setEditando(false)
      toast("exito", r.message)
    } catch (err) {
      toast(
        "error",
        err instanceof Error ? err.message : "No se pudieron guardar las reglas de crédito",
      )
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Panel
      titulo="Créditos"
      descripcion="La tasa de interés y cuánto presta la caja como máximo en un solo crédito. Valen para cada solicitud nueva; los créditos ya solicitados conservan su tasa."
    >
      {cargando && <LoadingState texto="Cargando las reglas de crédito…" />}

      {!cargando && errorCarga && (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-secondary">No se pudieron cargar las reglas de crédito.</p>
          <Button label="Reintentar" variant="secondary" onClick={recargar} />
        </div>
      )}

      {!cargando && !errorCarga && !editando && (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-lg bg-surface-2 p-4 text-sm">
            <dt className="text-secondary">Tasa de interés anual</dt>
            <dd className="text-right text-primary tabular-nums">
              {tasaActual === null ? "—" : porcentaje(tasaActual)}
            </dd>
            <dt className="text-secondary">Monto máximo por crédito</dt>
            <dd className="text-right text-primary tabular-nums">
              {maximo === null ? "Sin límite" : moneda(maximo)}
            </dd>
          </dl>
          <div>
            <Button label="Cambiar reglas de crédito" variant="secondary" onClick={editar} />
          </div>
        </>
      )}

      {!cargando && !errorCarga && editando && (
        <Form
          onSubmit={guardar}
          actions={
            <>
              <Button type="submit" label="Guardar reglas de crédito" loading={guardando} />
              <Button label="Cancelar" variant="ghost" onClick={() => setEditando(false)} />
            </>
          }
        >
          <TextField
            label="Tasa de interés anual (%)"
            type="number"
            inputMode="decimal"
            min={0}
            max={100}
            step="0.01"
            value={tasa}
            onChange={(e) => {
              setTasa(e.target.value)
              setErrores((x) => ({ ...x, tasa: undefined }))
            }}
            placeholder="12"
            hint="Por ejemplo, 12 % al año es 1 % al mes. Cambiarla no toca los créditos ya solicitados."
            error={errores.tasa}
            autoFocus
            required
          />
          <TextField
            label="Monto máximo por crédito ($)"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={monto}
            onChange={(e) => {
              setMonto(e.target.value)
              setErrores((x) => ({ ...x, monto: undefined }))
            }}
            placeholder="Sin límite"
            hint="Déjalo vacío para no poner límite."
            error={errores.monto}
          />
        </Form>
      )}
    </Panel>
  )
}
