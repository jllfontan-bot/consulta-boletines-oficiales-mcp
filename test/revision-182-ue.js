// Fallos de la revisión de la extensión antes de la 1.8.2 (25/12/2026), fase R2: UE, TJUE, TC y BOPV.
// Sin red. Estructura real de cada fuente; actos, asuntos y textos inventados.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const m = require('../server/nucleo.js');

let fallos = 0;
const ok = (cond, msg) => { console.log(`  ${cond ? 'ok ' : 'FALLO'} ${msg}`); if (!cond) fallos++; };
const igual = (a, b, msg) => ok(a === b, `${msg}${a === b ? '' : ` -> dio «${a}», se esperaba «${b}»`}`);

// --- CELLAR: actos -----------------------------------------------------------------
const L = 'http://publications.europa.eu/resource/authority/language/';
const art = (n, titulo, cuerpo) => `<div class="eli-subdivision" id="art_${n}"><p id="x${n}" class="oj-ti-art">Artículo ${n}</p>
<div class="eli-title" id="art_${n}.tit_1"><p class="oj-sti-art">${titulo}</p></div>${cuerpo}</div>`;
const p = (t) => `<p class="oj-normal">${t}</p>`;
const pie = `<div class="oj-final">${p('Hecho en Ciudad Inventada.')}</div><hr class="oj-note"/><p class="oj-note">(1) Nota del acto.</p></body></html>`;
// Modificativo: nota al pie y artículos ajenos dentro de tablas; el segundo artículo insertado no lleva comilla.
const MODIFICATIVO = `<html><body>${art(1, 'Modificaciones', `${p('La Directiva inventada se modifica como sigue:')}
<table><tr><td>${p('1)')}</td><td>${p('se añade: «cosa inventada (*1);')}
<p class="oj-note">(*1) Nota del texto insertado.»;</p></td></tr>
<tr><td>${p('2)')}</td><td>${p('se insertan los artículos siguientes:')}
<div id="016A"><p class="oj-ti-art">«Artículo 16 bis</p><p class="oj-sti-art">Ajeno</p>${p('Texto ajeno uno.')}</div>
<div id="016B"><p class="oj-ti-art">Artículo 16 ter</p>${p('Texto ajeno dos.»;')}</div></td></tr></table>
${p('Final del artículo uno.')}`)}
${art(2, 'Destinatarios', p('Los Estados inventados.'))}${pie}`;
// Lo mismo sin contenedores ni tablas, y en el HTML sin clases.
const SIN_CONTENEDORES = `<html><body><p class="oj-ti-art">Artículo 1</p>${p('Se inserta:')}<p class="oj-ti-section-1">«CAPÍTULO II BIS</p>
<p class="oj-ti-art">Artículo 7 bis</p>${p('Ajeno uno.')}<p class="oj-ti-art">Artículo 7 ter</p>${p('Ajeno dos.».')}
<p class="oj-ti-section-1">CAPÍTULO II</p><p class="oj-ti-art">Artículo 2</p>${p('Propio dos.')}${pie}`;
const ANTIGUO = `<html><body><p>Artículo 1</p><p>Se inserta:</p><p>« Artículo 5 bis </p><p>Ajeno uno.</p><p>Artículo 5 ter</p><p>Ajeno dos. »</p>
<p>Artículo 2</p><p>Propio dos.</p><p>Hecho en Ciudad Inventada.</p></body></html>`;
const CONSOLIDADO = `<html><body><div class="eli-subdivision" id="art_4"><p class="title-article-norm">Artículo 4</p><p class="norm">Cuatro.</p>
<p class="title-article-quoted">«Artículo 19 bis</p><p class="title-division-1">«CAPÍTULO 9</p><p class="norm">Citado.»</p></div>
<p class="title-division-1" id="t2">CAPÍTULO II</p>
<div class="eli-subdivision" id="art_4a"><p class="title-article-norm">Artículo 4 <span>nonies</span></p><p class="norm">Cuatro nonies.</p></div></body></html>`;

