'use strict';
// Prueba de los manejadores IPC sin Electron y sin red: transporte simulado + caché temporal.
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const nucleo = require('../../server/nucleo.js');
const { crearManejadores, urlPermitida, textoCopiable } = require('../manejadores.js');
const I18N = require('../renderer/i18n.js');
const TEXTOS = require('../renderer/textos-es.js');
// Fase 2 (idiomas): los manejadores devuelven claves; se comprueba la clave y, donde importa la redacción, su texto en castellano.
const es = (m) => I18N.crear('es', { es: TEXTOS }).mensaje(m);
const clave = (m) => (m && typeof m === 'object' ? m.clave : undefined);
const AVISO_APP = (f) => TEXTOS[`aviso.${f}`];
const { problemasPantalla, registrar } = require('./pantalla.js');
const salidas = [];

let fallos = 0;
const ok = (c, m) => { if (!c) { fallos++; console.log('  FALLO: ' + m); } else console.log('  ok: ' + m); };

const llamadas = [];
const FICHA = { data: [{ identificador: 'BOE-A-2015-11430', titulo: 'Real Decreto Legislativo 2/2015', rango: { texto: 'Real Decreto Legislativo' }, numero_oficial: '2/2015', fecha_disposicion: '20151023', fecha_publicacion: '20151024', estatus_derogacion: 'N', url_eli: 'https://www.boe.es/eli/es/rdlg/2015/10/23/2/con', url_html_consolidada: 'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430' }] };
const BUSQUEDA = { data: [{ identificador: 'BOE-A-2015-11430', titulo: 'Texto refundido del Estatuto de los Trabajadores', rango: { texto: 'Real Decreto Legislativo' }, numero_oficial: '2/2015', fecha_publicacion: '20151024', vigencia_agotada: 'N', url_eli: 'https://www.boe.es/eli/x', url_html_consolidada: 'https://www.boe.es/y' }] };
const DEROGADA = { data: [{ identificador: 'BOE-A-2000-1', titulo: 'Ley 1/2000, de prueba derogada', rango: { texto: 'Ley' }, numero_oficial: '1/2000', fecha_publicacion: '20000108', estatus_derogacion: 'S', fecha_derogacion: '20200101', url_eli: 'https://www.boe.es/eli/z', url_html_consolidada: 'https://www.boe.es/buscar/act.php?id=BOE-A-2000-1' }] };
const ACTO_BOPV = { id: '2026/05/100', name: 'ORDEN de 4 de mayo de 2026, del Departamento de Educación, de prueba.', normativeRange: 'ORDEN', state: 'Vigente', publishDate: '2026-05-10T22:00:00Z', disposalDate: '2026-05-03T22:00:00Z', issuingBody: 'Gobierno Vasco', department: 'Educación', themes: [{ name: 'EDUCACION' }], _links: { self: { href: 'https://api.euskadi.eus/bopv/administrative-acts/2026/05/100?lang=SPANISH' } }, downloadable: [{ format: 'pdf', url: 'https://www.euskadi.eus/bopv2/datos/2026/05/2600100a.pdf' }], text: { content: '<p>Artículo 1. Objeto.</p><p>Texto de prueba.</p>' } };
const SUMARIO_TC = { data: { sumario: { diario: [{ seccion: [{ codigo: '1', departamento: [] }, { codigo: 'T', departamento: { codigo: '1410', texto: { epigrafe: { nombre: 'Sentencias', item: [{ identificador: 'BOE-A-2026-14759', titulo: 'Pleno. Sentencia de prueba sobre amnistía.', url_html: 'https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-14759' }, { identificador: 'BOE-A-2026-14760', titulo: 'Pleno. Sentencia de prueba sobre paisaje.', url_html: 'https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-14760' }] } } } }] }] } } };
const XML_TC = '<documento><metadatos><identificador>BOE-A-2026-14759</identificador><titulo>Pleno. Sentencia de prueba.</titulo><departamento codigo="1410">Tribunal Constitucional</departamento><rango codigo="1240">Sentencia</rango><fecha_publicacion>20260707</fecha_publicacion><url_pdf>https://www.boe.es/boe/dias/2026/07/07/pdfs/BOE-A-2026-14759.pdf</url_pdf></metadatos><analisis><materias><materia>Amnistía</materia></materias><referencias><anteriores><anterior referencia="BOE-A-2024-11776"><palabra>DECLARA</palabra><texto>no es el cuerpo</texto></anterior></anteriores></referencias></analisis><texto><p>Antecedentes de prueba.</p></texto><texto><p>Fallo de prueba.</p></texto></documento>';
const XML_NO_TC = '<documento><metadatos><identificador>BOE-A-2015-11430</identificador><departamento codigo="7723">Jefatura del Estado</departamento></metadatos><texto><p>Ley.</p></texto></documento>';
// BORME: formato real (18/10/2026) con empresas y personas INVENTADAS.
const itemBorme = (id, titulo) => ({ identificador: id, titulo, url_pdf: { pagina_inicial: '1', pagina_final: '2', texto: `https://www.boe.es/borme/dias/2026/07/07/pdfs/${id}.pdf` }, url_html: `https://www.boe.es/diario_borme/txt.php?id=${id}`, url_xml: `https://www.boe.es/diario_borme/xml.php?id=${id}` });
const SUMARIO_BORME = { data: { sumario: { diario: { numero: '9', seccion: [
  { codigo: 'A', nombre: 'SECCIÓN PRIMERA. Empresarios. Actos inscritos', item: [itemBorme('BORME-A-2026-9-28', 'MADRID'), itemBorme('BORME-A-2026-9-08', 'BARCELONA'), itemBorme('BORME-A-2026-9-99', 'ÍNDICE ALFABÉTICO DE SOCIEDADES')] },
  { codigo: 'C', nombre: 'SECCIÓN SEGUNDA. Anuncios y avisos legales', apartado: { codigo: '002', nombre: 'CONVOCATORIAS DE JUNTAS', item: itemBorme('BORME-C-2026-77', 'EJEMPLOS INVENTADOS, S.A.') } },
] } } } };
const xmlBorme = (id, titulo, sec, cuerpo) => `<?xml version="1.0" encoding="UTF-8"?><documento fecha_actualizacion="20260707T071825Z"><metadatos><identificador>${id}</identificador><titulo>${titulo}</titulo><seccion codigo="${sec}">S</seccion><departamento>CONVOCATORIAS DE JUNTAS</departamento><fecha_publicacion>20260707</fecha_publicacion><url_pdf>https://www.boe.es/borme/dias/2026/07/07/pdfs/${id}.pdf</url_pdf></metadatos><texto>${cuerpo}</texto></documento>`;
const XML_BORME = {
  'BORME-A-2026-9-28': xmlBorme('BORME-A-2026-9-28', 'MADRID', 'A', '<p class="articulo">1 - EJEMPLOS INVENTADOS SA.</p><p class="parrafo">Nombramientos. Adm. Unico: PERSONA FICTICIA.</p><p class="articulo">2 - OTRA FICTICIA SL.</p><p class="parrafo">Ceses. Adm. Unico: PERSONA AJENA.</p>'),
  'BORME-A-2026-9-99': xmlBorme('BORME-A-2026-9-99', 'ÍNDICE ALFABÉTICO DE SOCIEDADES', 'A', '<table><tbody><tr><td>EJEMPLOS INVENTADOS SA.</td><td><p>BORME-A-2026-9-28</p></td><td>(1)</td></tr><tr><td>OTRA FICTICIA SL.</td><td><p>BORME-A-2026-9-28</p></td><td>(2)</td></tr></tbody></table>'),
  'BORME-C-2026-77': xmlBorme('BORME-C-2026-77', 'EJEMPLOS INVENTADOS, S.A.', 'C', '<p class="parrafo">Se convoca junta general.</p>'),
};
// Unión Europea (CELLAR): respuestas SPARQL y XHTML con textos INVENTADOS.
const UE_EXPRESION = '/resource/cellar/0a1b2c3d-0000.0006';
const sparql = (filas) => ({ results: { bindings: filas.map((f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, { value: v }]))) } });
const LENGUA = 'http://publications.europa.eu/resource/authority/language/';
const XHTML_UE = '<html><body><p class="title-article-norm">Artículo 6</p><p class="stitle-article-norm">Rótulo inventado</p><p class="norm">Texto inventado del artículo seis.</p><p class="title-article-norm">Artículo 7</p><p class="norm">Otro texto inventado.</p></body></html>';
// Meses de 2024 del BOPV (actos inventados): 3 = 120 en tres páginas; 4 = más de 20 páginas; 6 = falla la segunda.
function mesBopv(mes, pagina, j) {
  const total = { 3: 120, 4: 1500, 6: 80, 8: 0 }[mes];
  if (total === undefined) return { status: 404, headers: {}, body: '' };
  if (mes === 6 && pagina === 2) return { status: 500, headers: {}, body: 'fallo inventado' };
  const n = Math.max(0, Math.min(50, total - (pagina - 1) * 50));
  const items = Array.from({ length: n }, (_, i) => {
    const k = (pagina - 1) * 50 + i + 1;
    return { ...ACTO_BOPV, id: `2024/${mes}/${k}`, name: k === 110 ? 'ORDEN inventada sobre Pesca' : `ORDEN inventada número ${k}`, themes: [{ name: k === 60 ? 'ACUICULTURA' : 'EDUCACION' }] };
  });
  return j({ totalItems: total, totalPages: Math.ceil(total / 50), currentPage: pagina, items });
}

