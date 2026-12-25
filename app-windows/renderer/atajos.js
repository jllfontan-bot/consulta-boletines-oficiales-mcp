'use strict';
/**
 * Atajos para cambiar de pestaña: Alt+1…Alt+9 en Windows y ⌘1…⌘9 en macOS (en Mac, Opción+número escribe caracteres, y
 * ⌘+número es lo que usan Safari, Chrome y Finder). Módulo sin DOM, para probarlo con Node.
 */
(function (raiz) {
  // Devuelve el índice de la pestaña (0-8) o -1 si la pulsación no es un atajo.
  function indiceAtajo(ev, esMac) {
    if (esMac) {
      // Por `code` (la tecla física), sin depender de la distribución del teclado. Con ⇧ son las capturas de pantalla.
      if (!ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return -1;
      const m = /^Digit([1-9])$/.exec(ev.code);
      return m ? Number(m[1]) - 1 : -1;
    }
    if (!ev.altKey || ev.ctrlKey || ev.metaKey) return -1;
    const i = Number(ev.key) - 1;
    return Number.isInteger(i) && i >= 0 && i < 9 ? i : -1;
  }

  const textoAtajo = (n, esMac) => (esMac ? `⌘${n}` : `Alt+${n}`);

  const api = { indiceAtajo, textoAtajo };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.ATAJOS_PESTANAS = api;
}(typeof window !== 'undefined' ? window : globalThis));