const DOCS = { '32046L0001': MODIFICATIVO, '32046L0002': SIN_CONTENEDORES, '32046L0003': ANTIGUO, '02046L0004-20200101': CONSOLIDADO };
const norma = art(1, 'Objeto', p('Uno.')) + pie;
// Fechas de fin y derogaciones: las combinaciones vistas en CELLAR.
const ACTOS = {
  '32046L0001': {}, '32046L0002': {}, '32046L0003': {}, '32046L0004': { versiones: ['02046L0004-20200101'] },
  '32046L0010': { fin: ['2020-11-19', '9999-12-31'], deroga: [{ por: '32046L0099', desde: '2020-11-20' }] }, // entera, con efectos transitorios
  '32046L0011': { fin: ['2020-11-19', '9999-12-31'], deroga: [{ por: '32046L0099', desde: '2020-11-20', parte: '{AR} 46' }] }, // solo un artículo
  '32046L0012': { fin: ['2020-11-19', '9999-12-31'], deroga: [{ por: '32046L0099', desde: '2020-11-20' }], modifica: 2 }, // ómnibus: dudosa
  '32046L0013': { fin: ['2098-07-09'], deroga: [{ por: '32046L0099', desde: '2098-07-10' }] }, // futura
  '32046L0014': { fin: ['2020-11-19'] }, // solo la fecha
  '32046L0015': { vigor: '0', fin: ['2020-01-16', '2025-07-19'] },
  // B15: versiones consolidadas cuyo texto no da CELLAR (las de SIN_DOC).
  '32046L0020': { fecha: '2010-01-01', versiones: ['02046L0020-20100120'] },
  '32046L0021': { fecha: '2010-01-01', versiones: ['02046L0021-20100120', '02046L0021-20150101'] },
  '32046L0022': { fecha: '2010-01-01', versiones: ['02046L0022-20150101'] },
  '32046L0023': { fecha: '2010-01-01', versiones: ['02046L0023-20100120'], modificada: ['32046L0099'] },
  '32046L0024': { fecha: '2010-01-01', versiones: ['02046L0024-20100120'], sinOriginal: true },
};
const ANTERIOR = '02046L0021-20100120';
DOCS[ANTERIOR] = '<html><body><div class="eli-subdivision" id="art_1"><p class="title-article-norm">Artículo 1</p><p class="norm">Uno anterior.</p></div></body></html>';
for (const c of Object.keys(ACTOS)) if (!DOCS[c] && !ACTOS[c].sinOriginal) DOCS[c] = `<html><body>${norma}`;

// --- CELLAR: jurisprudencia ----------------------------------------------------------
const OBRAS = {
  '61962CJ9001': { ecli: 'ECLI:EU:C:1963:9001', fecha: '1963-02-05', es: 'Sentencia inventada.#Uno contra Dos.#Asunto 9001-62.' },
  '61964CJ9006': { ecli: 'ECLI:EU:C:1964:9006', fecha: '1964-07-15', en: 'Made-up judgment.#Case 9006/64.' },
  '61962CJ9028': { ecli: 'ECLI:EU:C:1963:9028', fecha: '1963-03-27', es: 'Sentencia inventada.#Asuntos acumulados 9028 a 9030-62.' },
  '61970CJ9040': { ecli: 'ECLI:EU:C:1971:9040', fecha: '1971-01-01', es: 'Sentencia inventada que nombra el 9041/70.#Asunto 9049-70.' },
  '61971CJ9050': { ecli: 'ECLI:EU:C:1972:9050', fecha: '1972-01-01', es: 'Inventada una.#Asuntos acumulados 9050 y 9052-71.' },
  '61971CJ9051': { ecli: 'ECLI:EU:C:1972:9051', fecha: '1972-01-02', es: 'Inventada dos.#Asuntos acumulados 9051 y 9052-71.' },
  '61975CO9060': { ecli: 'ECLI:EU:C:1975:9060', fecha: '1975-01-01', es: 'Auto inventado.#Asunto 9060-75 R.' },
  '62025CJ9029': { ecli: 'ECLI:EU:C:2026:9029', fecha: '2026-01-15', es: 'Sentencia inventada.#Asunto C-9029/25.' },
};
const filaObra = (c, o) => ({ celex: c, w: `http://x/${c}`, ecli: o.ecli, fecha: o.fecha, lang: L + (o.es ? 'SPA' : 'ENG'), titulo: o.es || o.en });