function cellar(p) {
  if (p === UE_EXPRESION) return { status: 303, headers: { location: `http://publications.europa.eu${UE_EXPRESION}.03/DOC_1` }, body: '' };
  if (p === `${UE_EXPRESION}.03/DOC_1`) return { status: 200, headers: {}, body: XHTML_UE };
  if (!p.startsWith('/webapi/rdf/sparql?query=')) return { status: 404, headers: {}, body: '' };
  const q = decodeURIComponent(p.split('query=')[1]);
  const j = (filas) => ({ status: 200, headers: {}, body: JSON.stringify(sparql(filas)) });
  if (q.includes('bif:contains')) {
    return j(q.includes('"inexistente"') ? [] : [{ celex: '32016R0679', por: 'es', titulo: 'Reglamento inventado de prueba', fecha: '2016-04-27', vigor: '1' }]);
  }
  if (q.includes('32099R9999')) return { status: 500, headers: {}, body: 'fallo inventado' };
  if (q.includes('manifestation_manifests_expression')) {
    return j(q.includes(`${LENGUA}SPA`) ? [{ e: `http://publications.europa.eu${UE_EXPRESION}`, tipo: 'xhtml' }] : []);
  }
  if (!q.includes('32016R0679')) return j([]);
  if (q.includes('act_consolidated_based_on_resource_legal')) return j([{ celex: '02016R0679-20160504' }]);
  if (q.includes('resource_legal_amends_resource_legal')) return j([]);
  return j([{ lang: `${LENGUA}SPA`, titulo: 'Reglamento inventado de prueba', fecha: '2016-04-27', vigor: '1' }]);
}

const TEXTO = `<response><data><bloque id="a1" tipo="precepto" titulo="Artículo 1"><version id_norma="BOE-A-2015-11430" fecha_publicacion="20151024" fecha_vigencia="20151024"><p class="parrafo">Texto del artículo uno.</p></version></bloque></data></response>`;

nucleo.configurar({
  cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'boe-app-test-')),
  transporte: async ({ host, path: p }) => {
    llamadas.push({ host, p });
    const j = (o) => ({ status: 200, headers: {}, body: JSON.stringify(o) });
    if (host === 'publications.europa.eu') return cellar(p);
    if (host === 'api.euskadi.eus') {
      if (p.startsWith('/bopv/administrative-acts/2026/5/100')) return j(ACTO_BOPV);
      if (p.startsWith('/bopv/administrative-acts/2026/5?') || p.startsWith('/bopv/administrative-acts/2026?')) {
        return j({ totalItems: 1, totalPages: 1, currentPage: 1, items: [ACTO_BOPV] });
      }
      if (p.startsWith('/bopv/administrative-acts/2026/')) return j({ totalItems: 0, totalPages: 0, currentPage: 1, items: [] });
      const mes = /^\/bopv\/administrative-acts\/2024\/(\d+)\?currentPage=(\d+)&itemsOfPage=50&/.exec(p);
      if (mes) return mesBopv(Number(mes[1]), Number(mes[2]), j);
      return { status: 404, headers: {}, body: '' };
    }
    if (p.startsWith('/datosabiertos/api/borme/sumario/')) {
      return p.endsWith('/20260707') ? j(SUMARIO_BORME) : { status: 404, headers: {}, body: '' };
    }
    if (p.startsWith('/diario_borme/xml.php')) {
      const id = decodeURIComponent(p.split('id=')[1] || '');
      return { status: 200, headers: {}, body: XML_BORME[id] || '<?xml version="1.0"?><error><descripcion>Documento con referencia desconocida.</descripcion></error>' };
    }
    if (p.startsWith('/datosabiertos/api/boe/sumario/')) {
      return p.endsWith('/20260707') ? j(SUMARIO_TC) : { status: 404, headers: {}, body: '' };
    }
    if (p.startsWith('/diario_boe/xml.php')) {
      if (p.endsWith('BOE-A-2026-14759')) return { status: 200, headers: {}, body: XML_TC };
      if (p.endsWith('BOE-A-2015-11430')) return { status: 200, headers: {}, body: XML_NO_TC };
      return { status: 404, headers: {}, body: '' };
    }
    if (p.includes('/id/BOE-A-9999-1/')) return { status: 404, headers: {}, body: '' };
    if (p.includes('/id/BOE-A-2000-1/metadatos')) return j(DEROGADA);
    if (p.endsWith('/metadatos')) return j(FICHA);
    if (p.endsWith('/analisis')) return j({ data: [{ analisis: { materias: [{ materia: { texto: 'Trabajo' } }], referencias: { posteriores: [{ posterior: [{ id_norma: 'BOE-A-2020-1', relacion: { texto: 'SE MODIFICA' }, texto: 'el art. 1' }] }] } } }] });
    if (p.endsWith('/texto')) return { status: 200, headers: {}, body: TEXTO };
    const dq = decodeURIComponent(p);
    if (dq.includes('numero_oficial:\\"1/2000\\"')) return j(DEROGADA);
    if (p.includes('query=') && (dq.includes('Estatuto') || dq.includes('2/2015'))) return j(BUSQUEDA);
    if (p.includes('query=')) return j({ data: '' });
    if (p.includes('?limit=')) return j(BUSQUEDA);
    return { status: 500, headers: {}, body: 'inesperado ' + p };
  },
});

