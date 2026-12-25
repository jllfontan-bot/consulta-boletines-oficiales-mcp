'use strict';
/**
 * CENDOJ, nivel 1 (§4.2 de docs/estudio-aplicacion-escritorio-windows.md): la app rellena el
 * buscador público del CENDOJ SOLO con la autorización explícita del usuario para esa
 * búsqueda concreta; el botón "Buscar" lo pulsa siempre el usuario. Este módulo NO usa Electron
 * (se prueba con `node`): validación, mapeo de siglas, control de autorizaciones, registro y el
 * script de relleno (texto auditable).
 *
 * Límites (por código, no por instrucciones):
 * - Una autorización = una búsqueda. Token de un solo uso, uno pendiente como mucho, caduca.
 * - Pausa mínima entre búsquedas autorizadas (sin lotes).
 * - Solo dos campos: Nº Resolución (tal cual) y Tipo de órgano. Nunca fecha ni texto libre.
 * - El script solo rellena los dos campos; NO pulsa "Buscar" (lo pulsa el usuario). Devuelve un estado,
 *   nunca contenido de la página.
 * - El registro guarda solo metadatos de la autorización (fecha/hora y valores buscados).
 * - Las peticiones al CENDOJ las hace el panel de navegador (cendoj-panel.js), nunca
 *   server/nucleo.js: la lista de hosts del núcleo no cambia (regla 2 de CLAUDE.md).
 *
 * Idiomas (fase 2, 13/12/2026): los mensajes para la pantalla van como `{ clave, datos }` (renderer/textos-*.js).
 * Los nombres de campo («Nº Resolución», «Tipo de órgano») y los órganos son los del propio buscador del CENDOJ: datos.
 */
const M = (clave, datos) => (datos ? { clave, datos } : { clave });

const CENDOJ_HOST = 'www.poderjudicial.es';
const CENDOJ_URL = 'https://www.poderjudicial.es/search/indexAN.jsp';

// Tipo de órgano: texto EXACTO de la opción del desplegable de indexAN.jsp (comprobado 2026-10-14).
const ORGANOS = {
  TS: 'Tribunal Supremo',
  AN: 'Audiencia Nacional',
  TSJ: 'Tribunal Superior de Justicia',
  AP: 'Audiencia Provincial',
};
const ORGANO_POR_SIGLA = {
  STS: 'TS', ATS: 'TS', SSTS: 'TS',
  SAN: 'AN', AAN: 'AN',
  STSJ: 'TSJ', ATSJ: 'TSJ',
  SAP: 'AP', AAP: 'AP',
};

// Selectores de https://www.poderjudicial.es/search/indexAN.jsp, tomados de la página real con una
// sola carga y sin buscar (2026-10-14). Si el CENDOJ cambia la página, el script lo detecta y la
// app pasa a modo manual.
const SELECTORES = {
  formulario: '#frmBusquedajurisprudencia',
  numero: '#frmBusquedajurisprudencia_NUMERORESOLUCION', // <input name="NUMERORESOLUCION">
  organo: '#frmBusquedajurisprudencia_TIPOORGANOPUB', // <select multiple name="TIPOORGANOPUB"> (bootstrap-multiselect)
  buscar: '#srcjur_search', // <button type="submit">Buscar</button>
};

const RE_NUMERO = /^(\d{1,5})\/(\d{4})$/;
const PAUSA_MIN_MS = 15000; // entre dos búsquedas autorizadas
const CADUCIDAD_MS = 5 * 60 * 1000; // una solicitud sin respuesta caduca
const MAX_CITA = 300;

const RECORDATORIO = M('cendoj.recordatorio');
const AVISOS_FICHA = [M('cendoj.aviso.fecha'), M('cendoj.aviso.salas'), M('cendoj.aviso.texto_libre')];

