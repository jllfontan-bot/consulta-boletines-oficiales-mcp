'use strict';
/**
 * Transporte HTTP para el núcleo basado en el módulo `net` de Electron (Chromium):
 * usa el proxy del sistema de Windows (WPAD/PAC, proxy de empresa) y su almacén de
 * certificados. Cumple el contrato de `transporteHttps` de ../server/nucleo.js:
 *   async ({ host, path, accept, ca, timeoutMs }) => { status, headers, body }
 * con `headers` en minúsculas (el núcleo lee `location`) y `body` como texto UTF-8.
 * Las redirecciones NO se siguen aquí: se devuelve el 3xx con `location` y es
 * `httpGet` quien las resuelve, limitadas al mismo host (resolverRedireccion).
 *
 * Sin Electron: recibe `net` por parámetro, así se prueba con un simulacro.
 */

// Segunda barrera, independiente del núcleo: aunque el núcleo ya rechaza otros hosts,
// este transporte nunca abre conexión contra nada que no sea uno de los tres fijos
// (BASE_HOST, EUSKADI_HOST y UE_HOST del núcleo, escritos aquí otra vez a propósito).
const HOSTS_FIJOS = new Set(['www.boe.es', 'api.euskadi.eus', 'publications.europa.eu']);
const HOST_EUSKADI = 'api.euskadi.eus';
const UA = 'boe-consolidada-mcp/1.0 (uso particular; API datos abiertos BOE)';

function unaCabecera(valor) {
  return Array.isArray(valor) ? valor[0] : valor;
}

function normalizarCabeceras(crudas) {
  const out = {};
  for (const [k, v] of Object.entries(crudas || {})) out[k.toLowerCase()] = unaCabecera(v);
  return out;
}

// El núcleo decide si reintenta (sparqlUE: cortes de CELLAR) mirando el mensaje con los códigos de
// Node; Chromium usa los suyos. Se antepone el equivalente y se conserva el original.
const CORTES_CHROMIUM = [
  [/ERR_(CONNECTION_TIMED_OUT|TIMED_OUT)\b/, 'ETIMEDOUT'],
  [/ERR_(CONNECTION_RESET|CONNECTION_CLOSED|CONNECTION_ABORTED|EMPTY_RESPONSE)\b/, 'ECONNRESET'],
];

function errorComoNode(e) {
  const mensaje = String(e && e.message);
  const corte = CORTES_CHROMIUM.find(([re]) => re.test(mensaje));
  return corte ? new Error(`${corte[1]} (${mensaje})`) : e;
}

// Nada de lo descargado va a la caché HTTP de Chromium en disco (prueba en Windows, 12/12/2026: guardaba el HTML
// de las resoluciones del TJUE y los XML del BORME, con nombres de personas). Dos barreras: `cache: 'no-store'` en
// cada petición y, si main.js la da, una sesión en memoria (partición sin «persist:»), que nunca escribe en disco.
// Sin cookies (`useSessionCookies: false`, como antes por defecto).
function opcionesPeticion(host, ruta, sesion) {
  const o = { method: 'GET', protocol: 'https:', hostname: host, path: ruta, redirect: 'manual', cache: 'no-store', useSessionCookies: false };
  if (sesion) o.session = sesion;
  return o;
}

function peticionNet(net, { host, path: ruta, accept, timeoutMs }, sesion) {
  return new Promise((resolve, reject) => {
    if (!HOSTS_FIJOS.has(host)) { reject(new Error(`host no permitido: ${host}`)); return; }
    if (typeof ruta !== 'string' || !ruta.startsWith('/')) { reject(new Error('ruta no válida')); return; }
    let terminado = false;
    let reloj = null;
    const fin = (fn, valor) => {
      if (terminado) return;
      terminado = true;
      clearTimeout(reloj);
      fn(valor);
    };
    const req = net.request(opcionesPeticion(host, ruta, sesion));
    req.setHeader('Accept', accept);
    req.setHeader('User-Agent', UA);
    // Como en transporteHttps, el plazo es de INACTIVIDAD: se renueva con cada trozo recibido,
    // así un documento grande que va llegando (un acto largo de la UE) no se corta a la mitad.
    const vigilar = () => {
      if (terminado) return;
      clearTimeout(reloj);
      reloj = setTimeout(() => {
        fin(reject, new Error(`timeout tras ${Math.round(timeoutMs / 1000)} s`));
        try { req.abort(); } catch (_) { /* ya terminada */ }
      }, timeoutMs);
    };
    vigilar();

    // Con redirect:'manual', Chromium avisa con 'redirect' y espera followRedirect() o abort().
    req.on('redirect', (status, _metodo, urlDestino, cabeceras) => {
      const h = normalizarCabeceras(cabeceras);
      if (!h.location) h.location = urlDestino;
      fin(resolve, { status, headers: h, body: '' });
      try { req.abort(); } catch (_) { /* nada que abortar */ }
    });
    req.on('response', (res) => {
      const trozos = [];
      vigilar();
      res.on('data', (c) => { trozos.push(Buffer.isBuffer(c) ? c : Buffer.from(c)); vigilar(); });
      res.on('end', () => fin(resolve, {
        status: res.statusCode,
        headers: normalizarCabeceras(res.headers),
        body: Buffer.concat(trozos).toString('utf8'),
      }));
      res.on('error', (e) => fin(reject, errorComoNode(e)));
      res.on('aborted', () => fin(reject, new Error('ECONNRESET (respuesta interrumpida)')));
    });
    req.on('error', (e) => fin(reject, errorComoNode(e)));
    req.end();
  });
}

/**
 * @param net             módulo `net` de Electron (o simulacro)
 * @param transporteHttps el de ../server/nucleo.js, respaldo SOLO para api.euskadi.eus
 * @param opciones.sesion sesión de Electron EN MEMORIA para las peticiones (main.js); sin ella, la de por defecto
 */
function crearTransporteNet(net, transporteHttps, { sesion } = {}) {
  return async function transporteNet(args) {
    try {
      return await peticionNet(net, args, sesion);
    } catch (e) {
      // Respaldo exclusivo de Euskadi. api.euskadi.eus firma con la CA de IZENPE y la
      // API `net` no admite pasar una lista de CAs (el núcleo la entrega en `args.ca`
      // solo para este host). Chromium usa el almacén de Windows, donde IZENPE debería
      // estar, así que se intenta primero `net` (respeta el proxy); si falla por
      // certificado, se repite con node:https + EUSKADI_CA_LIST, SIN desactivar la
      // verificación TLS. Para www.boe.es no hay respaldo: el error se propaga.
      const esCert = /ERR_CERT|ERR_SSL|certificate/i.test(String(e && e.message));
      if (args.host === HOST_EUSKADI && esCert && typeof transporteHttps === 'function') {
        return transporteHttps(args);
      }
      throw e;
    }
  };
}

/** Envuelve un transporte y cuenta sus fallos, para distinguir «no existe» de «no se ha podido consultar». */
function contarFallos(transporte) {
  let fallos = 0;
  return {
    transporte: async (args) => {
      try { return await transporte(args); } catch (e) { fallos += 1; throw e; }
    },
    fallos: () => fallos,
  };
}

module.exports = { crearTransporteNet, contarFallos, HOSTS_FIJOS, PARTICION_RED: 'red-sin-disco' };
