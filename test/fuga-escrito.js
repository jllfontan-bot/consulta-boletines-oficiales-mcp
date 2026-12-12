// Fuga corregida el 27/11/2026: lo que sigue a la fecha en «Orden/Resolución/Decreto/Ley de D de MES de AAAA»
// no puede ir en ninguna petición ni volver en la salida. Sin red, con transporte falso y datos inventados.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const m = require('../server/nucleo.js');

let fallos = 0;
const ok = (cond, msg) => { console.log(`  ${cond ? 'ok ' : 'FALLO'} ${msg}`); if (!cond) fallos++; };

const peticiones = [];
let resultadosBoe = []; // lo que "encuentra" la búsqueda por título
let actosBopv = [];
const json = (o) => ({ status: 200, headers: {}, body: JSON.stringify(o) });
const norma = (id, titulo, rango) => ({ identificador: id, titulo, rango: { texto: rango }, fecha_publicacion: '20490101', url_html_consolidada: `https://www.boe.es/buscar/act.php?id=${id}` });

m.configurar({
  cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'boe-fuga-test-')),
  transporte: async ({ host, path: ruta }) => {
    peticiones.push({ host, ruta: decodeURIComponent(ruta) });
    if (host === 'api.euskadi.eus') {
      const acto = /^\/bopv\/administrative-acts\/\d{4}\/\d{1,2}\/(\d+)$/.exec(ruta.split('?')[0]);
      if (acto) {
        const a = actosBopv.find((x) => x.id.endsWith('/' + acto[1]));
        return a ? json(a) : { status: 404, headers: {}, body: '' };
      }
      return json({ totalItems: actosBopv.length, totalPages: 1, currentPage: 1, items: actosBopv });
    }
    if (host !== 'www.boe.es') throw new Error('host inesperado ' + host);
    if (ruta.endsWith('/texto')) return { status: 200, headers: {}, body: '<response><data><bloque id="a1" tipo="precepto" titulo="Artículo 1"><version id_norma="X" fecha_publicacion="20000101" fecha_vigencia="20000101"><p>Texto de prueba.</p></version></bloque></data></response>' };
    if (ruta.includes('query=')) return json({ data: resultadosBoe });
    const f = /\/id\/([^/]+)\/metadatos$/.exec(ruta);
    const r = f && resultadosBoe.find((x) => x.identificador === f[1]);
    if (r) return json({ data: [r] });
    return { status: 404, headers: {}, body: '' };
  },
});
const reset = (boe = [], bopv = []) => {
  resultadosBoe = boe;
  actosBopv = bopv;
  peticiones.length = 0;
  m.configurar({ vaciarCacheMemoria: true, cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'boe-fuga-test-')) });
};
// Datos inventados que no pueden aparecer en ninguna URL ni en la salida.
const SECRETOS = /Inventad|Fict[ií]ci|Zurbar[aá]n|n[uú]mero 22|gestionad/i;
const sinFuga = (salida, msg) => {
  const urls = peticiones.filter((p) => SECRETOS.test(p.ruta));
  ok(!urls.length, `${msg}: ninguna URL lleva el texto del escrito${urls.length ? ' -> ' + urls[0].ruta : ''}`);
  const s = JSON.stringify(salida);
  ok(!SECRETOS.test(s), `${msg}: la salida tampoco${SECRETOS.test(s) ? ' -> ' + s.slice(Math.max(0, s.search(SECRETOS) - 80), s.search(SECRETOS) + 40) : ''}`);
};
const titulosPedidos = () => peticiones.map((p) => /titulo:\\"(.*?)\\"/.exec(p.ruta)).filter(Boolean).map((x) => x[1]);

