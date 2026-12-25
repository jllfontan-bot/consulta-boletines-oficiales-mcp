'use strict';
/**
 * Proceso principal de la app. TODA la red pasa por aquí (núcleo de ../server);
 * el renderer solo habla con este proceso por IPC y no tiene permisos de red.
 */
const path = require('node:path');
const fs = require('node:fs');

// El núcleo vive fuera de app-windows/ (../server). Empaquetado, el asar es
// resources/app.asar y electron-builder copia server/ a resources/server (extraResources),
// así que la MISMA ruta relativa '../server/nucleo.js' resuelve en desarrollo y empaquetada.
const { app, BrowserWindow, ipcMain, shell, session, clipboard, net, dialog, Menu, screen } = require('electron');
const { opcionesVentana } = require('./tamano-ventana.js');
const nucleo = require('../server/nucleo.js');
const { crearTransporteNet, contarFallos, PARTICION_RED } = require('./transporte-net.js');
const { crearManejadores, urlPermitida, textoCopiable } = require('./manejadores.js');
const { HUDOC_URL } = require('./tedh.js');
const { crearControlCendoj, crearRegistroCendoj, CENDOJ_URL } = require('./cendoj.js');
const { crearPanelCendoj } = require('./cendoj-panel.js');
const { limpiarCache } = require('./limpieza-cache.js');
const { plantillaMenuMac, plantillaMenuResto } = require('./menu-mac.js');
const { crearPreferencias } = require('./preferencias.js');
const I18N = require('./renderer/i18n.js');
const TABLAS = { es: require('./renderer/textos-es.js'), gl: require('./renderer/textos-gl.js'), en: require('./renderer/textos-en.js') };

let ventana = null;
// Textos del proceso principal (diálogos del sistema, títulos de ventana): en el idioma guardado EN EL MOMENTO de usarlos,
// porque el usuario puede cambiarlo con la app abierta (fase 1, nota 3). Hasta tener preferencias, castellano.
let leerIdioma = () => 'es';
const textos = (clave, datos) => I18N.crear(leerIdioma(), TABLAS).t(clave, datos);

// Transporte HTTP del núcleo: `net` de Electron (Chromium), que usa el proxy y el
// almacén de certificados de Windows. Respaldo node:https solo para api.euskadi.eus
// (ver transporte-net.js). `net` solo existe cuando la app está lista.

let red = null; // transporte del núcleo con su contador de fallos

function iniciarNucleo() {
  const cacheDir = path.join(app.getPath('userData'), 'cache');
  red = contarFallos(crearTransporteNet(net, nucleo.transporteHttps, { sesion: session.fromPartition(PARTICION_RED) }));
  nucleo.configurar({
    cacheDir,
    // Las peticiones van por una sesión EN MEMORIA (partición sin «persist:») y con `cache: 'no-store'`: nada de lo
    // descargado (resoluciones del TJUE, actos del BORME…) queda en la caché HTTP de Chromium en disco.
    transporte: red.transporte,
    // TJUE: el texto de las resoluciones (con nombres de partes) solo vive en memoria; a disco solo va lo que el usuario guarde.
    tjueCacheDisco: false,
  });
  // A1: fuera de la caché lo que lleva más de 30 días (el plazo máximo de lectura del núcleo). Nunca impide arrancar.
  try { limpiarCache({ fs, path, carpeta: cacheDir }); } catch { /* sin efecto */ }
  // Lo que las versiones anteriores (hasta la 0.5.1) dejaron en la caché HTTP de Chromium en disco, fuera al arrancar.
  session.defaultSession.clearCache().catch(() => { /* nunca impide arrancar */ });
}

