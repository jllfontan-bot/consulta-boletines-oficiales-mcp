'use strict';
/**
 * Tamaño inicial de una ventana ajustado al área útil de la pantalla (sin Electron: se prueba con Node).
 * Nunca más grande que el área útil, centrada dentro de ella, y el mínimo nunca por encima del área útil.
 * `area` es el `workArea` de la pantalla: { x, y, width, height }.
 */
function tamanoVentana(area, { width, height, minWidth = 0, minHeight = 0 }) {
  const num = (v, def) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : def);
  const aw = num(area && area.width, width);
  const ah = num(area && area.height, height);
  const ax = Number.isFinite(area && area.x) ? area.x : 0;
  const ay = Number.isFinite(area && area.y) ? area.y : 0;
  const w = Math.min(width, aw);
  const h = Math.min(height, ah);
  return {
    width: w,
    height: h,
    minWidth: Math.min(minWidth, aw, w),
    minHeight: Math.min(minHeight, ah, h),
    x: ax + Math.floor((aw - w) / 2),
    y: ay + Math.floor((ah - h) / 2),
  };
}

/** Opciones de BrowserWindow para `base`, ajustadas a la pantalla donde está el ratón (o la principal). */
function opcionesVentana(screen, base) {
  let pantalla;
  try { pantalla = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()); } catch { pantalla = null; }
  if (!pantalla) pantalla = screen.getPrimaryDisplay();
  return tamanoVentana(pantalla.workArea, base);
}

module.exports = { tamanoVentana, opcionesVentana };