(async () => {
  console.log('\n1) Cita por fecha con datos detrás (no resuelta en ninguna fuente)');
  reset();
  let r = await m.verificarEscrito('Según la Orden de 12 de marzo de 2049 sobre el centro de la avenida Zurbarán número 22 gestionado por Persona Inventada, procede.', { maximo: 5 });
  ok(r.citas_detectadas === 1 && r.detalle[0].cita === 'Orden de 12 de marzo de 2049' && r.detalle[0].estado === 'NO_RESUELTA', 'se detecta y queda NO_RESUELTA');
  ok(titulosPedidos().join('|') === 'Orden de 12 de marzo de 2049', `al BOE solo va la cita (fue "${titulosPedidos().join('|')}")`);
  ok(peticiones.some((p) => p.host === 'api.euskadi.eus'), 'se sigue consultando el BOPV');
  sinFuga(r, 'norma por fecha');

  console.log('\n2) Artículo de una norma citada por fecha');
  reset();
  r = await m.verificarEscrito('El art. 5 de la Orden de 12 de marzo de 2049, del centro de Persona Inventada en Zurbarán, lo exige.', { maximo: 5 });
  ok(r.detalle.some((d) => d.cita === 'art. 5 Orden de 12 de marzo de 2049'), `la etiqueta se queda en la fecha (${r.detalle.map((d) => d.cita).join(' · ')})`);
  ok(titulosPedidos().every((t) => t === 'Orden de 12 de marzo de 2049'), `al BOE solo va la cita (${titulosPedidos().join('|')})`);
  sinFuga(r, 'artículo de norma por fecha');
  reset();
  r = await m.verificarEscrito('El art. 2 de la citada Orden de 12 de marzo del 2049 sobre Persona Inventada.', { maximo: 5 });
  ok(titulosPedidos().every((t) => t === 'Orden de 12 de marzo de 2049'), `«citada … del 2049»: al BOE solo la cita (${titulosPedidos().join('|')})`);
  sinFuga(r, 'con preámbulo');

  console.log('\n3) El contexto no arrastra otra norma (número o sigla detrás de la fecha)');
  reset();
  r = await m.verificarEscrito('La Orden de 12 de marzo de 2049 dictada para Persona Inventada conforme al Código Civil.', { maximo: 5 });
  const porFecha = r.detalle.find((d) => d.cita === 'Orden de 12 de marzo de 2049');
  ok(porFecha && porFecha.estado === 'NO_RESUELTA' && !peticiones.some((p) => p.ruta.includes('BOE-A-1889-4763')), 'no se resuelve como el Código Civil');

  console.log('\n4) BOE: elección en local');
  const dosLeyes = [
    norma('BOE-A-2049-3', 'Instrucción de 1 de enero de 2049 sobre la Ley de 16 de diciembre de 2048', 'Instrucción'),
    norma('BOE-A-2048-1', 'Ley de 16 de diciembre de 2048 sobre hipoteca de prueba.', 'Ley'),
    norma('BOE-A-2048-2', 'Ley de 16 de diciembre de 2048 sobre expropiación de prueba.', 'Ley'),
  ];
  reset(dosLeyes);
  r = await m.verificarEscrito('La Ley de 16 de diciembre de 2048 sobre expropiación que invoca Persona Inventada.', { maximo: 5 });
  ok(r.detalle[0].estado === 'NORMA_VIGENTE' && r.detalle[0].norma_id === 'BOE-A-2048-2', `el contexto elige en local (${r.detalle[0].norma_id || r.detalle[0].estado})`);
  ok(titulosPedidos().join('|') === 'Ley de 16 de diciembre de 2048', 'al BOE solo la cita');
  sinFuga(r, 'elección local');
  reset(dosLeyes);
  r = await m.verificarEscrito('Conforme a la Ley de 16 de diciembre de 2048.', { maximo: 5 });
  ok(r.detalle[0].estado === 'NO_RESUELTA', 'dos candidatas y ningún dato más: no se elige');
  reset(dosLeyes.slice(0, 2));
  r = await m.verificarEscrito('Conforme a la Ley de 16 de diciembre de 2048.', { maximo: 5 });
  ok(r.detalle[0].norma_id === 'BOE-A-2048-1', 'cita sola y una única norma que empieza por ella: resuelta (no la que solo la menciona)');
  reset(dosLeyes.slice(0, 2));
  r = await m.verificarEscrito('La Ley de 16 de diciembre de 2048 que perjudica a Persona Inventada.', { maximo: 5 });
  ok(r.detalle[0].estado === 'NO_RESUELTA', 'si lo que sigue no coincide en nada con el título, no se afirma');
  reset([norma('BOE-A-2048-5', 'Real Decreto de 24 de julio de 2048 por el que se publica un código de prueba.', 'Real Decreto')]);
  r = await m.verificarEscrito('Real Decreto de 24 de julio de 2048.', { maximo: 5 });
  ok(r.detalle[0].norma_id === 'BOE-A-2048-5', '«Real Decreto de …» sigue resolviéndose');
  reset([norma('BOE-A-2049-7', 'Orden de 4 de mayo de 2049 sobre vivienda de prueba.', 'Orden')]);
  r = await m.verificarEscrito('La Orden de 4 de mayo de 2049, del Consejero de Vivienda, aplicable.', { maximo: 5 });
  ok(r.detalle[0].estado === 'NO_RESUELTA', 'una orden «del Consejero» no se resuelve con una estatal del mismo día');

  console.log('\n5) BOPV: el desempate sigue usando el contexto, en local');
  const acto = (n, organo) => ({ id: `2049/5/${n}`, name: `ORDEN de 4 de mayo de 2049, ${organo}`, normativeRange: 'ORDEN', state: 'Vigente', disposalDate: '2049-05-03T22:00:00Z', publishDate: '2049-05-09T22:00:00Z', themes: [], _links: { self: { href: `https://api.euskadi.eus/bopv/administrative-acts/2049/5/${n}` } }, text: { content: '<p>Artículo 1.- Texto de prueba.</p>' } });
  reset([], [acto(1, 'de la Consejería de Cultura, sobre museos'), acto(2, 'del Consejero de Pesca, sobre cofradías')]);
  r = await m.verificarEscrito('La Orden de 4 de mayo de 2049, del Consejero de Pesca, sobre cofradías de Persona Inventada.', { maximo: 5 });
  ok(r.detalle[0].estado === 'NORMA_VIGENTE' && r.detalle[0].norma_id === '2049/5/2', `elige la del contexto (${r.detalle[0].norma_id || r.detalle[0].estado})`);
  sinFuga(r, 'BOPV');

  console.log('\n6) Herramientas de una sola cita');
  reset();
  const v = await m.verificarCitaMultifuente('Orden de 12 de marzo de 2049 sobre Persona Inventada');
  ok(v.estado === 'NO_RESUELTA' && titulosPedidos().join('|') === 'Orden de 12 de marzo de 2049', 'resolverNorma nunca manda al BOE lo que sigue a la fecha');
  ok(!peticiones.some((p) => SECRETOS.test(p.ruta)), 'ninguna URL con el resto');

  console.log('\n7) Artículos: solo sale lo que parece el nombre de la norma');
  for (const [escrito, etiqueta, titulo] of [
    ['el art. 3 del convenio firmado con Persona Inventada en la calle Zurbarán', 'art. 3 convenio', ''],
    ['el art. 544 de la orden de alejamiento respecto de Persona Inventada', 'art. 544 orden', ''],
    ['el art. 3 del contrato firmado con Persona Inventada', 'art. 3 contrato', ''],
    ['el art. 9 de la Resolución del alcalde sobre Persona Inventada', 'art. 9 Resolución', ''],
    ['el art. 7 de la Ley de Propiedad Horizontal que invoca la comunidad Inventada', 'art. 7 Ley de Propiedad Horizontal', 'Ley de Propiedad Horizontal'],
    ['el art. 7 de la Ley de Montes en la parcela de Persona Inventada', 'art. 7 Ley de Montes', 'Ley de Montes'],
    ['el art. 7 de la Ley de Aguas y doña Persona Inventada', 'art. 7 Ley de Aguas', 'Ley de Aguas'],
  ]) {
    reset();
    r = await m.verificarEscrito(escrito, { maximo: 5 });
    ok(r.detalle[0].cita === etiqueta && titulosPedidos().join('|') === titulo, `${etiqueta}: al BOE «${titulosPedidos().join('|')}»`);
    sinFuga(r, etiqueta);
  }
  const normaDe = (t) => (m.extraerCitas(`Según el art. 3 ${t}.`).find((c) => c.tipo === 'articulo') || {}).norma_texto;
  for (const [t, esperado] of [
    ['del Código civil', 'Código civil'],
    ['del reglamento general de protección de datos', 'reglamento general de protección de datos'],
    ['de la Ley 39/2015, de 1 de octubre, del Procedimiento Administrativo Común', 'Ley 39/2015, de 1 de octubre, del Procedimiento Administrativo Común'],
    ['del Reglamento de Ejecución (UE) 2019/33', 'Reglamento de Ejecución UE 2019/33'],
    ['del texto refundido de la Ley Concursal', 'texto refundido de la Ley Concursal'],
    ['de la ley gallega 9/2007 de subvenciones', 'ley gallega 9/2007'],
    ['del Convenio 158 de la OIT', 'Convenio 158 de la OIT'],
    ['LEC que cita la parte', 'LEC'],
  ]) ok(normaDe(t) === esperado, `nombre completo: «${esperado}» (dio «${normaDe(t)}»)`);
  // Lo recortado se sigue mirando en local: la sigla y el número que van detrás resuelven como antes.
  reset([norma('BOE-A-1889-4763', 'Real Decreto de 24 de julio de 1889 por el que se publica el Código Civil.', 'Real Decreto')]);
  r = await m.verificarEscrito('el art. 9999 de la ley sustantiva del Código Civil que cita Persona Inventada', { maximo: 5 });
  ok(r.detalle[0].norma_id === 'BOE-A-1889-4763' && !titulosPedidos().length, 'atajo posterior: se resuelve en local, sin búsqueda por título');
  sinFuga(r, 'atajo en local');

  console.log('\n8) BOPV: sin ninguna palabra común no se devuelve nada');
  const dos = [acto(1, 'de la Consejería de Cultura, sobre museos'), acto(2, 'del Consejero de Pesca, sobre cofradías')];
  const euskadi = async (cita, actos) => { reset([], actos); return m.verificarCitaMultifuente(cita); };
  let e = await euskadi('Orden de 4 de mayo de 2049 sobre el aparcamiento que establece la parte', dos.slice(0, 1));
  ok(e.estado === 'NO_RESUELTA', `una sola de esa fecha y nada en común: NO_RESUELTA (${e.estado})`);
  e = await euskadi('Orden de 4 de mayo de 2049', dos.slice(0, 1));
  ok(e.norma_id === '2049/5/1', 'cita sola y una única disposición ese día: resuelta');
  e = await euskadi('Orden de 4 de mayo de 2049', dos);
  ok(e.estado === 'NO_RESUELTA' && /indica el órgano y la materia/.test((await m.verificarCitaEuskadi('Orden de 4 de mayo de 2049')).detalle), 'cita sola y varias: NO_RESUELTA y se pide órgano y materia');
  // Varias en el mes de la firma: no vale una única que aparezca en el mes siguiente.
  reset([], dos);
  e = await m.verificarCitaEuskadi('Orden de 4 de mayo de 2049');
  ok(e.estado === 'NO_RESUELTA' && !peticiones.some((p) => /administrative-acts\/2049\/6\?/.test(p.ruta)), 'con duda en el mes de la firma no se mira el siguiente');
  e = await euskadi('Orden de 4 de mayo de 2049, sobre museos', dos);
  ok(e.norma_id === '2049/5/1', 'con una palabra en común que solo tiene una: resuelta');

  console.log('\n9) «el artículo 1 y al artículo 3 del …»: cada artículo, con la norma del que la nombra (12/12/2026)');
  const arts = (t) => m.extraerCitas(t).filter((c) => c.tipo === 'articulo').map((c) => c.cita);
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let rr = arts('conforme al artículo 1 y al artículo 3 del Reglamento (UE) 2016/679');
  ok(igual(rr, ['art. 1 Reglamento UE 2016/679', 'art. 3 Reglamento UE 2016/679']), 'UE, «y al artículo»: ' + JSON.stringify(rr));
  rr = arts('el art. 1 y el art. 3 de la Ley 1/2000, de 7 de enero');
  ok(igual(rr, ['art. 1 Ley 1/2000, de 7 de enero', 'art. 3 Ley 1/2000, de 7 de enero']), 'BOE, «y el art.»: ' + JSON.stringify(rr));
  rr = arts('el artículo 1 y el 3 del Estatuto de los Trabajadores');
  ok(igual(rr, ['art. 1 Estatuto de los Trabajadores', 'art. 3 Estatuto de los Trabajadores']), '«y el 3 del…»: ' + JSON.stringify(rr));
  rr = arts('los artículos 1, 2 y 3 del Código Civil');
  ok(igual(rr, ['art. 1 Código Civil', 'art. 2 Código Civil', 'art. 3 Código Civil']), 'enumeración: ' + JSON.stringify(rr));
  rr = arts('el art. 1 y al art. 2 y al art. 3 del Código Civil');
  ok(igual(rr, ['art. 1 Código Civil', 'art. 2 Código Civil', 'art. 3 Código Civil']), 'cadena de tres: ' + JSON.stringify(rr));
  rr = arts('el art. 1 de la LOPDGDD y al artículo 3 del Reglamento (UE) 2016/679');
  ok(igual(rr, ['art. 1 LOPDGDD', 'art. 3 Reglamento UE 2016/679']), 'normas distintas, cada una la suya: ' + JSON.stringify(rr));
  rr = arts('el artículo 5 y el 10% del Código Civil');
  ok(igual(rr, ['art. 5']), 'una cantidad no es artículo ni norma: ' + JSON.stringify(rr));
  rr = arts('el artículo 5 y el 3 de enero del Código Civil');
  ok(!rr.some((c) => /^art\. 3\b/.test(c)), 'una fecha no es artículo: ' + JSON.stringify(rr));
  // Fuga: lo que sigue a la cita no entra en norma_texto.
  const nt = m.extraerCitas('el artículo 1 y al artículo 3 del Reglamento (UE) 2016/679 establece que el responsable').filter((c) => c.tipo === 'articulo').map((c) => c.norma_texto);
  ok(nt.every((x) => x === 'Reglamento UE 2016/679'), 'solo la cita recortada: ' + JSON.stringify(nt));

  console.log(fallos === 0 ? '\n=== TODO CORRECTO ===' : `\n=== ${fallos} FALLOS ===`);
  process.exit(fallos ? 1 : 0);
})();