function registrarIpc(preferencias) {
  const m = crearManejadores(nucleo, { preferencias, idiomasSistema: () => app.getPreferredSystemLanguages(), fallosRed: red.fallos });
  ipcMain.handle('app:idioma-leer', () => m.idiomaLeer());
  ipcMain.handle('app:idioma-guardar', async (_ev, arg) => {
    const r = await m.idiomaGuardar(arg);
    ponerMenuMac(); // el menú de Mac es del proceso principal: se rehace en el idioma nuevo
    return r;
  });
  // Una lista blanca de canales: cada uno corresponde a una función concreta.
  for (const canal of ['comunidades', 'atajos', 'buscar', 'ficha', 'indice', 'articulo',
    'verificarEscrito', 'verificarCitaSuelta', 'tcBuscar', 'tcTexto', 'euskadiBuscar', 'euskadiTexto', 'bormeProvincias', 'bormeBuscar', 'bormeTexto']) {
    ipcMain.handle(`boe:${canal}`, (_ev, arg) => m[canal](arg));
  }
  // BOPV por meses enteros (búsqueda única): Open Data Euskadi, no el BOE.
  ipcMain.handle('euskadi:buscar-mes', (_ev, arg) => m.euskadiBuscarMes(arg));
  // Unión Europea (CELLAR): prefijo propio, porque no es el BOE.
  for (const [canal, manejador] of [['buscar', 'ueBuscar'], ['ficha', 'ueFicha'], ['indice', 'ueIndice'], ['articulo', 'ueArticulo']]) {
    ipcMain.handle(`ue:${canal}`, (_ev, arg) => m[manejador](arg));
  }
  // Jurisprudencia del TJUE (CELLAR): canales propios, porque no es legislación ni el BOE.
  for (const [canal, manejador] of [['buscar', 'tjueBuscar'], ['ficha', 'tjueFicha'], ['texto', 'tjueTexto']]) {
    ipcMain.handle(`tjue:${canal}`, (_ev, arg) => m[manejador](arg));
  }
  ipcMain.handle('tjue:guardar', (_ev, arg) => guardarResolucionTjue(m, arg));
  registrarIpcCendoj();
  // TEDH: abre HUDOC VACÍO en el navegador del sistema (dirección fija; la app no consulta HUDOC ni le envía nada).
  ipcMain.handle('tedh:abrir-navegador', () => { shell.openExternal(HUDOC_URL); return true; });
  ipcMain.handle('app:abrir-enlace', (_ev, url) => {
    if (!urlPermitida(url)) return false;
    shell.openExternal(url);
    return true;
  });
  // El portapapeles se escribe desde aquí (el renderer no tiene permiso de portapapeles).
  ipcMain.handle('app:copiar', (_ev, texto) => {
    if (!textoCopiable(texto)) return false;
    clipboard.writeText(texto);
    return true;
  });
}

// A2: guardar UNA resolución del TJUE en el ordenador, a petición del usuario. El contenido y el nombre los calcula el manejador
// (referencia validada, nombre solo con el asunto); el renderer no manda rutas ni contenido. Confirmación y diálogo del sistema aquí.
async function guardarResolucionTjue(m, arg) {
  const r = await m.tjueArchivo(arg);
  if (r.estado !== 'OK') return r;
  const conf = await dialog.showMessageBox(ventana, {
    type: 'question', buttons: [textos('dialogo.cancelar'), textos('dialogo.tjue.elegir')], defaultId: 1, cancelId: 0,
    title: textos('dialogo.tjue.titulo'),
    message: textos('dialogo.tjue.mensaje', { asunto: r.asunto }),
    detail: textos('dialogo.tjue.detalle'),
  });
  if (conf.response !== 1) return { estado: 'CANCELADO' };
  const sel = await dialog.showSaveDialog(ventana, {
    title: textos('dialogo.tjue.guardar_titulo'),
    defaultPath: path.join(app.getPath('documents'), r.nombre_archivo),
    filters: [{ name: textos('dialogo.filtro_texto'), extensions: ['txt'] }],
  });
  if (sel.canceled || !sel.filePath) return { estado: 'CANCELADO' };
  try { fs.writeFileSync(sel.filePath, r.contenido, 'utf8'); } catch { return { estado: 'ERROR', detalle: { clave: 'dialogo.tjue.no_guardado' } }; }
  return { estado: 'GUARDADO', archivo: path.basename(sel.filePath), celex: r.celex };
}