/** Normaliza y valida un Nº de resolución "N/AAAA" (año entre 1900 y el actual). */
function validarNumeroResolucion(v, hoy = new Date()) {
  if (typeof v !== 'string') return { ok: false, detalle: M('cendoj.escribe_numero') };
  const s = v.trim().replace(/\s*\/\s*/, '/');
  const m = RE_NUMERO.exec(s);
  if (!m) return { ok: false, detalle: M('cendoj.numero_no_valido') };
  const anio = Number(m[2]);
  if (anio < 1900 || anio > hoy.getFullYear()) return { ok: false, detalle: M('cendoj.anio_fuera', { maximo: hoy.getFullYear() }) };
  if (Number(m[1]) === 0) return { ok: false, detalle: M('cendoj.numero_cero') };
  return { ok: true, numero: `${Number(m[1])}/${m[2]}` };
}

/** Clave de órgano (TS/AN/TSJ/AP) a partir de las siglas con que empieza la cita, o del código de tribunal. */
function organoDeCita(cita, tribunal) {
  const m = /^\s*(SSTS|STSJ|ATSJ|STS|ATS|SAN|AAN|SAP|AAP)\b/.exec(String(cita || ''));
  if (m) return ORGANO_POR_SIGLA[m[1]];
  return Object.prototype.hasOwnProperty.call(ORGANOS, tribunal) ? tribunal : null;
}

/**
 * Propuesta de búsqueda para una cita de jurisprudencia no-TC: { numero|null, organo|null }.
 * Solo el primer N/AAAA de la cita; nunca una fecha. Si no hay número, el usuario lo escribe.
 */
function propuestaDesdeCita(cita, tribunal) {
  const organo = organoDeCita(cita, tribunal);
  const m = /\b\d{1,5}\/\d{4}\b/.exec(String(cita || ''));
  const v = m ? validarNumeroResolucion(m[0]) : { ok: false };
  return { numero: v.ok ? v.numero : null, organo };
}

/** ¿URL dentro del CENDOJ (https y host exacto)? El panel solo navega a estas. */
function urlCendoj(u) {
  try {
    const x = new URL(String(u));
    return x.protocol === 'https:' && x.hostname === CENDOJ_HOST;
  } catch {
    return false;
  }
}

/**
 * Script que se ejecuta UNA vez en la página del CENDOJ: espera al formulario, comprueba que no
 * hay CAPTCHA y rellena Nº Resolución y Tipo de órgano. NO pulsa "Buscar": lo hace el usuario en el
 * panel. Devuelve SOLO un estado ({ estado, faltan? }); no lee ni devuelve nada del contenido de
 * la página.
 */
function scriptRelleno(valores) {
  const V = JSON.stringify({ numero: valores.numero, organo: ORGANOS[valores.organo] });
  const S = JSON.stringify(SELECTORES);
  return `(async () => {
  const V = ${V};
  const S = ${S};
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
  const visible = (e) => !!(e && e.getClientRects().length);
  const hayCaptcha = () => Array.from(document.querySelectorAll(
    'iframe[src*="captcha" i], .g-recaptcha, .h-captcha, [id*="captcha" i], [class*="captcha" i]')).some(visible);
  for (let i = 0; i < 50; i++) {
    if (hayCaptcha()) return { estado: 'CAPTCHA' };
    if (document.querySelector(S.numero) && document.querySelector(S.organo) && document.querySelector(S.buscar)) break;
    await esperar(200);
  }
  const num = document.querySelector(S.numero);
  const sel = document.querySelector(S.organo);
  const btn = document.querySelector(S.buscar);
  const faltan = [['numero', num], ['organo', sel], ['buscar', btn]].filter((x) => !x[1]).map((x) => x[0]);
  if (faltan.length) return { estado: 'SELECTORES_NO_ENCONTRADOS', faltan };
  const opt = Array.from(sel.options).find((o) => o.textContent.trim() === V.organo);
  if (!opt) return { estado: 'SELECTORES_NO_ENCONTRADOS', faltan: ['opcion_organo'] };
  await esperar(300);
  num.value = V.numero;
  num.dispatchEvent(new Event('input', { bubbles: true }));
  num.dispatchEvent(new Event('change', { bubbles: true }));
  const jq = window.jQuery;
  if (jq && jq.fn && jq.fn.multiselect) jq(sel).multiselect('select', opt.value, true);
  else { opt.selected = true; sel.dispatchEvent(new Event('change', { bubbles: true })); }
  if (!opt.selected || num.value !== V.numero) return { estado: 'RELLENO_NO_CONFIRMADO' };
  if (hayCaptcha()) return { estado: 'CAPTCHA' };
  return { estado: 'FORMULARIO_RELLENO' };
})()`;
}

