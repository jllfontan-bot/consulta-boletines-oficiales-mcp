'use strict';
/**
 * Menús de la aplicación. En macOS: El de Electron por defecto sale en inglés, con el nombre interno del paquete
 * («Quit boe-consolidada-app») y con las herramientas de desarrollo. En Windows la barra de menús está oculta.
 * Sin Electron: devuelve la plantilla, así se prueba sin arrancar la app. El menú «Edición» es imprescindible: en Mac,
 * sin él no funcionan ⌘C, ⌘V ni ⌘A.
 * Las etiquetas salen de textos-es.js (menu.*): `textos(clave, datos)` da la del idioma elegido.
 */
const I18N = require('./renderer/i18n.js');

const enCastellano = I18N.crear('es', { es: require('./renderer/textos-es.js') }).t;
const sep = { type: 'separator' };

function plantillaMenuMac(nombre, textos = enCastellano) {
  const rol = (role, clave, datos) => ({ role, label: textos(clave, datos) });
  return [
    { label: nombre, submenu: [
      rol('about', 'menu.acerca', { nombre }), sep, rol('services', 'menu.servicios'), sep,
      rol('hide', 'menu.ocultar'), rol('hideOthers', 'menu.ocultar_otras'), rol('unhide', 'menu.mostrar_todo'), sep,
      rol('quit', 'menu.salir'),
    ] },
    { label: textos('menu.archivo'), submenu: [rol('close', 'menu.cerrar_ventana')] },
    { label: textos('menu.edicion'), submenu: [
      rol('undo', 'menu.deshacer'), rol('redo', 'menu.rehacer'), sep,
      rol('cut', 'menu.cortar'), rol('copy', 'menu.copiar'), rol('paste', 'menu.pegar'), rol('selectAll', 'menu.seleccionar_todo'),
    ] },
    { label: textos('menu.visualizacion'), submenu: [
      rol('resetZoom', 'menu.tamano_real'), rol('zoomIn', 'menu.ampliar'), rol('zoomOut', 'menu.reducir'), sep,
      rol('togglefullscreen', 'menu.pantalla_completa'),
    ] },
    { label: textos('menu.ventana'), role: 'window', submenu: [rol('minimize', 'menu.minimizar'), rol('zoom', 'menu.zoom'), sep, rol('front', 'menu.al_frente')] },
  ];
}

// Windows y Linux: la barra no se ve; el menú solo existe por sus atajos. Sin recargar ni herramientas de desarrollo.
// También vale para el panel del CENDOJ (el menú es de toda la aplicación).
function plantillaMenuResto() {
  const roles = (...r) => r.map((role) => (role ? { role } : sep));
  return [
    { label: 'Edit', submenu: roles('undo', 'redo', null, 'cut', 'copy', 'paste', 'selectAll') },
    // El atajo de ampliar de Electron («Plus») pide Mayús y con la tecla «+» del teclado español no responde: se añaden
    // esa tecla y la del teclado numérico.
    { label: 'View', submenu: [...roles('resetZoom', 'zoomIn', 'zoomOut', null, 'togglefullscreen'),
      ...['CommandOrControl+=', 'CommandOrControl+numadd'].map((accelerator) => ({ role: 'zoomIn', accelerator, visible: false }))] },
  ];
}

module.exports = { plantillaMenuMac, plantillaMenuResto };
