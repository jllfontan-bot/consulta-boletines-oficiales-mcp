// Pruebas SIN RED de la jurisprudencia del TJUE en la app (fase 1 del plan del 11/12/2026): manejadores `tjue*`, atribución,
// avisos propios, limpieza de la caché (A1) y archivo guardable (A2). Transporte falso con el formato real de CELLAR y datos
// INVENTADOS (fixtures de test/tjue.js): ni un título, ECLI o asunto de sentencia real en el repo.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const m = require('../../server/nucleo.js');

let fallos = 0;
const ok = (cond, msg) => { if (!cond) { fallos++; console.log('  FALLO: ' + msg); } else { console.log('  ok: ' + msg); } };
const lanza = async (fn, re, msg) => {
  try { await fn(); ok(false, `${msg} (no lanzó error)`); } catch (e) { ok(re.test(e.message), `${msg} (${e.message})`); }
};

const L = 'http://publications.europa.eu/resource/authority/language/';
const AUT = 'http://publications.europa.eu/resource/authority/';
const lit = (v) => ({ type: 'literal', value: v });
const uri = (v) => ({ type: 'uri', value: v });
const json = (bindings) => ({ status: 200, headers: {}, body: JSON.stringify({ results: { bindings } }) });

// --- Resoluciones inventadas, por CELEX ------------------------------------------
const OBRAS = {
  // Sentencia con obra duplicada do_not_index (sin título), como las reales.
  '62049CJ0001': { ecli: 'ECLI:EU:C:2049:1', fecha: '2049-03-05', es: 'Sentencia del Tribunal de Justicia (Sala Cuarta) de 5 de marzo de 2049.#Alfa SA contra Beta SL.#Petición de decisión prejudicial planteada por el Tribunal inventado.#Procedimiento prejudicial — Materia inventada.#Asunto C-1/49.', dup: true },
  '62049CC0001': { ecli: 'ECLI:EU:C:2048:77', fecha: '2048-11-20', es: 'Conclusiones del Abogado General inventado presentadas el 20 de noviembre de 2048.#Alfa SA contra Beta SL.#Asunto C-1/49.' },
  // Un auto solo con título en inglés.
  '62049CO0002': { ecli: 'ECLI:EU:C:2049:2', fecha: '2049-04-01', en: 'Order of the Court (Sixth Chamber) of 1 April 2049.#Gamma v Delta.#Case C-2/49.' },
  // Solo conclusiones.
  '62049CC0003': { ecli: 'ECLI:EU:C:2049:3', fecha: '2049-05-01', es: 'Conclusiones del Abogado General inventado.#Epsilon.#Asunto C-3/49.' },
  // Acumulados: el CELEX lleva el primero; el título nombra el primero y el último.
  '62049CJ0010': { ecli: 'ECLI:EU:C:2049:10', fecha: '2049-06-01', es: 'Sentencia del Tribunal de Justicia (Sala Novena) de 1 de junio de 2049.#Zeta.#Asuntos acumulados C-10/49 y C-11/49.' },
  '62049TJ0145': { ecli: 'ECLI:EU:T:2049:145', fecha: '2049-07-01', es: 'Sentencia del Tribunal General (Sala Tercera) de 1 de julio de 2049.#Eta contra Comisión.#Asunto T-145/49.' },
  // Siglo pasado. (Los años 2049/2048 de los datos inventados evitan que C-n/49 se tome por 1949 y no por 2049: el corte es 54.)
  '61990CJ0006': { ecli: 'ECLI:EU:C:1991:428', fecha: '1991-11-19', es: 'Sentencia del Tribunal de Justicia de 19 de noviembre de 1991.#Inventada y otros contra República inventada.#Asunto C-6/90.' },
  // Dos documentos con el mismo ECLI (caso AMBIGUA).
  '62049CJ0020': { ecli: 'ECLI:EU:C:2049:20', fecha: '2049-08-01', es: 'Sentencia inventada uno.#Asunto C-20/49.' },
  '62049CJ0021': { ecli: 'ECLI:EU:C:2049:20', fecha: '2049-08-01', es: 'Sentencia inventada dos.#Asunto C-21/49.' },
};
// Fase B: resoluciones con texto (todas inventadas; la estructura de cada formato es la real, comprobada el 21/11/2026).
Object.assign(OBRAS, {
  '62049CJ0030': { ecli: 'ECLI:EU:C:2049:30', fecha: '2049-01-01', es: 'Sentencia inventada (formato A).#Asunto C-30/49.' },
  '62049CJ0031': { ecli: 'ECLI:EU:C:2049:31', fecha: '2049-02-01', es: 'Sentencia inventada (formato B).#Asunto C-31/49.' },
  '62049CC0032': { ecli: 'ECLI:EU:C:2049:32', fecha: '2049-03-01', es: 'Conclusiones inventadas (formato C).#Asunto C-32/49.' },
  '62049CO0033': { ecli: 'ECLI:EU:C:2049:33', fecha: '2049-03-02', es: 'Auto inventado sin texto en castellano ni en inglés.#Asunto C-33/49.' },
  '62049CJ0034': { ecli: 'ECLI:EU:C:2049:34', fecha: '2049-03-03', es: 'Sentencia inventada cuyos documentos dan 404.#Asunto C-34/49.' },
  '62049CJ0035': { ecli: 'ECLI:EU:C:2049:35', fecha: '2049-03-04', es: 'Sentencia inventada sin estructura.#Asunto C-35/49.' },
  '62049CJ0036': { ecli: 'ECLI:EU:C:2049:36', fecha: '2049-03-05', es: 'Sentencia inventada larga.#Asunto C-36/49.' },
  '62049CJ0037': { ecli: 'ECLI:EU:C:2049:37', fecha: '2049-03-06', es: 'Sentencia inventada cuyo título no trae el asunto.' },
  // Citas de un escrito (fase 3): sin fecha en CELLAR y dos autos del mismo asunto.
  '62049CJ0040': { ecli: 'ECLI:EU:C:2049:40', es: 'Sentencia inventada sin fecha.#Asunto C-40/49.' },
  '62049CO0041': { ecli: 'ECLI:EU:C:2049:41', fecha: '2049-04-10', es: 'Auto inventado uno.#Asuntos C-41/49 y C-43/49.' },
  '62049CO0042': { ecli: 'ECLI:EU:C:2049:42', fecha: '2049-04-11', es: 'Auto inventado dos.#Asuntos C-42/49 y C-43/49.' },
});
const META = {
  '62049CJ0001': { formacion: AUT + 'formjug/CHAMB_04_C', procjur: AUT + 'procjur/REFER_PREL', tproc: AUT + 'fd_100/PREJ', pais: AUT + 'country/SVK', lenguaProc: L + 'SLK',
    nacional: '\n <national_judgement>\n <p>*A9* Tribunal inventado, Resolución de 01/01/2048 (1/2048)</p>\n </national_judgement>\n ', erecueil: '1',
    materias: [AUT + 'case-law-subject-matter/CONS', AUT + 'case-law-subject-matter/XXXX'].join(' ') },
};
const ETIQUETAS = { [AUT + 'formjug/CHAMB_04_C']: 'Sala Cuarta (inventada)', [AUT + 'procjur/REFER_PREL']: 'Procedimiento prejudicial (inventado)', [AUT + 'case-law-subject-matter/CONS']: 'Consumo (inventado)' };
const FORMATOS = { '62049CJ0001': { SPA: ['html'], ENG: ['xhtml', 'html'] } };

// --- Documentos inventados con la estructura real de los tres formatos -----------------------
const CURIA_HTML = `<HTML><HEAD><META http-equiv="Content-Type" content="text/html; charset=UTF-8"></HEAD><BODY>
<P>Edición provisional</P>
<P class="C19Centre">SENTENCIA DEL TRIBUNAL DE JUSTICIA (Sala Novena)</P>
<P class="C19Centre">de 1 de enero de 2049 (<A HREF="#Footnote*" NAME="Footref*">*</A>)</P>
<P class="C71Indicateur">« Procedimiento prejudicial — Materia inventada »</P>
<P class="C02AlineaAltA">En el asunto C&#8209;30/49,</P>
<P class="C75Debutdesmotifs"><B>Sentencia</B></P>
<P class="C01PointnumeroteAltN"><A NAME="point1">1</A>        Texto inventado del apartado uno.</P>
<P class="C04Titre1"> <B>Marco jurídico</B></P>
<P class="C05Titre2"> <I><B>Derecho inventado</B></I></P>
<P class="C01PointnumeroteAltN"><A NAME="point2">2</A>        El artículo inventado dispone:</P>
<P class="C02AlineaAltA">«Subapartado inventado:</P>
<P class="C03Tiretlong">–        guion inventado.»</P>
<P class="C01PointnumeroteAltN"><A NAME="point3">3</A>        Apartado tres con nota<A HREF="#Footnote1" NAME="Footref1">1</A> quitada.</P>
<P class="C04Titre1"> <B>Costas</B></P>
<P class="C01PointnumeroteAltN">4&nbsp;&nbsp;&nbsp;&nbsp;Apartado cuatro, numerado solo en el texto.</P>
<P class="C01PointnumeroteAltN"><A NAME="point5">5</A>        Apartado cinco sobre costas inventadas.</P>
<P class="C41DispositifIntroduction">En virtud de todo lo expuesto, el Tribunal de Justicia (Sala Novena) declara:</P>
<P class="C40Dispositifmarge0avecretrait"><B>1)      Primer punto inventado.</B></P>
<P class="C40Dispositifmarge0avecretrait"><B>2)      Segundo punto inventado.</B></P>
<P class="C77Signatures">Firmas</P>
<HR>
<P class="C42FootnoteLangue"><A HREF="#Footref*" NAME="Footnote*">*</A> Lengua de procedimiento: inventada.</P>
<P class="C09Marge0avecretrait"><A HREF="#Footref1" NAME="Footnote1">1</A> Texto de la nota inventada.</P>
</BODY></HTML>`;