const ESTADOS_SCRIPT = new Set(['FORMULARIO_RELLENO', 'CAPTCHA', 'SELECTORES_NO_ENCONTRADOS', 'RELLENO_NO_CONFIRMADO']);
const FALTAN_VALIDOS = new Set(['numero', 'organo', 'buscar', 'opcion_organo']);

/** Lo que vuelve del script se filtra: solo estados y nombres de campo conocidos, nada de la página. */
function sanearResultadoScript(r) {
  const estado = r && ESTADOS_SCRIPT.has(r.estado) ? r.estado : 'RELLENO_NO_CONFIRMADO';
  const out = { estado };
  if (estado === 'SELECTORES_NO_ENCONTRADOS' && Array.isArray(r.faltan)) out.faltan = r.faltan.filter((f) => FALTAN_VALIDOS.has(f));
  return out;
}

/** Entrada del registro de autorizaciones: SOLO estos campos, nunca contenido de la sentencia ni de la página. */
function entradaRegistro(valores, origen, fecha) {
  return {
    fecha_hora: fecha.toISOString(),
    numero_resolucion: valores.numero,
    tipo_organo: ORGANOS[valores.organo],
    origen: origen === 'escrito' ? 'escrito' : 'manual',
  };
}

const { RE_ECLI_TEDH } = require('./tedh.js');
const RE_ROJ = /^[A-Z]{2,5} \d{1,6}\/\d{4}$/;
const RE_ECLI = /^ECLI:ES:[A-Z0-9]{1,10}:\d{4}:\d{1,7}[A-Z]?$/;

/**
 * Control de autorizaciones (vive en el proceso principal).
 *   abrirPanel(valores) -> abre el panel visible; SOLO se llama desde responder() con una autorización válida.
 *   registrar(entrada)  -> añade una línea al registro local (userData).
 */
