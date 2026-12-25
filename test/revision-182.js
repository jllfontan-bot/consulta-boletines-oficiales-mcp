// Fallos de la revisión de la extensión antes de la 1.8.2 (25/12/2026), fase R1: BOE. Sin red, con textos y normas inventados.
'use strict';
const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const path = require('path');
const m = require('../server/nucleo.js');

let fallos = 0;
const ok = (cond, msg) => { console.log(`  ${cond ? 'ok ' : 'FALLO'} ${msg}`); if (!cond) fallos++; };
const igual = (a, b, msg) => ok(a === b, `${msg}${a === b ? '' : ` -> dio «${a}», se esperaba «${b}»`}`);

const ver = (pub, vig, ...ps) => `<version id_norma="X" fecha_publicacion="${pub}" fecha_vigencia="${vig}">${ps.map((p) => `<p>${p}</p>`).join('')}</version>`;
const bloque = (id, titulo, ...versiones) => `<bloque id="${id}" tipo="precepto" titulo="${titulo}">${versiones.join('')}</bloque>`;
const simple = (id, titulo, ...ps) => bloque(id, titulo, ver('20000101', '20000101', `${titulo}.`, ...ps));
const TEXTOS = {
  'BOE-A-1995-25444': [
    // El XML acaba en la versión de 2004: la vigente es la publicada en 2015.
    bloque('a43', 'Artículo 43', ver('20031218', '20040701', 'Artículo 43.', 'Primera.'), ver('20150922', '20151012', 'Artículo 43.', 'La de 2015.'), ver('20040719', '20040719', 'Artículo 43.', 'La de 2004.')),
    // Un decreto-ley no convalidado con vigencia posterior a la norma que lo sustituyó.
    bloque('a44', 'Artículo 44', ver('20231220', '20240601', 'Artículo 44.', 'No convalidada.'), ver('20240522', '20240523', 'Artículo 44.', 'La que rige.')),
    simple('a56', 'Artículo 56', '1. Penas:', '1.º Una.', '2.º Dos.', '3.º Tres.', '2. Final.'),
    simple('a57', 'Artículo 57', '1. Uno.', '2.º Errata del diario.', '3. Tres.'),
    simple('a299', 'Artículo 299', '(Suprimido)', 'Se suprime por el art. único de una ley inventada.'),
    simple('a300', 'Artículo 300', '(Sin contenido).'),
    simple('a301', 'Artículo 301', 'Queda suprimido el registro inventado.'),
    simple('a563', 'Artículo 563', 'Texto del 563.'),
  ].join(''),
  'BOE-A-1885-6627': [simple('a1', 'Artículo 1', 'El Código regirá desde enero.'), simple('a1-2', 'Art 1', 'Son comerciantes los inventados.'), simple('a5', 'Art 5', 'Solo uno.')].join(''),
  'BOE-A-1980-22501': [simple('a76', 'Artículo setenta y seis', 'Texto sin letras.'), simple('a76a', 'Artículo setenta y seis. a)', 'La a).'), simple('a76e', 'Artículo setenta y seis. e)', '(Anulado).'),
    simple('n', 'Artículo 236-n.', 'Ene.'), simple('nn', 'Artículo 236-ñ.', 'Eñe.')].join(''),
  'BOE-A-2000-323': [14, 15, 16, 2].map((n) => simple(`a${n}`, `Artículo ${n}`, '1. Uno.', '2. Dos.')).join(''),
};
const TITULOS = { 'BOE-A-1885-6627': 'Real Decreto por el que se publica el Código de Comercio.' };
const NORMAS = [
  { identificador: 'BOE-A-2046-1', titulo: 'Ley 39/2046, de 1 de octubre, inventada.', rango: { texto: 'Ley' } },
  { identificador: 'BOE-A-2046-2', titulo: 'Ley Orgánica 3/2046, de 5 de diciembre, inventada.', rango: { texto: 'Ley Orgánica' } },
  { identificador: 'BOE-A-2046-3', titulo: 'Ley 3/2046, de 9 de octubre, inventada.', rango: { texto: 'Ley' } },
  { identificador: 'BOE-A-2046-4', titulo: 'Real Decreto-ley 8/2046, de 10 de julio, inventado.', rango: { texto: 'Real Decreto-ley' } },
  { identificador: 'BOE-A-2046-5', titulo: 'Ley 8/2046, de 2 de diciembre, inventada.', rango: { texto: 'Ley' } },
];
const json = (o) => ({ status: 200, headers: {}, body: JSON.stringify(o) });
let fallaRed = false;
let textoRoto = null;
const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'boe-r1-test-'));
const transporte = async ({ path: ruta }) => {
  if (fallaRed) throw new Error('getaddrinfo ENOTFOUND www.boe.es');
  const id = (/\/id\/([^/]+)\//.exec(ruta) || [])[1];
  if (ruta.endsWith('/texto')) return { status: 200, headers: {}, body: textoRoto !== null ? textoRoto : `<response><data><texto>${TEXTOS[id] || ''}</texto></data></response>` };
  if (ruta.endsWith('/metadatos')) {
    const n = NORMAS.find((x) => x.identificador === id);
    return json({ data: [{ identificador: id, titulo: TITULOS[id] || (n && n.titulo) || `Norma ${id}`, rango: { texto: 'Ley' }, fecha_actualizacion: '20260101T000000Z', fecha_vigencia: id === 'BOE-A-2046-1' ? '20990102' : '20000101' }] });
  }
  const numero = (/numero_oficial:\\"([^\\]+)\\"/.exec(decodeURIComponent(ruta)) || [])[1];
  return json({ data: numero ? NORMAS.filter((n) => n.titulo.includes(` ${numero},`)) : [] });
};
m.configurar({ cacheDir, transporte });
const cita = (n, a) => m.verificarCitaMultifuente(n, a);
const citas = (t) => m.extraerCitas(t).map((c) => c.cita).join(' | ');

(async () => {
  console.log('\nA1) La redacción vigente es la última publicada, no la última del XML');
  let r = await cita('CP', '43');
  ok(/La de 2015/.test(r.texto) && r.version_desde === '12/10/2015', `versiones desordenadas (${r.version_desde})`);
  r = await cita('CP', '44');
  ok(/La que rige/.test(r.texto), 'una no convalidada con vigencia posterior no gana');

  console.log('\nA2) Artículos suprimidos, derogados, anulados o sin contenido');
  r = await cita('CP', '299');
  ok(r.estado === 'ARTICULO_SIN_CONTENIDO' && /"Suprimido"/.test(r.detalle), `«(Suprimido)» (${r.estado})`);
  igual((await cita('CP', '299.1')).estado, 'ARTICULO_SIN_CONTENIDO', 'también con apartado');
  igual((await cita('CP', '300')).estado, 'ARTICULO_SIN_CONTENIDO', '«(Sin contenido).»');
  igual((await cita('CP', '301')).estado, 'OK', 'una frase que empieza por «Queda suprimido» es texto vigente');
  r = await m.verificarEscrito('El art. 299 CP y el art. 301 CP.');
  ok(r.resumen.correctas === 1 && r.resumen.articulos_sin_contenido === 1, 'no suma como correcta y tiene su contador');

  console.log('\nA3) El nombre tiene que ser el de la norma, no contenerlo');
  const via = (t) => (m.buscarAtajo(t) || {}).id || null;
  for (const t of ['Código Penal Militar', 'Constitución de Cádiz', 'Código Civil de Cataluña', 'Reglamento del Impuesto sobre el Valor Añadido', 'Reglamento de la Ley Hipotecaria',
    'Ley de Enjuiciamiento Civil de 1881', 'LEC 1881', 'LAU de 1964', 'Ley General Tributaria 230/1963', 'estatutos de constitución de la sociedad', 'Ley de reforma del Código Penal', 'CP Militar', 'Estatuto de los Trabajadores de 1980']) igual(via(t), null, `no: ${t}`);
  for (const [t, id] of [['Código Penal de 1995', 'BOE-A-1995-25444'], ['la vigente Ley de Enjuiciamiento Civil', 'BOE-A-2000-323'], ['LEC 1/2000', 'BOE-A-2000-323'], ['Código Civil español', 'BOE-A-1889-4763'],
    ['texto refundido de la Ley Concursal', 'BOE-A-2020-4859'], ['Ley 35/2006, del Impuesto sobre la Renta de las Personas Físicas', 'BOE-A-2006-20764'], ['Constitución Española de 1978', 'BOE-A-1978-31229'],
    ['Ley de Enjuiciamiento Civil (LEC)', 'BOE-A-2000-323'], ['Código Civil, autos 345/2019', 'BOE-A-1889-4763'], ['art. 14 CE', 'BOE-A-1978-31229'], ['CE Tribunal', 'BOE-A-1978-31229'], ['[…] LPACAP', 'BOE-A-2015-10565']]) igual(via(t), id, `sí: ${t}`);

  console.log('\nA4) El rango citado tiene que ser el de la norma');
  igual((await cita('Real Decreto 39/2046')).estado, 'AMBIGUA', '«Real Decreto 39/2046» no es la Ley 39/2046');
  igual((await cita('Orden 39/2046')).estado, 'AMBIGUA', 'ni una orden');
  igual((await cita('LO 3/2046')).norma_id, 'BOE-A-2046-2', '«LO» es ley orgánica');
  igual((await cita('Ley 3/2046')).norma_id, 'BOE-A-2046-3', '«Ley» no es la orgánica');
  igual((await cita('RDL 8/2046')).norma_id, 'BOE-A-2046-4', '«RDL»: decreto-ley o legislativo, nunca la ley');
  igual((await cita('R.D.-ley 8/2046')).norma_id, 'BOE-A-2046-4', '«R.D.-ley»');
  for (const [t, e] of [['ley gallega 9/2007', 'ley'], ['Orden HAC/557/2026', 'orden'], ['R.D. 5/2020', 'real decreto'], ['Decreto Ley n.º 5/2020', 'decreto ley'], ['LEC 1/2000', ''], ['Ley 1/2020 y Orden 5/2020', 'orden']]) {
    igual((m.rangosCitados(t, /(\d+\/\d{4})(?!.*\d\/)/.exec(t)[1]) || []).join(), e, `rango de «${t}»`);
  }

  console.log('\nA5) Dos artículos con el mismo número: el del código, y se avisa');
  r = await cita('Código de Comercio', '1');
  ok(/comerciantes/.test(r.texto) && /"a1-2"/.test(r.aviso_articulo) && /"a1"/.test(r.aviso_articulo), 'el del texto publicado, con los dos bloques');
  ok(!(await cita('Código de Comercio', '5')).aviso_articulo, 'sin repetición no hay aviso');
  const idx = await m.indiceNorma('BOE-A-1885-6627');
  igual(m.localizarBloque(idx, 'a1').bloque, 'a1', 'por identificador de bloque se puede pedir el otro');
  igual(m.localizarBloque(idx, ''), null, 'sin artículo no hay bloque');

  console.log('\nA12) Varios artículos en una sola referencia: se dice cuál se comprueba');
  for (const t of ['14, 15 y 16', '14 a 16', '14 y ss.', 'arts. 14-16']) {
    r = await cita('LEC', t);
    ok(r.estado === 'OK' && /solo se ha comprobado el 14/.test(r.aviso_rango || ''), `«${t}» (${r.estado})`);
  }
  ok(!(await cita('LEC', '14')).aviso_rango, 'con uno solo no se avisa');

  console.log('\nA13) Norma publicada que aún no está en vigor');
  r = await cita('Ley 39/2046');
  ok(r.estado === 'AUN_NO_VIGENTE' && /02\/01\/2099/.test(r.aviso_vigencia), `sin artículo tampoco es «vigente» (${r.estado})`);

  console.log('\nB7) Artículos con letra propia');
  r = await cita('LCS', '76 a)');
  ok(r.estado === 'OK' && /La a\)/.test(r.texto) && !r.aviso_apartado, `«76 a)» (${r.estado})`);
  igual((await cita('LCS', '76 e)')).estado, 'ARTICULO_SIN_CONTENIDO', '«76 e)», anulado');
  igual((await cita('LCS', '76 b)')).estado, 'APARTADO_A_REVISAR', '«76 b)», que no existe');
  ok(/Eñe/.test((await cita('LCS', '236-ñ')).texto) && /Ene/.test((await cita('LCS', '236-n')).texto), '«236-ñ» no es «236-n»');

  console.log('\nB8) El número de una lista interior no es un apartado');
  igual((await cita('CP', '56.3')).estado, 'APARTADO_A_REVISAR', '«56.3» no es el 3.º del apartado 1 (ni el artículo 563)');
  igual((await cita('CP', '56.3')).articulo_titulo, 'Artículo 56', 'y se mira el 56');
  igual((await cita('CP', '56.1.3.º')).estado, 'OK', '«56.1.3.º» sí');
  igual((await cita('CP', '57.2')).estado, 'OK', 'una numeración con errata no lo tapa');

  console.log('\nB9) «16.1 y 2» son dos apartados del 16');
  igual(citas('los arts. 14, 15 y 16.1 y 2 de la LEC'), 'art. 14 LEC | art. 15 LEC | art. 16.1 y 2 LEC', 'no inventa el artículo 2');
  igual(citas('arts. 24.1 y 14 CE'), 'art. 24.1 CE | art. 14 CE', '«24.1 y 14» son dos artículos');
  igual(citas('arts. 9.3 y 24.1 CE'), 'art. 9.3 CE | art. 24.1 CE', '«9.3 y 24.1» también');
  igual(citas('art. 16.1 y 2 meses de la LEC').includes('y 2'), false, 'una cantidad no es un apartado');
  r = await m.verificarEscrito('arts. 16.1 y 2 de la LEC');
  igual(r.detalle[0].estado, 'OK', 'los dos se comprueban');
  igual((await cita('LEC', '16.1 y 3')).estado, 'APARTADO_A_REVISAR', 'el segundo también cuenta');

  console.log('\nB4) Un texto vacío o incompleto no se guarda como norma sin artículos');
  m.configurar({ vaciarCacheMemoria: true });
  fs.rmSync(cacheDir, { recursive: true, force: true });
  for (const cuerpo of ['<html>En mantenimiento</html>', `<response><data><texto>${simple('a14', 'Artículo 14', 'x')}`]) {
    textoRoto = cuerpo;
    const e = await cita('LEC', '14').then(() => null, (x) => x);
    ok(e && /no ha devuelto el articulado/.test(e.message), `error explícito, no «artículo no encontrado» (${e ? 'error' : 'sin error'})`);
  }
  textoRoto = null;
  igual((await cita('LEC', '14')).estado, 'OK', 'y a la siguiente se vuelve a pedir');

  console.log('\nA11) Sin red, una sigla no es una norma que no existe');
  m.configurar({ vaciarCacheMemoria: true });
  fs.rmSync(cacheDir, { recursive: true, force: true });
  fallaRed = true;
  r = await m.verificarEscrito('art. 14 CE');
  ok(r.detalle[0].estado === 'ERROR' && r.resumen.errores === 1 && r.resumen.no_resueltas === 0, `error de conexión (${r.detalle[0].estado})`);
  fallaRed = false;

  console.log('\nB5) Conexión cortada a media respuesta: error, no espera infinita');
  const srv = http.createServer((q, s) => { s.writeHead(200, { 'Content-Length': 1000 }); s.write('{"data":'); setTimeout(() => s.socket.destroy(), 20); });
  await new Promise((f) => srv.listen(0, '127.0.0.1', f));
  const original = https.request;
  https.request = (o, cb) => http.request({ ...o, host: '127.0.0.1', port: srv.address().port }, cb);
  const e = await Promise.race([
    m.transporteHttps({ host: 'www.boe.es', path: '/', accept: '*/*', timeoutMs: 5000 }).then(() => null, (x) => x),
    new Promise((f) => { setTimeout(() => f(new Error('colgada')), 3000).unref(); }),
  ]);
  https.request = original;
  srv.close();
  ok(e && /ECONNRESET/.test(e.message), `se rechaza (${e && e.message})`);

  fs.rmSync(cacheDir, { recursive: true, force: true });
  console.log(fallos ? `\n=== ${fallos} FALLO(S) ===` : '\n=== TODO CORRECTO ===');
  process.exit(fallos ? 1 : 0);
})();