// --- BOE y BOPV ------------------------------------------------------------------------
const documento = (id, depCodigo, dep, rango, texto) => `<?xml version="1.0"?><documento><metadatos><identificador>${id}</identificador><departamento codigo="${depCodigo}">${dep}</departamento><rango>${rango}</rango><titulo>Inventado</titulo><url_pdf>https://www.boe.es/${id}.pdf</url_pdf></metadatos><analisis></analisis><texto><p>${texto}</p></texto></documento>`;
const BOE = {
  'BOE-A-2046-1': documento('BOE-A-2046-1', '1410', 'Tribunal Constitucional', 'Sentencia', 'Fundamentos inventados.'),
  'BOE-A-2046-2': documento('BOE-A-2046-2', '9999', 'Ministerio Inventado', 'Real Decreto Legislativo', 'Artículo 1.'),
  'BOE-A-2046-3': documento('BOE-A-2046-3', '1410', 'Tribunal Constitucional', 'Resolución', 'Mesa de contratación.'),
};
const acto = (mes, n, materia, html) => ({
  id: `2016/${mes}/${n}`, name: `ORDEN de 4 de mayo de 2016, del Consejero Inventado, ${materia}`, normativeRange: 'ORDEN', state: 'Vigente',
  disposalDate: '2016-05-03T22:00:00Z', publishDate: '2016-05-09T22:00:00Z', themes: [], _links: { self: { href: `https://api.euskadi.eus/bopv/administrative-acts/2016/${mes}/${n}` } }, text: { content: html },
});
const ACTOS_BOPV = [
  acto(5, 1, 'por la que se convocan ayudas a la pesca', '<p>Preámbulo: según el artículo 30.4 de la Ley Orgánica 1/2046.</p><p>Artículo 3 bis Otro.</p><p>Artículo 30.4 de la Ley Orgánica 1/2046, citado al empezar.</p><p>Artículo 1 Objeto.</p><p>El del acto.</p><p>El artículo 8 del Decreto inventado queda redactado así:</p><div>   Artículo 8 Ajeno.</div><p>Artículo segundo Cierre.</p>'),
  acto(6, 2, 'por la que se convocan ayudas a la pesca de bajura inventada', '<p>Artículo único Convocatoria.</p>'),
];