function crearControlCendoj({ abrirPanel, registrar, ahora = () => Date.now(), generarToken, pausaMs = PAUSA_MIN_MS }) {
  let pendiente = null; // { token, valores, origen, creada }
  let ultima = -Infinity; // instante de la última búsqueda autorizada
  const anotaciones = new Map(); // cita -> { verificada, roj, ecli, anotado } (solo en memoria, esta sesión)
  let contador = 0;
  const nuevoToken = generarToken || (() => `${ahora().toString(36)}-${(++contador).toString(36)}-${Math.random().toString(36).slice(2)}`);

  const espera = () => Math.max(0, ultima + pausaMs - ahora());
  const mensajeEspera = (ms) => ({ estado: 'ESPERA', segundos: Math.ceil(ms / 1000),
    detalle: M('cendoj.espera', { segundos: Math.ceil(ms / 1000) }) });

  return {
    /** El renderer pide una búsqueda: se validan los valores y se devuelve lo que mostrará la ventana de autorización. NO abre nada. */
    solicitar({ numero, organo, origen } = {}) {
      const v = validarNumeroResolucion(numero);
      if (!v.ok) return { estado: 'ERROR', detalle: v.detalle };
      if (!Object.prototype.hasOwnProperty.call(ORGANOS, organo)) {
        return { estado: 'ERROR', detalle: M('cendoj.elige_organo') };
      }
      const ms = espera();
      if (ms > 0) return mensajeEspera(ms);
      const valores = { numero: v.numero, organo };
      pendiente = { token: nuevoToken(), valores, origen: origen === 'escrito' ? 'escrito' : 'manual', creada: ahora() };
      return {
        estado: 'PENDIENTE_AUTORIZACION',
        token: pendiente.token,
        campos: [
          { campo: 'Nº Resolución', valor: v.numero },
          { campo: 'Tipo de órgano', valor: ORGANOS[organo] },
        ],
        no_se_envia: M('cendoj.no_se_envia'),
        url: CENDOJ_URL,
        recordatorio: RECORDATORIO,
        ficha: fichaManual(valores),
      };
    },

    /** Respuesta del usuario en la ventana de autorización. Solo con autorizar === true y el token vigente se abre el panel. */
    async responder({ token, autorizar } = {}) {
      const p = pendiente;
      if (!p || typeof token !== 'string' || token !== p.token) return { estado: 'SIN_SOLICITUD', detalle: M('cendoj.sin_solicitud') };
      pendiente = null; // un solo uso, autorice o no
      if (ahora() - p.creada > CADUCIDAD_MS) return { estado: 'CADUCADA', detalle: M('cendoj.caducada') };
      if (autorizar !== true) return { estado: 'NO_AUTORIZADA', detalle: M('cendoj.no_autorizada'), ficha: fichaManual(p.valores) };
      const ms = espera();
      if (ms > 0) return mensajeEspera(ms);
      ultima = ahora();
      registrar(entradaRegistro(p.valores, p.origen, new Date(ultima)));
      try {
        await abrirPanel({ ...p.valores, organo_texto: ORGANOS[p.valores.organo] });
      } catch (e) {
        return { estado: 'ERROR', detalle: M('cendoj.panel_no_abierto', { error: e && e.message ? e.message : String(e) }), ficha: fichaManual(p.valores) };
      }
      return { estado: 'PANEL_ABIERTO', detalle: M('cendoj.panel_abierto'), ficha: fichaManual(p.valores) };
    },

    /** Anotación del USUARIO ("Verificada por mí en el CENDOJ" + ROJ/ECLI escritos a mano). Nunca texto de la sentencia. */
    anotar({ cita, verificada, roj, ecli, fuente } = {}) {
      if (typeof cita !== 'string' || !cita.trim() || cita.length > MAX_CITA) return { estado: 'ERROR', detalle: M('cendoj.cita_no_valida') };
      const clave = cita.trim();
      if (verificada !== true) { anotaciones.delete(clave); return { estado: 'OK', anotacion: null }; }
      const r = typeof roj === 'string' ? roj.trim().replace(/\s+/g, ' ').toUpperCase() : '';
      const e = typeof ecli === 'string' ? ecli.trim().toUpperCase() : '';
      // TEDH (comprobación en HUDOC, en el navegador del usuario): sin ROJ y con su propio formato de ECLI.
      if (fuente === 'tedh') {
        if (e && !RE_ECLI_TEDH.test(e)) return { estado: 'ERROR', detalle: M('tedh.ecli_no_valido') };
        const deTedh = { verificada: true, fuente: 'tedh', roj: null, ecli: e || null, anotado: new Date(ahora()).toISOString() };
        anotaciones.set(clave, deTedh);
        return { estado: 'OK', anotacion: deTedh };
      }
      if (r && !RE_ROJ.test(r)) return { estado: 'ERROR', detalle: M('cendoj.roj_no_valido') };
      if (e && !RE_ECLI.test(e)) return { estado: 'ERROR', detalle: M('cendoj.ecli_no_valido') };
      const anotacion = { verificada: true, roj: r || null, ecli: e || null, anotado: new Date(ahora()).toISOString() };
      anotaciones.set(clave, anotacion);
      return { estado: 'OK', anotacion };
    },

    anotaciones() {
      return Object.fromEntries(anotaciones);
    },

    /** Para que el proceso principal sepa si hay una solicitud viva (solo pruebas/diagnóstico). */
    _pendiente: () => (pendiente ? { ...pendiente.valores } : null),
  };
}

