import { useState } from "react"
import { Form } from "../../components/Form"
import { Button } from "../../components/Button"
import { TextField } from "../../components/TextField"
import { SelectField } from "../../components/SelectField"
import { ApiError } from "../../api/api.client"
import { cajasService } from "../../api/cajas.service"
import type { CreateCajaResponse } from "../../api/cajas.types"
import { AYUDA_CICLO, DURACIONES, OPCIONES_MES, ejemploCiclo } from "../../lib/ciclo"
import { hoyISO } from "../../lib/format"
import {
  limpiarDescripcionCaja,
  limpiarNombreCaja,
  validarDescripcionCaja,
  validarNombreCaja,
} from "../../lib/validacion"
import { POLITICAS_VERSION } from "../../lib/politicas"
import { PasoAsistente } from "./PasoAsistente"
import { CamposDatosCaja } from "./CamposDatosCaja"
import { AYUDA } from "../../lib/ayuda"

/**
 * Paso 3: datos de la caja y su periodo (HU004). Reemplaza la configuración inicial que
 * antes quedaba pendiente en Configuración. Al enviar se crea la caja.
 */

export interface DatosCaja {
  nombre: string
  descripcion: string
  fundacion: string
  mesInicio: string
  duracion: string
}

type Campo = "nombre" | "descripcion" | "fundacion"

interface Props {
  datos: DatosCaja
  onCambiar: (datos: DatosCaja) => void
  onCreada: (respuesta: CreateCajaResponse) => void
  onAtras: () => void
}

export function PasoDatos({ datos, onCambiar, onCreada, onAtras }: Props) {
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({})
  const [errorGeneral, setErrorGeneral] = useState("")
  const [creando, setCreando] = useState(false)

  function cambiar(campo: keyof DatosCaja, valor: string) {
    onCambiar({ ...datos, [campo]: valor })
    if (campo in errores) setErrores((e) => ({ ...e, [campo]: undefined }))
  }

  function validar() {
    const e: Partial<Record<Campo, string>> = {}
    // La misma regla que el backend y la base (E9-T3, 034)
    const errorNombre = validarNombreCaja(datos.nombre)
    if (errorNombre) e.nombre = errorNombre
    const errorDescripcion = validarDescripcionCaja(datos.descripcion)
    if (errorDescripcion) e.descripcion = errorDescripcion
    if (!datos.fundacion) e.fundacion = "Indica la fecha en que se fundó la caja"
    else if (datos.fundacion > hoyISO()) {
      e.fundacion = "La fecha de fundación no puede ser posterior a hoy"
    }
    return e
  }

  async function crear() {
    setErrorGeneral("")
    const e = validar()
    setErrores(e)
    if (Object.keys(e).length > 0) return
    setCreando(true)
    try {
      const r = await cajasService.crear({
        nombre: limpiarNombreCaja(datos.nombre),
        descripcion: limpiarDescripcionCaja(datos.descripcion),
        fecha_fundacion: datos.fundacion,
        mes_inicio_ciclo: Number(datos.mesInicio),
        duracion_ciclo: Number(datos.duracion),
        politicas_version: POLITICAS_VERSION,
      })
      onCreada(r)
    } catch (err) {
      // El backend dice de qué campo es el error cuando es de uno solo
      const campo = err instanceof ApiError ? err.datos.campo : undefined
      const mensaje = err instanceof Error ? err.message : "No se pudo crear la caja"
      if (campo === "nombre" || campo === "descripcion") setErrores({ [campo]: mensaje })
      else setErrorGeneral(mensaje)
      setCreando(false)
    }
  }

  return (
    <PasoAsistente
      titulo="Datos de la caja"
      descripcion="Con estos datos se crea la caja. El periodo se puede cambiar después en Configuración."
    >
      <Form
        onSubmit={crear}
        error={errorGeneral}
        actions={
          <>
            <Button type="submit" label="Crear la caja" loading={creando} />
            <Button label="Atrás" variant="ghost" onClick={onAtras} disabled={creando} />
          </>
        }
      >
        {/* Los mismos campos que se editan después en Configuración (E9-T9) */}
        <CamposDatosCaja
          valores={datos}
          onCambiar={cambiar}
          errores={{ nombre: errores.nombre, descripcion: errores.descripcion }}
        />
        <TextField
          label="Fecha de fundación de la caja"
          type="date"
          name="fundacion"
          value={datos.fundacion}
          onChange={(e) => cambiar("fundacion", e.target.value)}
          max={hoyISO()}
          hint={AYUDA_CICLO.fundacion}
          error={errores.fundacion}
          required
        />
        {/* Primero cuánto dura y después cuándo empieza: el ejemplo junta las dos */}
        <SelectField
          label="Duración del ciclo"
          name="duracion"
          value={datos.duracion}
          onChange={(e) => cambiar("duracion", e.target.value)}
          options={DURACIONES}
          hint={AYUDA_CICLO.duracion}
          ayuda={AYUDA.cicloCaja}
        />
        <SelectField
          label="Mes en que inicia cada ciclo"
          name="mesInicio"
          value={datos.mesInicio}
          onChange={(e) => cambiar("mesInicio", e.target.value)}
          options={OPCIONES_MES}
          hint={ejemploCiclo(Number(datos.mesInicio), Number(datos.duracion))}
        />
      </Form>
    </PasoAsistente>
  )
}