/* ---------- Cita suelta y contador «sin comprobar» (app 0.4.0) ---------- */

// Transporte propio (va la última: sustituye al de arriba), con un interruptor de «BOE caído».
async function pruebasCitaSuelta(m) {
  console.log('\n9) cita suelta y contador «sin comprobar»');
  const norma = (id, titulo, numero) => ({ identificador: id, titulo, rango: { texto: 'Ley' }, numero_oficial: numero, fecha_publicacion: '20010108', estatus_derogacion: 'N', fecha_actualizacion: '20260101T000000Z', url_html_consolidada: `https://www.boe.es/buscar/act.php?id=${id}` });
  const GEMELAS = [norma('BOE-A-2001-11', 'Ley 7/2001, de la primera materia inventada', '7/2001'), norma('BOE-A-2001-12', 'Ley 7/2001, de la segunda materia inventada', '7/2001')];
  const peticiones = [];
  let boeCaido = false;
  nucleo.configurar({
    cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'boe-app-test-suelta-')),
    vaciarCacheMemoria: true,
    transporte: async ({ host, path: p }) => {
      peticiones.push(host + p);
      const j = (o) => ({ status: 200, headers: {}, body: JSON.stringify(o) });
      if (host === 'api.euskadi.eus') return j({ totalItems: 0, totalPages: 0, currentPage: 1, items: [] });
      if (p.endsWith('/metadatos')) {
        if (boeCaido) return { status: 503, headers: {}, body: '' };
        return j({ data: [GEMELAS.find((g) => p.includes(g.identificador)) || { ...FICHA.data[0], fecha_actualizacion: '20260101T000000Z' }] });
      }
      if (p.endsWith('/texto')) return { status: 200, headers: {}, body: TEXTO };
      if (p.includes('query=')) return j({ data: decodeURIComponent(p).includes('7/2001') ? GEMELAS : '' });
      return { status: 500, headers: {}, body: 'inesperado ' + p };
    },
  });
  const una = async (cita) => m.verificarCitaSuelta({ cita });

  let r = await una('art. 1 ET');
  const f = r.citas && r.citas[0];
  ok(r.estado === 'OK' && r.citas.length === 1 && f.estado === 'OK' && f.correcta, 'art. 1 ET: una fila OK');
  ok(f.texto.includes('Texto del artículo uno') && f.version_desde === '24/10/2015' && f.articulo_titulo === 'Artículo 1', 'texto literal, versión vigente desde y artículo');
  ok(f.fuente === 'BOE · legislación consolidada' && f.fuente_clave === 'boe' && clave(f.aviso) === 'aviso.boe' && f.procedencia.id === 'BOE-A-2015-11430' && r.consultado, 'fuente, aviso y procedencia');

  r = await una('art. 999 ET');
  ok(r.citas[0].estado === 'ARTICULO_NO_ENCONTRADO' && !r.citas[0].texto, 'artículo inexistente: sin texto');
  r = await una('arts. 1 y 999 ET');
  ok(r.citas.length === 2 && !r.truncado, 'una enumeración da una fila por artículo');

  r = await una('art. 3 de la Ley 9/2099');
  ok(r.estado === 'OK' && r.citas.length === 1 && r.citas[0].estado === 'NO_RESUELTA', 'NO_RESUELTA en una sola fila (no se repite como «Ley 9/2099»)');
  ok(r.citas[0].aviso === null && r.citas[0].procedencia === null && !r.citas[0].texto && clave(r.nota) === 'cita.nota_no_resuelta', 'sin procedencia, aviso ni texto inventados; con la nota');

  r = await una('art. 1 Ley 7/2001');
  const amb = r.citas[0];
  ok(r.citas.length === 1 && amb.estado === 'AMBIGUA' && amb.alternativas.length === 2, 'AMBIGUA con sus alternativas');
  ok(!amb.texto && !amb.norma_id && !amb.correcta, 'AMBIGUA: no elige norma ni da texto');
  r = await una('Ley 7/2001');
  ok(r.citas.length === 1 && r.citas[0].estado === 'AMBIGUA', 'una norma sin artículo también se comprueba');

  const n0 = peticiones.length;
  r = await una('cuánto dura la jornada');
  ok(r.estado === 'SIN_CITA' && clave(r.detalle) === 'cita.no_reconocida' && !r.citas, 'sin cita reconocible: estado explícito');
  ok((await una('art 1 ET')).estado === 'SIN_CITA', '«art» sin punto no se reconoce y se dice');
  r = await una('art. 34');
  ok(r.estado === 'SIN_CITA' && clave(r.detalle) === 'cita.falta_norma', 'artículo sin norma: se pide la norma');
  r = await una('STS 9999/2099');
  ok(r.estado === 'SIN_CITA' && clave(r.detalle) === 'cita.jurisprudencia', 'jurisprudencia: aquí no se verifica');
  ok((await una('   ')).estado === 'ERROR' && (await una(42)).estado === 'ERROR' && (await m.verificarCitaSuelta()).estado === 'ERROR', 'entrada vacía o que no es texto: ERROR');
  r = await una('art. 1 ET ' + 'x'.repeat(300));
  ok(r.estado === 'ERROR' && clave(r.detalle) === 'cita.demasiado_larga' && r.detalle.datos.maximo === 300, 'más de 300 caracteres: rechazada');
  ok(peticiones.length === n0, 'ninguna de esas entradas provoca una consulta');

  // BOE caído con copia guardada.
  boeCaido = true;
  nucleo.configurar({ vaciarCacheMemoria: true });
  r = await una('art. 1 ET');
  const sc = r.citas[0];
  ok(sc.estado === 'TEXTO_SIN_COMPROBAR' && !sc.correcta && sc.texto.includes('uno') && clave(sc.aviso_actualizacion) === 'nucleo.boe.sin_comprobar' && /copia/i.test(es(sc.aviso_actualizacion)), 'TEXTO_SIN_COMPROBAR: texto de la copia, avisado');
  const v = await m.verificarEscrito({ texto: 'Según el art. 1 ET y el art. 999 ET.' });
  ok(v.resumen.citas === 2 && v.resumen.correctas === 0 && v.resumen.sin_comprobar === 1 && v.resumen.con_problemas === 1, 'resumen: lo no comprobado no cuenta como problema');
  ok(v.informe_texto.includes('sin comprobar (no se pudo comprobar en la fuente): 1 · con problemas: 1') && v.informe_texto.includes(es(sc.aviso_actualizacion)), 'el informe lo separa y da el aviso de la copia');
}

