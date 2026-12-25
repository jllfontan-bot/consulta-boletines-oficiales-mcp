'use strict';
/**
 * Panel VISIBLE del CENDOJ (proceso principal). Solo lo abre el control de cendoj.js tras una
 * autorización explícita (una autorización = un panel = una búsqueda).
 *
 * - Ventana hija de la principal, con sesión aislada propia (partition SIN "persist:" = en memoria,
 *   sin caché en disco), sin nodeIntegration, sandbox, sin preload, sin permisos de navegador.
 * - Navegación de la ventana restringida a https://www.poderjudicial.es; cualquier otro enlace o
 *   ventana nueva se abre en el navegador del sistema. Sin descargas dentro del panel.
 * - User-Agent normal de la app (no se cambia).
 * - Tras la PRIMERA carga se ejecuta UNA vez scriptRelleno() (solo rellenar; el usuario pulsa
 *   "Buscar") y nunca más: la app no pasa de página, no abre resultados y no lee la página de resultados.
 */
const { opcionesVentana } = require('./tamano-ventana.js');
const { CENDOJ_URL, urlCendoj, scriptRelleno, sanearResultadoScript } = require('./cendoj.js');

// Título del panel: dice siempre qué se autorizó. `textos(clave, datos)` lo pone en el idioma de la interfaz (main.js).
const tituloPanelEs = (v) => `CENDOJ (www.poderjudicial.es) · búsqueda autorizada: Nº ${v.numero} · ${v.organo_texto}`;

function crearPanelCendoj({ BrowserWindow, screen, session, shell, ventanaPadre, avisar, textos = null }) {
  let panel = null;
  let n = 0;

  const abrirFuera = (url) => {
    try {
      if (new URL(url).protocol === 'https:') shell.openExternal(url);
    } catch { /* URL no válida: no se abre */ }
  };

  return async function abrirPanel(valores) {
    // Un panel cada vez: si queda uno abierto de la búsqueda anterior, se cierra (y con él su sesión).
    if (panel && !panel.isDestroyed()) panel.close();

    const partition = `cendoj-${Date.now()}-${++n}`; // sin "persist:": en memoria
    const ses = session.fromPartition(partition, { cache: false });
    ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    ses.setPermissionCheckHandler(() => false);
    ses.on('will-download', (ev, item) => {
      ev.preventDefault(); // la app no descarga nada del CENDOJ
      const u = item.getURL();
      if (urlCendoj(u)) abrirFuera(u); // lo que el usuario quiera abrir, en SU navegador
    });

    const titulo = textos ? textos('cendoj.panel_titulo', { numero: valores.numero, organo: valores.organo_texto }) : tituloPanelEs(valores);
    const win = new BrowserWindow({
      parent: ventanaPadre(),
      // Ajustado al área útil de la pantalla (nunca más grande que ella).
      ...(screen ? opcionesVentana(screen, { width: 1150, height: 820, minWidth: 600, minHeight: 400 }) : { width: 1150, height: 820 }),
      title: titulo,
      autoHideMenuBar: true,
      webPreferences: {
        partition,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        plugins: false,
        spellcheck: false,
        // Sin preload: la página del CENDOJ no tiene ningún puente hacia la app.
      },
    });
    panel = win;
    win.setMenuBarVisibility(false);
    win.on('page-title-updated', (ev) => ev.preventDefault()); // el título dice siempre qué se autorizó

    const wc = win.webContents;
    const filtrar = (ev, url) => {
      const u = (ev && ev.url) || url;
      if (ev && ev.isMainFrame === false) return; // solo se restringe la navegación de la ventana
      if (!urlCendoj(u)) { ev.preventDefault(); abrirFuera(u); }
    };
    wc.on('will-navigate', filtrar);
    wc.on('will-redirect', filtrar);
    wc.setWindowOpenHandler(({ url }) => { abrirFuera(url); return { action: 'deny' }; });

    let relleno = false; // el script se ejecuta UNA sola vez
    wc.on('did-finish-load', async () => {
      if (relleno || win.isDestroyed()) return;
      relleno = true;
      if (!wc.getURL().startsWith(CENDOJ_URL)) {
        avisar({ estado: 'SELECTORES_NO_ENCONTRADOS', faltan: ['pagina'], valores });
        return;
      }
      let r;
      try {
        r = await wc.executeJavaScript(scriptRelleno(valores), true);
      } catch {
        r = null;
      }
      avisar({ ...sanearResultadoScript(r), valores });
    });
    wc.on('did-fail-load', (_ev, codigo, _desc, _url, esPrincipal) => {
      if (esPrincipal && !relleno) { relleno = true; avisar({ estado: 'ERROR_CARGA', codigo, valores }); }
    });

    win.on('closed', () => {
      if (panel === win) panel = null;
      ses.clearStorageData().catch(() => {});
      ses.clearCache().catch(() => {});
      avisar({ estado: 'PANEL_CERRADO', valores });
    });

    win.loadURL(CENDOJ_URL).catch(() => { /* lo notifica did-fail-load */ });
  };
}

module.exports = { crearPanelCendoj };