const EURLEX_ANTIGUO = `<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01 Transitional//EN"><html lang="ES"><head><title>EUR-Lex - 62049J0031 - ES</title></head><body>
<div id="banner"><p class="bglang"><a class="langue" href="#"><b>Aviso jurídico</b></a></p></div><h1>62049J0031</h1>
<p><strong>SENTENCIA DEL TRIBUNAL DE JUSTICIA DE 1 DE FEBRERO DE 2049. - INVENTADA CONTRA INVENTADA.</strong></p>
<div id="TexteOnly"><p><h2>Palabras clave</h2><br/><em><p>1. Materia inventada -- Sumario uno</p><p> 2. Materia inventada -- Sumario dos</p></em><p/>
<h2>Índice</h2><br/><em><p>1 Sumario numerado sin punto que no es un apartado.</p><p>2 Otro sumario.</p></em><p/>
<h2>Partes</h2><br/><em><p>En el asunto C-31/49,</p></em><p/>
<h2>Motivación de la sentencia</h2>1 Apartado uno pegado al título, inventado.<p>2 Apartado dos inventado.</p><p>Sobre la cuestión inventada</p><p>3 Apartado tres inventado.</p><p>Continuación del apartado tres, que no empieza por número y acaba en punto.</p>
<h2>Decisión sobre las costas</h2><br/><em><p>Costas</p><p>4 Los gastos inventados no son reembolsables.</p></em><p/>
<h2>Parte dispositiva</h2><br/><em><p>En virtud de todo lo expuesto,</p><p> EL TRIBUNAL DE JUSTICIA,</p><p> declara:</p><p> 1) Primer punto antiguo.</p><p> 2) Segundo punto antiguo.</p></em><p/></div></body></html>`;

const FRASES_LARGAS = Array.from({ length: 200 }, (_, i) => `Frase inventada número ${i + 1} del apartado largo.`).join(' ');
const filaCoj = (n, celdas) => `<table width="100%" border="0"><col width="5%"/><col width="95%"/><tr><td valign="top"><p class="coj-count" id="point${n}">${n}.</p></td><td valign="top">${celdas[0]}</td></tr>${celdas.slice(1).map((c) => `<tr><td valign="top"></td><td valign="top">${c}</td></tr>`).join('')}</table>`;
const RECOPILACION_XHTML = `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Inventado</title></head><body>
<p class="coj-sum-title-1"><a id="conclusion"> </a>EDICIÓN PROVISIONAL 01/03/2049</p>
<p class="coj-sum-title-1">CONCLUSIONES DEL ABOGADO GENERAL</p>
<p class="coj-sum-title-1">presentadas el 1 de marzo de 2049 (<span class="coj-note"><a id="c-1" href="#t-1">1</a></span>)</p>
<p class="coj-subtitle">Asunto C‑32/49</p>
<p class="coj-sum-title-1">Índice</p>
<table><tbody><tr><td> </td><td><p class="coj-NTOC2">I. Introducción</p></td></tr><tr><td> </td><td><p class="coj-NTOC2">II. Apreciación</p></td></tr><tr><td> </td><td><p class="coj-NTOC3">A. Primera cuestión</p></td></tr></tbody></table>
<p class="coj-normal"><span class="coj-bold">I.</span> <span class="coj-bold">Introducción</span></p>
${filaCoj(1, ['<p class="coj-normal">Primera parte del apartado uno.</p>', '<p class="coj-normal">Segunda parte del apartado uno, en otra fila (<span class="coj-note"><a id="c-2" href="#t-2">2</a></span>).</p>'])}
<p class="coj-normal"><span class="coj-bold">II.</span> <span class="coj-bold">Apreciación</span></p>
<p class="coj-normal"><span class="coj-bold">A.</span> <span class="coj-bold">Primera cuestión</span></p>
${filaCoj(2, ['<p class="coj-normal">Apartado dos con una lista:</p><table><tr><td><p class="coj-count">a)</p></td><td><p class="coj-normal">primera letra;</p></td></tr></table>'])}
${filaCoj(3, [`<p class="coj-normal">${FRASES_LARGAS}</p>`])}
${filaCoj(4, ['<p class="coj-normal">Propongo al Tribunal de Justicia que responda de forma inventada.</p>'])}
<p class="coj-note">(<span class="coj-note"><a id="t-1" href="#c-1">1</a></span>) Lengua original: inventada.</p>
<p class="coj-note">(<span class="coj-note"><a id="t-2" href="#c-2">2</a></span>) Nota inventada que no debe salir.</p>
</body></html>`;

const SIN_CLASES_RARO = '<html><body><p>Texto sin ninguna estructura reconocible.</p><p>1 Esto no es un apartado.</p></body></html>';

const curiaLarga = () => {
  const ps = [];
  for (let n = 1; n <= 20; n++) ps.push(`<P class="C01PointnumeroteAltN"><A NAME="point${n}">${n}</A> ${n <= 14 ? `Apartado corto ${n}.` : `Apartado largo ${n}. ` + 'Texto de relleno inventado. '.repeat(90)}</P>`);
  return `<HTML><BODY><P class="C19Centre">SENTENCIA INVENTADA</P>${ps.join('\n')}<P class="C77Signatures">Firmas</P></BODY></HTML>`;
};

// Expresiones por CELEX y lengua: [uuid, tipo] en el orden en que CELLAR las lista (xhtml primero a propósito).
const EXPRESIONES = {
  '62049CJ0030': { SPA: [['aaaa0030-0000-0000-0000-000000000000.0001', 'xhtml'], ['aaaa0030-0000-0000-0000-000000000000.0001', 'html']] },
  '62049CJ0037': { SPA: [['aaaa0030-0000-0000-0000-000000000000.0001', 'html']] },
  '62049CJ0031': { SPA: [['aaaa0031-0000-0000-0000-000000000000.0001', 'html'], ['aaaa0031-0000-0000-0000-000000000000.0001', 'xhtml']] },
  '62049CC0032': { SPA: [['aaaa0032-0000-0000-0000-000000000000.0001', 'xhtml']] },
  '62049CO0002': { ENG: [['aaaa0002-0000-0000-0000-000000000000.0002', 'html']] },
  '62049CJ0034': { SPA: [['aaaa0034-0000-0000-0000-000000000000.0001', 'html'], ['aaaa0034-0000-0000-0000-000000000000.0001', 'xhtml']] },
  '62049CJ0035': { SPA: [['aaaa0035-0000-0000-0000-000000000000.0001', 'html']] },
  '62049CJ0036': { SPA: [['aaaa0036-0000-0000-0000-000000000000.0001', 'html']] },
};
// Documento servido por expresión y Accept (CELLAR responde con 303 al DOC_n; aquí 303 a una ruta inventada).
const DOCUMENTOS = {
  'aaaa0030-0000-0000-0000-000000000000.0001|text/html': CURIA_HTML,
  'aaaa0030-0000-0000-0000-000000000000.0001|application/xhtml+xml': RECOPILACION_XHTML, // no debe pedirse: html va antes
  'aaaa0031-0000-0000-0000-000000000000.0001|application/xhtml+xml': EURLEX_ANTIGUO, // el html da 404 (como en 61990CJ0006, al revés)
  'aaaa0032-0000-0000-0000-000000000000.0001|application/xhtml+xml': RECOPILACION_XHTML,
  'aaaa0002-0000-0000-0000-000000000000.0002|text/html': CURIA_HTML.replace('Edición provisional', 'Provisional text'),
  'aaaa0035-0000-0000-0000-000000000000.0001|text/html': SIN_CLASES_RARO,
  'aaaa0036-0000-0000-0000-000000000000.0001|text/html': curiaLarga(),
};
const peticiones = [];

const consultas = [];
let peticionesRed = 0;
// Fallos simulados para las próximas peticiones SPARQL (se consumen en orden): 'timeout' o un código HTTP (como test/ue.js).
const fallosSparql = [];
const filasObra = (celex) => {
  const o = OBRAS[celex];
  if (!o) return [];
  const base = { celex: lit(celex), w: uri('http://publications.europa.eu/resource/cellar/obra-' + celex), ecli: lit(o.ecli), ...(o.fecha ? { fecha: lit(o.fecha) } : {}) };
  const filas = [];
  if (o.es) filas.push({ ...base, lang: uri(L + 'SPA'), titulo: lit(o.es) });
  if (o.en) filas.push({ ...base, lang: uri(L + 'ENG'), titulo: lit(o.en) });
  if (!filas.length) filas.push(base);
  // La obra duplicada: mismo CELEX, do_not_index, sin título ni ECLI (visto en CELLAR).
  if (o.dup) filas.push({ celex: lit(celex), w: uri('http://publications.europa.eu/resource/cellar/dup-' + celex), dni: lit('1') });
  return filas;
};

function sparql(q) {
  consultas.push(q);
  if (/skos:prefLabel/.test(q)) {
    const pedidas = [...q.matchAll(/<(http:\/\/publications\.europa\.eu\/resource\/authority\/[^>]+)>/g)].map((x) => x[1]);
    return json(pedidas.filter((u) => ETIQUETAS[u]).map((u) => ({ c: uri(u), lab: lit(ETIQUETAS[u]) })));
  }
  if (/case-law_delivered_by_court-formation/.test(q)) {
    const celex = /"(6\d{4}[A-Z]{2}\d{4})"\^\^/.exec(q)[1];
    const mt = META[celex];
    if (!mt) return json([{ ecli: lit(OBRAS[celex].ecli), fecha: lit(OBRAS[celex].fecha), materias: lit('') }]);
    return json([{ ecli: lit(OBRAS[celex].ecli), fecha: lit(OBRAS[celex].fecha), formacion: uri(mt.formacion), procjur: uri(mt.procjur), tproc: uri(mt.tproc),
      pais: uri(mt.pais), lenguaProc: uri(mt.lenguaProc), nacional: lit(mt.nacional), erecueil: lit(mt.erecueil), materias: lit(mt.materias) }]);
  }
  if (/SELECT DISTINCT \?e \?tipo/.test(q)) {
    const celex = /"(6\d{4}[A-Z]{2}\d{4})"\^\^/.exec(q)[1];
    const lg = /language\/(SPA|ENG)>/.exec(q)[1];
    const ex = (EXPRESIONES[celex] || {})[lg] || [];
    return json(ex.map(([id, tipo]) => ({ e: uri('http://publications.europa.eu/resource/cellar/' + id), tipo: lit(tipo) })));
  }
  if (/manifestation_type/.test(q)) {
    const celex = /"(6\d{4}[A-Z]{2}\d{4})"\^\^/.exec(q)[1];
    const f = FORMATOS[celex] || {};
    return json(Object.entries(f).flatMap(([lg, tipos]) => tipos.map((t) => ({ lang: uri(L + lg), tipo: lit(t) }))));
  }
  if (/case-law_ecli "/.test(q)) {
    const e = /case-law_ecli "([^"]+)"/.exec(q)[1];
    return json(Object.entries(OBRAS).filter(([, o]) => o.ecli === e).map(([c, o]) => ({ celex: lit(c), fecha: lit(o.fecha) })));
  }
  if (/VALUES \?celex/.test(q)) {
    const pedidos = [...q.matchAll(/"(6\d{4}[A-Z]{2}\d{4})"\^\^/g)].map((x) => x[1]);
    return json(pedidos.flatMap(filasObra));
  }
  if (/bif:contains '"[CT]-\d+\/\d{2}"'/.test(q)) {
    const asunto = /bif:contains '"([^"]+)"'/.exec(q)[1];
    const filas = Object.keys(OBRAS).filter((c) => [OBRAS[c].es, OBRAS[c].en].some((t) => t && t.includes(asunto))).flatMap(filasObra);
    return json(filas.filter((f) => !f.dni));
  }
  if (/bif:contains/.test(q)) {
    // Búsqueda: una fila por resolución e idioma en que coincide (como CELLAR con el UNION), más basura que el filtro de CELEX debería dejar fuera.
    const filas = [];
    const por = ['es', 'en'].filter((l) => q.includes(`BIND("${l}" AS ?por)`));
    for (const celex of ['62049CJ0001', '62049CO0002', '62049CC0001', '62049CJ0010']) {
      const o = OBRAS[celex];
      for (const p of por) filas.push({ celex: lit(celex), ecli: lit(o.ecli), fecha: lit(o.fecha), por: lit(p), ...(o.es ? { titulo: lit(o.es) } : {}) });
    }
    for (const sucio of ['62049CJ0001_SUM', '62049TO0080_INF', '62049CN0572']) filas.push({ celex: lit(sucio), fecha: lit('2049-01-01'), por: lit(por[0]), titulo: lit('basura') });
    return json(filas);
  }
  return json([]);
}