/** Una línea del registro leída del disco: solo los cuatro campos conocidos y como texto; si no, se descarta. */
function sanearEntradaRegistro(x) {
  if (!x || typeof x !== 'object') return null;
  const t = (v, max) => (typeof v === 'string' && v.length <= max ? v : null);
  const fecha = t(x.fecha_hora, 40);
  const numero = t(x.numero_resolucion, 20);
  const organo = t(x.tipo_organo, 60);
  if (!fecha || !numero || !organo || Number.isNaN(Date.parse(fecha))) return null;
  return { fecha_hora: fecha, numero_resolucion: numero, tipo_organo: organo, origen: x.origen === 'escrito' ? 'escrito' : 'manual' };
}

/**
 * Registro local de autorizaciones (JSON Lines): añadir, ver, exportar y borrar. Solo toca el fichero
 * `ruta` y solo con el módulo `fs` que se le pase (se prueba con uno falso). Nunca lee ni guarda nada
 * que no sea fecha/hora, número, tipo de órgano y origen.
 */
function crearRegistroCendoj({ fs, ruta }) {
  const existe = () => { try { return fs.existsSync(ruta); } catch { return false; } };
  const leerTodo = () => {
    if (!existe()) return { entradas: [], ilegibles: 0 };
    const entradas = [];
    let ilegibles = 0;
    for (const linea of String(fs.readFileSync(ruta, 'utf8')).split(/\r?\n/)) {
      if (!linea.trim()) continue;
      let e = null;
      try { e = sanearEntradaRegistro(JSON.parse(linea)); } catch { e = null; }
      if (e) entradas.push(e); else ilegibles++;
    }
    return { entradas, ilegibles };
  };
  return {
    ruta,
    /** Añade una autorización (la llama el control tras un "Autorizar"). */
    anadir(entrada) { fs.appendFileSync(ruta, JSON.stringify(entrada) + '\n', 'utf8'); },
    /** Para "Ver": las entradas, de la más reciente a la más antigua. */
    ver() {
      const { entradas, ilegibles } = leerTodo();
      return { estado: 'OK', total: entradas.length, ilegibles, entradas: entradas.slice().reverse() };
    },
    /** Para "Exportar": el contenido en JSON Lines (solo las líneas válidas, en orden cronológico), o null si no hay nada. */
    exportar() {
      const { entradas } = leerTodo();
      if (!entradas.length) return null;
      return entradas.map((e) => JSON.stringify(e)).join('\n') + '\n';
    },
    /** Para "Borrar": elimina el fichero entero. El proceso principal pide confirmación ANTES de llamarlo. */
    borrar() {
      if (!existe()) return { estado: 'VACIO' };
      fs.unlinkSync(ruta);
      return { estado: 'BORRADO' };
    },
  };
}

/** Ficha del modo manual: valores para copiar, URL y avisos. */
function fichaManual(valores) {
  return {
    url: CENDOJ_URL,
    campos: [
      { campo: 'Nº Resolución', valor: valores && valores.numero ? valores.numero : '' },
      { campo: 'Tipo de órgano', valor: valores && ORGANOS[valores.organo] ? ORGANOS[valores.organo] : '' },
    ],
    avisos: AVISOS_FICHA,
  };
}

module.exports = {
  CENDOJ_HOST, CENDOJ_URL, ORGANOS, ORGANO_POR_SIGLA, SELECTORES, PAUSA_MIN_MS, RECORDATORIO, AVISOS_FICHA,
  validarNumeroResolucion, organoDeCita, propuestaDesdeCita, urlCendoj, scriptRelleno, sanearResultadoScript,
  entradaRegistro, sanearEntradaRegistro, crearRegistroCendoj, crearControlCendoj, fichaManual,
};
