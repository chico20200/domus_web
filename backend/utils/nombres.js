// backend/utils/nombres.js

/**
 * Nombres y apellidos de una cuenta (Etapa 8, T1; migración 027). La misma regla que
 * private.validar_nombres en la base y que el frontend (src/lib/validacion.ts):
 * obligatorios, solo letras (con tildes y ñ), espacios, apóstrofo y guion, de 3 a 60
 * caracteres. El registro la revisa aquí porque los dos campos viajan en los metadatos
 * de signUp, y un error dentro de handle_new_user llegaría como un mensaje genérico.
 */

/** Quita espacios al inicio y al final, y deja uno solo entre palabras */
function limpiarNombres(valor) {
  return String(valor ?? "")
    .trim()
    .replace(/\s+/g, " ")
}

/** Devuelve el mensaje de error o "". `que` es "nombres" o "apellidos" */
function errorNombres(valor, que) {
  const v = limpiarNombres(valor)
  if (!v) return `Escribe tus ${que}`
  if (!/^\p{L}[\p{L}' -]*$/u.test(v)) return `Tus ${que} llevan solo letras y espacios`
  if (v.length < 3) return `Tus ${que} tienen al menos 3 caracteres`
  if (v.length > 60) return `Tus ${que} tienen hasta 60 caracteres`
  return ""
}

module.exports = { limpiarNombres, errorNombres }