(async () => {
  const m = registrar(crearManejadores(nucleo), salidas);

  console.log('\n1) atajos y comunidades');
  const a = await m.atajos({ consulta: 'estatuto de los' });
  ok(a.sugerencias.length === 1 && a.sugerencias[0].id === 'BOE-A-2015-11430', 'autocompleta por nombre');
  ok((await m.atajos({ consulta: 'lec' })).sugerencias.some((s) => s.siglas.includes('LEC')), 'autocompleta por siglas');
  ok((await m.atajos({ consulta: 'a' })).sugerencias.length === 0, 'menos de 2 caracteres: sin sugerencias');
  ok((await m.comunidades()).length === 17, '17 comunidades');

  console.log('\n2) buscar');
  const b = await m.buscar({ texto: 'Estatuto de los Trabajadores', ambito: 'autonomico', comunidades: ['galicia', 'inventada'] });
  ok(b.estado === 'OK' && b.normas[0].procedencia.id === 'BOE-A-2015-11430', 'resultado con procedencia');
  ok(b.normas[0].procedencia.eli && b.normas[0].procedencia.url && b.aviso, 'lleva eli, url y aviso');
  const q = decodeURIComponent(llamadas[llamadas.length - 1].p);
  ok(q.includes('ambito@codigo:2') && q.includes('departamento@codigo:8090') && !q.includes('inventada'), 'filtros: ámbito y comunidad válida; la inválida se ignora');
  ok(q.includes('vigencia_agotada:N'), 'solo vigentes por defecto');
  ok((await m.buscar({ texto: 'zzzz' })).estado === 'SIN_RESULTADOS', 'sin resultados explícito');
  ok((await m.buscar({ texto: ' ' })).estado === 'ERROR', 'consulta vacía rechazada');
  await m.buscar({ texto: '2/2015' });
  ok(decodeURIComponent(llamadas[llamadas.length - 1].p).includes('numero_oficial:\\"2/2015\\"'), '"2/2015" se busca como número oficial');
  ok(llamadas.every((c) => c.host === 'www.boe.es'), 'solo se contacta con www.boe.es');

  console.log('\n3) ficha');
  const f = await m.ficha({ id: 'BOE-A-2015-11430' });
  ok(f.estado === 'OK' && f.ficha.titulo && f.procedencia.id, 'ficha con procedencia');
  ok(f.analisis.referencias_posteriores[0].relacion === 'SE MODIFICA', 'análisis: normas que la modifican');
  ok(f.estado_base === null && f.aviso, 'sin derogación y con aviso');
  ok((await m.ficha({ id: 'BOE-A-9999-1' })).estado === 'NO_RESUELTA', '404 -> NO_RESUELTA');
  ok((await m.ficha({ id: '../../etc' })).estado === 'NO_RESUELTA', 'id con formato inválido rechazado sin tocar la red');

  console.log('\n4) índice y artículo');
  const i = await m.indice({ id: 'BOE-A-2015-11430' });
  ok(i.estado === 'OK' && i.bloques[0].bloque === 'a1', 'índice');
  ok((await m.indice({ id: 'BOE-A-2015-11430', filtro: 'zzz' })).estado === 'SIN_RESULTADOS', 'filtro sin coincidencias');
  const t = await m.articulo({ id: 'BOE-A-2015-11430', articulo: '1' });
  ok(t.estado === 'OK' && t.texto.includes('uno') && t.version_desde === '24/10/2015', 'texto con version_desde');
  ok(t.procedencia.url && t.procedencia.eli && t.aviso, 'artículo con procedencia y aviso');
  ok((await m.articulo({ id: 'BOE-A-2015-11430', bloque: 'a1' })).estado === 'OK', 'por id de bloque');
  ok((await m.articulo({ id: 'BOE-A-2015-11430', articulo: '999' })).estado === 'ARTICULO_NO_ENCONTRADO', 'ARTICULO_NO_ENCONTRADO');
  ok((await m.articulo({ id: 'BOE-A-2015-11430', bloque: 'a77' })).estado === 'ARTICULO_NO_ENCONTRADO', 'bloque inexistente');
  ok((await m.articulo({ id: 'BOE-A-2015-11430' })).estado === 'ERROR', 'sin artículo ni bloque: error explícito');

  console.log('\n5) verificar escrito');
  const escrito = 'Según el art. 1 del Estatuto de los Trabajadores y el art. 999 del Estatuto de los Trabajadores, ' +
    'la Ley 1/2000 y la Ley 9/2099. Véase la Orden de 4 de mayo de 2026, del Departamento de Educación. ' +
    'Así lo dijo la STS 9999/2099 y la STC 7777/2096.';
  const n0 = llamadas.length;
  const v = await m.verificarEscrito({ texto: escrito });
  const c = (t) => v.citas.find((x) => x.cita.startsWith(t));
  ok(v.estado === 'OK' && v.resumen.citas === 5, `5 citas de normas (dio ${v.resumen.citas})`);
  ok(c('art. 1 ').estado === 'OK' && c('art. 1 ').norma_id === 'BOE-A-2015-11430' && c('art. 1 ').correcta, 'art. 1 ET: OK');
  ok(c('art. 999').estado === 'ARTICULO_NO_ENCONTRADO' && !c('art. 999').correcta, 'art. 999 ET: ARTICULO_NO_ENCONTRADO');
  ok(c('Ley 1/2000').estado === 'NORMA_DEROGADA', 'Ley 1/2000: NORMA_DEROGADA');
  ok(c('Ley 9/2099').estado === 'NO_RESUELTA' && c('Ley 9/2099').aviso === null && c('Ley 9/2099').procedencia === null, 'Ley inventada: NO_RESUELTA, sin procedencia ni aviso inventados');
  const o = c('Orden de 4 de mayo');
  ok(o.estado === 'NORMA_VIGENTE' && o.fuente === 'Open Data Euskadi · BOPV (Gobierno Vasco)' && o.fuente_clave === 'bopv' && clave(o.aviso) === 'aviso.bopv', 'Orden vasca: resuelta por el BOPV con SU aviso (regla 7)');
  ok(clave(c('art. 1 ').aviso) === 'aviso.boe' && c('art. 1 ').procedencia.fuente === 'BOE · legislación consolidada', 'cita del BOE con el aviso del BOE');
  ok(v.resumen.correctas === 2 && v.resumen.con_problemas === 3, 'resumen: 2 correctas, 3 con problemas');
  const js = v.jurisprudencia;
  ok(js.length === 2 && js.find((x) => x.cita === 'STS 9999/2099').estado === 'NO_VERIFICADA_CENDOJ', 'STS listada aparte como NO_VERIFICADA_CENDOJ');
  ok(clave(js.find((x) => x.cita === 'STS 9999/2099').detalle) === 'juris.NO_VERIFICADA_CENDOJ', 'texto fijo del estado');
  ok(js.find((x) => x.tribunal === 'TC').estado === 'TC_CONSULTABLE', 'STC: consultable en la pestaña TC');
  ok(js.every((x) => Object.keys(x).join() === 'cita,tribunal,estado,detalle,cendoj'), 'jurisprudencia: nada más que cita, tribunal, estado y propuesta para el CENDOJ');
  const pSts = js.find((x) => x.cita === 'STS 9999/2099').cendoj;
  ok(pSts.organo === 'TS' && pSts.numero === null, 'propuesta CENDOJ: órgano por siglas; año futuro -> sin número (lo escribe el usuario)');
  ok(js.find((x) => x.tribunal === 'TC').cendoj === null, 'el TC no se propone al CENDOJ');
  const vTedh = await m.verificarEscrito({ texto: 'Según la STEDH Inventado c. España, de 3 de marzo de 2099 (demanda n.º 99999/99).' });
  const jTedh = vTedh.jurisprudencia;
  ok(jTedh.length === 1 && jTedh[0].estado === 'NO_VERIFICADA_HUDOC' && jTedh[0].tribunal === 'TEDH' && jTedh[0].cendoj === null && jTedh[0].tedh.demandas[0] === '99999/99', 'TEDH listada aparte como NO_VERIFICADA_HUDOC');
  ok(!vTedh.informe_texto.includes('Inventado') && vTedh.informe_texto.includes('requiere consulta en HUDOC'), 'informe sin el nombre del demandante');
  ok(llamadas.slice(n0).every((x) => x.host === 'www.boe.es' || x.host === 'api.euskadi.eus'), 'solo hosts fijos (BOE y Euskadi)');
  ok(!llamadas.slice(n0).some((x) => /9999%2F2099|9999\/2099/.test(x.p) && !x.p.includes('numero_oficial')), 'la STS no provoca ninguna consulta');
  ok(v.informe_texto.includes('Norma DEROGADA') && v.informe_texto.includes('No verificada: requiere consulta en el CENDOJ') &&
    v.informe_texto.includes(AVISO_APP('boe')) && v.informe_texto.includes(AVISO_APP('bopv')), 'informe en texto con estados y los dos avisos');
  ok((await m.verificarEscrito({ texto: 'Nada que citar aquí.' })).estado === 'SIN_RESULTADOS', 'sin citas: SIN_RESULTADOS');
  ok((await m.verificarEscrito({ texto: '   ' })).estado === 'ERROR', 'texto vacío rechazado');
  ok((await m.verificarEscrito({ texto: 42 })).estado === 'ERROR', 'texto que no es cadena rechazado');
  ok((await m.verificarEscrito({ texto: 'x'.repeat(200001) })).estado === 'ERROR', 'texto demasiado largo rechazado');
  ok(textoCopiable(v.informe_texto) && !textoCopiable('') && !textoCopiable({}) && !textoCopiable('x'.repeat(1000001)), 'portapapeles: solo texto y con tope');

  console.log('\n6) Tribunal Constitucional');
  const tc = await m.tcBuscar({ fecha_desde: '2026-07-01', fecha_hasta: '2026-07-31' });
  ok(tc.estado === 'OK' && tc.sentencias.length === 2 && tc.dias_revisados === 31, 'dos sentencias en julio');
  ok(tc.tipo === 'sentencias, no legislación' && clave(tc.tipo_clave) === 'tipo.tc' && tc.fuente === 'BOE · sumario diario (Tribunal Constitucional)' && tc.fuente_clave === 'tc' && clave(tc.aviso) === 'aviso.tc', 'tipo, fuente y aviso propios (regla 8)');
  ok((await m.tcBuscar({ fecha_desde: '2026-07-01', fecha_hasta: '2026-07-31', texto: 'paisaje' })).sentencias.length === 1, 'filtro local por texto');
  ok((await m.tcBuscar({ fecha_desde: '2026-08-01' })).estado === 'SIN_RESULTADOS', 'un día sin sentencias: SIN_RESULTADOS');
  ok((await m.tcBuscar({ fecha_desde: '2026-01-01', fecha_hasta: '2026-03-01' })).estado === 'ERROR', 'más de 31 días: error');
  ok((await m.tcBuscar({ fecha_desde: '2026-02-30' })).estado === 'ERROR', 'fecha imposible rechazada');
  ok((await m.tcBuscar({ fecha_desde: '2026-07-10', fecha_hasta: '2026-07-01' })).estado === 'ERROR', 'rango invertido rechazado');
  ok((await m.tcBuscar({ fecha_desde: '20260701' })).estado === 'ERROR', 'formato distinto de AAAA-MM-DD rechazado');
  const st = await m.tcTexto({ id: 'BOE-A-2026-14759' });
  ok(st.estado === 'OK' && st.tipo === 'sentencia, no legislación' && st.sentencia.url && st.sentencia.url_pdf, 'texto con url y url_pdf');
  ok(st.sentencia.texto.includes('Fallo de prueba') && !st.sentencia.texto.includes('no es el cuerpo'), 'cuerpo sin mezclar las referencias');
  ok((await m.tcTexto({ id: 'BOE-A-2015-11430' })).estado === 'NO_RESUELTA', 'un documento que no es del TC no se presenta como sentencia');
  ok((await m.tcTexto({ id: 'BOE-A-2026-1' })).estado === 'NO_RESUELTA', '404 -> NO_RESUELTA');
  ok((await m.tcTexto({ id: 'x&y=1' })).estado === 'NO_RESUELTA', 'id inválido rechazado');

  console.log('\n6b) BORME (Registro Mercantil)');
  const provs = await m.bormeProvincias();
  ok(provs.length === 52 && provs[0].nombre === 'A Coruña' && provs.some((p) => p.codigo === '28' && p.nombre === 'Madrid'), 'las 52 provincias, ordenadas por nombre');
  const nb = llamadas.length;
  const bSin = await m.bormeBuscar({ denominacion: 'Ejemplos Inventados', fecha_desde: '2026-07-06', fecha_hasta: '2026-07-07' });
  ok(bSin.estado === 'OK' && bSin.anuncios.length === 1 && bSin.actos.length === 1 && bSin.actos[0].documento_id === 'BORME-A-2026-9-28', 'sin provincia: anuncios y actos de toda España (vía el índice)');
  ok(bSin.fuente === nucleo.FUENTE_BORME && bSin.fuente_clave === 'borme' && bSin.tipo === nucleo.TIPO_BORME && clave(bSin.tipo_clave) === 'tipo.borme' && clave(bSin.aviso) === 'aviso.borme' && /RD 1979\/2008/.test(es(bSin.aviso)) && /Basado en datos de la Agencia Estatal/.test(es(bSin.aviso)), 'fuente, tipo y aviso propios del BORME (regla 7)');
  ok(!/url_pdf/.test(es(bSin.aviso)) && /Abrir PDF oficial/.test(es(bSin.aviso)), 'el aviso de la app habla de un botón, no del campo «url_pdf»');
  ok(bSin.anuncios[0].fecha_publicacion === '07/07/2026' && bSin.actos[0].fecha_publicacion === '07/07/2026', 'anuncios y actos con la fecha en dd/mm/aaaa');
  const bCon = await m.bormeBuscar({ denominacion: 'Ejemplos Inventados S.A.', provincia: '28', fecha_desde: '2026-07-07' });
  ok(bCon.estado === 'OK' && bCon.actos.length === 1 && bCon.actos[0].numero_acto === '1' && bCon.actos[0].url_pdf, 'con provincia: el acto inscrito de esa empresa, con su PDF');
  ok(!JSON.stringify(bCon).includes('PERSONA AJENA'), 'nunca devuelve los actos de otras empresas del documento');
  ok(!llamadas.slice(nb).some((x) => x.p.includes('BORME-A-2026-9-08')), 'no descarga los documentos de otras provincias');
  ok(llamadas.slice(nb).every((x) => x.host === 'www.boe.es'), 'solo www.boe.es');
  ok((await m.bormeBuscar({ denominacion: 'Persona Ficticia', provincia: '28', fecha_desde: '2026-07-07' })).estado === 'SIN_RESULTADOS', 'el nombre de una persona no encuentra nada');
  ok((await m.bormeBuscar({ denominacion: 'S.L.', fecha_desde: '2026-07-07' })).estado === 'ERROR', 'denominación vacía rechazada');
  ok((await m.bormeBuscar({ denominacion: 'Ejemplos', provincia: '99', fecha_desde: '2026-07-07' })).estado === 'ERROR', 'provincia inválida rechazada');
  ok((await m.bormeBuscar({ denominacion: 'Ejemplos', provincia: 28, fecha_desde: '2026-07-07' })).estado === 'ERROR', 'provincia que no es cadena rechazada');
  ok((await m.bormeBuscar({ denominacion: 'Ejemplos', fecha_desde: '2026-01-01', fecha_hasta: '2026-03-01' })).estado === 'ERROR', 'más de 31 días: error');
  ok((await m.bormeBuscar({ denominacion: 'Ejemplos', fecha_desde: '2008-12-30' })).estado === 'ERROR', 'antes de 2009: error');
  const bt = await m.bormeTexto({ id: 'BORME-C-2026-77' });
  ok(bt.estado === 'OK' && /junta general/.test(bt.anuncio.texto) && bt.anuncio.url_pdf && bt.anuncio.fecha_actualizacion, 'texto del anuncio con PDF y fecha de actualización');
  ok((await m.bormeTexto({ id: 'BORME-A-2026-9-28' })).estado === 'NO_RESUELTA', 'la app no pide nunca un documento de provincia entero');
  ok((await m.bormeTexto({ id: 'BORME-C-2026-78' })).estado === 'NO_RESUELTA', 'id inexistente -> NO_RESUELTA');
  ok(urlPermitida('https://www.boe.es/borme/dias/2026/07/07/pdfs/BORME-C-2026-77.pdf'), 'el PDF del BORME se puede abrir en el navegador');

  console.log('\n7) País Vasco (BOPV)');
  const n1 = llamadas.length;
  const e = await m.euskadiBuscar({ anio: 2026, mes: 5 });
  ok(e.estado === 'OK' && e.normas[0].id === '2026/05/100' && e.fuente === 'Open Data Euskadi · BOPV (Gobierno Vasco)' && clave(e.aviso) === 'aviso.bopv', 'búsqueda con fuente y aviso propios');
  ok(e.normas[0].fecha_disposicion === '2026-05-04', 'fecha en calendario de Madrid');
  ok(llamadas.slice(n1).every((x) => x.host === 'api.euskadi.eus'), 'solo api.euskadi.eus');
  const ef = await m.euskadiBuscar({ anio: 2026, mes: 5, texto: 'inexistente' });
  ok(ef.estado === 'SIN_RESULTADOS' && ef.filtrado_local && clave(ef.detalle) === 'bopv.pagina_sin_filtro', 'filtro local explicado');
  ok((await m.euskadiBuscar({ anio: 2026 })).estado === 'OK', 'mes opcional');
  ok((await m.euskadiBuscar({})).estado === 'ERROR', 'año obligatorio');
  ok((await m.euskadiBuscar({ anio: 1900 })).estado === 'ERROR' && (await m.euskadiBuscar({ anio: '2026/../x' })).estado === 'ERROR', 'año fuera de rango o no numérico rechazado');
  ok((await m.euskadiBuscar({ anio: 2026, mes: 13 })).estado === 'ERROR', 'mes 13 rechazado');
  const et = await m.euskadiTexto({ id: '2026/05/100' });
  ok(et.estado === 'OK' && et.norma.texto.includes('Artículo 1') && et.norma.descargas[0].formato === 'pdf' && clave(et.aviso) === 'aviso.bopv' && et.vigente === true, 'texto con descargas oficiales y aviso');
  ok((await m.euskadiTexto({ id: '../../x' })).estado === 'NO_RESUELTA', 'id BOPV inválido rechazado');

  console.log('\n7b) Unión Europea (CELLAR)');
  const AVISO_UE_APP = AVISO_APP('ue');
  const deUE = (x) => x.fuente === nucleo.FUENTE_UE && x.fuente_clave === 'ue' && clave(x.aviso) === 'aviso.ue';
  const nu = llamadas.length;
  const ub = await m.ueBuscar({ texto_es: 'protección datos' });
  ok(ub.estado === 'OK' && deUE(ub) && ub.idioma === 'es' && ub.normas[0].celex === '32016R0679', 'búsqueda con fuente y aviso de la UE');
  ok(ub.normas[0].procedencia.fuente === nucleo.FUENTE_UE && ub.normas[0].procedencia.url_doue.startsWith('https://data.europa.eu/eli/'), 'cada resultado con procedencia y enlace al DOUE');
  const ubv = await m.ueBuscar({ texto_en: 'inexistente', idioma: 'en' });
  ok(ubv.estado === 'SIN_RESULTADOS' && deUE(ubv) && clave(ubv.detalle) === 'ue.sin_resultados', 'sin resultados explicado');
  const uf = await m.ueFicha({ norma: 'Reglamento (UE) 2016/679' });
  ok(uf.estado === 'OK' && deUE(uf) && uf.celex === '32016R0679' && uf.conocido_como.includes('RGPD') && uf.procedencia.id === uf.celex, 'ficha con procedencia');
  const ua = await m.ueArticulo({ norma: 'RGPD', articulo: '6' });
  ok(ua.estado === 'OK' && deUE(ua) && ua.texto === 'Texto inventado del artículo seis.' && ua.version_celex === '02016R0679-20160504', 'artículo de la versión consolidada (siguiendo la 303)');
  ok(!/url_doue/.test(es(ua.aviso)) && /Diario Oficial/.test(es(ua.aviso)) && clave(ua.nota_version) === 'nucleo.ue.nota_consolidada' && !/version_desde/.test(es(ua.nota_version)), 'a la persona se le habla sin nombres de campos');
  const ui = await m.ueIndice({ norma: 'RGPD' });
  ok(ui.estado === 'OK' && deUE(ui) && ui.articulos.map((x) => x.rotulo).join() === 'Artículo 6,Artículo 7' && ui.articulos[0].titulo === 'Rótulo inventado', 'índice de artículos');
  ok(ui.version_celex === ua.version_celex && ui.version_desde === ua.version_desde && ui.procedencia.url_doue && !JSON.stringify(ui.articulos).includes('Texto inventado'), 'misma versión que el artículo, con procedencia y sin texto');
  const uiEn = await m.ueIndice({ norma: 'RGPD', idioma: 'en' });
  ok(uiEn.estado === 'IDIOMA_NO_DISPONIBLE' && deUE(uiEn) && !uiEn.articulos && clave(uiEn.detalle) === 'nucleo.ue.idioma_no_disponible_consolidado' && !/"es"/.test(es(uiEn.detalle)), 'índice: IDIOMA_NO_DISPONIBLE, sin dar el otro');
  ok(llamadas.slice(nu).every((x) => x.host === 'publications.europa.eu'), 'solo publications.europa.eu');
  const nl = llamadas.length;
  const uaEn = await m.ueArticulo({ norma: 'RGPD', articulo: '6', idioma: 'en' });
  ok(uaEn.estado === 'IDIOMA_NO_DISPONIBLE' && deUE(uaEn) && uaEn.idioma === 'en' && !uaEn.texto, 'IDIOMA_NO_DISPONIBLE tal cual, sin texto');
  ok(/Puedes probar en castellano\.$/.test(es(uaEn.detalle)), 'no promete que el otro idioma exista');
  ok(!llamadas.slice(nl).some((x) => /language\/SPA>.*manifestation|resource\/cellar/.test(decodeURIComponent(x.p))), 'no pide el castellano en su lugar');
  ok((await m.ueArticulo({ norma: 'RGPD', articulo: '999' })).estado === 'ARTICULO_NO_ENCONTRADO', 'artículo inexistente');
  const unr = await m.ueFicha({ norma: 'Directiva 2099/1/UE' });
  ok(unr.estado === 'NO_RESUELTA' && deUE(unr) && unr.procedencia === null, 'acto inexistente -> NO_RESUELTA');
  const uerr = await m.ueFicha({ norma: '32099R9999' });
  ok(uerr.estado === 'ERROR' && deUE(uerr), 'fallo de CELLAR -> ERROR, con fuente y aviso de la UE');
  const nm = llamadas.length;
  const malas = [
    await m.ueArticulo({ norma: 'RGPD', articulo: '6', idioma: 'fr' }), await m.ueFicha({ norma: 'RGPD', idioma: 'ES' }),
    await m.ueBuscar({ texto_es: 'datos', idioma: ['en'] }), await m.ueBuscar({}), await m.ueBuscar({ texto_es: 'de la' }),
    await m.ueBuscar({ texto_es: 'datos', tipo: 'tratado' }), await m.ueBuscar({ texto_es: 'datos', anio_desde: 1900 }),
    await m.ueBuscar({ texto_es: 'datos', anio_hasta: 2020 }), await m.ueBuscar({ texto_es: 'datos', anio_desde: 2020, anio_hasta: 2010 }),
    await m.ueFicha({}), await m.ueFicha({ norma: 42 }), await m.ueFicha({ norma: 'x'.repeat(201) }), await m.ueArticulo({ norma: 'RGPD' }),
    await m.ueFicha(), await m.ueArticulo(), await m.ueIndice(), await m.ueIndice({ norma: 'RGPD', idioma: 'de' }),
  ];
  ok(malas.every((r) => r.estado === 'ERROR' && deUE(r)) && llamadas.length === nm, 'entradas no válidas: ERROR sin abrir ninguna conexión');

  console.log('\n7c) citas europeas en «Verificar escrito»');
  const ve = await m.verificarEscrito({ texto: 'Conforme al art. 6 del Reglamento (UE) 2016/679, procede estimar.' });
  const cu = ve.citas[0];
  ok(cu.estado === 'OK' && cu.correcta && cu.fuente === nucleo.FUENTE_UE, 'la cita europea se verifica en CELLAR');
  ok(ve.citas.length === 1 && ve.resumen.citas === 1, 'el artículo y su reglamento, citados una vez, salen en UNA fila (la del reglamento sobra)');
  const ve2 = await m.verificarEscrito({ texto: 'Conforme al art. 6 del Reglamento (UE) 2016/679. El Reglamento (UE) 2016/680 no se aplica.' });
  ok(ve2.citas.length === 2 && ve2.citas[1].cita === 'Reglamento UE 2016/680' && ve2.citas.every((x) => x.fuente === nucleo.FUENTE_UE), 'otro reglamento sin artículo sí tiene su fila');
  ok(clave(cu.aviso) === 'aviso.ue' && cu.fuente_clave === 'ue' && cu.norma_id === '32016R0679' && cu.norma === 'Reglamento inventado de prueba' && cu.procedencia.url_doue, 'con aviso de la UE y procedencia');
  ok(cu.articulo_titulo === 'Artículo 6. Rótulo inventado' && !cu.version_desde && clave(cu.version_texto) === 'ue.version_de' && /versión de 04\/05\/2016/.test(es(cu.version_texto)) && !cu.texto, 'la fecha de la versión consolidada no se presenta como la del artículo');
  ok(ve.informe_texto.includes(AVISO_UE_APP) && !ve.informe_texto.includes(AVISO_APP('boe')) && ve.informe_texto.includes('DOUE: https://data.europa.eu/'), 'informe: solo el aviso de la UE y enlace al DOUE');
  // TJUE: se consulta, pero fuera de la lista de normas y con su propio aviso (el resto, en test/tjue.js).
  const nt = llamadas.length;
  const vt = await m.verificarEscrito({ texto: 'Conforme al art. 6 del Reglamento (UE) 2016/679 y a la sentencia del Tribunal de Justicia en el asunto C-999/99.' });
  const tj = vt.tjue[0];
  ok(vt.tjue.length === 1 && tj.estado === 'NO_RESUELTA' && tj.fuente === nucleo.FUENTE_TJUE && vt.citas.every((x) => x.fuente === nucleo.FUENTE_UE) && vt.resumen.citas === vt.citas.length, 'la cita del TJUE va a su lista y no cuenta entre las normas de la UE');
  ok(llamadas.slice(nt).some((x) => decodeURIComponent(x.p).includes('61999CJ0999')) && llamadas.slice(nt).every((x) => x.host === 'publications.europa.eu'), 'se consulta en CELLAR por el CELEX deducido del asunto');
  ok(vt.informe_texto.includes(AVISO_UE_APP) && vt.informe_texto.includes(AVISO_APP('tjue')) && clave(vt.avisos.tjue) === 'aviso.tjue' && !vt.informe_texto.includes(AVISO_APP('boe')) && vt.citas.every((x) => clave(x.aviso) !== 'aviso.tjue'), 'avisos de la UE y del TJUE, cada uno el suyo; el del BOE no');
  ok(ve.tjue.length === 0 && !ve.informe_texto.includes(AVISO_APP('tjue')), 'sin citas del TJUE, sin su aviso');
  // Lo mismo en el campo «Comprobar una cita» (fusión de las fases 1 y 3).
  const cs = await m.verificarCitaSuelta({ cita: 'art. 6 del Reglamento (UE) 2016/679' });
  ok(cs.estado === 'OK' && cs.citas.length === 1 && clave(cs.citas[0].aviso) === 'aviso.ue' && cs.citas[0].norma_id === '32016R0679' && cs.citas[0].procedencia.url_doue && clave(cs.avisos.ue) === 'aviso.ue', 'cita suelta europea: aviso de la UE y procedencia con DOUE');
  const ct = await m.verificarCitaSuelta({ cita: 'asunto C-999/99' });
  ok(ct.estado === 'OK' && ct.citas.length === 0 && ct.tjue.length === 1 && ct.tjue[0].estado === 'NO_RESUELTA', 'cita suelta del TJUE: en su lista, No resuelta');

  console.log('\n8) enlaces externos');
  ok(urlPermitida('https://www.boe.es/eli/es/rdlg/2015/10/23/2/con'), 'boe.es permitido');
  ok(urlPermitida('https://www.euskadi.eus/bopv2/datos/2026/05/2600100a.pdf'), 'PDF oficial del BOPV permitido');
  ok(urlPermitida('https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32016R0679') && urlPermitida('https://data.europa.eu/eli/reg/2016/679/oj/spa'), 'enlaces de la UE permitidos');
  ok(!urlPermitida('http://www.boe.es/x') && !urlPermitida('https://evil.example/') && !urlPermitida('file:///etc/passwd') && !urlPermitida('javascript:1'), 'resto rechazado');

  console.log('\n8b) BOPV: un mes entero (búsqueda única)');
  const pedidas = (mes) => llamadas.filter((x) => x.host === 'api.euskadi.eus' && x.p.startsWith(`/bopv/administrative-acts/2024/${mes}?`)).length;
  let bm = await m.euskadiBuscarMes({ anio: 2024, mes: 3, texto: 'pesca' });
  ok(bm.estado === 'OK' && pedidas(3) === 3 && bm.revisadas === 120 && bm.total_periodo === 120 && bm.completo, 'recorre las páginas hasta el total y dice revisadas/total');
  ok(bm.filtrado_local === true && bm.mes_completo === true && bm.normas.length === 1 && bm.normas[0].id === '2024/3/110', 'filtro local sobre el mes entero (acierto en la tercera página)');
  ok(JSON.stringify(bm.periodo) === '{"mes_anio":[2024,3]}' && es(bm.periodo) === 'marzo de 2024' && bm.fuente === 'Open Data Euskadi · BOPV (Gobierno Vasco)' && clave(bm.aviso) === 'aviso.bopv' && bm.consultado, 'periodo, fuente y aviso');
  ok((await m.euskadiBuscarMes({ anio: 2024, mes: 3, texto: 'acuicultura' })).normas.length === 1, 'el filtro mira también las materias');
  bm = await m.euskadiBuscarMes({ anio: '2024', mes: '3' });
  ok(bm.normas.length === 120 && bm.filtrado_local === false, 'sin texto: el mes entero, sin filtro');
  bm = await m.euskadiBuscarMes({ anio: 2024, mes: 4, texto: 'inexistente' });
  ok(pedidas(4) === 20 && bm.revisadas === 1000 && bm.total_periodo === 1500 && bm.completo === false, 'tope de 20 páginas');
  ok(bm.estado === 'SIN_RESULTADOS' && clave(bm.detalle) === 'bopv.mes_sin_filtro' && bm.detalle.datos.revisadas === 1000 && bm.detalle.datos.total === 1500 && clave(bm.detalle.datos.incompleto) === 'bopv.mes_incompleto' && /abril de 2024/.test(es(bm.detalle)), 'sin resultados: nombra el mes, lo revisado y que no es todo');
  bm = await m.euskadiBuscarMes({ anio: 2024, mes: 8, texto: 'pesca' });
  ok(bm.estado === 'SIN_RESULTADOS' && clave(bm.detalle) === 'bopv.mes_vacio' && /no devuelve disposiciones para agosto de 2024/.test(es(bm.detalle)) && pedidas(8) === 1, 'mes sin disposiciones');
  bm = await m.euskadiBuscarMes({ anio: 2024, mes: 6 });
  ok(bm.estado === 'ERROR' && !bm.normas, 'si falla una página: ERROR, nunca un mes a medias');
  ok((await m.euskadiBuscarMes({ anio: 2024, mes: 7 })).estado === 'NO_RESUELTA', '404 del BOPV');
  const antesBm = llamadas.length;
  const malos = [{}, { anio: 2024 }, { anio: 2024, mes: '' }, { anio: 2024, mes: 13 }, { anio: 1977, mes: 1 }, { anio: 3000, mes: 1 }];
  ok((await Promise.all(malos.map((x) => m.euskadiBuscarMes(x)))).every((x) => x.estado === 'ERROR') && (await m.euskadiBuscarMes()).estado === 'ERROR' && llamadas.length === antesBm, 'año y mes validados antes de consultar');

  await pruebasCitaSuelta(m);

  console.log('\n9) Idiomas (fase 2): ninguna salida lleva frases para la pantalla, solo claves con texto en textos-es.js');
  const conFrases = salidas.flatMap((x) => problemasPantalla(x.r, x.manejador));
  conFrases.slice(0, 15).forEach((x) => console.log('    ' + x));
  ok(salidas.length > 80 && conFrases.length === 0, `${salidas.length} respuestas revisadas, ${conFrases.length} con frases o claves sin texto`);

  console.log(fallos ? `\n=== ${fallos} FALLO(S) ===` : '\n=== TODO CORRECTO ===');
  process.exit(fallos ? 1 : 0);
})();
