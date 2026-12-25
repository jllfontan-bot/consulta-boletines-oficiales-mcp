'use strict';
// Prueba del adaptador `net` de Electron sin Electron: se simula net.request.
const { EventEmitter } = require('node:events');
const { crearTransporteNet } = require('../transporte-net.js');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const nucleo = require('../../server/nucleo.js');
const { crearManejadores } = require('../manejadores.js');

let fallos = 0;
const ok = (c, m) => { if (!c) { fallos++; console.log('  FALLO: ' + m); } else console.log('  ok: ' + m); };

// Simulacro: cada petición se resuelve con un guion { redirect | status, headers, trozos | error | colgar }.
function crearNet(guion, registro) {
  return {
    request(opts) {
      const req = new EventEmitter();
      const cab = {};
      req.setHeader = (k, v) => { cab[k] = v; };
      req.abort = () => { req.abortada = true; };
      req.end = () => setImmediate(() => {
        registro.push({ opts, cab, req });
        const g = guion(opts);
        if (g.colgar) return;
        if (g.error) return req.emit('error', new Error(g.error));
        if (g.redirect) return req.emit('redirect', g.redirect.status, 'GET', g.redirect.url, { Location: [g.redirect.url] });
        const res = new EventEmitter();
        res.statusCode = g.status;
        res.headers = g.headers || {};
        req.emit('response', res);
        for (const t of g.trozos || []) res.emit('data', t);
        res.emit('end');
      });
      return req;
    },
  };
}