const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tjue-test-'));
const transporteCellar = async (pet) => {
  const { host, path: ruta } = pet;
  peticionesRed++;
  peticiones.push(pet);
  if (host !== 'publications.europa.eu') throw new Error(`host inesperado en la prueba: ${host}`);
  const u = new URL('https://' + host + ruta);
  if (u.pathname === '/webapi/rdf/sparql') {
    const fallo = fallosSparql.shift();
    if (fallo === 'timeout') throw new Error('timeout tras 15 s');
    if (typeof fallo === 'number') return { status: fallo, headers: {}, body: 'Web Site Under Maintenance' };
    return sparql(u.searchParams.get('query'));
  }
  const ex = /^\/resource\/cellar\/([0-9a-f-]+\.\d+)$/.exec(u.pathname);
  if (ex && DOCUMENTOS[`${ex[1]}|${pet.accept}`] !== undefined) return { status: 303, headers: { location: `/documento/${ex[1]}/${encodeURIComponent(pet.accept)}` }, body: '' };
  const doc = /^\/documento\/([0-9a-f-]+\.\d+)\/(.+)$/.exec(u.pathname);
  if (doc) return { status: 200, headers: {}, body: DOCUMENTOS[`${doc[1]}|${decodeURIComponent(doc[2])}`] };
  return { status: 404, headers: {}, body: '' };
};
m.configurar({ cacheDir, transporte: transporteCellar });

m.configurar({ tjueCacheDisco: false, vaciarCacheMemoria: true }); // como main.js: el texto de las resoluciones, solo en memoria

const { crearManejadores, urlPermitida } = require('../manejadores.js');
const I18N = require('../renderer/i18n.js');
const TEXTOS = require('../renderer/textos-es.js');
// Fase 2 (idiomas): los manejadores devuelven claves; aquí se comprueba la clave y su texto en castellano.
const es = (x) => I18N.crear('es', { es: TEXTOS }).mensaje(x);
const clave = (x) => (x && typeof x === 'object' ? x.clave : undefined);
const esMensaje = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x) && (typeof x.clave === 'string' || 'partes' in x || 'lista' in x);
const { limpiarCache, MAX_EDAD_MS } = require('../limpieza-cache.js');
const { problemasPantalla, registrar } = require('./pantalla.js');
const salidas = [];
const h = registrar(crearManejadores(m), salidas);

// Todo texto que lee una PERSONA (no el título de CELLAR): sin nombres de campos, sin «el usuario», sin hablar con Claude.
const CLAVES_TEXTO = ['detalle', 'aviso', 'nota', 'detalle_fallo', 'atribucion', 'aviso_idioma'];
const textosPersona = (o, acc = []) => {
  if (Array.isArray(o)) o.forEach((x) => textosPersona(x, acc));
  else if (o && typeof o === 'object') {
    for (const [k, v] of Object.entries(o)) {
      if (CLAVES_TEXTO.includes(k) && (typeof v === 'string' || esMensaje(v))) acc.push(es(v)); else textosPersona(v, acc);
    }
  }
  return acc;
};
const RE_JERGA = /"[a-z_]+"|\b[a-z]+_[a-z_]+\b|\bel usuario\b|\bClaude\b|herramienta|apartado_desde|atribucion\b|url_curia|\bidioma "|AL PRESENTAR/;
const limpio = (r, msg) => ok(textosPersona(r).every((t) => !RE_JERGA.test(t)), `${msg}: ningún texto con nombres de campos ni «el usuario»`);
const propia = (r, msg) => {
  const a = es(r.aviso);
  ok(r.fuente === m.FUENTE_TJUE && r.fuente_clave === 'tjue' && r.tipo === m.TIPO_TJUE && clave(r.tipo_clave) === 'tipo.tjue' && /^\d{4}-\d{2}-\d{2}$/.test(r.consultado) &&
    clave(r.aviso) === 'aviso.tjue' && a.length > 100 &&
    a !== m.AVISO_TJUE && a !== m.AVISO_UE && a !== m.AVISO && !/Reglamento|Directiva|consolidad/i.test(a) && /no legislación|Jurisprudencia, no legislación/.test(a) &&
    /EUR-Lex/.test(a), `${msg}: fuente, tipo, fecha de consulta y aviso del TJUE (nunca el del BOE ni el de las normas de la UE)`);
};

/* ---------- Fase 3: citas del TJUE en «Verificar escrito» y en la cita suelta ---------- */

