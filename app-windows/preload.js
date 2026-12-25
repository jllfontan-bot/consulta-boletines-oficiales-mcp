'use strict';
// Puente mínimo: solo estas funciones llegan al renderer (nada de ipcRenderer suelto).
const { contextBridge, ipcRenderer } = require('electron');

const invocar = (canal) => (arg) => ipcRenderer.invoke(canal, arg);

contextBridge.exposeInMainWorld('boe', {
  comunidades: invocar('boe:comunidades'),
  atajos: invocar('boe:atajos'),
  buscar: invocar('boe:buscar'),
  ficha: invocar('boe:ficha'),
  indice: invocar('boe:indice'),
  articulo: invocar('boe:articulo'),
  verificarEscrito: invocar('boe:verificarEscrito'),
  verificarCitaSuelta: invocar('boe:verificarCitaSuelta'),
  tcBuscar: invocar('boe:tcBuscar'),
  tcTexto: invocar('boe:tcTexto'),
  euskadiBuscar: invocar('boe:euskadiBuscar'),
  euskadiTexto: invocar('boe:euskadiTexto'),
  euskadiBuscarMes: invocar('euskadi:buscar-mes'),
  bormeProvincias: invocar('boe:bormeProvincias'),
  bormeBuscar: invocar('boe:bormeBuscar'),
  bormeTexto: invocar('boe:bormeTexto'),
  // Unión Europea (CELLAR): fuente distinta del BOE, canales propios.
  ueBuscar: invocar('ue:buscar'),
  ueFicha: invocar('ue:ficha'),
  ueIndice: invocar('ue:indice'),
  ueArticulo: invocar('ue:articulo'),
  // Jurisprudencia del TJUE (CELLAR): no es legislación; canales propios. «Guardar» abre el diálogo del sistema en el proceso principal.
  tjueBuscar: invocar('tjue:buscar'),
  tjueFicha: invocar('tjue:ficha'),
  tjueTexto: invocar('tjue:texto'),
  tjueGuardar: invocar('tjue:guardar'),
  // Idioma de la interfaz (preferencias.json).
  idiomaLeer: invocar('app:idioma-leer'),
  idiomaGuardar: invocar('app:idioma-guardar'),
  abrirEnlace: invocar('app:abrir-enlace'),
  copiar: invocar('app:copiar'),
  // CENDOJ: pedir una búsqueda (abre la ventana de autorización), responderla y anotaciones del usuario.
  cendojSolicitar: invocar('cendoj:solicitar'),
  cendojResponder: invocar('cendoj:responder'),
  cendojAnotar: invocar('cendoj:anotar'),
  cendojAnotaciones: invocar('cendoj:anotaciones'),
  cendojAbrirNavegador: invocar('cendoj:abrir-navegador'),
  // TEDH: solo abrir HUDOC (vacío) en el navegador del usuario.
  hudocAbrirNavegador: invocar('tedh:abrir-navegador'),
  // Registro local de autorizaciones: ver, exportar (diálogo del sistema) y borrar (confirmación del sistema).
  cendojRegistroVer: invocar('cendoj:registro-ver'),
  cendojRegistroExportar: invocar('cendoj:registro-exportar'),
  cendojRegistroBorrar: invocar('cendoj:registro-borrar'),
  // Estado del panel (búsqueda lanzada, CAPTCHA, selectores no encontrados, cerrado): solo datos, sin ipcRenderer.
  alEstadoCendoj: (cb) => { ipcRenderer.on('cendoj:estado', (_ev, estado) => cb(estado)); },
});