(async () => {
  // 1. Respuesta normal: petición correcta, cabeceras en minúscula, UTF-8 sin cortar multibyte.
  console.log('Respuesta normal');
  let reg = [];
  const utf = Buffer.from('{"año":"ñandú €"}', 'utf8');
  let t = crearTransporteNet(crearNet(() => ({ status: 200, headers: { 'Content-Type': ['application/json'] }, trozos: [utf.subarray(0, 8), utf.subarray(8)] }), reg));
  let r = await t({ host: 'www.boe.es', path: '/datosabiertos/api/legislacion-consolidada?x=1', accept: 'application/json', timeoutMs: 1000 });
  ok(r.status === 200 && r.body === '{"año":"ñandú €"}', 'cuerpo UTF-8 íntegro aunque el trozo parta un carácter');
  ok(r.headers['content-type'] === 'application/json', 'cabeceras en minúscula y como cadena');
  ok(reg[0].opts.hostname === 'www.boe.es' && reg[0].opts.path.startsWith('/datosabiertos') && reg[0].opts.method === 'GET', 'GET al host y ruta pedidos');
  ok(reg[0].opts.protocol === 'https:' && reg[0].opts.redirect === 'manual', 'https y redirecciones manuales');
  // Prueba en Windows (12/12/2026): la caché HTTP de Chromium guardaba en disco resoluciones del TJUE y actos del BORME.
  ok(reg[0].opts.cache === 'no-store' && reg[0].opts.useSessionCookies === false && !('session' in reg[0].opts),
    'sin caché HTTP ni cookies; sin sesión dada, ninguna');
  {
    const reg2 = [];
    const sesion = { enMemoria: true };
    const t2 = crearTransporteNet(crearNet(() => ({ status: 200, trozos: [] }), reg2), null, { sesion });
    await t2({ host: 'www.boe.es', path: '/x', accept: 'application/json', timeoutMs: 1000 });
    ok(reg2[0].opts.session === sesion && reg2[0].opts.cache === 'no-store', 'con sesión en memoria, las peticiones van por ella y sin caché');
    const { PARTICION_RED } = require('../transporte-net.js');
    ok(typeof PARTICION_RED === 'string' && !PARTICION_RED.startsWith('persist:'), 'la partición de red es en memoria (sin «persist:»)');
    const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
    ok(/crearTransporteNet\([^)]*\{\s*sesion:\s*session\.fromPartition\(PARTICION_RED\)\s*\}\)/.test(main), 'main.js da al transporte la sesión en memoria');
    ok(/session\.defaultSession\.clearCache\(\)/.test(main), 'main.js vacía al arrancar la caché HTTP que dejaron versiones anteriores');
  }
  ok(reg[0].cab.Accept === 'application/json' && /^boe-consolidada-mcp\//.test(reg[0].cab['User-Agent']), 'Accept y User-Agent enviados');

  // 2. Códigos de error se devuelven (los interpreta el núcleo), no se lanzan.
  console.log('Códigos de estado');
  t = crearTransporteNet(crearNet(() => ({ status: 404, trozos: [Buffer.from('no')] }), []));
  r = await t({ host: 'www.boe.es', path: '/x', accept: 'application/xml', timeoutMs: 1000 });
  ok(r.status === 404 && r.body === 'no', '404 devuelto con su cuerpo');

  // 3. Redirección: se devuelve el 3xx con location y se aborta; no se sigue aquí.
  console.log('Redirección');
  reg = [];
  t = crearTransporteNet(crearNet(() => ({ redirect: { status: 301, url: 'https://www.boe.es/otra' } }), reg));
  r = await t({ host: 'www.boe.es', path: '/x', accept: 'application/json', timeoutMs: 1000 });
  ok(r.status === 301 && r.headers.location === 'https://www.boe.es/otra' && r.body === '', '301 con location, sin seguirlo');
  ok(reg[0].req.abortada === true, 'la petición redirigida se aborta');
  ok(reg.length === 1, 'una sola petición');

  // 4. Hosts: el adaptador rechaza cualquier host no fijado, sin abrir petición.
  console.log('Hosts');
  reg = [];
  t = crearTransporteNet(crearNet(() => ({ status: 200 }), reg));
  for (const h of ['example.com', 'www.boe.es.evil.com', 'WWW.BOE.ES', '']) {
    let msg = '';
    try { await t({ host: h, path: '/', accept: 'x', timeoutMs: 100 }); } catch (e) { msg = e.message; }
    ok(/host no permitido/.test(msg), `rechaza host "${h}"`);
  }
  let msg = '';
  try { await t({ host: 'www.boe.es', path: '//evil.com/x', accept: 'x', timeoutMs: 100 }); } catch (e) { msg = e.message; }
  ok(reg.length === 1 && reg[0].opts.path === '//evil.com/x', 'la ruta va como ruta (el host no cambia)');
  msg = '';
  try { await t({ host: 'www.boe.es', path: 'x', accept: 'x', timeoutMs: 100 }); } catch (e) { msg = e.message; }
  ok(/ruta no válida/.test(msg), 'rechaza ruta que no empieza por /');

  // 5. Errores de red y timeout.
  console.log('Errores');
  t = crearTransporteNet(crearNet(() => ({ error: 'net::ERR_PROXY_CONNECTION_FAILED' }), []));
  msg = '';
  try { await t({ host: 'www.boe.es', path: '/x', accept: 'x', timeoutMs: 1000 }); } catch (e) { msg = e.message; }
  ok(/ERR_PROXY/.test(msg), 'el error de red se propaga');
  reg = [];
  t = crearTransporteNet(crearNet(() => ({ colgar: true }), reg));
  msg = '';
  try { await t({ host: 'www.boe.es', path: '/x', accept: 'x', timeoutMs: 50 }); } catch (e) { msg = e.message; }
  ok(/timeout/.test(msg) && reg[0].req.abortada, 'timeout rechaza y aborta');

  // 6. Respaldo node:https: solo Euskadi y solo por error de certificado.
  console.log('Respaldo de certificado (Euskadi)');
  let usos = [];
  const respaldo = async (a) => { usos.push(a); return { status: 200, headers: {}, body: 'respaldo' }; };
  t = crearTransporteNet(crearNet(() => ({ error: 'net::ERR_CERT_AUTHORITY_INVALID' }), []), respaldo);
  r = await t({ host: 'api.euskadi.eus', path: '/bopv', accept: 'application/json', ca: ['CA'], timeoutMs: 1000 });
  ok(r.body === 'respaldo' && usos.length === 1 && usos[0].ca[0] === 'CA', 'Euskadi + error de certificado -> node:https con la CA');
  usos = [];
  msg = '';
  try { await t({ host: 'www.boe.es', path: '/x', accept: 'x', timeoutMs: 1000 }); } catch (e) { msg = e.message; }
  ok(/ERR_CERT/.test(msg) && usos.length === 0, 'www.boe.es NO tiene respaldo: el error de certificado se propaga');
  t = crearTransporteNet(crearNet(() => ({ error: 'net::ERR_PROXY_CONNECTION_FAILED' }), []), respaldo);
  msg = '';
  try { await t({ host: 'api.euskadi.eus', path: '/x', accept: 'x', timeoutMs: 1000 }); } catch (e) { msg = e.message; }
  ok(/ERR_PROXY/.test(msg) && usos.length === 0, 'Euskadi con error de proxy NO usa el respaldo');

  // 7. Unión Europea: host fijo, plazo de inactividad y cortes de Chromium con los códigos que mira el núcleo.
  console.log('CELLAR');
  reg = [];
  const destino = 'http://publications.europa.eu/resource/cellar/0a1b.0006.03/DOC_1';
  t = crearTransporteNet(crearNet(() => ({ redirect: { status: 303, url: destino } }), reg));
  r = await t({ host: 'publications.europa.eu', path: '/resource/cellar/0a1b.0006', accept: 'application/xhtml+xml', timeoutMs: 1000 });
  ok(r.status === 303 && r.headers.location === destino && reg[0].cab.Accept === 'application/xhtml+xml', '303 de CELLAR devuelta con location y Accept pedido');
  msg = '';
  try { await t({ host: 'eur-lex.europa.eu', path: '/', accept: 'x', timeoutMs: 100 }); } catch (e) { msg = e.message; }
  ok(/host no permitido/.test(msg), 'la web de EUR-Lex sigue sin permitirse');
  for (const [chromium, node] of [['ERR_CONNECTION_RESET', 'ECONNRESET'], ['ERR_EMPTY_RESPONSE', 'ECONNRESET'], ['ERR_CONNECTION_TIMED_OUT', 'ETIMEDOUT'], ['ERR_TIMED_OUT', 'ETIMEDOUT']]) {
    t = crearTransporteNet(crearNet(() => ({ error: `net::${chromium}` }), []));
    msg = '';
    try { await t({ host: 'publications.europa.eu', path: '/x', accept: 'x', timeoutMs: 1000 }); } catch (e) { msg = e.message; }
    ok(msg === `${node} (net::${chromium})`, `${chromium} -> ${node}, conservando el original`);
  }
  // Tres trozos cada 60 ms con plazo de 120 ms: tarda más que el plazo, pero nunca está parado.
  const lento = { request() {
    const req = new EventEmitter();
    req.setHeader = () => {}; req.abort = () => {};
    req.end = () => {
      const res = new EventEmitter(); res.statusCode = 200; res.headers = {};
      setImmediate(() => req.emit('response', res));
      [1, 2, 3].forEach((i) => setTimeout(() => res.emit('data', Buffer.from(String(i))), i * 60));
      setTimeout(() => res.emit('end'), 200);
    };
    return req;
  } };
  r = await crearTransporteNet(lento)({ host: 'publications.europa.eu', path: '/x', accept: 'x', timeoutMs: 120 }).catch((e) => ({ body: e.message }));
  ok(r.body === '123', 'el plazo es de inactividad: una descarga que avanza no se corta');

  // 8. Núcleo + este transporte + manejadores: SPARQL por GET, 303 seguida por el núcleo y reintento tras un corte.
  console.log('Núcleo con este transporte (CELLAR simulado)');
  nucleo.configurar({ cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'boe-app-net-')), vaciarCacheMemoria: true });
  reg = [];
  let cortes = 1;
  const filas = (f) => [Buffer.from(JSON.stringify({ results: { bindings: f.map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, { value: v }]))) } }))];
  nucleo.configurar({ transporte: crearTransporteNet(crearNet((opts) => {
    const p = opts.path;
    if (p === '/resource/cellar/0a1b.0006') return { redirect: { status: 303, url: destino } };
    if (p === '/resource/cellar/0a1b.0006.03/DOC_1') return { status: 200, trozos: [Buffer.from('<p class="oj-ti-art">Artículo 6</p><p class="oj-normal">Texto inventado.</p>')] };
    if (cortes-- > 0) return { error: 'net::ERR_CONNECTION_RESET' };
    const q = decodeURIComponent(p.split('query=')[1]);
    if (q.includes('manifestation_manifests_expression')) return { status: 200, trozos: filas([{ e: 'http://publications.europa.eu/resource/cellar/0a1b.0006', tipo: 'xhtml' }]) };
    if (/act_consolidated|resource_legal_amends/.test(q)) return { status: 200, trozos: filas([]) };
    return { status: 200, trozos: filas([{ fecha: '2016-04-27', vigor: '1' }]) };
  }, reg)) });
  const v = await crearManejadores(nucleo).verificarEscrito({ texto: 'Según el art. 6 del Reglamento (UE) 2016/679, procede.' });
  ok(v.citas[0].estado === 'OK' && v.citas[0].fuente === nucleo.FUENTE_UE, 'la cita europea ya no sale NO_RESUELTA');
  ok(reg.every((x) => x.opts.hostname === 'publications.europa.eu' && x.opts.method === 'GET' && x.opts.protocol === 'https:'), 'todo por GET y https contra publications.europa.eu');
  ok(reg[0].opts.path === reg[1].opts.path && reg[0].opts.path.startsWith('/webapi/rdf/sparql?query=') && reg[0].cab.Accept === 'application/sparql-results+json', 'el SPARQL se reintenta tras el corte');
  ok(reg.slice(-2).map((x) => x.opts.path).join(' ') === '/resource/cellar/0a1b.0006 /resource/cellar/0a1b.0006.03/DOC_1', 'el núcleo sigue la 303 hasta el DOC_n');

  console.log(fallos ? `\n${fallos} FALLOS` : '\nTodo bien');
  process.exit(fallos ? 1 : 0);
})();
