/**
 * Validaciones del backend que la base no puede hacer (Etapa 6, T8).
 *
 * Las reglas de los datos (cédula, teléfono, correo, perfil, límites del crédito) están en
 * la base, migración 005, y responden DM400 con su mensaje. Aquí queda lo que se pierde
 * antes de llegar a la base: una columna numeric(12,2) redondea 100,555 a 100,56 sin
 * avisar, y una columna integer rechaza "4.7" con un error del servidor.
 */

/** Monto con hasta dos decimales y mayor que 0; devuelve el mensaje de error o "" */
function errorMonto(valor, nombre = "El monto") {
  const n = Number(valor)
  if (valor === "" || valor === null || valor === undefined || !Number.isFinite(n) || n <= 0) {
    return `${nombre} debe ser mayor a 0`
  }
  if (Math.round(n * 100) / 100 !== n) return `${nombre} admite hasta dos decimales`
  return ""
}

/** Número entero dentro de un rango; devuelve el mensaje de error o "" */
function errorEntero(valor, min, max, mensaje) {
  const n = Number(valor)
  return Number.isInteger(n) && n >= min && n <= max ? "" : mensaje
}

/** "170 111-2223" → "1701112223", la misma limpieza que hace la base */
function soloDigitos(valor) {
  return String(valor ?? "").replace(/[\s-]/g, "")
}

/**
 * Teléfono opcional, el mismo en la ficha y en el perfil (E9-T4, C-07): celular de 10
 * dígitos (09…) o fijo de 9 con el código de provincia (02…07). La misma regla y el mismo
 * mensaje validan el formulario (lib/validacion.ts, validarTelefono) y la base
 * (private.telefono_valido, 028 y 035). Devuelve el mensaje de error o "".
 */
function errorTelefono(valor) {
  if (valor !== undefined && valor !== null && typeof valor !== "string") {
    return "Usa un celular de 10 dígitos (09…) o un fijo de 9 con el código de provincia"
  }
  const t = soloDigitos(valor)
  if (!t || /^09\d{8}$/.test(t) || /^0[2-7]\d{7}$/.test(t)) return ""
  return "Usa un celular de 10 dígitos (09…) o un fijo de 9 con el código de provincia"
}

/**
 * El nombre de la caja como lo guarda la base: tildes en su forma compuesta (NFC), sin
 * espacios en los extremos y uno solo entre palabras. Lo que no es texto queda vacío
 */
function limpiarNombreCaja(valor) {
  return typeof valor === "string" ? valor.normalize("NFC").trim().replace(/\s+/g, " ") : ""
}

/**
 * Nombre de la caja (HU004, E9-T3): de 3 a 80 caracteres con letras (con tildes y ñ),
 * números del 0 al 9, espacios, punto, guion, apóstrofo, º, ° y &, y al menos 3 letras o
 * números. La misma regla, en el mismo orden y con los mismos mensajes, validan el
 * formulario (lib/validacion.ts, validarNombreCaja) y la base (private.validar_caja, 034).
 * Recibe el nombre ya limpio; devuelve el mensaje de error o "".
 */
function errorNombreCaja(nombre) {
  if (!nombre) return "Escribe el nombre de la caja"
  // Se cuentan caracteres, como length en la base
  const largo = [...nombre].length
  if (largo < 3 || largo > 80) return "El nombre tiene de 3 a 80 caracteres"
  if (!/^[\p{L}0-9 .'º°&-]+$/u.test(nombre)) {
    return "El nombre lleva letras, números, espacios, punto, guion, apóstrofo, º, ° o &"
  }
  // º cuenta como letra en JavaScript y en la base: se descuenta a mano
  if ((nombre.match(/[\p{L}0-9]/gu) ?? []).filter((c) => c !== "º").length < 3) {
    return "El nombre lleva al menos 3 letras o números"
  }
  return ""
}

module.exports = {
  errorMonto,
  errorEntero,
  soloDigitos,
  errorTelefono,
  limpiarNombreCaja,
  errorNombreCaja,
}
