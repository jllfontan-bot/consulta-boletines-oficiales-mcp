'use strict';
/**
 * Limpieza de la caché en disco (A1, 11/12/2026). Sin Electron, para poder probarla.
 * Borra, dentro de UNA carpeta (userData/cache), solo los archivos `.json` de más de 30 días: ese es el plazo
 * máximo de lectura del núcleo (SUMARIO_TTL_MS), así que no se pierde nada que se fuera a usar.
 * Nunca entra en subcarpetas, ni sigue enlaces simbólicos, ni toca nada que no sea un `.json` plano.
 * Un fallo (carpeta inexistente, permisos, archivo en uso) no se propaga: la app arranca igual.
 */
const MAX_EDAD_MS = 30 * 24 * 60 * 60 * 1000;

function limpiarCache({ fs, path, carpeta, ahora = Date.now(), maxEdadMs = MAX_EDAD_MS }) {
  const resultado = { revisados: 0, borrados: 0, errores: 0 };
  try {
    if (typeof carpeta !== 'string' || !carpeta) return resultado;
    for (const nombre of fs.readdirSync(carpeta)) {
      if (!/^[A-Za-z0-9._-]+\.json$/.test(nombre)) continue;
      const ruta = path.join(carpeta, nombre);
      try {
        const st = fs.lstatSync(ruta);
        if (!st.isFile()) continue; // ni carpetas ni enlaces simbólicos
        resultado.revisados++;
        if (ahora - st.mtimeMs > maxEdadMs) {
          fs.unlinkSync(ruta);
          resultado.borrados++;
        }
      } catch {
        resultado.errores++;
      }
    }
  } catch {
    resultado.errores++;
  }
  return resultado;
}

module.exports = { limpiarCache, MAX_EDAD_MS };