// --- Transporte --------------------------------------------------------------------------
const consultas = [];
const EN_INGLES = new Set(['02046L0022-20150101']);
let interceptar = null; // (consulta | ruta) → respuesta, o undefined para seguir
const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'boe-r2-test-'));
const filas = (xs) => ({ status: 200, headers: {}, body: JSON.stringify({ results: { bindings: xs.map((f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined).map(([k, v]) => [k, { value: v }]))) } }) });
const conFin = (c, base) => { const f = ACTOS[c].fin || ['9999-12-31']; return f.map((fin) => ({ ...base, fin })); };
function sparql(q) {
  if (/bif:contains '"C-/.test(q)) {
    const frases = [.../bif:contains '([^']+)'/.exec(q)[1].matchAll(/"([^"]+)"/g)].map((x) => x[1].replace(/\W+/g, ' '));
    return filas(Object.entries(OBRAS).filter(([, o]) => frases.some((f) => (o.es || o.en).replace(/\W+/g, ' ').includes(f))).map(([c, o]) => filaObra(c, o)));
  }
  if (/bif:contains/.test(q)) return filas(['32046L0010', '32046L0011'].map((c) => ({ celex: c, por: 'es', titulo: c, fecha: '2046-01-01', vigor: '1', fin: ACTOS[c].fin.join(' ') })));
  const celexes = [...q.matchAll(/"([036]\d{4}[A-Z]{1,2}\d{4}(?:-\d{8})?)"\^\^/g)].map((x) => x[1]);
  if (/annotatedTarget/.test(q)) {
    return filas(celexes.flatMap((c) => (ACTOS[c].deroga || []).flatMap((d) => Array.from({ length: ACTOS[c].modifica || 1 }, (_, i) => ({ celex: c, ...d, modifica: ACTOS[c].modifica ? `http://x/${i}` : undefined })))));
  }
  if (/manifestation_type/.test(q)) return filas((DOCS[celexes[0]] && /SPA/.test(q)) || (EN_INGLES.has(celexes[0]) && /ENG/.test(q)) ? [{ e: `http://publications.europa.eu/resource/cellar/${Buffer.from(celexes[0]).toString('hex')}.0001`, tipo: 'xhtml' }] : []);
  if (/act_consolidated_based_on/.test(q)) return filas((ACTOS[celexes[0]].versiones || []).map((celex) => ({ celex })));
  if (/resource_legal_amends_resource_legal/.test(q)) return filas((ACTOS[celexes[0]].modificada || []).map((celex) => ({ celex })));
  if (/VALUES \?celex/.test(q)) return filas(celexes.filter((c) => OBRAS[c]).map((c) => filaObra(c, OBRAS[c])));
  const a = ACTOS[celexes[0]];
  return filas(a ? conFin(celexes[0], { lang: `${L}SPA`, titulo: `Directiva inventada ${celexes[0]}`, fecha: a.fecha || '2046-01-01', vigor: a.vigor || '1' }) : []);
}
m.configurar({
  cacheDir,
  esperaReintentoUE: 0,
  transporte: async ({ host, path: ruta }) => {
    const u = new URL(`https://${host}${ruta}`);
    const q = u.searchParams.get('query');
    if (q) consultas.push(q);
    const r = interceptar && interceptar(q || ruta);
    if (r) return r;
    if (host === 'publications.europa.eu') {
      if (q) return sparql(q);
      return { status: 200, headers: {}, body: DOCS[Buffer.from(/cellar\/([0-9a-f]+)\./.exec(ruta)[1], 'hex').toString()] };
    }
    if (host === 'www.boe.es') return { status: 200, headers: {}, body: BOE[u.searchParams.get('id')] || '<?xml version="1.0"?><error><descripcion>Documento con referencia desconocida.</descripcion></error>' };
    const [, mes, n] = /administrative-acts\/\d+\/(\d+)(?:\/(\d+))?/.exec(u.pathname);
    const delMes = ACTOS_BOPV.filter((x) => x.id.startsWith(`2016/${mes}/`));
    const uno = n && delMes.find((x) => x.id.endsWith(`/${n}`));
    return { status: 200, headers: {}, body: JSON.stringify(n ? uno : { totalItems: delMes.length, totalPages: 1, currentPage: 1, items: delMes }) };
  },
});
const olvidar = () => { m.configurar({ vaciarCacheMemoria: true }); fs.rmSync(cacheDir, { recursive: true, force: true }); };
const ue = (c, a) => m.verificarCitaUE(c, a);
const numeros = async (c) => (await m.indiceNormaUE(c)).articulos.map((a) => a.numero).join(',');