async function pruebasCitas(appJs) {
  console.log('\n12) Citas del TJUE en «Verificar escrito»: rótulos');
  // BOE y BOPV inventados: una ley vigente (Ley 5/2048) y nada más. CELLAR, el de arriba; `caido` lo tumba.
  const red = [];
  let caido = false;
  const LEY = { identificador: 'BOE-A-2048-5', titulo: 'Ley 5/2048, de la materia inventada', rango: { texto: 'Ley' }, numero_oficial: '5/2048', fecha_publicacion: '20480108', estatus_derogacion: 'N', fecha_actualizacion: '20490101T000000Z', url_html_consolidada: 'https://www.boe.es/buscar/act.php?id=BOE-A-2048-5' };
  const limpiar = () => m.configurar({
    cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'tjue-citas-')), vaciarCacheMemoria: true, tjueCacheDisco: false,
    transporte: async (pet) => {
      red.push({ host: pet.host, texto: decodeURIComponent(pet.path) });
      const j = (o) => ({ status: 200, headers: {}, body: JSON.stringify(o) });
      if (pet.host === 'publications.europa.eu') return caido ? { status: 503, headers: {}, body: 'mantenimiento' } : transporteCellar(pet);
      if (pet.host === 'api.euskadi.eus') return j({ totalItems: 0, totalPages: 0, currentPage: 1, items: [] });
      if (pet.path.endsWith('/metadatos')) return j({ data: [LEY] });
      if (pet.path.includes('query=')) return j({ data: decodeURIComponent(pet.path).includes('5/2048') ? [LEY] : '' });
      return { status: 404, headers: {}, body: '' };
    },
  });
  limpiar();
  const revisar = async (texto) => { const r = await h.verificarEscrito({ texto }); limpio({ t: r.tjue, n: r.nota_tjue && { nota: r.nota_tjue } }, 'escrito'); return r; };
  const una = async (texto) => { const r = await revisar(texto); ok(r.citas.length === 0 && r.tjue.length === 1, `una cita del TJUE y ninguna de normas: ${texto.slice(0, 60)}…`); return r.tjue[0]; };
  const enlazada = (c, celex) => c.resolucion && c.resolucion.celex === celex && c.resolucion.atribucion === m.atribucionTJUE(celex) && c.resolucion.url.includes(celex) && !('titulo' in c.resolucion);

  let r;
  let c = await una('Así la sentencia del Tribunal de Justicia de 5 de marzo de 2049, asunto C-1/49 (ECLI:EU:C:2049:1), apartado 33.');
  ok(c.estado === 'COINCIDE' && es(c.rotulo) === 'Existe y los datos citados coinciden' && /^Coincide: tipo, fecha y ECLI\.$/.test(es(c.detalle)) && enlazada(c, '62049CJ0001'), 'todo coincide: lo dice y qué ha comparado');
  ok(es(c.citado_texto) === 'sentencia, de 05/03/2049, ECLI:EU:C:2049:1' && c.posible_expediente === null && c.fuente === m.FUENTE_TJUE && c.tipo === m.TIPO_TJUE, 'lo leído en el escrito, con fuente y tipo propios');
  ok(!('correcta' in c), 'nunca lleva la marca de «cita de norma correcta»');

  c = await una('Se discute lo tratado en C-1/49 por las partes.');
  ok(c.estado === 'EXISTE' && es(c.rotulo) === 'Existe' && /no se ha visto tipo ni fecha que comparar, ni hay un ECLI/.test(es(c.detalle)) && /2 documentos en CELLAR; se muestra este: Sentencia/.test(es(c.detalle)) && enlazada(c, '62049CJ0001'), 'sin datos que comparar: «Existe», y qué documento se enseña');
  ok(/Puede no ser del TJUE/.test(es(c.posible_expediente)) && /expediente propio/.test(es(c.posible_expediente)), 'asunto suelto que existe en CELLAR: avisa de que puede ser un expediente propio');
  for (const t of ['Lo resuelto en el asunto C-1/49 del Tribunal de Justicia.', 'Se cita C-1/49 (TJUE).', 'el asunto T-145/49 ante el Tribunal General']) {
    c = await una(t);
    ok(c.posible_expediente === null, `tribunal nombrado justo detrás del número: no avisa de expediente propio (${t})`);
  }
  c = await una('El asunto C-1/49 del Juzgado de lo Social y la sentencia del Tribunal General de 2049.');
  ok(/Puede no ser del TJUE/.test(es(c.posible_expediente)), 'otro órgano detrás del número: sigue avisando');
  for (const t of ['STJUE de 5 de marzo de 2049, C-1/49', 'la STJCE de 5 de marzo de 2049 (C-1/49)', 'las SSTJUE de 5 de marzo de 2049 (C-1/49)', 'las sentencias del Tribunal de Justicia de 5 de marzo de 2049 (C-1/49)']) {
    c = await una(t);
    ok(c.estado === 'COINCIDE' && c.citado.fecha === '05/03/2049' && c.posible_expediente === null, 'siglas y plural: se compara la fecha y no parece un expediente suelto');
  }
  c = await una('Conforme a la STJUE de 6 de marzo de 2049, C-1/49.');
  ok(es(c.rotulo) === 'No coincide: fecha', 'con siglas también se ve la fecha equivocada');
  c = await una('Conforme a la STGUE de 1 de julio de 2049, T-145/49.');
  ok(c.estado === 'COINCIDE' && c.resolucion.celex === '62049TJ0145', 'STGUE');
  c = await una('Expediente de esta parte: C-99/49.');
  ok(c.estado === 'NO_RESUELTA' && es(c.rotulo) === 'No resuelta' && /no significa que la cita sea falsa/.test(es(c.detalle)) && c.posible_expediente && !c.resolucion, 'asunto suelto que no existe: No resuelta, y el mismo aviso');
  c = await una('Véase ECLI:EU:C:2049:30.');
  ok(c.estado === 'EXISTE' && /Localizada por el ECLI citado/.test(es(c.detalle)) && c.posible_expediente === null && enlazada(c, '62049CJ0030'), 'solo ECLI: «Existe» (no presume de que el ECLI coincida consigo mismo)');

  c = await una('La sentencia del Tribunal de Justicia de 6 de marzo de 2049, asunto C-1/49, lo dice.');
  ok(c.estado === 'DISCREPANCIA' && es(c.rotulo) === 'No coincide: fecha' && es(c.discrepancia.citado) === '06/03/2049' && es(c.discrepancia.en_cellar) === '05/03/2049' && /Según el escrito: 06\/03\/2049\. Según CELLAR: 05\/03\/2049\./.test(es(c.detalle)) && enlazada(c, '62049CJ0001'), 'No coincide: fecha, con lo citado y lo de CELLAR');
  c = await una('La sentencia del Tribunal de Justicia de 6 de marzo de 2049, C-1/49, ECLI:EU:C:2049:999.');
  ok(es(c.rotulo) === 'No coincide: ECLI' && /no se ha comparado: fecha/.test(es(c.detalle)), 'No coincide: ECLI, y dice que la fecha no se ha comparado');
  c = await una('La sentencia del Tribunal de Justicia, C-1/49, ECLI:EU:C:2048:77.');
  ok(es(c.rotulo) === 'No coincide: ECLI' && /otro documento del mismo asunto: Conclusiones del Abogado General, CELEX 62049CC0001/.test(es(c.detalle)), 'el ECLI es el de las conclusiones: lo dice');
  c = await una('El auto del Tribunal de Justicia de 5 de marzo de 2049, C-1/49.');
  ok(es(c.rotulo) === 'No coincide: tipo' && /Según el escrito: auto\. Según CELLAR: sentencia y conclusiones del abogado general\./.test(es(c.detalle)) && /no se ha comparado: fecha/.test(es(c.detalle)) && !c.resolucion && c.alternativas.length === 2 && c.alternativas.every((a) => a.atribucion.includes(a.celex)), 'No coincide: tipo, con los documentos que sí hay y su atribución');
  ok(/la aplicación no la corrige/.test(es(c.detalle)), 'la app no corrige la cita');

  c = await una('Auto del Tribunal de Justicia en el asunto C-43/49.');
  ok(c.estado === 'AMBIGUA' && es(c.rotulo) === 'Ambigua' && c.alternativas.map((a) => a.celex).join() === '62049CO0041,62049CO0042' && !c.resolucion, 'Ambigua: las dos alternativas, ninguna elegida');
  c = await una('La sentencia del Tribunal de Justicia de 3 de marzo de 2049, asunto C-40/49.');
  ok(c.estado === 'EXISTE' && /Coincide: tipo\. No se ha podido comparar: fecha \(CELLAR no da ese dato\)/.test(es(c.detalle)), 'CELLAR sin fecha: «Existe», no «coinciden»');
  c = await una('Lo tratado por el Tribunal de Justicia en C-3/49.');
  ok(c.estado === 'NO_RESUELTA' && /solo con los documentos indicados, sin sentencia ni auto/.test(es(c.detalle)) && c.alternativas[0].celex === '62049CC0003', 'asunto solo con conclusiones: no dice que no esté en CELLAR');
  let n = red.length;
  c = await una('La sentencia del Tribunal de Justicia de 31 de febrero de 2049, asunto C-1/49.');
  ok(c.estado === 'NO_RESUELTA' && /la fecha citada, 31\/02\/2049, no existe en el calendario/.test(es(c.detalle)) && !/No se ha localizado/.test(es(c.detalle)) && red.length === n, 'fecha imposible: dice que no se ha consultado');

  r = await revisar('La sentencia del Tribunal de Justicia de 5 de marzo de 2049 (C-1/49) y la dictada en C-30/49.');
  ok(r.tjue[0].estado === 'COINCIDE' && r.tjue[1].estado === 'EXISTE' && r.tjue[1].citado.fecha === null, 'dos asuntos en la misma frase: la fecha del primero no pasa al segundo');

  console.log('\n13) Citas del TJUE: error de red, recuentos, informe y avisos');
  caido = true; limpiar();
  r = await revisar('Según la Ley 5/2048 y la sentencia del Tribunal de Justicia de 5 de marzo de 2049, asunto C-1/49.');
  ok(r.tjue.length === 1 && r.tjue[0].estado === 'ERROR' && es(r.tjue[0].rotulo) === 'No se pudo consultar' && r.tjue[0].fuente === m.FUENTE_TJUE && !/503|mantenimiento/.test(es(r.tjue[0].detalle)), 'CELLAR caído: la cita sigue en la lista del TJUE (el núcleo la devuelve sin fuente)');
  ok(r.citas.length === 1 && r.resumen.citas === 1 && r.resumen.correctas === 1 && r.resumen.con_problemas === 0 && r.resumen.tjue.sin_consultar === 1, 'y no cuenta como norma con problemas');
  caido = false; limpiar();

  const ESCRITO = 'Doña Persona Ficticia Inventada y don Otro Nombre Reservado alegan la Ley 5/2048 y la Ley 9/2099. ' +
    'Frente a Mercantil Secreta SL, la sentencia del Tribunal de Justicia de 5 de marzo de 2049, asunto C-1/49, obliga a Persona Ficticia. ' +
    'Cita además la sentencia del Tribunal de Justicia de 1 de enero de 2030, C-30/49. El expediente C-99/49 de Nombre Reservado; y también ECLI:EU:T:2049:145. ' +
    'Así la STS 9999/2099, la STC 7777/2096 y la STEDH Apellido Oculto c. España, de 3 de marzo de 2099 (demanda n.º 99999/99).';
  n = red.length;
  r = await revisar(ESCRITO);
  ok(r.citas.map((x) => x.cita).join() === 'Ley 5/2048,Ley 9/2099', 'normas en su lista');
  ok(r.tjue.map((x) => `${x.referencia}=${x.estado}`).join() === 'C-1/49=COINCIDE,C-30/49=DISCREPANCIA,C-99/49=NO_RESUELTA,ECLI:EU:T:2049:145=EXISTE', `TJUE en la suya (${r.tjue.map((x) => `${x.referencia}=${x.estado}`).join()})`);
  ok(r.jurisprudencia.map((x) => x.tribunal).join() === 'TS,TC,TEDH', 'Supremo, TC y TEDH siguen aparte, sin verificar');
  const s = r.resumen;
  ok(s.citas === 2 && s.correctas === 1 && s.con_problemas === 1 && s.jurisprudencia === 3, 'recuento de normas sin las del TJUE');
  ok(s.tjue.citas === 4 && s.tjue.coinciden === 1 && s.tjue.existen === 1 && s.tjue.no_coinciden === 1 && s.tjue.no_resueltas === 1 && s.tjue.posibles_expedientes === 1, 'recuento propio del TJUE');
  ok(/NO se comprueba el apartado citado ni lo que el escrito atribuye/.test(es(r.nota_tjue)), 'dice qué NO se comprueba');

  const inf = r.informe_texto;
  const iT = inf.indexOf('JURISPRUDENCIA DEL TRIBUNAL DE JUSTICIA DE LA UE (comprobada en CELLAR; no es legislación)');
  const iO = inf.indexOf('OTRA JURISPRUDENCIA CITADA (no verificada por esta aplicación)');
  ok(iT > 0 && iO > iT, 'informe: sección propia del TJUE, antes de la no verificada');
  const secT = inf.slice(iT, iO);
  const secO = inf.slice(iO, inf.indexOf('[', iO));
  ok(['62049CJ0001', '62049CJ0030', '62049TJ0145'].every((x) => secT.includes(m.atribucionTJUE(x))), 'informe: atribución por CELEX');
  ok(secT.includes('Estado: No coincide: fecha') && secT.includes('ATENCIÓN: Puede no ser del TJUE') && secT.includes('NO se comprueba el apartado citado') && !/STS|STC|demanda/.test(secT), 'informe: rótulos, aviso de expediente y límites en la sección del TJUE');
  ok(/STS 9999\/2099/.test(secO) && /STC 7777\/2096/.test(secO) && /HUDOC/.test(secO) && !/C-1\/49|C-30\/49/.test(secO), 'informe: «no verificada» solo para CENDOJ, TC y TEDH');
  ok(inf.includes(es(r.avisos.tjue)) && inf.includes(TEXTOS['aviso.boe']) && !inf.includes(m.AVISO_TJUE) && !inf.includes(es(r.avisos.ue)) && !inf.includes(TEXTOS['aviso.bopv']), 'informe: aviso del BOE y del TJUE; ni el de la UE ni el del BOPV');
  ok(!/Alfa|Beta|Sala Cuarta/.test(inf + JSON.stringify(r.tjue)), 'ni la fila ni el informe llevan el título (con las partes)');
  ok(inf.includes(es(r.resumen.tjue.texto)) && clave(r.resumen.tjue.texto) === 'tjue.resumen' && /Citas de normas: 2 · correctas: 1/.test(inf), 'informe: los dos recuentos, separados');
  const soloNorma = await h.verificarEscrito({ texto: 'Según la Ley 5/2048.' });
  ok(soloNorma.tjue.length === 0 && soloNorma.nota_tjue === null && !/TJUE|CELLAR|EUR-Lex/.test(soloNorma.informe_texto), 'sin citas del TJUE, el informe no lo nombra');
  const soloTjue = await h.verificarEscrito({ texto: 'Sentencia del Tribunal de Justicia, C-1/49.' });
  ok(soloTjue.estado === 'OK' && soloTjue.nota === null && !soloTjue.informe_texto.includes(TEXTOS['aviso.boe']) && soloTjue.informe_texto.includes(es(soloTjue.avisos.tjue)), 'solo TJUE: sin el aviso del BOE ni la nota de normas');

  console.log('\n14) Fuga: a la red solo asunto, ECLI o CELEX');
  const pedido = red.slice(n);
  const todo = pedido.map((p) => p.texto).join('\n');
  ok(pedido.length > 5 && !/Persona|Ficticia|Inventada|Nombre|Reservado|Mercantil|Secreta|Apellido|Oculto|obliga|alegan|9999|7777|STEDH/i.test(todo) && !/STS \d|STC \d/.test(todo), 'ni un nombre ni una palabra del escrito en ninguna petición');
  ok(pedido.every((p) => ['www.boe.es', 'api.euskadi.eus', 'publications.europa.eu'].includes(p.host)), 'solo los hosts fijos');
  const literales = pedido.filter((p) => p.host === 'publications.europa.eu').flatMap((p) => [...p.texto.matchAll(/"([^"]*)"/g)].map((x) => x[1]));
  ok(literales.length > 5 && literales.every((x) => /^(?:[CT]-\d{1,4}\/\d{2}|ECLI:EU:[CT]:\d{4}:\d+|6\d{4}[CT][JOC]\d{4}|6|[CT][JOC])$/.test(x)), `a CELLAR solo van asuntos, ECLI y CELEX (${[...new Set(literales)].slice(0, 6).join(', ')}…)`);
  ok(!/2049-03-05|2030-01-01|5 de marzo/.test(todo), 'tampoco la fecha citada: se compara aquí');

  console.log('\n15) Tope de 60 citas');
  const leyes = (k) => Array.from({ length: k }, (_, i) => `Ley ${i + 100}/2047`).join(', ');
  r = await h.verificarEscrito({ texto: `${leyes(58)}. Sentencia del Tribunal de Justicia C-1/49; C-30/49; C-31/49; ECLI:EU:T:2049:145.` });
  ok(r.citas.length === 58 && r.tjue.length === 2 && r.truncado.tjue_fuera === 2 && r.truncado.normas_fuera === 0 && r.truncado.detectadas === 62, '58 normas y 4 del TJUE: dos del TJUE fuera');
  ok(/Quedan SIN COMPROBAR: 2 del TJUE \(C-31\/49; ECLI:EU:T:2049:145\)/.test(es(r.truncado.mensaje)) && r.informe_texto.includes(es(r.truncado.mensaje)) && clave(r.truncado.mensaje) === 'tope.mensaje', 'lo dice con su número y cuáles, también en el informe');
  r = await h.verificarEscrito({ texto: `${leyes(62)}. Sentencia del Tribunal de Justicia C-1/49.` });
  ok(r.tjue.length === 0 && /2 de normas y 1 del TJUE \(C-1\/49\)/.test(es(r.truncado.mensaje)) && r.resumen.tjue.citas === 0, '62 normas: la del TJUE ni se consulta, y lo dice');
  r = await h.verificarEscrito({ texto: `${leyes(59)}. Sentencia del Tribunal de Justicia C-1/49.` });
  ok(r.truncado === null && r.citas.length === 59 && r.tjue.length === 1, 'justo 60: nada fuera (las del TJUE no cuentan como truncadas)');

  console.log('\n16) Cita suelta del TJUE');
  r = await h.verificarCitaSuelta({ cita: 'sentencia del Tribunal de Justicia de 5 de marzo de 2049, C-1/49' });
  ok(r.estado === 'OK' && r.citas.length === 0 && r.nota === null && r.tjue.length === 1 && r.tjue[0].estado === 'COINCIDE' && r.nota_tjue && r.avisos.tjue === f3aviso(r), 'misma fila, en su lista y con su nota'); limpio(r.tjue, 'cita suelta');
  for (const sola of ['C-1/49', 'asunto C-1/49', 'Asunto C-1/49.']) {
    r = await h.verificarCitaSuelta({ cita: sola });
    ok(r.tjue[0].estado === 'EXISTE' && r.tjue[0].posible_expediente === null, `cita suelta que es solo el asunto («${sola}»): se da por del TJUE, sin el aviso de expediente propio`);
  }
  r = await h.verificarCitaSuelta({ cita: 'expediente C-1/49 del Ayuntamiento' });
  ok(r.tjue[0].posible_expediente, 'cita suelta con más texto que el asunto: el aviso sigue');
  r = await h.verificarCitaSuelta({ cita: 'Ley 5/2048 y asunto C-99/49' });
  ok(r.citas.length === 1 && r.citas[0].estado === 'NORMA_VIGENTE' && r.tjue.length === 1 && r.tjue[0].estado === 'NO_RESUELTA' && r.nota === null, 'norma y TJUE en la misma línea: cada una en su lista');
  r = await h.verificarCitaSuelta({ cita: 'Alfa SA contra Beta SL' });
  ok(r.estado === 'SIN_CITA' && /asunto/.test(es(r.detalle)), 'nombres de partes: no es una cita, no se busca nada');

  console.log('\n17) Pantalla «Verificar escrito»');
  const sec = /\{ tipo: 'escrito'[\s\S]*?\},\n/.exec(appJs)[0];
  const textosSec = [...sec.matchAll(/M\('([\w.]+)'\)/g)].map((x) => TEXTOS[x[1]]).join(' ');
  ok(/TJUE/.test(textosSec) && /no legislación/.test(textosSec) && !Object.values(TEXTOS).some((v) => String(v).includes('La jurisprudencia no se verifica aquí')), 'cabecera y pie al día');
  const bloque = appJs.slice(appJs.indexOf('/* Citas del TJUE: jurisprudencia comprobada'), appJs.indexOf('/* Cita suelta: una línea'));
  ok(bloque.length > 1500 && !/innerHTML|insertAdjacentHTML/.test(bloque) && /abrirCitaTJUE\(/.test(bloque) && /r\.nota_tjue/.test(bloque) && /r\.avisos\.tjue/.test(bloque), 'tabla propia, sin HTML crudo, con botón a la ficha, nota y aviso');
  ok((appJs.match(/bloqueCitasTJUE\(r\)/g) || []).length === 3, 'la usan el escrito y la cita suelta');
}
const f3aviso = (r) => (clave(r.avisos.tjue) === 'aviso.tjue' && clave(r.avisos.ue) === 'aviso.ue' && /no legislación/.test(es(r.avisos.tjue)) ? r.avisos.tjue : null);

(async () => {
  console.log('\n1) Validación antes de la red');
  const antes = peticionesRed;
  for (const mala of ['C-1/25" } DROP', 'ECLI:EU:C:2026:994" } ; x', '62025CJ0029" }', '', '   ', 'hola', 'Alfa SA contra Beta SL', 'x'.repeat(200), 42, null, { toString: () => 'C-1/49' }]) {
    const r = await h.tjueFicha({ referencia: mala });
    ok(r.estado === 'DATOS_NO_VALIDOS' && /Escribe un asunto/.test(es(r.detalle)), 'ficha: referencia no válida');
    const t = await h.tjueTexto({ referencia: mala });
    ok(t.estado === 'DATOS_NO_VALIDOS', 'texto: referencia no válida');
    const a = await h.tjueArchivo({ referencia: mala });
    ok(a.estado === 'DATOS_NO_VALIDOS' && !a.contenido, 'archivo: referencia no válida, sin contenido');
  }
  ok((await h.tjueFicha({ referencia: 'C-1/49', idioma: 'fr' })).estado === 'DATOS_NO_VALIDOS', 'idioma no válido: DATOS_NO_VALIDOS (no es un fallo de la red)');
  ok((await h.tjueFicha({ referencia: 'C-1/49', tipo: 'dictamen' })).estado === 'DATOS_NO_VALIDOS', 'tipo no válido: DATOS_NO_VALIDOS (no es un fallo de la red)');
  ok((await h.tjueTexto({ referencia: 'C-30/49', apartado_desde: 5, apartado_hasta: 2 })).estado === 'DATOS_NO_VALIDOS', 'apartado final menor que el inicial: DATOS_NO_VALIDOS (no es un fallo de la red)');
  ok((await h.tjueTexto({ referencia: 'C-30/49', apartado_desde: 'x' })).estado === 'DATOS_NO_VALIDOS', 'apartado no numérico: DATOS_NO_VALIDOS (no es un fallo de la red)');
  ok((await h.tjueTexto({ referencia: 'C-30/49', apartados: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] })).estado === 'DATOS_NO_VALIDOS', 'más de 10 apartados sueltos: DATOS_NO_VALIDOS (no es un fallo de la red)');
  ok((await h.tjueTexto({ referencia: 'C-30/49', apartados: [1], apartado_desde: 2 })).estado === 'DATOS_NO_VALIDOS', 'apartados sueltos y tramo a la vez: DATOS_NO_VALIDOS (no es un fallo de la red)');
  ok((await h.tjueBuscar({})).estado === 'DATOS_NO_VALIDOS', 'búsqueda sin palabras: DATOS_NO_VALIDOS (no es un fallo de la red)');
  ok((await h.tjueBuscar({ texto_es: 'hipoteca', tipo: 'x' })).estado === 'DATOS_NO_VALIDOS', 'búsqueda con tipo no válido: DATOS_NO_VALIDOS (no es un fallo de la red)');
  ok((await h.tjueBuscar({ texto_es: 'hipoteca', tribunal: 'XX' })).estado === 'DATOS_NO_VALIDOS', 'búsqueda con tribunal no válido: DATOS_NO_VALIDOS (no es un fallo de la red)');
  ok((await h.tjueBuscar({ texto_es: 'hipoteca', anio_desde: 1800 })).estado === 'DATOS_NO_VALIDOS', 'búsqueda con año fuera de rango: DATOS_NO_VALIDOS (no es un fallo de la red)');
  ok((await h.tjueBuscar({ texto_es: 'hipoteca', anio_desde: 2030, anio_hasta: 2020 })).estado === 'DATOS_NO_VALIDOS', 'años al revés: DATOS_NO_VALIDOS (no es un fallo de la red)');
  const vacia = await h.tjueBuscar({ texto_es: 'las de la' });
  ok(vacia.estado === 'DATOS_NO_VALIDOS' && /palabra significativa/.test(es(vacia.detalle)), 'solo palabras vacías: DATOS_NO_VALIDOS (no es un fallo de la red) con mensaje propio');
  ok(peticionesRed === antes, 'nada de lo anterior llega a la red');

  console.log('\n2) Búsqueda');
  const b = await h.tjueBuscar({ texto_es: 'hipoteca*', texto_en: 'mortgage', limite: 5 });
  ok(b.estado === 'OK' && b.resoluciones.length >= 3 && b.resultados === b.resoluciones.length, 'OK con resoluciones');
  propia(b, 'búsqueda'); limpio(b, 'búsqueda');
  ok(b.resoluciones.every((x) => x.atribucion === m.atribucionTJUE(x.celex) && x.atribucion.includes(`CELEX ${x.celex}`)), 'cada resolución lleva su atribución con su CELEX');
  ok(b.resoluciones.every((x) => m.RE_CELEX_TJUE.test(x.celex)) && !JSON.stringify(b).includes('_SUM'), 'solo CELEX de resoluciones (la basura del núcleo no pasa)');
  ok(b.atribucion.includes('Fuente: EUR-Lex') && b.resoluciones.every((x) => b.atribucion.includes(x.celex)), 'una línea final de atribución con todos los CELEX listados');
  ok(b.resoluciones.every((x) => x.url_curia === null || x.url_curia.startsWith('https://curia.europa.eu/juris/liste.jsf?num=')), 'enlace a InfoCuria solo con el asunto validado');
  ok(b.resoluciones.some((x) => x.encontrada_por.length === 2), 'dice por qué idioma se encontró (los dos)');
  ok(JSON.stringify(b).indexOf('AVISO') === -1 && !('alternativas' in b), 'sin restos del núcleo');
  const sinR = await h.tjueBuscar({ texto_es: 'inexistente' });
  // El transporte falso devuelve siempre las mismas filas; se fuerza SIN_RESULTADOS con un filtro que no cumple nada.
  ok(sinR.estado === 'OK' || sinR.estado === 'SIN_RESULTADOS', 'otra búsqueda responde');
  const original = m.buscarJurisprudenciaTJUE;
  const h2 = crearManejadores({ ...m, buscarJurisprudenciaTJUE: async () => ({ resoluciones: [], hay_mas: false }) });
  const sr = await h2.tjueBuscar({ texto_es: 'inexistente' });
  ok(sr.estado === 'SIN_RESULTADOS' && sr.resoluciones.length === 0 && /No significa que la resolución no exista/.test(es(sr.detalle)), 'SIN_RESULTADOS con mensaje propio'); propia(sr, 'SIN_RESULTADOS'); limpio(sr, 'SIN_RESULTADOS');
  ok(original === m.buscarJurisprudenciaTJUE, 'el núcleo no se toca');
  let visto = null;
  const h3 = crearManejadores({ ...m, buscarJurisprudenciaTJUE: async (p) => { visto = p; return { resoluciones: [], hay_mas: false }; } });
  await h3.tjueBuscar({ texto_es: 'cláusula', anio_desde: 2020, tribunal: 'TG', tipo: 'auto' });
  ok(visto.anio_desde === 2020 && visto.anio_hasta === Number(m.hoyISO().slice(0, 4)) + 1 && visto.tribunal === 'TG' && visto.tipo === 'auto', 'solo el año inicial significa «de ese año en adelante»');
  await h3.tjueBuscar({ texto_es: 'cláusula', anio_hasta: 2020 });
  ok(visto.anio_desde === 1952 && visto.anio_hasta === 2020, 'solo el año final: desde 1952');

  console.log('\n3) Ficha');
  const f = await h.tjueFicha({ referencia: 'C-1/49' });
  ok(f.estado === 'OK' && f.celex === '62049CJ0001' && f.ecli === 'ECLI:EU:C:2049:1' && f.asunto === 'C-1/49' && f.fecha === '05/03/2049', 'asunto → sentencia con sus datos');
  propia(f, 'ficha'); limpio(f, 'ficha');
  ok(f.atribucion === 'Fuente: EUR-Lex, CELEX 62049CJ0001, © Unión Europea, https://eur-lex.europa.eu', 'atribución con el CELEX');
  ok(f.formacion === 'Sala Cuarta (inventada)' && f.materias.includes('Consumo (inventado)') && f.pais_origen === 'SVK', 'etiquetas de CELLAR si las hay, el código si no');
  ok(f.documentos_del_asunto.length >= 2 && f.documentos_del_asunto.every((d) => d.atribucion.includes(d.celex)), 'documentos del asunto, cada uno con su atribución');
  ok(f.texto_disponible.es === true && f.texto_disponible.en === true, 'texto disponible por idioma (booleanos)');
  ok(f.url.startsWith('https://eur-lex.europa.eu/') && f.url_curia === 'https://curia.europa.eu/juris/liste.jsf?num=C-1/49&language=es', 'enlaces a EUR-Lex y al asunto en InfoCuria');
  ok(urlPermitida(f.url) && urlPermitida(f.url_curia) && !urlPermitida('http://curia.europa.eu/x') && !urlPermitida('https://curia.europa.eu.evil.com/x') && !urlPermitida('https://infocuria.curia.europa.eu/'), 'solo se abren https de curia.europa.eu y eur-lex.europa.eu exactos');
  ok(f.resolucion_nacional === 'Tribunal inventado, Resolución de 01/01/2048 (1/2048)', 'resolución nacional sin el código «*A9*» de CELLAR');
  const hNac = crearManejadores({ ...m, fichaJurisprudenciaTJUE: async (...a) => ({ ...(await m.fichaJurisprudenciaTJUE(...a)),
    resolucion_nacional: '*A9* Tribunal inventado, auto de 01/01/2048 *P1* ** AFFAIRE INVENTADA ** Tribunal inventado bis, 02/02/2048' }) });
  const fNac = await hNac.tjueFicha({ referencia: 'C-1/49' });
  ok(fNac.resolucion_nacional === 'Tribunal inventado, auto de 01/01/2048 · AFFAIRE INVENTADA Tribunal inventado bis, 02/02/2048', 'varias resoluciones nacionales: sin «*P1*» ni «**», separadas por «·»');
  const porEcli = await h.tjueFicha({ referencia: 'ecli:eu:c:2049:30' });
  ok(porEcli.estado === 'OK' && porEcli.celex === '62049CJ0030', 'ECLI en minúsculas se normaliza');
  const porCelex = await h.tjueFicha({ referencia: ' 62049cj0030 ' });
  ok(porCelex.estado === 'OK' && porCelex.celex === '62049CJ0030', 'CELEX en minúsculas y con espacios se normaliza');
  const conc = await h.tjueFicha({ referencia: 'C-1/49', tipo: 'conclusiones' });
  ok(conc.estado === 'OK' && conc.celex === '62049CC0001' && conc.tipo_documento === 'Conclusiones del Abogado General', 'tipo conclusiones');
  const nr = await h.tjueFicha({ referencia: 'C-99/49' });
  ok(nr.estado === 'NO_RESUELTA' && /No encontrarla no significa que no exista/.test(es(nr.detalle)), 'NO_RESUELTA con mensaje propio'); propia(nr, 'NO_RESUELTA'); limpio(nr, 'NO_RESUELTA');
  ok(nr.atribucion === m.ATRIBUCION_TJUE, 'sin resolución: atribución general, sin CELEX inventado');
  const amb = await h.tjueFicha({ referencia: 'ECLI:EU:C:2049:20' });
  ok(amb.estado === 'AMBIGUA' && amb.alternativas.length === 2 && !('celex' in amb) && !('obra' in amb), 'AMBIGUA: alternativas, ninguna elegida');
  ok(amb.alternativas.every((a) => a.atribucion.includes(a.celex)), 'AMBIGUA: cada alternativa con su atribución'); propia(amb, 'AMBIGUA'); limpio(amb, 'AMBIGUA');
  ok(textosPersona(f).concat(textosPersona(nr)).every((t) => !/campo|«\w+_\w+»/i.test(t)), 'sin la palabra «campo»');
  // Revisión de riesgo (fase 5): el asunto existe en CELLAR, pero sin lo pedido. Nunca «no se ha localizado», ni se elige por su cuenta.
  const soloConc = await h.tjueFicha({ referencia: 'C-3/49' });
  ok(soloConc.estado === 'NO_RESUELTA' && !/No se ha localizado/.test(es(soloConc.detalle)) && /CELLAR tiene ese asunto, pero no una sentencia ni un auto/.test(es(soloConc.detalle)),
    'asunto con solo conclusiones: dice que el asunto existe y qué falta');
  ok(soloConc.alternativas.length === 1 && soloConc.alternativas[0].celex === '62049CC0003' && soloConc.alternativas[0].atribucion.includes('62049CC0003') && !('celex' in soloConc),
    'enseña sus documentos (cada uno con su atribución) sin abrir ninguno');
  ok(soloConc.atribucion === m.ATRIBUCION_TJUE, 'sin resolución elegida: atribución general'); propia(soloConc, 'asunto sin lo pedido'); limpio(soloConc, 'asunto sin lo pedido');
  const sinAuto = await h.tjueTexto({ referencia: 'C-1/49', tipo: 'auto' });
  ok(sinAuto.estado === 'NO_RESUELTA' && /pero no un auto/.test(es(sinAuto.detalle)) && sinAuto.alternativas.length >= 2 && !('apartados' in sinAuto) && !('indice' in sinAuto),
    'tipo pedido que el asunto no tiene: lo dice y no da texto de otro documento');
  const appJsAlt = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');
  ok(/\(r\.estado === 'AMBIGUA' \|\| r\.estado === 'NO_RESUELTA'\) && r\.alternativas/.test(appJsAlt), 'la pantalla enseña esos documentos también en «No resuelta»');
  // El enlace a InfoCuria solo abre la lista de un asunto; nada más de ese sitio.
  ok(!urlPermitida('https://curia.europa.eu/') && !urlPermitida('https://curia.europa.eu/juris/recherche.jsf?language=es') &&
    !urlPermitida('https://curia.europa.eu/juris/liste.jsf?num=Juan%20Perez') && !urlPermitida('https://curia.europa.eu/jcms/x') &&
    urlPermitida('https://curia.europa.eu/juris/liste.jsf?num=T-145/49&language=en'), 'InfoCuria: solo la lista de un asunto con número válido');

  console.log('\n4) Texto: índice, tramos, apartados sueltos y fallo');
  const ind = await h.tjueTexto({ referencia: 'C-30/49' });
  ok(ind.estado === 'OK' && ind.modo === 'indice' && ind.apartados_totales === 5 && ind.indice.length >= 2 && ind.provisional === true && ind.tiene_fallo === true, 'índice: secciones, totales, edición provisional, fallo');
  ok(!('apartados' in ind) && !JSON.stringify(ind).includes('Texto inventado del apartado uno'), 'el índice no trae texto de apartados');
  propia(ind, 'índice'); limpio(ind, 'índice');
  ok(ind.atribucion.includes('CELEX 62049CJ0030') && clave(ind.nota) === 'tjue.nota_texto' && es(ind.nota) === 'Texto extraído y limpiado del documento de CELLAR (sin notas al pie ni formato). No es la versión auténtica.', 'atribución con CELEX y nota de texto no auténtico');
  const tramo = await h.tjueTexto({ referencia: 'C-30/49', apartado_desde: 2, apartado_hasta: 3 });
  ok(tramo.estado === 'OK' && tramo.modo === 'texto' && tramo.apartados.map((a) => a.numero).join() === '2,3' && !tramo.siguiente, 'tramo de apartados');
  ok(tramo.apartados[1].texto.includes('quitada') && !tramo.apartados[1].texto.includes('Footnote'), 'texto limpio, sin notas'); propia(tramo, 'tramo'); limpio(tramo, 'tramo');
  const sueltos = await h.tjueTexto({ referencia: 'C-30/49', apartados: [1, 5] });
  ok(sueltos.apartados.map((a) => a.numero).join() === '1,5', 'apartados sueltos');
  const fallo = await h.tjueTexto({ referencia: 'C-30/49', fallo: true });
  ok(fallo.estado === 'OK' && fallo.fallo && fallo.fallo.puntos.length === 2 && fallo.provisional === true, 'fallo con sus puntos'); limpio(fallo, 'fallo');
  // «Copiar con atribución» (revisión de riesgo, fase 5): lo arma el manejador, con «Edición provisional» si lo es.
  ok(tramo.copia.startsWith('C-30/49 · ') && /ECLI:EU:C:2049:30 · apartados 2 a 3\n/.test(tramo.copia) && tramo.copia.includes('Edición provisional') &&
    tramo.copia.includes('\n2. ') && tramo.copia.endsWith('Fuente: EUR-Lex, CELEX 62049CJ0030, © Unión Europea, https://eur-lex.europa.eu'), 'copia de un tramo: cabecera, edición provisional, apartados y atribución');
  ok(fallo.copia_fallo.includes('· fallo\nEdición provisional') && fallo.copia_fallo.includes('Primer punto inventado') && fallo.copia_fallo.endsWith('CELEX 62049CJ0030, © Unión Europea, https://eur-lex.europa.eu'), 'copia del fallo: edición provisional y atribución');
  ok(!(await h.tjueTexto({ referencia: 'C-31/49', apartados: [1] })).copia.includes('Edición provisional'), 'sin edición provisional, la copia no lo dice');
  ok(!('copia' in ind) && !('copia_fallo' in tramo), 'sin texto, nada que copiar');
  const hCortado = crearManejadores({ ...m, textoJurisprudenciaTJUE: async () => ({
    estado: 'OK', modo: 'texto', celex: '62049CJ0036', asunto: 'C-36/49', tipo_documento: 'Sentencia', ecli: 'ECLI:EU:C:2049:36', fecha: '05/03/2049', provisional: false,
    apartados: [{ numero: 7, texto: 'Comienzo inventado del apartado.', truncado: true }] }) });
  const cortado = await hCortado.tjueTexto({ referencia: 'C-36/49', apartados: [7] });
  ok(/7\. Comienzo inventado del apartado\. \[…\] \(apartado cortado aquí por su longitud: el resto, en EUR-Lex\)/.test(cortado.copia), 'un apartado cortado se copia diciendo que está cortado');
  const appJsCopia = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');
  ok(/window\.boe\.copiar\(r\.copia\)/.test(appJsCopia) && /window\.boe\.copiar\(r\.copia_fallo\)/.test(appJsCopia) && !/function textoCopiaTJUE/.test(appJsCopia), 'la pantalla copia lo que arma el manejador');
  const largo = await h.tjueTexto({ referencia: 'C-36/49', apartado_desde: 1 });
  ok(largo.estado === 'OK' && largo.apartados.length <= 10 && largo.apartados.length >= 1 && largo.siguiente && largo.siguiente.apartado_desde === largo.apartados[largo.apartados.length - 1].numero + 1, 'tope por pantalla y «siguiente»');
  ok(largo.apartados.reduce((s, a) => s + a.texto.length, 0) <= m.TJUE_MAX_CARACTERES + 6000, 'no supera el tope de caracteres'); limpio(largo, 'tramo largo');
  const noAp = await h.tjueTexto({ referencia: 'C-30/49', apartados: [77] });
  ok(noAp.estado === 'APARTADO_NO_ENCONTRADO' && noAp.apartados_totales === 5 && /tiene 5/.test(es(noAp.detalle)), 'APARTADO_NO_ENCONTRADO'); propia(noAp, 'APARTADO_NO_ENCONTRADO'); limpio(noAp, 'APARTADO_NO_ENCONTRADO');
  const b2 = await h.tjueTexto({ referencia: 'C-31/49' });
  ok(b2.estado === 'OK' && b2.provisional === false && b2.apartados_totales >= 3, 'formato antiguo de EUR-Lex (XHTML)');
  const c3 = await h.tjueTexto({ referencia: 'C-32/49', tipo: 'conclusiones', apartado_desde: 4, apartado_hasta: 4 });
  ok(c3.estado === 'OK' && c3.apartados[0].numero === 4 && c3.provisional === true, 'XHTML de la Recopilación (conclusiones)');
  const sinFalloConc = await h.tjueTexto({ referencia: 'C-32/49', tipo: 'conclusiones', fallo: true });
  ok(sinFalloConc.estado === 'OK' && sinFalloConc.fallo === null && /conclusiones/.test(es(sinFalloConc.detalle_fallo)) && !/\bfallo: true\b/.test(es(sinFalloConc.detalle_fallo)), 'conclusiones sin fallo: lo dice con palabras'); limpio(sinFalloConc, 'sin fallo');

  console.log('\n5) Idioma: nunca se cambia solo');
  const peticionesAntes = peticiones.length;
  const idi = await h.tjueTexto({ referencia: 'C-2/49', tipo: 'auto' });
  ok(idi.estado === 'IDIOMA_NO_DISPONIBLE' && idi.otra_lengua_disponible === 'en' && idi.idioma === 'es' && !('apartados' in idi) && !('indice' in idi), 'IDIOMA_NO_DISPONIBLE: ofrece el inglés y no lo usa');
  ok(/La aplicación no cambia de idioma por su cuenta/.test(es(idi.detalle)), 'lo dice con palabras'); propia(idi, 'IDIOMA_NO_DISPONIBLE'); limpio(idi, 'IDIOMA_NO_DISPONIBLE');
  ok(!peticiones.slice(peticionesAntes).some((p) => /^\/documento\/aaaa0002/.test(p.path)), 'no se descarga el documento en inglés');
  const idiEn = await h.tjueTexto({ referencia: 'C-2/49', tipo: 'auto', idioma: 'en' });
  ok(idiEn.estado === 'OK' && idiEn.idioma === 'en' && idiEn.provisional === true, 'pedido en inglés explícitamente: sí');
  const ni = await h.tjueTexto({ referencia: 'C-33/49' });
  ok(ni.estado === 'IDIOMA_NO_DISPONIBLE' && ni.otra_lengua_disponible === null && /ni en castellano ni en inglés/.test(es(ni.detalle)), 'sin texto en ninguno de los dos idiomas'); limpio(ni, 'ni uno ni otro');

  console.log('\n6) SIN_TEXTO y SIN_ESTRUCTURA');
  const st = await h.tjueTexto({ referencia: 'C-34/49' });
  ok(st.estado === 'SIN_TEXTO' && !('apartados' in st), 'SIN_TEXTO'); propia(st, 'SIN_TEXTO'); limpio(st, 'SIN_TEXTO');
  const se = await h.tjueTexto({ referencia: 'C-35/49' });
  ok(se.estado === 'SIN_ESTRUCTURA' && !JSON.stringify(se).includes('Texto sin ninguna estructura') && /EUR-Lex/.test(es(se.detalle)), 'SIN_ESTRUCTURA: ni una línea de texto a granel'); propia(se, 'SIN_ESTRUCTURA'); limpio(se, 'SIN_ESTRUCTURA');
  ok(st.atribucion.includes('CELEX 62049CJ0034') && se.atribucion.includes('CELEX 62049CJ0035'), 'también con CELEX en estos estados');

  console.log('\n7) Errores de red: ERROR con mensaje propio');
  fallosSparql.push('timeout', 'timeout', 'timeout');
  const er = await h.tjueFicha({ referencia: 'C-3/49', tipo: 'conclusiones' });
  ok(er.estado === 'ERROR' && /Inténtalo de nuevo/.test(es(er.detalle)) && !/timeout/.test(es(er.detalle)), 'ERROR de red, sin el mensaje técnico'); propia(er, 'ERROR'); limpio(er, 'ERROR');
  fallosSparql.length = 0;
  fallosSparql.push(503, 503, 503);
  const er2 = await h.tjueBuscar({ texto_es: 'hipoteca' });
  ok(er2.estado === 'ERROR' && /503/.test(es(er2.detalle)) && !/Maintenance/.test(JSON.stringify(er2)), 'ERROR 503: código sí, cuerpo de la respuesta no');
  fallosSparql.length = 0;
  // Un fallo raro con jerga del núcleo nunca llega a la persona tal cual.
  const hMalo = crearManejadores({ ...m, fichaJurisprudenciaTJUE: async () => { throw new Error('campo "atribucion" mal; si el usuario lo acepta'); } });
  const erMalo = await hMalo.tjueFicha({ referencia: 'C-1/49' });
  ok(erMalo.estado === 'ERROR' && textosPersona(erMalo).every((t) => !RE_JERGA.test(t)), 'un error interno no deja pasar jerga del núcleo');

  console.log('\n8) Nada del texto en disco; solo en memoria');
  const enDisco = fs.readdirSync(cacheDir).map((n) => fs.readFileSync(path.join(cacheDir, n), 'utf8')).join('\n');
  ok(!enDisco.includes('Texto inventado del apartado uno') && !enDisco.includes('Apartado cinco sobre costas') && !enDisco.includes('Apartado largo'), 'el texto de las resoluciones no se guarda en la caché de disco (tjueCacheDisco: false)');
  const mainJs = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const preloadJs = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  ok(/tjueCacheDisco: false/.test(mainJs), 'main.js configura tjueCacheDisco: false');
  for (const c of ['tjue:buscar', 'tjue:ficha', 'tjue:texto', 'tjue:guardar']) ok(mainJs.includes(c) || (c !== 'tjue:guardar' && mainJs.includes("'tjue:" + '${canal}') || mainJs.includes('`tjue:${canal}`')), `main.js registra ${c}`);
  for (const c of ['tjueBuscar', 'tjueFicha', 'tjueTexto', 'tjueGuardar']) ok(preloadJs.includes(`${c}: invocar('tjue:`), `preload.js expone ${c}`);
  ok(/limpiarCache/.test(mainJs), 'main.js llama a la limpieza al arrancar');
  // Revisión de riesgo (fase 5): hasta la fase 6 los títulos y fichas de CELLAR sí van a la caché de disco: el diálogo no puede decir «nada».
  // Desde la fase 2 (idiomas) el texto del diálogo está en textos-es.js; main.js usa su clave.
  const dlgTjue = TEXTOS['dialogo.tjue.detalle'];
  ok(/textos\('dialogo\.tjue\.detalle'\)/.test(mainJs) && /Puede contener datos personales/.test(dlgTjue) && /no guarda por su cuenta el texto de las resoluciones/.test(dlgTjue) && !/no guarda nada por su cuenta/.test(dlgTjue),
    'el diálogo de guardar avisa de los datos personales y no promete más de lo que hace la app');

  console.log('\n9) Archivo para guardar (A2)');
  const ar = await h.tjueArchivo({ referencia: 'C-30/49' });
  ok(ar.estado === 'OK' && ar.nombre_archivo === 'TJUE_C-30-49.txt', 'nombre propuesto solo con el asunto');
  ok(!/Inventada|Alfa|Beta|Zeta/.test(ar.nombre_archivo) && /^TJUE_[A-Za-z0-9_-]+\.txt$/.test(ar.nombre_archivo), 'el nombre no lleva nada más');
  propia(ar, 'archivo');
  for (const trozo of ['Asunto: C-30/49', 'ECLI: ECLI:EU:C:2049:30', 'CELEX: 62049CJ0030', `Consultado el: ${m.hoyISO()}`, 'https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:62049CJ0030',
    'Fuente: EUR-Lex, CELEX 62049CJ0030, © Unión Europea, https://eur-lex.europa.eu', 'EDICIÓN PROVISIONAL', 'No es la versión auténtica', 'Puede contener datos personales',
    '1. Texto inventado del apartado uno.', '5. Apartado cinco sobre costas inventadas.', '[Derecho inventado]', 'FALLO', 'Primer punto inventado', 'Segundo punto inventado']) {
    ok(ar.contenido.includes(trozo), `el archivo incluye «${trozo.slice(0, 50)}»`);
  }
  ok(ar.contenido.split('\n').filter((x) => /^\d+\. /.test(x)).length === 5, 'resolución entera: sus 5 apartados');
  ok(!ar.contenido.includes('Footnote') && !ar.contenido.includes('Texto de la nota inventada'), 'sin notas al pie');
  ok(!ar.contenido.includes('Sentencia inventada (formato A)'), 'el título de CELLAR (con las partes) no va en el archivo');
  const arLargo = await h.tjueArchivo({ referencia: 'C-36/49' });
  ok(arLargo.estado === 'OK' && arLargo.contenido.split('\n').filter((x) => /^\d+\. /.test(x)).length === 20, 'sin el tope de 10 apartados de pantalla: los 20');
  const arNoProv = await h.tjueArchivo({ referencia: 'C-31/49' });
  ok(arNoProv.estado === 'OK' && !arNoProv.contenido.includes('EDICIÓN PROVISIONAL'), 'no provisional: sin esa línea');
  const arSinAsunto = await h.tjueArchivo({ referencia: '62049CJ0037' });
  ok(arSinAsunto.estado === 'OK' && arSinAsunto.nombre_archivo === 'TJUE_C-37-49.txt' && arSinAsunto.contenido.includes('Asunto: C-37/49'), 'título sin asunto: se usa el que da el CELEX');
  const arSE = await h.tjueArchivo({ referencia: 'C-35/49' });
  ok(arSE.estado === 'SIN_ESTRUCTURA' && !arSE.contenido, 'SIN_ESTRUCTURA: sin archivo'); limpio(arSE, 'archivo SIN_ESTRUCTURA');
  const arST = await h.tjueArchivo({ referencia: 'C-34/49' });
  ok(arST.estado === 'SIN_TEXTO' && !arST.contenido, 'SIN_TEXTO: sin archivo');
  const arIdi = await h.tjueArchivo({ referencia: 'C-2/49', tipo: 'auto' });
  ok(arIdi.estado === 'IDIOMA_NO_DISPONIBLE' && !arIdi.contenido && arIdi.otra_lengua_disponible === 'en', 'IDIOMA_NO_DISPONIBLE: sin archivo y sin cambiar de idioma');
  const arNR = await h.tjueArchivo({ referencia: 'C-99/49' });
  ok(arNR.estado === 'NO_RESUELTA' && !arNR.contenido, 'NO_RESUELTA: sin archivo');
  ok(!/"[a-z_]+"|_[a-z]/.test(ar.contenido.split('\n').slice(0, 14).join('\n')), 'cabecera del archivo sin nombres de campos');

  console.log('\n10) Limpieza de la caché (A1)');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'limpieza-'));
  const ahora = Date.now();
  const dia = 24 * 60 * 60 * 1000;
  const crear = (nombre, edadDias, contenido = '{}') => { const r = path.join(dir, nombre); fs.writeFileSync(r, contenido); const t = new Date(ahora - edadDias * dia); fs.utimesSync(r, t, t); return r; };
  const vieja = crear('a'.repeat(64) + '.json', 45);
  const casi = crear('b'.repeat(64) + '.json', 29);
  const nueva = crear('c'.repeat(64) + '.json', 0);
  const viejaOtra = crear('cendoj-autorizaciones.jsonl', 90, 'registro');
  const viejaTxt = crear('notas.txt', 90, 'nota');
  const viejaRara = crear('con espacios.json', 90);
  fs.mkdirSync(path.join(dir, 'sub.json'));
  crear('sub.json/dentro.json', 90);
  fs.utimesSync(path.join(dir, 'sub.json'), new Date(ahora - 90 * dia), new Date(ahora - 90 * dia));
  const fuera = fs.mkdtempSync(path.join(os.tmpdir(), 'fuera-'));
  const ajeno = path.join(fuera, 'ajeno.json'); fs.writeFileSync(ajeno, '{}'); fs.utimesSync(ajeno, new Date(ahora - 90 * dia), new Date(ahora - 90 * dia));
  try { fs.symlinkSync(ajeno, path.join(dir, 'enlace.json')); } catch { /* sin enlaces en este sistema */ }
  const res = limpiarCache({ fs, path, carpeta: dir, ahora });
  ok(!fs.existsSync(vieja) && fs.existsSync(casi) && fs.existsSync(nueva), 'borra el .json de 45 días y deja el de 29 y el de hoy');
  ok(fs.existsSync(viejaOtra) && fs.existsSync(viejaTxt) && fs.existsSync(viejaRara), 'no toca lo que no es un .json de la caché (ni el registro del CENDOJ)');
  ok(fs.existsSync(path.join(dir, 'sub.json', 'dentro.json')) && fs.existsSync(ajeno), 'no entra en subcarpetas ni sigue enlaces simbólicos');
  ok(res.borrados === 1 && res.errores === 0, `cuenta: ${JSON.stringify(res)}`);
  ok(MAX_EDAD_MS === 30 * dia, 'el plazo es de 30 días');
  ok(JSON.stringify(limpiarCache({ fs, path, carpeta: path.join(dir, 'no-existe'), ahora })).includes('"errores":1'), 'carpeta inexistente: no lanza, cuenta el error');
  ok(limpiarCache({ fs, path, carpeta: undefined }).borrados === 0 && limpiarCache({ fs, path, carpeta: 42 }).borrados === 0, 'carpeta no válida: nada');
  const fsMalo = { ...fs, unlinkSync: () => { throw new Error('en uso'); } };
  const viejaDos = crear('d'.repeat(64) + '.json', 60);
  let lanzo = false; let r2;
  try { r2 = limpiarCache({ fs: fsMalo, path, carpeta: dir, ahora }); } catch { lanzo = true; }
  ok(!lanzo && r2.errores === 1 && fs.existsSync(viejaDos), 'un archivo que no se puede borrar no impide seguir ni lanza');

  console.log('\n11) Pestaña (fase 2): orden, banda propia y sin HTML crudo');
  const appJs = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');
  const tipos = [...appJs.matchAll(/\{ tipo: '(\w+)', etiqueta: M\('/g)].map((x) => x[1]);
  ok(tipos.join() === 'todas,buscar,escrito,tc,bopv,borme,ue,tjue,ayuda', `pestañas en orden: TJUE entre Unión Europea y Ayuda (${tipos.join()})`);
  const pieTjue = TEXTOS[/tipo: 'tjue'[\s\S]*?pie: M\('([\w.]+)'\)/.exec(appJs)[1]];
  ok(/no legislación/.test(pieTjue) && /EUR-Lex/.test(pieTjue) && !/BOE · legislación consolidada|Diario Oficial de la Unión Europea/.test(pieTjue), 'pie propio del TJUE, sin el aviso del BOE ni el de las normas de la UE');
  const bloqueTjue = appJs.slice(appJs.indexOf('Jurisprudencia del TJUE (CELLAR)'), appJs.indexOf('Búsqueda única «qué buscar y dónde»'));
  ok(bloqueTjue.length > 5000 && !/innerHTML|insertAdjacentHTML|outerHTML/.test(bloqueTjue), 'la pestaña inserta todo con textContent (nunca HTML)');
  const textosTjue = [...bloqueTjue.matchAll(/'(ui\.[\w.]+)'/g)].map((x) => JSON.stringify(TEXTOS[x[1]])).join(' ');
  ok(/Nunca por nombre de persona/.test(textosTjue) && /Edición provisional/.test(textosTjue) && /Guardar en mi ordenador/.test(textosTjue) && /Siguiente tramo/.test(textosTjue) && /Copiar con atribución/.test(textosTjue), 'aviso de personas, edición provisional, guardar, siguiente tramo y copiar con atribución');
  ok(!/'(Cargar|Ver|Mostrar|Descargar) (todo|toda|la resolución entera)[^']*'/i.test(bloqueTjue), 'sin botón de cargar todo');

  await pruebasCitas(appJs);

  fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(fuera, { recursive: true, force: true }); fs.rmSync(cacheDir, { recursive: true, force: true });
  console.log('\n99) Idiomas (fase 2): ninguna salida lleva frases para la pantalla');
  const malos = salidas.flatMap((x) => problemasPantalla(x.r, x.manejador));
  malos.slice(0, 15).forEach((x) => console.log('    ' + x));
  ok(salidas.length > 50 && malos.length === 0, `${salidas.length} respuestas revisadas, ${malos.length} con frases o claves sin texto`);
  console.log(fallos ? `\n${fallos} FALLO(S)` : '\nTodo bien.');
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
