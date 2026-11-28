// Resolución con dudas (27/11/2026): ni una cita suelta pierde su rango ni la búsqueda por título coge lo primero.
// Sin red, con transporte falso y datos inventados.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const m = require('../server/nucleo.js');

let fallos = 0;
const ok = (cond, msg) => { console.log(`  ${cond ? 'ok ' : 'FALLO'} ${msg}`); if (!cond) fallos++; };

const peticiones = [];
let normas = []; // lo que "encuentra" cualquier búsqueda
let sinNumeroOficial = false; // salvo, con esto, la búsqueda por número oficial
const json = (o) => ({ status: 200, headers: {}, body: JSON.stringify(o) });
const norma = (id, titulo, rango, extra = {}) => ({ identificador: id, titulo, rango: { texto: rango }, fecha_publicacion: '20490101', url_html_consolidada: `https://www.boe.es/buscar/act.php?id=${id}`, ...extra });

m.configurar({
  cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'boe-resol-test-')),
  transporte: async ({ host, path: ruta }) => {
    peticiones.push({ host, ruta: decodeURIComponent(ruta) });
    if (host === 'api.euskadi.eus') return json({ totalItems: 0, totalPages: 1, currentPage: 1, items: [] });
    if (host !== 'www.boe.es') throw new Error('host inesperado ' + host);
    if (ruta.endsWith('/texto')) return { status: 200, headers: {}, body: '<response><data><bloque id="a1" tipo="precepto" titulo="Artículo 1"><version id_norma="X" fecha_publicacion="20000101" fecha_vigencia="20000101"><p>Texto de prueba.</p></version></bloque></data></response>' };
    if (ruta.includes('query=')) return json({ data: sinNumeroOficial && ruta.includes('numero_oficial') ? [] : normas });
    const f = /\/id\/([^/]+)\/metadatos$/.exec(ruta);
    const r = f && normas.find((x) => x.identificador === f[1]);
    if (r) return json({ data: [r] });
    return { status: 404, headers: {}, body: '' };
  },
});
const reset = (lista = []) => {
  normas = lista;
  sinNumeroOficial = false;
  peticiones.length = 0;
  m.configurar({ vaciarCacheMemoria: true, cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'boe-resol-test-')) });
};
const pideTexto = () => peticiones.some((p) => p.ruta.endsWith('/texto'));
const sinElegida = (r) => r.estado === 'AMBIGUA' && !r.norma && !r.norma_id && !r.texto && !('derogada' in r);