(async () => {
  console.log('\nA6) Una nota al pie dentro del texto insertado no corta el artículo');
  let r = await m.textoArticuloUE('32046L0001', '1');
  ok(/Nota del texto insertado/.test(r.texto) && /Texto ajeno dos/.test(r.texto) && r.texto.endsWith('Final del artículo uno.'), 'el artículo llega entero');
  ok(!/<|Destinatarios|Nota del acto/.test(r.texto), 'sin restos de etiquetas ni lo que viene después');
  r = await m.textoArticuloUE('32046L0004', '4');
  ok(r.texto.endsWith('Citado.»'), 'consolidado: un capítulo entrecomillado tampoco lo corta');
  r = await m.textoArticuloUE('32046L0002', '1');
  ok(/CAPÍTULO II BIS/.test(r.texto) && r.texto.endsWith('Ajeno dos.».'), 'sin contenedores: entero, y termina en el capítulo propio');

  console.log('\nA7) Los artículos que un acto inserta en otra norma no son suyos');
  igual(await numeros('32046L0001'), '1,2', 'índice del modificativo');
  igual(await numeros('32046L0002'), '1,2', 'sin contenedores');
  igual(await numeros('32046L0003'), '1,2', 'HTML antiguo');
  igual(await numeros('32046L0004'), '4,4 nonies', 'consolidado: los propios, todos');
  for (const [c, a] of [['32046L0001', '16 bis'], ['32046L0001', '16 ter'], ['32046L0002', '7 ter'], ['32046L0003', '5 bis'], ['32046L0004', '19 bis']]) {
    r = await ue(c, a);
    ok(r.estado === 'ARTICULO_NO_ENCONTRADO' && /inserta o sustituye en otra norma/.test(r.detalle), `${c}, ${a}: no encontrado, y dice por qué (${r.estado})`);
  }
  r = await ue('32046L0001', '9');
  ok(r.estado === 'ARTICULO_NO_ENCONTRADO' && !/otra norma/.test(r.detalle), 'uno que no está, sin esa explicación');
  igual((await ue('32046L0004', '4 nonies')).texto, 'Cuatro nonies.', '«4 nonies» no es el 4');
  igual((await ue('32046L0001', '2 nonies')).estado, 'ARTICULO_NO_ENCONTRADO', '«2 nonies» tampoco es el 2');

  console.log('\nA8) Vigencia: varias fechas de fin y derogaciones parciales');
  r = await ue('32046L0010', '1');
  ok(r.estado === 'NORMA_NO_VIGENTE' && r.en_vigor === false && r.en_vigor_segun_cellar === true && r.fin_de_vigencia === '19/11/2020' && r.derogada_por === '32046L0099', `derogada entera: ${r.estado}, y se dice lo que marca CELLAR`);
  ok(/aún marca este acto como en vigor/.test(r.aviso_vigencia) && r.texto === 'Uno.', 'con aviso y con el texto');
  igual((await m.fichaNormaUE('32046L0010')).estado, 'NORMA_NO_VIGENTE', 'también la ficha');
  r = await ue('32046L0011', '1');
  ok(r.estado === 'OK' && r.en_vigor === true && r.fin_de_vigencia === null && !r.aviso_vigencia, `con un solo artículo derogado sigue en vigor (${r.estado})`);
  r = await ue('32046L0012', '1');
  ok(r.estado === 'ESTADO_INCIERTO' && r.en_vigor === true && /puede ser solo parcial/.test(r.aviso_vigencia), `si modifica varios actos, no se afirma ni una cosa ni la otra (${r.estado})`);
  igual((await ue('32046L0012')).estado, 'ESTADO_INCIERTO', 'tampoco sin artículo');
  r = await ue('32046L0013', '1');
  ok(r.estado === 'OK' && r.fin_de_vigencia === '09/07/2098', 'derogación futura: en vigor, con su fecha');
  igual((await ue('32046L0014', '1')).estado, 'NORMA_NO_VIGENTE', 'única fecha de fin, ya pasada');
  r = await ue('32046L0015', '1');
  ok(r.estado === 'NORMA_NO_VIGENTE' && r.fin_de_vigencia === '19/07/2025', `no vigente: la última fecha, no la primera (${r.fin_de_vigencia})`);
  const b = (await m.buscarNormasUE({ texto_es: 'inventada' })).normas;
  ok(b[0].en_vigor === false && b[0].derogada_por === '32046L0099' && b[1].en_vigor === true && b[1].fin_de_vigencia === null, 'la búsqueda dice lo mismo');

  console.log('\nA10) Una respuesta incompleta de CELLAR no se cree a la primera ni se guarda');
  const soloDuplicada = filas([{ celex: '62025CJ9029', w: 'http://x/dup', dni: '1' }]);
  let veces = 0;
  olvidar();
  interceptar = (q) => (/VALUES \?celex/.test(q) && ++veces === 1 ? soloDuplicada : undefined);
  igual((await m.resolverReferenciaTJUE('C-9029/25')).estado, 'OK', 'se repite y se encuentra');
  olvidar();
  interceptar = (q) => (/VALUES \?celex/.test(q) ? soloDuplicada : /bif:contains/.test(q) ? filas([]) : undefined);
  igual((await m.resolverReferenciaTJUE('C-9029/25')).estado, 'NO_RESUELTA', 'si insiste, NO_RESUELTA');
  interceptar = null;
  m.configurar({ vaciarCacheMemoria: true });
  igual((await m.resolverReferenciaTJUE('C-9029/25')).estado, 'OK', 'pero no queda en disco: a la siguiente, bien');
  olvidar();
  interceptar = (q) => (/manifestation_type/.test(q) ? filas([]) : undefined);
  igual((await ue('32046L0010', '1')).estado, 'IDIOMA_NO_DISPONIBLE', 'sin documento');
  interceptar = null;
  m.configurar({ vaciarCacheMemoria: true });
  igual((await ue('32046L0010', '1')).estado, 'NORMA_NO_VIGENTE', 'documentoUE: el vacío tampoco se guarda');
  for (const [cuerpo, status, re] of [['', 202, /limitando las consultas/], ['<html><body><p class="oj-ti-art">Artículo 1</p>', 200, /incompleto/]]) {
    olvidar();
    interceptar = (x) => (/^\/resource\/cellar/.test(x) ? { status, headers: {}, body: cuerpo } : undefined);
    const e = await ue('32046L0010', '1').then((x) => x.estado, (x) => x.message);
    interceptar = null;
    m.configurar({ vaciarCacheMemoria: true });
    ok(re.test(e) && (await ue('32046L0010', '1')).texto === 'Uno.', `texto ${status === 202 ? 'frenado por el cortafuegos' : 'a medias'}: error explícito y no se guarda`);
  }

  console.log('\nB15) Si CELLAR no da la última versión consolidada, la anterior o el original, diciéndolo');
  olvidar();
  r = await ue('32046L0020', '1');
  ok(r.estado === 'OK' && r.texto === 'Uno.' && r.version_celex === '32046L0020' && /es la inicial/.test(r.aviso_version) && r.version_comprobada === undefined, `única versión y sin modificaciones: el original, con aviso (${r.estado})`);
  ok(r.version === 'texto original publicado en el DOUE' && !/No hay versión consolidada/.test(r.nota_version), 'y no dice que no haya versión consolidada');
  r = await ue('32046L0021', '1');
  ok(r.estado === 'TEXTO_SIN_COMPROBAR' && r.texto === 'Uno anterior.' && r.version_celex === ANTERIOR && r.version_comprobada === false, `hay una anterior: su texto, sin darlo por bueno (${r.estado})`);
  ok(/02046L0021-20150101/.test(r.aviso_version) && /responde a veces incompleto/.test(r.aviso_version) && /no es la última/.test(r.nota_version), 'dice cuál falta y cuál se muestra');
  igual((await ue('32046L0021', '7')).estado, 'TEXTO_SIN_COMPROBAR', 'un artículo que falta puede estar en la versión que no se ha visto');
  igual((await m.textoArticuloUE('32046L0021', '1')).estado, 'OK', 'la lectura del artículo sigue dando el texto');
  r = await ue('32046L0022', '1');
  ok(r.estado === 'TEXTO_SIN_COMPROBAR' && /La última sí está en inglés/.test(r.aviso_version) && r.texto === 'Uno.', 'la única es posterior: el original, y dice que en inglés sí está');
  igual((await ue('32046L0023', '1')).estado, 'TEXTO_SIN_COMPROBAR', 'inicial, pero consta una modificación: sin comprobar');
  r = await ue('32046L0024', '1');
  ok(r.estado === 'IDIOMA_NO_DISPONIBLE' && /ni en castellano ni en inglés/.test(r.detalle) && !/Puedes pedirlo/.test(r.detalle), 'sin texto en ningún idioma: no aconseja pedirlo en el otro');
  EN_INGLES.add('02046L0024-20100120');
  olvidar();
  igual((await ue('32046L0024', '1')).detalle, 'CELLAR no tiene el texto consolidado de 02046L0024-20100120 en castellano. Puedes pedirlo en inglés ("en").', 'solo si está de verdad en el otro');

  console.log('\nA14) boe_tc_texto_sentencia solo da resoluciones del Tribunal Constitucional');
  r = await m.sentenciaTC('BOE-A-2046-1');
  ok(r.estado === 'OK' && r.texto === 'Fundamentos inventados.', 'una sentencia, sí');
  for (const [id, que] of [['BOE-A-2046-2', 'una ley'], ['BOE-A-2046-3', 'una resolución administrativa del propio TC'], ['BOE-A-2046-9', 'un id que no existe'], ['cualquier cosa', 'algo que no es un id']]) {
    r = await m.sentenciaTC(id);
    ok(r.estado === 'NO_RESUELTA' && r.detalle && !r.texto && !r.url, `${que}: NO_RESUELTA, sin texto ni enlace`);
  }
  ok(await m.textoSentenciaTC('BOE-A-2046-9').then(() => false, (e) => e.status === 404), 'textoSentenciaTC (la usa la app): un id inexistente es un 404');

  console.log('\nA15) BOPV: solo vale el artículo que encabeza párrafo');
  const pesca = 'Orden de 4 de mayo de 2016, del Consejero Inventado, por la que se convocan ayudas a la pesca';
  for (const a of ['30', '30.4', '3', '8']) igual((await m.verificarCitaEuskadi(pesca, a)).estado, 'ARTICULO_NO_ENCONTRADO', `art. ${a}: citado, bis o de otra norma`);
  r = await m.verificarCitaEuskadi(pesca, '1');
  ok(r.estado === 'OK' && r.texto.startsWith('Artículo 1 Objeto.'), 'el artículo 1, sí');
  ok((await m.verificarCitaEuskadi(pesca, '2')).texto.startsWith('Artículo segundo'), '«Artículo segundo» es el 2');
  igual((await m.verificarCitaEuskadi(pesca, '3 bis')).estado, 'OK', 'y el 3 bis');
  r = await m.verificarCitaEuskadi(`${pesca} de bajura inventada`, 'único');
  ok(r.norma_id === '2016/6/2' && r.estado === 'OK', `otra orden de la misma fecha publicada al mes siguiente: la que contiene todo lo citado (${r.norma_id})`);

  console.log('\nB1) Asuntos anteriores a 1989, sin la «C-»');
  for (const [ref, celex] of [['C-9001/62', '61962CJ9001'], ['asunto 9001/62', '61962CJ9001'], ['Asunto 9001-62', '61962CJ9001'], ['9006/64', '61964CJ9006'], ['asunto 9028/62', '61962CJ9028'], ['asunto 9030/62', '61962CJ9028']]) {
    r = await m.resolverReferenciaTJUE(ref);
    igual(r.obra && r.obra.celex, celex, ref);
  }
  igual((await m.resolverReferenciaTJUE('asunto 9040/70')).estado, 'NO_RESUELTA', 'el título nombra otro asunto: no se da por bueno el CELEX');
  igual((await m.resolverReferenciaTJUE('asunto 9060/75')).estado, 'OK', 'medidas provisionales, citadas sin la «R»');
  r = await m.resolverReferenciaTJUE('asunto 9052/71');
  ok(r.estado === 'AMBIGUA' && r.alternativas.length === 2, `dos sentencias con ese asunto: AMBIGUA (${r.estado})`);
  igual(m.asuntoDeTituloTJUE(OBRAS['61962CJ9028'].es), '9028 a 9030-62', 'acumulados: se enseñan todos');
  ok(m.esCitaTJUE('asunto 9006/64') && !m.esCitaTJUE('9006/64') && !m.esCitaTJUE('asunto 9006/93'), '«9006/64» a secas puede ser una norma; desde 1990 hace falta la letra');

  fs.rmSync(cacheDir, { recursive: true, force: true });
  console.log(fallos ? `\n=== ${fallos} FALLO(S) ===` : '\n=== TODO CORRECTO ===');
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