// CENDOJ (nivel 1, §4.2 del estudio): el panel solo se abre desde cendoj.responder() con una
// autorización válida. Las peticiones al CENDOJ las hace ese panel, nunca el núcleo.
function registrarIpcCendoj() {
  const avisar = (estado) => { if (ventana && !ventana.isDestroyed()) ventana.webContents.send('cendoj:estado', estado); };
  // Registro local de autorizaciones (JSON Lines en userData): solo fecha/hora y valores buscados.
  const registro = crearRegistroCendoj({ fs, ruta: path.join(app.getPath('userData'), 'cendoj-autorizaciones.jsonl') });
  const control = crearControlCendoj({
    abrirPanel: crearPanelCendoj({ BrowserWindow, screen, session, shell, ventanaPadre: () => ventana, avisar, textos }),
    registrar: (entrada) => registro.anadir(entrada),
  });
  ipcMain.handle('cendoj:solicitar', (_ev, arg) => control.solicitar(arg));
  ipcMain.handle('cendoj:responder', (_ev, arg) => control.responder(arg));
  ipcMain.handle('cendoj:anotar', (_ev, arg) => control.anotar(arg));
  ipcMain.handle('cendoj:anotaciones', () => control.anotaciones());
  // Registro local de autorizaciones: el usuario puede verlo, exportarlo (diálogo del sistema) y borrarlo
  // (con confirmación del sistema, pedida aquí y no en el renderer).
  ipcMain.handle('cendoj:registro-ver', () => registro.ver());
  ipcMain.handle('cendoj:registro-exportar', async () => {
    const texto = registro.exportar();
    if (texto === null) return { estado: 'VACIO' };
    const r = await dialog.showSaveDialog(ventana, {
      title: textos('dialogo.registro.exportar_titulo'),
      defaultPath: path.join(app.getPath('documents'), 'cendoj-autorizaciones.jsonl'),
      filters: [{ name: textos('dialogo.registro.filtro'), extensions: ['jsonl'] }, { name: textos('dialogo.filtro_texto'), extensions: ['txt'] }],
    });
    if (r.canceled || !r.filePath) return { estado: 'CANCELADO' };
    try { fs.writeFileSync(r.filePath, texto, 'utf8'); } catch { return { estado: 'ERROR' }; }
    return { estado: 'EXPORTADO', archivo: path.basename(r.filePath) };
  });
  ipcMain.handle('cendoj:registro-borrar', async () => {
    if (!fs.existsSync(registro.ruta)) return { estado: 'VACIO' };
    const r = await dialog.showMessageBox(ventana, {
      type: 'warning', buttons: [textos('dialogo.cancelar'), textos('dialogo.registro.borrar_boton')], defaultId: 0, cancelId: 0,
      title: textos('dialogo.registro.borrar_titulo'),
      message: textos('dialogo.registro.borrar_mensaje'),
      detail: textos('dialogo.registro.borrar_detalle'),
    });
    if (r.response !== 1) return { estado: 'CANCELADO' };
    try { return registro.borrar(); } catch { return { estado: 'ERROR' }; }
  });
  // Modo manual: abre el buscador VACÍO en el navegador del sistema (no se envía ningún valor).
  ipcMain.handle('cendoj:abrir-navegador', () => { shell.openExternal(CENDOJ_URL); return true; });
}

function crearVentana() {
  const win = new BrowserWindow({
    // Ajustada al área útil de la pantalla (en una pantalla pequeña, nunca más grande que ella).
    ...opcionesVentana(screen, { width: 1100, height: 780, minWidth: 760, minHeight: 520 }),
    title: textos('app.titulo'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  win.setMenuBarVisibility(false);
  // El renderer no puede navegar a otra parte ni abrir ventanas nuevas.
  win.webContents.on('will-navigate', (ev) => ev.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  ventana = win;
  win.on('closed', () => { if (ventana === win) ventana = null; });
  return win;
}

// Fuera de Mac la barra está oculta, pero los atajos del menú por defecto de Electron seguirían (Ctrl+R recargaría y
// borraría el escrito; Ctrl+Mayús+I abriría las herramientas): se pone uno propio solo con edición y zoom.
function ponerMenuResto() {
  if (process.platform !== 'darwin') Menu.setApplicationMenu(Menu.buildFromTemplate(plantillaMenuResto()));
}

function ponerMenuMac() {
  if (process.platform !== 'darwin') return;
  Menu.setApplicationMenu(Menu.buildFromTemplate(plantillaMenuMac('Consulta Boletines Oficiales', textos)));
}

app.whenReady().then(() => {
  // Lo primero: saber si ya se usaba la app antes de que esta versión escriba o limpie nada.
  const preferencias = crearPreferencias({ fs, path, carpeta: app.getPath('userData') });
  preferencias.primeraDecision();
  leerIdioma = () => preferencias.idioma(app.getPreferredSystemLanguages());
  iniciarNucleo();
  registrarIpc(preferencias);
  // Sin permisos de navegador (cámara, geolocalización…) para ninguna página.
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  if (process.platform === 'darwin') {
    const nombre = 'Consulta Boletines Oficiales';
    app.setAboutPanelOptions({ applicationName: `${nombre} - Legislación consolidada`, applicationVersion: app.getVersion() });
    ponerMenuMac();
  }
  ponerMenuResto();
  crearVentana();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) crearVentana(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