(async () => {
  console.log('\n1) Cita suelta «Ley Orgánica N/AAAA»');
  const autonomica = norma('BOE-A-2046-9', 'Ley 1/2046, de 27 de junio, de Corporaciones de Prueba.', 'Ley', { estatus_derogacion: 'S' });
  const organica = norma('BOE-A-2046-1', 'Ley Orgánica 1/2046, de 15 de enero, de Protección de Prueba.', 'Ley Orgánica');
  reset([autonomica, organica]);
  let r = await m.verificarEscrito('Conforme a la Ley Orgánica 1/2046, que invoca Persona Inventada.', { maximo: 5 });
  ok(r.detalle[0].norma_id === 'BOE-A-2046-1' && r.detalle[0].estado === 'NORMA_VIGENTE', `resuelve la orgánica (${r.detalle[0].norma_id}, ${r.detalle[0].estado})`);
  ok(!peticiones.some((p) => /Inventada|invoca/.test(p.ruta)) && !/Inventada|invoca/.test(JSON.stringify(r)), 'nada más del escrito en URL ni en la salida');
  reset([autonomica]);
  r = await m.verificarEscrito('Conforme a la Ley Orgánica 1/2046.', { maximo: 5 });
  ok(sinElegida(r.detalle[0]) && r.detalle[0].alternativas[0].id === 'BOE-A-2046-9', `sin ninguna orgánica no se da la ley ordinaria (${r.detalle[0].estado})`);
  ok(r.resumen.no_resueltas === 1 && r.resumen.correctas === 0 && r.resumen.normas_derogadas === 0, 'cuenta como no resuelta');

  console.log('\n2) Empate por número: la ambigüedad llega a la salida');
  const empate = [
    norma('BOE-A-2046-3', 'Ley 2/2046, de 3 de mayo, de Puertos de Prueba.', 'Ley'),
    norma('BOE-A-2046-2', 'Ley 2/2046, de 2 de enero, de Faros de Prueba.', 'Ley'),
  ];
  reset(empate);
  const f = await m.resolverNorma('Ley 2/2046');
  ok(f.ambigua && f.alternativas.length === 1 && f.alternativas[0].url, 'resolverNorma lo dice y da la procedencia de la alternativa');
  reset(empate);
  let v = await m.verificarCitaMultifuente('Ley 2/2046', '1');
  ok(sinElegida(v) && v.ambigua === true && !pideTexto(), `verificarCita: AMBIGUA, sin artículo (${v.estado})`);
  ok(v.alternativas.map((x) => x.id).join() === 'BOE-A-2046-3,BOE-A-2046-2' && v.total_coincidencias === 2 && v.fuente === 'BOE · legislación consolidada', 'con todas las candidatas y su fuente');
  ok(!peticiones.some((p) => p.host === 'api.euskadi.eus'), 'un empate por número no se busca en el BOPV');
  reset(empate);
  v = await m.verificarCitaMultifuente('Ley 2/2046, de Faros de Prueba');
  ok(v.estado === 'NORMA_VIGENTE' && v.norma_id === 'BOE-A-2046-2', 'con el título se resuelve');
  reset(Array.from({ length: 14 }, (_, i) => norma(`BOE-A-2046-${100 + i}`, `Ley 3/2046, número ${i}.`, 'Ley')));
  v = await m.verificarCitaMultifuente('Ley 3/2046');
  ok(v.alternativas.length === 10 && v.total_coincidencias === 14, 'se listan 10 y se dice cuántas hay');

  console.log('\n2b) La fecha que sigue al número deshace el empate, en local');
  reset(empate);
  r = await m.verificarEscrito('La Ley 2/2046, de 2 de enero, de Faros, que invoca Persona Inventada ante la Ley Orgánica.', { maximo: 5 });
  ok(r.detalle[0].norma_id === 'BOE-A-2046-2' && r.detalle[0].estado === 'NORMA_VIGENTE', `cita suelta con fecha: resuelta (${r.detalle[0].norma_id || r.detalle[0].estado})`);
  ok(/y fecha \(2 de enero\)/.test(r.detalle[0].resuelta_por), 'y dice que se resolvió por la fecha');
  ok(!peticiones.some((p) => /Inventada|Faros|de enero/.test(p.ruta)) && !/Inventada/.test(JSON.stringify(r)), 'a la búsqueda solo va el número');
  reset(empate);
  r = await m.verificarEscrito('El art. 1 de la Ley 2/2046, de 3 de mayo, se aplica.', { maximo: 5 });
  ok(r.detalle[0].norma_id === 'BOE-A-2046-3' && r.detalle[0].estado === 'OK', `también en artículos (${r.detalle[0].norma_id || r.detalle[0].estado})`);
  reset(empate.slice(0, 1));
  v = await m.verificarCitaMultifuente('Ley 2/2046, de 9 de mayo');
  ok(sinElegida(v) && /comprueba la cita/.test(v.detalle) && v.alternativas[0].id === 'BOE-A-2046-3', `fecha que no cuadra, aun con una sola: AMBIGUA (${v.estado})`);

  console.log('\n3) Nombre sin número ni atajo');
  const mencion = norma('BOE-A-2049-5', 'Ley 1/2049, de 6 de marzo, de medidas urgentes que modifica el texto refundido de la Ley de Glaciares.', 'Ley');
  const propia = norma('BOE-A-2041-1', 'Real Decreto Legislativo 1/2041, de 20 de julio, por el que se aprueba el texto refundido de la Ley de Glaciares.', 'Real Decreto Legislativo');
  reset([mencion, propia]);
  v = await m.verificarCitaMultifuente('Ley de Glaciares');
  ok(v.norma_id === 'BOE-A-2041-1', `no la más reciente que la menciona (${v.norma_id || v.estado})`);
  reset([mencion]);
  v = await m.verificarCitaMultifuente('Ley de Glaciares', '1');
  ok(sinElegida(v) && v.alternativas[0].id === 'BOE-A-2049-5' && !pideTexto(), `solo menciones: AMBIGUA (${v.estado})`);
  ok(/No elijo ninguna/.test(v.detalle), 'y lo explica');
  reset([mencion]);
  r = await m.verificarEscrito('El art. 1 de la Ley de Glaciares que cita Persona Inventada.', { maximo: 5 });
  ok(sinElegida(r.detalle[0]) && !/Inventada/.test(JSON.stringify(r)) && !peticiones.some((p) => /Inventada/.test(p.ruta)), 'en un escrito: AMBIGUA y sin fuga');
  reset([mencion]);
  const solo = await m.resolverNorma('Ley de Glaciares');
  ok(solo.ambigua && !solo.id && solo.total_coincidencias === 1, 'resolverNorma no devuelve identificador');
  reset();
  v = await m.verificarCitaMultifuente('Ley de Glaciares');
  ok(v.estado === 'NO_RESUELTA', 'sin resultados: NO_RESUELTA, como antes');
  reset([mencion]);
  sinNumeroOficial = true;
  v = await m.verificarCitaMultifuente('Ley 77/2049');
  ok(v.estado === 'NO_RESUELTA', `número que no existe y solo se menciona: NO_RESUELTA (${v.estado})`);

  console.log(fallos === 0 ? '\n=== TODO CORRECTO ===' : `\n=== ${fallos} FALLOS ===`);
  process.exit(fallos ? 1 : 0);
})();
