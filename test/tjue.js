// Pruebas SIN RED de la jurisprudencia del TJUE (fase A: referencias, ficha y búsqueda; fase B: texto, apartados, límites y caché;
// fase C: verificación, procedencia de toda salida y reintentos).
// Transporte falso con el formato real de SPARQL de CELLAR (comprobado el 21/11/2026) y datos INVENTADOS:
// ni un título, ECLI o asunto de sentencia real copiado en el repo.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const m = require('../server/nucleo.js');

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

// Conclusiones con la plantilla reciente de HTML (C01PointAltN, títulos C21-C24, C04 como subtítulo, firma y notas).
const CONCLUSIONES_HTML = `<HTML><BODY><p>Edición provisional</p>
<P class="C36Centre">CONCLUSIONES DEL ABOGADO GENERAL</P>
<P class="C36Centre">presentadas el 1 de marzo de 2049 (<A HREF="#Footnote1" NAME="Footref1">1</A>)</P>
<P class="C38Centregrasgrandespacement">Asunto C&#8209;32/49</P>
<P class="C37Centregras">Parte inventada</P>
<P class="C02AlineaAltA"><br></P>
<P class="C21Titrenumerote1">I. <B>Introducción</B></P>
<P class="C01PointAltN"><A NAME="point1">1.</A> Primer apartado inventado<A HREF="#Footnote2" NAME="Footref2">2</A>.</P>
<P class="C21Titrenumerote1">II. <B>Análisis</B></P>
<P class="C22Titrenumerote2">A. <B>Primera cuestión</B></P>
<P class="C01PointAltN"><A NAME="point2">2.</A> El artículo inventado dispone:</P>
<P class="C09Marge0avecretrait">«Texto citado inventado.»</P>
<P class="C04Titre1">a) <B>Subtítulo inventado</B></P>
<P class="C01PointAltN"><A NAME="point3">3.</A> Apartado tres inventado.</P>
<P class="C21Titrenumerote1">III. <B>Conclusión</B></P>
<P class="C01PointAltN"><A NAME="point4">4.</A> Propongo al Tribunal de Justicia que responda:</P>
<P class="C02AlineaAltA">«Respuesta inventada.»</P>
<P class="C77SignaturesComposition">Nombre Inventado</P>
<P class="C77Signatures">Firma</P>
<HR>
<P class="C40FootnoteLangue">1 Lengua original: inventada.</P>
<HR>
<P class="Cfootnotetext">2 Nota inventada que no debe salir.</P>
</BODY></HTML>`;

const SIN_CLASES_RARO = '<html><body><p>Texto sin ninguna estructura reconocible.</p><p>1 Esto no es un apartado.</p></body></html>';

const curiaLarga = () => {
  const ps = [];
  for (let n = 1; n <= 20; n++) ps.push(`<P class="C01PointnumeroteAltN"><A NAME="point${n}">${n}</A> ${n <= 14 ? `Apartado corto ${n}.` : `Apartado largo ${n}. ` + 'Texto de relleno inventado. '.repeat(90)}</P>`);
  return `<HTML><BODY><P class="C19Centre">SENTENCIA INVENTADA</P>${ps.join('\n')}<P class="C77Signatures">Firmas</P></BODY></HTML>`;
};

// Expresiones por CELEX y lengua: [uuid, tipo] en el orden en que CELLAR las lista (xhtml primero a propósito).
const EXPRESIONES = {
  '62049CJ0030': { SPA: [['aaaa0030-0000-0000-0000-000000000000.0001', 'xhtml'], ['aaaa0030-0000-0000-0000-000000000000.0001', 'html']] },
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
  const base = { celex: lit(celex), w: uri('http://publications.europa.eu/resource/cellar/obra-' + celex), ecli: lit(o.ecli), fecha: lit(o.fecha) };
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
m.configurar({
  cacheDir,
  transporte: async (pet) => {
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
  },
});

(async () => {
  console.log('1) Referencias: CELEX, ECLI y asunto');
  const esCelex = (c) => m.RE_CELEX_TJUE.test(c);
  ok(esCelex('62025CJ0029') && esCelex('61990CO0006') && esCelex('62018CC0311') && esCelex('62024TJ0145') && esCelex('62024TO0080') && esCelex('62019TC0001'), 'CELEX válidos: CJ, CO, CC, TJ, TO, TC');
  ok(!esCelex('62025CJ0246_SUM') && !esCelex('62024TO0080_INF') && !esCelex('62024CN0572') && !esCelex('32016R0679') && !esCelex('62025CA0029') && !esCelex('62025CJ029'), 'fuera _SUM, _INF, el aviso CN, normas, avisos CA y CELEX cortos');
  ok(m.RE_ECLI_TJUE.test('ECLI:EU:C:2026:994') && m.RE_ECLI_TJUE.test('ECLI:EU:T:2024:12') && !m.RE_ECLI_TJUE.test('ECLI:EU:F:2010:1') && !m.RE_ECLI_TJUE.test('ECLI:ES:TS:2020:1') && !m.RE_ECLI_TJUE.test('ECLI:EU:C:2026:994"'), 'ECLI del Tribunal de Justicia (C) y del General (T), no otros');
  const a = m.parsearAsuntoTJUE;
  ok(a('C-29/25').base === 'C-29/25' && a('asunto C‑29/25').base === 'C-29/25' && a('Asuntos C – 29 / 25').base === 'C-29/25' && a('c—29/25').base === 'C-29/25', 'asuntos con guion no separable, raya, espacios, "asunto" y minúsculas');
  ok(a('C-572/24 P').sufijo === 'P' && a('C-572/24 P').asunto === 'C-572/24 P' && a('C-572/24 P').celex.sentencia === '62024CJ0572', 'sufijo P: se conserva y no cambia el CELEX');
  ok(a('C-1/25" } DROP') === null && a("C-1/25' ; x") === null && a('C-1/25}') === null && a('29/25') === null && a('D-1/25') === null, 'inyección y formatos raros: no pasan');

  const antes = peticionesRed;
  for (const mala of ['C-1/25" } DROP', 'ECLI:EU:C:2026:994" } ; x', '62025CJ0029" }', '', '   ', 'hola']) {
    await lanza(() => m.resolverReferenciaTJUE(mala), /Referencia no válida/, `referencia no válida: ${JSON.stringify(mala)}`);
  }
  ok(peticionesRed === antes, 'ninguna de ellas llega a la red');
  await lanza(() => m.fichaJurisprudenciaTJUE('C-1/49', 'fr'), /idioma no admitido/, 'idioma no admitido: error');
  await lanza(() => m.fichaJurisprudenciaTJUE('C-1/49', 'es', 'dictamen'), /tipo no válido/, 'tipo no válido: error');

  console.log('\n2) Asunto → CELEX (siglo deducido como hipótesis)');
  ok(a('C-6/90').celex.sentencia === '61990CJ0006' && a('C-6/90').anio === '1990', 'C-6/90 -> 61990CJ0006 (1990, no 2090)');
  ok(a('C-29/25').celex.sentencia === '62025CJ0029' && a('C-29/25').celex.auto === '62025CO0029' && a('C-29/25').celex.conclusiones === '62025CC0029', 'C-29/25 -> 62025 CJ/CO/CC 0029');
  ok(a('T-145/24').celex.sentencia === '62024TJ0145' && a('T-145/24').celex.auto === '62024TO0145' && a('T-145/24').celex.conclusiones === '62024TC0145', 'T-145/24 -> 62024TJ0145 (Tribunal General)');
  ok(a('C-1/54').anio === '1954' && a('C-1/53').anio === '2053', 'límite del siglo: 54 -> 1954 (el Tribunal empezó en 1952)');
  const r1 = await m.resolverReferenciaTJUE('C-6/90');
  ok(r1.estado === 'OK' && r1.obra.celex === '61990CJ0006' && r1.resuelta_por === 'asunto', 'resuelve un asunto de 1990 contrastando con el título');
  ok(consultas.some((q) => /"61990CJ0006"/.test(q) && /"61990CO0006"/.test(q) && /"61990CC0006"/.test(q)), 'una sola consulta con los tres CELEX candidatos');

  console.log('\n3) Búsqueda');
  const b = await m.buscarJurisprudenciaTJUE({ texto_es: 'protección "de" las inventada', texto_en: 'inventada' });
  const qb = consultas[consultas.length - 1];
  ok(b.fuente === m.FUENTE_TJUE && b.tipo === m.TIPO_TJUE && b.aviso === m.AVISO_TJUE && b.aviso !== m.AVISO_UE, 'fuente, tipo y aviso propios del TJUE (nunca el AVISO_UE de normas)');
  const celexes = b.resoluciones.map((r) => r.celex);
  ok(!celexes.some((c) => /_|CN/.test(c)) && celexes.length === 4, 'descarta _SUM, _INF y el aviso CN (segunda barrera en JS)');
  ok(b.resoluciones[0].encontrada_por.join('+') === 'castellano+inglés', 'agrupa por CELEX las filas de las dos lenguas');
  ok(/NOT EXISTS \{ \?w cdm:do_not_index \?x \}/.test(qb) && /STRLEN\(STR\(\?celex\)\) = 11/.test(qb) && /UNION/.test(qb), 'filtra do_not_index en la consulta, CELEX de 11 caracteres y UNION de lenguas');
  ok(qb.includes('"protección" AND "inventada"') && !/"de"|"las"/.test(qb), 'quita las palabras vacías');
  ok(/IN \("CJ", "CO", "CC", "TJ", "TO", "TC"\)/.test(qb), 'sin filtros: los seis tipos y tribunales (orden fijo del código)');
  const r0 = b.resoluciones.find((r) => r.celex === '62049CJ0001');
  ok(r0.asunto === 'C-1/49' && r0.tipo_documento === 'Sentencia' && r0.tribunal === 'Tribunal de Justicia' && r0.fecha === '05/03/2049' && !r0.titulo.includes('#') && r0.titulo.includes(' · '), 'asunto del título, tipo, tribunal, fecha y título legible (# → ·)');
  ok(r0.ecli === 'ECLI:EU:C:2049:1' && r0.url === 'https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:62049CJ0001', 'ECLI y enlace a EUR-Lex (solo enlace)');
  const rauto = b.resoluciones.find((r) => r.celex === '62049CO0002');
  ok(rauto.titulo === null && /no tiene título en castellano/.test(rauto.aviso_idioma) && rauto.asunto === 'C-2/49' && rauto.asunto_deducido_del_celex === true, 'sin título en el idioma pedido lo dice y deduce el asunto del CELEX marcándolo');
  ok(b.resoluciones.find((r) => r.celex === '62049CJ0010').asunto === 'C-10/49 y C-11/49', 'asunto acumulado tal como lo da el título');

  const lim = await m.buscarJurisprudenciaTJUE({ texto_es: 'inventada', limite: 2 });
  ok(lim.resultados === 2 && lim.hay_mas === true, 'respeta limite y avisa de que hay más');
  await m.buscarJurisprudenciaTJUE({ texto_es: 'inventada', limite: 999 });
  ok(/LIMIT 26\b/.test(consultas[consultas.length - 1]), 'el límite máximo es 25 (LIMIT 26 con la fila de más)');
  await m.buscarJurisprudenciaTJUE({ texto_es: 'inventada', tipo: 'auto', tribunal: 'TG', anio_desde: 2020, anio_hasta: 2024 });
  const qf = consultas[consultas.length - 1];
  ok(/IN \("TO"\)/.test(qf) && qf.includes('"2020-01-01"') && qf.includes('"2024-12-31"'), 'tipo auto + tribunal TG -> solo "TO"; años en el filtro de fechas');
  await m.buscarJurisprudenciaTJUE({ texto_es: 'inventada', tipo: 'conclusiones' });
  ok(/IN \("CC", "TC"\)/.test(consultas[consultas.length - 1]), 'tipo conclusiones sin tribunal -> "CC", "TC"');
  await m.buscarJurisprudenciaTJUE({ texto_es: 'inventada', tribunal: 'TJ' });
  ok(/IN \("CJ", "CO", "CC"\)/.test(consultas[consultas.length - 1]), 'tribunal TJ sin tipo -> CJ, CO, CC');
  await m.buscarJurisprudenciaTJUE({ texto_es: `inventada' } ; DROP "x" abc*` });
  const qi = consultas[consultas.length - 1];
  ok(qi.includes(`'"inventada" AND "drop" AND "abc"'`) && !qi.includes("' }") && !qi.includes('"x"'), 'de cada palabra solo pasan letras y números (sin inyección)');
  await lanza(() => m.buscarJurisprudenciaTJUE({ texto_es: 'de la', texto_en: 'of the' }), /Hacen falta palabras/, 'sin palabras útiles: error');
  await lanza(() => m.buscarJurisprudenciaTJUE({ texto_es: 'datos', tipo: 'ley' }), /tipo no válido/, 'tipo desconocido: error');
  await lanza(() => m.buscarJurisprudenciaTJUE({ texto_es: 'datos', tribunal: 'TEDH' }), /tribunal no válido/, 'tribunal desconocido: error');
  await lanza(() => m.buscarJurisprudenciaTJUE({ texto_es: 'datos', anio_desde: 2020, anio_hasta: 2010 }), /años válidos/, 'años al revés: error');
  await lanza(() => m.buscarJurisprudenciaTJUE({ texto_es: 'datos', anio_desde: 1900 }), /años válidos/, 'año anterior al Tribunal: error');

  console.log('\n4) Ficha');
  const f = await m.fichaJurisprudenciaTJUE('C-1/49');
  ok(f.estado === 'OK' && f.resuelta_por === 'asunto' && f.celex === '62049CJ0001' && f.ecli === 'ECLI:EU:C:2049:1' && f.asunto === 'C-1/49', 'ficha por asunto: una sola resolución pese a la obra duplicada do_not_index');
  ok(f.tipo_documento === 'Sentencia' && f.tribunal === 'Tribunal de Justicia' && f.fecha === '05/03/2049' && f.idioma === 'es', 'tipo, tribunal, fecha e idioma');
  ok(f.fuente === m.FUENTE_TJUE && f.tipo === m.TIPO_TJUE && f.aviso === m.AVISO_TJUE && f.url.endsWith('CELEX:62049CJ0001') && /\/ES\//.test(f.url), 'procedencia: fuente, tipo, aviso y url');
  ok(f.formacion === 'CHAMB_04_C' && f.procedimiento === 'REFER_PREL' && f.tipo_procedimiento === 'PREJ' && f.pais_origen === 'SVK' && f.lengua_procedimiento === 'SLK' && f.materias.join() === 'CONS,XXXX', 'códigos de autoridad tal cual (último segmento), sin traducir de memoria');
  ok(f.etiquetas_cellar.formacion === 'Sala Cuarta (inventada)' && f.etiquetas_cellar.materias.CONS === 'Consumo (inventado)' && !('XXXX' in f.etiquetas_cellar.materias) && !('tipo_procedimiento' in f.etiquetas_cellar), 'etiquetas solo las que CELLAR da (lo que no tiene etiqueta se queda en su código)');
  ok(/Tribunal inventado/.test(f.resolucion_nacional) && !/</.test(f.resolucion_nacional) && f.publicada_en_recopilacion_electronica === true, 'resolución nacional limpia y publicada en la Recopilación electrónica');
  ok(f.texto_disponible.es.join() === 'html' && f.texto_disponible.en.join() === 'html,xhtml', 'formatos disponibles por idioma, html antes que xhtml');
  ok(!('provisional' in f), 'ninguna propiedad "provisional" (los metadatos no la dicen)');
  ok(f.documentos_del_asunto.length === 2 && f.documentos_del_asunto[0].celex === '62049CJ0001' && f.documentos_del_asunto[1].celex === '62049CC0001' && f.documentos_del_asunto[1].tipo_documento === 'Conclusiones del Abogado General', 'documentos_del_asunto: sentencia y conclusiones, por ese orden');

  const fe = await m.fichaJurisprudenciaTJUE('ecli:eu:c:2049:1', 'en');
  ok(fe.estado === 'OK' && fe.resuelta_por === 'ecli' && fe.celex === '62049CJ0001' && /\/EN\//.test(fe.url) && fe.titulo === null && /no tiene título en inglés/.test(fe.aviso_idioma) && /Alfa SA/.test(fe.titulo_es), 'por ECLI (minúsculas, en inglés): sin título inglés lo dice y da el castellano de referencia');
  const fe2 = await m.fichaJurisprudenciaTJUE('EU:C:2049:1');
  ok(fe2.estado === 'OK' && fe2.resuelta_por === 'ecli', 'ECLI sin el prefijo "ECLI:"');
  const fc = await m.fichaJurisprudenciaTJUE('62049cj0001');
  ok(fc.estado === 'OK' && fc.resuelta_por === 'celex' && fc.celex === '62049CJ0001', 'por CELEX (minúsculas)');
  const fcc = await m.fichaJurisprudenciaTJUE('62049CC0001');
  ok(fcc.estado === 'OK' && fcc.tipo_documento === 'Conclusiones del Abogado General' && fcc.ecli === 'ECLI:EU:C:2048:77', 'un CELEX de conclusiones se resuelve tal cual, sin cambiarlo por la sentencia');
  const fcon = await m.fichaJurisprudenciaTJUE('C-1/49', 'es', 'conclusiones');
  ok(fcon.estado === 'OK' && fcon.celex === '62049CC0001', 'con tipo "conclusiones" se elige ese documento');
  const faut = await m.fichaJurisprudenciaTJUE('C-2/49', 'en');
  ok(faut.estado === 'OK' && faut.celex === '62049CO0002' && faut.tipo_documento === 'Auto' && /^Order of the Court/.test(faut.titulo) && faut.asunto === 'C-2/49', 'sin sentencia se elige el auto; título inglés y asunto');
  const fsolo = await m.fichaJurisprudenciaTJUE('C-3/49');
  ok(fsolo.estado === 'NO_RESUELTA' && /solo tiene conclusiones/.test(fsolo.detalle) && fsolo.documentos[0].celex === '62049CC0003', 'solo conclusiones y no se piden: NO_RESUELTA con explicación y los documentos');
  const ftg = await m.fichaJurisprudenciaTJUE('asunto T‑145/49');
  ok(ftg.estado === 'OK' && ftg.tribunal === 'Tribunal General' && ftg.celex === '62049TJ0145', 'Tribunal General por asunto con guion no separable');
  const fac = await m.fichaJurisprudenciaTJUE('C-11/49');
  ok(fac.estado === 'OK' && fac.resuelta_por === 'asunto (título)' && fac.celex === '62049CJ0010' && fac.asunto === 'C-10/49 y C-11/49', 'asunto acumulado (segundo): reserva por el índice de texto del título');
  ok(consultas.some((q) => /bif:contains '"C-11\/49"'/.test(q)), 'la reserva busca el asunto exacto con bif:contains');
  const fnoac = await m.fichaJurisprudenciaTJUE('C-5/49');
  ok(fnoac.estado === 'NO_RESUELTA' && /No encontrarla no significa que no exista/.test(fnoac.detalle) && /acumulados/.test(fnoac.detalle) && fnoac.aviso === m.AVISO_TJUE, 'NO_RESUELTA con detalle (formato, acumulados, no encontrar ≠ no existir)');
  const fcnx = await m.fichaJurisprudenciaTJUE('62049CJ9999');
  ok(fcnx.estado === 'NO_RESUELTA', 'un CELEX inexistente: NO_RESUELTA, nunca un texto');
  const fam = await m.fichaJurisprudenciaTJUE('ECLI:EU:C:2049:20');
  ok(fam.estado === 'AMBIGUA' && fam.alternativas.map((x) => x.celex).sort().join() === '62049CJ0020,62049CJ0021', 'ECLI con dos documentos: AMBIGUA con las alternativas, sin elegir');
  const fsuf = await m.fichaJurisprudenciaTJUE('C-1/49 P');
  ok(fsuf.estado === 'NO_RESUELTA', 'con sufijo P exige que el título lo lleve (no confunde una casación con el asunto de primera instancia)');

  console.log('\n5) Texto, formato A (HTML de CURIA)');
  const docPedidos = () => peticiones.filter((x) => /^\/resource\/cellar\//.test(x.path)).map((x) => `${x.path.split('/').pop()}|${x.accept}`);
  let antesDocs = docPedidos().length;
  const ia = await m.textoJurisprudenciaTJUE('62049CJ0030');
  ok(ia.estado === 'OK' && ia.modo === 'indice' && !('apartados' in ia) && ia.apartados_totales === 5 && ia.formato_origen === 'curia-html', 'sin parámetros: solo el índice, sin texto de apartados');
  ok(ia.indice.map((e) => `${e.nivel}:${e.titulo}:${e.apartados}`).join('|') === '1:Marco jurídico:2-3|2:Derecho inventado:2-3|1:Costas:4-5', 'índice con niveles y rangos de apartados');
  ok(ia.provisional === true && ia.tiene_fallo === true && ia.caracteres_totales > 0 && ia.encabezado[0] === 'SENTENCIA DEL TRIBUNAL DE JUSTICIA (Sala Novena)', 'provisional, fallo y encabezado');
  ok(ia.fuente === m.FUENTE_TJUE && ia.tipo === m.TIPO_TJUE && ia.aviso === m.AVISO_TJUE && ia.aviso !== m.AVISO_UE && ia.atribucion === 'Fuente: EUR-Lex, CELEX 62049CJ0030, © Unión Europea, https://eur-lex.europa.eu' && /CELEX:62049CJ0030/.test(ia.url) && ia.celex === '62049CJ0030' && /limpiado/.test(ia.nota), 'procedencia: fuente, tipo, aviso propio, atribución, url, celex y nota');
  ok(docPedidos().slice(antesDocs).join() === 'aaaa0030-0000-0000-0000-000000000000.0001|text/html', 'html antes que xhtml (aunque CELLAR liste antes el xhtml); el xhtml ni se pide');
  const a23 = await m.textoJurisprudenciaTJUE('62049CJ0030', { apartado_desde: 2, apartado_hasta: 3 });
  ok(a23.estado === 'OK' && a23.apartados.map((a) => a.numero).join() === '2,3', 'apartados 2-3');
  ok(a23.apartados[0].texto === 'El artículo inventado dispone:\n«Subapartado inventado:\n– guion inventado.»' && a23.apartados[0].seccion === 'Derecho inventado', 'subapartados (C02/C03) dentro del apartado; sección = título vigente de nivel más bajo');
  ok(a23.apartados[1].texto === 'Apartado tres con nota quitada.' && !a23.siguiente && a23.truncado === false, 'llamada a nota eliminada; sin siguiente');
  const a1 = await m.textoJurisprudenciaTJUE('62049CJ0030', { apartados: [1, 4] });
  ok(a1.apartados[0].texto === 'Texto inventado del apartado uno.' && !/asunto|SENTENCIA|Sentencia/.test(a1.apartados[0].texto), 'el encabezado (y el C02 anterior al primer apartado) queda fuera de los apartados');
  ok(a1.apartados[1].numero === 4 && a1.apartados[1].texto === 'Apartado cuatro, numerado solo en el texto.' && a1.apartados[1].seccion === 'Costas', 'apartado sin NAME="pointN" (como en 2005): número tomado del texto');
  const fa = await m.textoJurisprudenciaTJUE('62049CJ0030', { fallo: true });
  ok(fa.fallo.introduccion === 'En virtud de todo lo expuesto, el Tribunal de Justicia (Sala Novena) declara:' && fa.fallo.puntos.join('|') === '1) Primer punto inventado.|2) Segundo punto inventado.' && !('apartados' in fa), 'fallo: introducción y dos puntos, sin firmas ni nota de lengua');
  const fa2 = await m.textoJurisprudenciaTJUE('62049CJ0030', { apartados: [5], fallo: true });
  ok(fa2.apartados.length === 1 && fa2.fallo.puntos.length === 2, 'fallo combinable con apartados');

  console.log('\n6) Formato B (HTML antiguo de EUR-Lex sin clases)');
  antesDocs = docPedidos().length;
  const ib = await m.textoJurisprudenciaTJUE('62049CJ0031');
  ok(ib.estado === 'OK' && ib.formato_origen === 'eurlex-antiguo' && ib.apartados_totales === 4 && ib.provisional === false, 'cuatro apartados (el sumario "1.", "2." y el índice "1 …" no cuentan); no provisional');
  ok(docPedidos().slice(antesDocs).join() === 'aaaa0031-0000-0000-0000-000000000000.0001|text/html,aaaa0031-0000-0000-0000-000000000000.0001|application/xhtml+xml', '404 en el html -> se prueba el xhtml');
  ok(ib.indice.map((e) => `${e.titulo}:${e.apartados}`).join('|') === 'Sobre la cuestión inventada:3|Costas:4' && /INVENTADA CONTRA INVENTADA/.test(ib.encabezado[0]), 'títulos sin número como índice; encabezado del <strong>');
  const ab = await m.textoJurisprudenciaTJUE('62049CJ0031', { apartado_desde: 1, apartado_hasta: 4, fallo: true });
  ok(ab.apartados[0].texto === 'Apartado uno pegado al título, inventado.' && ab.apartados.every((a) => a.seccion === null), 'apartado 1 pegado al <h2>; sin sección por apartado');
  ok(ab.apartados[2].texto === 'Apartado tres inventado.\nContinuación del apartado tres, que no empieza por número y acaba en punto.' && ab.apartados[3].texto === 'Los gastos inventados no son reembolsables.', 'párrafo sin número sigue al apartado; Costas también numera');
  ok(ab.fallo.introduccion === 'En virtud de todo lo expuesto, EL TRIBUNAL DE JUSTICIA, declara:' && ab.fallo.puntos.join('|') === '1) Primer punto antiguo.|2) Segundo punto antiguo.', 'fallo de «Parte dispositiva»');

  console.log('\n7) Formato C (XHTML de la Recopilación, conclusiones)');
  const ic = await m.textoJurisprudenciaTJUE('62049CC0032');
  ok(ic.estado === 'OK' && ic.formato_origen === 'recopilacion-xhtml' && ic.apartados_totales === 4 && ic.provisional === true && ic.tiene_fallo === false, 'cuatro apartados, provisional, sin fallo');
  ok(ic.indice.map((e) => `${e.nivel}:${e.titulo}:${e.apartados}`).join('|') === '1:I. Introducción:1|1:II. Apreciación:2-4|2:A. Primera cuestión:2-4', 'títulos en negrita con nivel del índice coj-NTOC');
  const ac = await m.textoJurisprudenciaTJUE('62049CC0032', { apartado_desde: 1, apartado_hasta: 3 });
  ok(ac.apartados[0].texto === 'Primera parte del apartado uno.\nSegunda parte del apartado uno, en otra fila.' && ac.apartados[0].seccion === 'I. Introducción', 'apartado partido entre filas; nota quitada');
  ok(ac.apartados[1].texto === 'Apartado dos con una lista:\na) primera letra;', 'letra de una lista anidada pegada a su texto');
  const largo = ac.apartados[2];
  ok(largo.truncado === true && largo.texto.length <= m.TJUE_MAX_CARACTERES_APARTADO && largo.texto.endsWith('apartado largo.') && largo.caracteres_omitidos === FRASES_LARGAS.length - largo.texto.length && ac.truncado === true, 'apartado de más de 6 000 caracteres: cortado en un límite de frase, con truncado y caracteres_omitidos');
  ok(!ac.apartados.some((a) => /Nota inventada|Lengua original/.test(a.texto)), 'las notas coj-note no salen');
  const fc0 = await m.textoJurisprudenciaTJUE('62049CC0032', { fallo: true });
  ok(fc0.fallo === null && /no tienen fallo/.test(fc0.detalle_fallo), 'conclusiones: sin fallo y lo dice');

  console.log('\n8) Límites y paginación');
  const l15 = await m.textoJurisprudenciaTJUE('62049CJ0036', { apartado_desde: 1, apartado_hasta: 15 });
  ok(l15.apartados.length === 10 && l15.apartados[9].numero === 10 && l15.siguiente.apartado_desde === 11 && l15.siguiente.apartado_hasta === 15, '15 pedidos -> 10 y siguiente');
  const lc = await m.textoJurisprudenciaTJUE('62049CJ0036', { apartado_desde: 15 });
  const sumc = lc.apartados.reduce((s, a) => s + a.texto.length, 0);
  ok(lc.apartados.length === 4 && sumc <= m.TJUE_MAX_CARACTERES && lc.siguiente.apartado_desde === 19 && lc.apartados.every((a) => !a.truncado), 'tope de 12 000 caracteres: corta por apartado entero');
  const ll = await m.textoJurisprudenciaTJUE('62049CJ0036', { apartados: [15, 16, 17, 18, 19, 20] });
  ok(ll.apartados.length === 4 && ll.siguiente.apartados.join() === '19,20', 'con "apartados", siguiente da los que faltan');
  const antesErr = peticionesRed;
  await lanza(() => m.textoJurisprudenciaTJUE('62049CJ0036', { apartados: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }), /Como máximo 10/, 'más de 10 en "apartados": error');
  await lanza(() => m.textoJurisprudenciaTJUE('62049CJ0036', { apartado_desde: 5, apartado_hasta: 2 }), /menor que apartado_desde/, 'apartado_hasta < apartado_desde: error');
  await lanza(() => m.textoJurisprudenciaTJUE('62049CJ0036', { apartado_desde: 1.5 }), /entero positivo/, 'número no entero: error');
  await lanza(() => m.textoJurisprudenciaTJUE('62049CJ0036', { apartados: [1], apartado_desde: 2 }), /no los dos/, '"apartados" y rango a la vez: error');
  ok(peticionesRed === antesErr, 'los errores de parámetros no llegan a la red');
  const l999 = await m.textoJurisprudenciaTJUE('62049CJ0036', { apartados: [999] });
  ok(l999.estado === 'APARTADO_NO_ENCONTRADO' && l999.apartados_totales === 20 && !('apartados' in l999) && l999.aviso === m.AVISO_TJUE, 'apartado 999: APARTADO_NO_ENCONTRADO con apartados_totales');
  const lmix = await m.textoJurisprudenciaTJUE('62049CJ0036', { apartados: [2, 999] });
  ok(lmix.estado === 'OK' && lmix.apartados.length === 1 && lmix.apartados_no_encontrados.join() === '999', 'lista con uno inexistente: devuelve el resto y dice cuál falta');

  console.log('\n9) Lenguas');
  const le = await m.textoJurisprudenciaTJUE('62049CO0002');
  ok(le.estado === 'IDIOMA_NO_DISPONIBLE' && le.otra_lengua_disponible === 'en' && !('apartados' in le) && !('indice' in le) && /No cambio de idioma/.test(le.detalle) && /\/ES\//.test(le.url), 'auto solo en inglés pedido en castellano: IDIOMA_NO_DISPONIBLE, ofrece "en" y no da texto');
  ok(!docPedidos().some((d) => d.startsWith('aaaa0002')), 'ni siquiera se descarga el documento inglés');
  const len = await m.textoJurisprudenciaTJUE('62049CO0002', { idioma: 'en', apartados: [1] });
  ok(len.estado === 'OK' && len.idioma === 'en' && len.provisional === true && /\/EN\//.test(len.url), 'pedido en inglés: OK ("Provisional text" detectado)');
  const ln = await m.textoJurisprudenciaTJUE('62049CO0033');
  ok(ln.estado === 'IDIOMA_NO_DISPONIBLE' && ln.otra_lengua_disponible === null && /ni en castellano ni en inglés/.test(ln.detalle) && ln.url, 'en ninguna de las dos: lo dice y da la url');
  ok(peticiones.every((x) => !Object.keys(x).some((k) => /language/i.test(k)) && !/language/i.test(x.accept || '')), 'ninguna petición lleva Accept-Language: el idioma va en la consulta SPARQL');

  console.log('\n10) Manifestaciones');
  const s404 = await m.textoJurisprudenciaTJUE('62049CJ0034');
  ok(s404.estado === 'SIN_TEXTO' && !('apartados' in s404) && s404.url, 'las dos manifestaciones dan 404: SIN_TEXTO');
  const sse = await m.textoJurisprudenciaTJUE('62049CJ0035', { apartados: [1] });
  ok(sse.estado === 'SIN_ESTRUCTURA' && !('apartados' in sse) && !JSON.stringify(sse).includes('Texto sin ninguna'), 'formato desconocido: SIN_ESTRUCTURA sin texto a granel');
  ok(m.estructuraJurisprudenciaTJUE(SIN_CLASES_RARO) === null && m.estructuraJurisprudenciaTJUE('') === null, 'detección: nada reconocible -> null');
  ok(m.estructuraJurisprudenciaTJUE(CURIA_HTML).formato === 'curia-html' && m.estructuraJurisprudenciaTJUE(EURLEX_ANTIGUO).formato === 'eurlex-antiguo' && m.estructuraJurisprudenciaTJUE(RECOPILACION_XHTML).formato === 'recopilacion-xhtml', 'detección de los tres formatos');
  const sinPrefijo = m.estructuraJurisprudenciaTJUE(RECOPILACION_XHTML.replace(/class="coj-/g, 'class="'));
  ok(sinPrefijo && sinPrefijo.formato === 'recopilacion-xhtml' && sinPrefijo.apartados.length === 4, 'XHTML con las mismas clases sin el prefijo "coj-" (visto en una sentencia de 2015)');

  console.log('\n10b) Conclusiones con la plantilla reciente de HTML');
  const cc = m.estructuraJurisprudenciaTJUE(CONCLUSIONES_HTML);
  ok(cc && cc.formato === 'curia-html' && cc.apartados.map((a) => a.numero).join() === '1,2,3,4' && cc.provisional === true && cc.fallo === null, 'C01PointAltN: se lee por apartados (provisional, sin fallo)');
  ok(cc.apartados[0].texto === 'Primer apartado inventado.' && cc.apartados[1].texto === 'El artículo inventado dispone:\n«Texto citado inventado.»' && cc.apartados[3].texto === 'Propongo al Tribunal de Justicia que responda:\n«Respuesta inventada.»', 'texto de cada apartado, con sus citas; sin llamadas a notas');
  ok(!JSON.stringify(cc).match(/Nota inventada|Lengua original|Nombre Inventado|Firma/), 'ni notas al pie ni firma');
  ok(cc.indice.map((e) => `${e.nivel}:${e.titulo}`).join('|') === '1:I. Introducción|1:II. Análisis|2:A. Primera cuestión|3:a) Subtítulo inventado|1:III. Conclusión' && cc.apartados[2].seccion === 'a) Subtítulo inventado', 'títulos C21-C24 por nivel; un C04 cuelga del último título numerado');
  ok(cc.encabezado[0] === 'CONCLUSIONES DEL ABOGADO GENERAL' && !cc.encabezado.includes('Parte inventada'), 'encabezado sin los nombres de las partes');

  console.log('\n12) Caché de la estructura');
  let antesRed = peticionesRed;
  const c2 = await m.textoJurisprudenciaTJUE('62049CJ0030', { apartados: [5] });
  ok(c2.estado === 'OK' && peticionesRed === antesRed, 'otro apartado del mismo documento: sin red');
  const claveDisco = (k) => path.join(cacheDir, crypto.createHash('sha256').update(k).digest('hex') + '.json');
  const rutaA = claveDisco('TJUEDOC|62049CJ0030|es');
  const enDisco = JSON.parse(fs.readFileSync(rutaA, 'utf8'));
  ok(enDisco.estado === 'OK' && enDisco.provisional === true && enDisco.apartados.length === 5 && !fs.readFileSync(rutaA, 'utf8').includes('C01Pointnumerote'), 'en disco se guarda la estructura extraída, no el HTML');
  ok(m.ttlEstructuraTJUE({ provisional: true }) === 24 * 3600 * 1000 && m.ttlEstructuraTJUE({ provisional: false }) === m.TJUE_TTL_DEFINITIVO_MS && m.TJUE_TTL_DEFINITIVO_MS === 7 * 24 * 3600 * 1000, 'TTL: 24 h si provisional, 7 días si no');
  m.configurar({ vaciarCacheMemoria: true });
  antesRed = peticionesRed;
  await m.textoJurisprudenciaTJUE('62049CJ0030', { apartados: [1] });
  ok(peticionesRed === antesRed, 'sin caché de memoria: sale del disco, sin red');
  fs.writeFileSync(rutaA, JSON.stringify({ ...enDisco, guardado: Date.now() - 25 * 3600 * 1000 }));
  m.configurar({ vaciarCacheMemoria: true });
  antesDocs = docPedidos().length;
  await m.textoJurisprudenciaTJUE('62049CJ0030', { apartados: [1] });
  ok(docPedidos().length === antesDocs + 1, 'provisional guardado hace más de 24 h: se vuelve a descargar');
  m.configurar({ tjueCacheDisco: false, vaciarCacheMemoria: true });
  const rutaB = claveDisco('TJUEDOC|62049CJ0031|en');
  OBRAS['62049CJ0031'].en = 'Judgment invented (format B).#Case C-31/49.';
  EXPRESIONES['62049CJ0031'].ENG = [['aaaa0031-0000-0000-0000-000000000000.0002', 'html']];
  DOCUMENTOS['aaaa0031-0000-0000-0000-000000000000.0002|text/html'] = EURLEX_ANTIGUO.replace('Motivación de la sentencia', 'Grounds').replace('Parte dispositiva', 'Operative part').replace('Decisión sobre las costas', 'Decision on costs');
  const sinDisco = await m.textoJurisprudenciaTJUE('62049CJ0031', { idioma: 'en', apartados: [1] });
  ok(sinDisco.estado === 'OK' && sinDisco.apartados[0].texto === 'Apartado uno pegado al título, inventado.' && !fs.existsSync(rutaB), 'con la caché en disco desactivada no escribe en disco (y el formato B se reconoce con los títulos en inglés)');
  m.configurar({ tjueCacheDisco: true });

  console.log('\n11) Verificación');
  const salidas = [b, f, fe, fcon, fsolo, fnoac, fam, ia, a23, fa, l999, le, s404, sse];
  const v = await m.verificarJurisprudenciaTJUE({ referencia: 'C-30/49', ecli: 'ecli:eu:c:2049:30', fecha: '01/01/2049', tipo: 'sentencia', apartado: 2 });
  salidas.push(v);
  ok(v.estado === 'OK' && v.celex === '62049CJ0030' && v.asunto === 'C-30/49' && v.ecli === 'ECLI:EU:C:2049:30' && v.fecha === '01/01/2049' && v.tipo_documento === 'Sentencia', 'cita correcta: OK con celex, asunto, ECLI, fecha y tipo de CELLAR');
  ok(v.comprobado.existe === 'sí' && v.comprobado.ecli === 'coincide' && v.comprobado.fecha === 'coincide' && v.comprobado.tipo === 'coincide' && v.comprobado.apartado === 'existe' && !('no_comprobado' in v), 'dice qué ha comprobado');
  ok(v.apartados.length === 1 && v.apartados[0].numero === 2 && /artículo inventado/.test(v.apartados[0].texto) && v.provisional === true && v.formato_origen === 'curia-html' && v.atribucion === m.atribucionTJUE('62049CJ0030'), 'devuelve el texto del apartado citado, con provisional y atribución');
  ok(/no lo que el escrito atribuye a la resolución/.test(v.detalle), 'avisa de que verificar los datos no verifica lo que el escrito dice que resolvió');
  const vIso = await m.verificarJurisprudenciaTJUE({ referencia: '62049CJ0030', fecha: '2049-1-1' });
  ok(vIso.estado === 'OK' && vIso.resuelta_por === 'celex' && vIso.comprobado.fecha === 'coincide' && !('apartados' in vIso) && Array.isArray(vIso.documentos_del_asunto), 'fecha AAAA-M-D y referencia por CELEX; sin apartado no da texto');
  salidas.push(vIso);
  const vEcli = await m.verificarJurisprudenciaTJUE({ referencia: 'C-30/49', ecli: 'ECLI:EU:C:2049:31' });
  salidas.push(vEcli);
  ok(vEcli.estado === 'DISCREPANCIA' && vEcli.campo === 'ecli' && vEcli.citado === 'ECLI:EU:C:2049:31' && vEcli.en_cellar === 'ECLI:EU:C:2049:30' && vEcli.celex === '62049CJ0030' && /No corrijas la cita sin decírselo al usuario/.test(vEcli.detalle), 'DISCREPANCIA de ECLI: citado, en_cellar y sin corregir en silencio');
  const vEcliOtro = await m.verificarJurisprudenciaTJUE({ referencia: 'C-1/49', ecli: 'ECLI:EU:C:2048:77' });
  ok(vEcliOtro.estado === 'DISCREPANCIA' && vEcliOtro.campo === 'ecli' && vEcliOtro.ecli_citado_corresponde_a.celex === '62049CC0001' && /otro documento del mismo asunto/.test(vEcliOtro.detalle), 'ECLI de las conclusiones citado para la sentencia: dice a qué documento corresponde');
  const vFecha = await m.verificarJurisprudenciaTJUE({ referencia: 'C-30/49', ecli: 'ECLI:EU:C:2049:30', fecha: '2/1/2049' });
  salidas.push(vFecha);
  ok(vFecha.estado === 'DISCREPANCIA' && vFecha.campo === 'fecha' && vFecha.citado === '02/01/2049' && vFecha.en_cellar === '01/01/2049', 'DISCREPANCIA de fecha (tras comprobar el ECLI)');
  const vOrden = await m.verificarJurisprudenciaTJUE({ referencia: 'C-30/49', ecli: 'ECLI:EU:C:2049:31', fecha: '2/1/2049' });
  ok(vOrden.campo === 'ecli', 'para en la primera discrepancia, por orden (ECLI antes que fecha)');
  const vTipo = await m.verificarJurisprudenciaTJUE({ referencia: 'C-2/49', tipo: 'sentencia' });
  salidas.push(vTipo);
  ok(vTipo.estado === 'DISCREPANCIA' && vTipo.campo === 'tipo' && vTipo.citado === 'sentencia' && vTipo.en_cellar.join() === 'Auto' && vTipo.documentos_del_asunto[0].celex === '62049CO0002', 'citada como sentencia y en el asunto solo hay un auto: DISCREPANCIA de tipo, no NO_RESUELTA');
  const vTipoCelex = await m.verificarJurisprudenciaTJUE({ referencia: '62049CO0002', tipo: 'sentencia', idioma: 'en' });
  ok(vTipoCelex.estado === 'DISCREPANCIA' && vTipoCelex.campo === 'tipo' && vTipoCelex.en_cellar === 'Auto', 'por CELEX: el tipo lo fija el documento');
  const vAp = await m.verificarJurisprudenciaTJUE({ referencia: 'C-30/49', apartado: 99 });
  salidas.push(vAp);
  ok(vAp.estado === 'APARTADO_NO_ENCONTRADO' && vAp.apartados_totales === 5 && vAp.comprobado.existe === 'sí' && !('apartados' in vAp) && /apartado 99/.test(vAp.detalle), 'apartado inexistente: APARTADO_NO_ENCONTRADO, con lo ya comprobado y sin texto');
  const vIdioma = await m.verificarJurisprudenciaTJUE({ referencia: '62049CO0002', apartado: 1 });
  ok(vIdioma.estado === 'IDIOMA_NO_DISPONIBLE' && vIdioma.otra_lengua_disponible === 'en' && !('apartados' in vIdioma), 'apartado en un idioma que no existe: IDIOMA_NO_DISPONIBLE, sin cambiar de idioma');
  const vNo = await m.verificarJurisprudenciaTJUE({ referencia: 'C-5/49', fecha: '01/01/2049' });
  salidas.push(vNo);
  ok(vNo.estado === 'NO_RESUELTA' && /no significa que no exista/.test(vNo.detalle), 'resolución inexistente: NO_RESUELTA, nunca una suposición');
  const vAmb = await m.verificarJurisprudenciaTJUE({ referencia: 'ECLI:EU:C:2049:20' });
  ok(vAmb.estado === 'AMBIGUA' && vAmb.alternativas.length === 2, 'ECLI de dos documentos: AMBIGUA');
  const vSin = await m.verificarJurisprudenciaTJUE({ referencia: 'C-3/49' });
  ok(vSin.estado === 'NO_RESUELTA' && /solo tiene conclusiones/.test(vSin.detalle), 'asunto con solo conclusiones y sin tipo citado: NO_RESUELTA con explicación (no inventa una sentencia)');
  const antesV = peticionesRed;
  await lanza(() => m.verificarJurisprudenciaTJUE({ referencia: 'C-30/49', fecha: '31/02/2049' }), /fecha no válida/, 'fecha imposible: error');
  await lanza(() => m.verificarJurisprudenciaTJUE({ referencia: 'C-30/49', fecha: 'ayer' }), /fecha no válida/, 'fecha sin formato: error');
  await lanza(() => m.verificarJurisprudenciaTJUE({ referencia: 'C-30/49', ecli: 'ECLI:ES:TS:2020:1' }), /ecli no válido/, 'ECLI que no es del TJ ni del TG: error');
  await lanza(() => m.verificarJurisprudenciaTJUE({ referencia: 'C-30/49', apartado: 0 }), /entero positivo/, 'apartado 0: error');
  await lanza(() => m.verificarJurisprudenciaTJUE({ referencia: 'C-30/49', tipo: 'providencia' }), /tipo no válido/, 'tipo desconocido: error');
  await lanza(() => m.verificarJurisprudenciaTJUE({ referencia: 'C-30/49" } DROP' }), /Referencia no válida/, 'referencia con inyección: error');
  ok(peticionesRed === antesV, 'los errores de parámetros no llegan a la red');

  console.log('\n13b) Procedencia de toda salida y enlace a CURIA');
  const sinProc = salidas.filter((x) => x.fuente !== m.FUENTE_TJUE || x.tipo !== m.TIPO_TJUE || x.aviso !== m.AVISO_TJUE || x.aviso === m.AVISO_UE);
  ok(sinProc.length === 0, `buscar, ficha, texto y verificar, en todos sus estados: fuente, tipo y aviso del TJUE, nunca el AVISO_UE (${salidas.length} salidas)`);
  // (La discrepancia de tipo de un asunto sin documento de ese tipo no señala una resolución: da documentos_del_asunto.)
  const conCelex = salidas.filter((x) => !(x.campo === 'tipo' && Array.isArray(x.en_cellar))).filter((x) => ['OK', 'DISCREPANCIA', 'APARTADO_NO_ENCONTRADO', 'IDIOMA_NO_DISPONIBLE', 'SIN_TEXTO', 'SIN_ESTRUCTURA'].includes(x.estado));
  ok(conCelex.every((x) => /^6\d{4}[A-Z]{2}\d{4}$/.test(x.celex) && /^https:\/\/eur-lex\.europa\.eu\/legal-content\/(ES|EN)\/TXT\/\?uri=CELEX:/.test(x.url)), 'toda salida que identifica una resolución lleva celex y url de EUR-Lex');
  // Atribución recomendada por la Oficina (2026-COP-330): EUR-Lex, CELEX de la resolución, enlace. Solo el CELEX que devuelve CELLAR.
  const atr = (c) => `Fuente: EUR-Lex, CELEX ${c}, © Unión Europea, https://eur-lex.europa.eu`;
  ok(m.atribucionTJUE('62049CJ0030') === atr('62049CJ0030') && m.atribucionTJUE('inventado') === m.ATRIBUCION_TJUE && !/CELEX/.test(m.ATRIBUCION_TJUE) && /EUR-Lex/.test(m.AVISO_TJUE), 'atribucionTJUE: con CELEX válido lo incluye; sin él, la fórmula general sin CELEX; el aviso cita EUR-Lex');
  ok(conCelex.length > 0 && conCelex.every((x) => x.atribucion === atr(x.celex)), `ficha, texto y verificación, en todos los estados con resolución: atribución con su propio CELEX (${conCelex.length} salidas)`);
  const itemsBusqueda = salidas.flatMap((x) => (Array.isArray(x.resoluciones) ? x.resoluciones : []));
  ok(itemsBusqueda.length > 0 && itemsBusqueda.every((x) => x.atribucion === atr(x.celex)), `cada elemento de la búsqueda lleva su atribución con su CELEX (${itemsBusqueda.length})`);
  const sinResolucion = salidas.filter((x) => ['NO_RESUELTA', 'AMBIGUA'].includes(x.estado));
  ok(sinResolucion.length > 0 && sinResolucion.every((x) => !('atribucion' in x) && !/CELEX \d/.test(JSON.stringify(x.aviso)) && !('celex' in x)), `NO_RESUELTA y AMBIGUA: ningún CELEX ni atribución con CELEX (${sinResolucion.length} salidas)`);
  ok(f.url_curia === 'https://curia.europa.eu/juris/liste.jsf?num=C-1/49&language=es' && /InfoCuria/.test(f.nota_url_curia) && fe.url_curia.endsWith('&language=en'), 'ficha: url_curia del asunto (solo enlace) con su nota; en inglés, language=en');
  ok(fac.url_curia === 'https://curia.europa.eu/juris/liste.jsf?num=C-10/49&language=es' && v.url_curia.includes('num=C-30/49'), 'url_curia con el primer asunto de un acumulado; también en la verificación');
  ok(m.urlCuriaTJUE('C-572/24 P', 'es') === 'https://curia.europa.eu/juris/liste.jsf?num=C-572/24&language=es' && m.urlCuriaTJUE('T‑145/24', 'en').includes('num=T-145/24') && m.urlCuriaTJUE('C-1/25"&x=1', 'es') === 'https://curia.europa.eu/juris/liste.jsf?num=C-1/25&language=es' && m.urlCuriaTJUE('nada', 'es') === null, 'urlCuriaTJUE: solo número de asunto validado (sin sufijo ni restos)');
  ok(!peticiones.some((x) => x.host !== 'publications.europa.eu'), 'nunca se consulta CURIA ni EUR-Lex: solo publications.europa.eu');

  console.log('\n14) Reintentos (heredados de sparqlUE)');
  fallosSparql.push('timeout');
  const bt = await m.buscarJurisprudenciaTJUE({ texto_es: 'reintento timeout' });
  ok(bt.resultados > 0 && fallosSparql.length === 0, 'la búsqueda reintenta una vez si el primer intento agota su tiempo');
  fallosSparql.push(503);
  const f503 = await m.fichaJurisprudenciaTJUE('C-36/49');
  ok(f503.estado === 'OK' && f503.celex === '62049CJ0036' && fallosSparql.length === 0, 'un 503 pasajero se reintenta (ficha)');
  fallosSparql.push('timeout', 'timeout');
  await lanza(() => m.buscarJurisprudenciaTJUE({ texto_es: 'reintento doble' }), /no respondió tras dos intentos/, 'dos timeouts seguidos: error 504 explícito, sin resultados inventados');

  console.log('\n13) Procedencia y constantes');
  ok(m.FUENTE_TJUE !== m.FUENTE_UE && /no legislación/.test(m.TIPO_TJUE) && /Recopilación de la Jurisprudencia/.test(m.AVISO_TJUE) && /no es una norma/.test(m.AVISO_TJUE), 'fuente distinta de la normativa UE; "no legislación" y Recopilación en el aviso');
  ok(m.TJUE_MAX_APARTADOS === 10 && m.TJUE_MAX_CARACTERES === 12000 && m.TJUE_CACHE_DISCO === true && m.TJUE_TEXTO_ACTIVO === true, 'constantes de límites y de modo (decisiones 7 y 9)');

  console.log('\n14b) Con tjueCacheDisco: false, nada del TJUE en disco (ni títulos, ni búsquedas, ni fichas)');
  const limpio = fs.mkdtempSync(path.join(os.tmpdir(), 'tjue-sin-disco-'));
  const recorrido = async () => {
    await m.buscarJurisprudenciaTJUE({ texto_es: 'inventada' });
    await m.fichaJurisprudenciaTJUE('C-1/49');
    await m.fichaJurisprudenciaTJUE('ECLI:EU:C:2049:30');
    await m.textoJurisprudenciaTJUE('C-30/49', { apartados: [1] });
    await m.verificarJurisprudenciaTJUE({ referencia: 'C-10/49' });
  };
  m.configurar({ cacheDir: limpio, tjueCacheDisco: false, vaciarCacheMemoria: true });
  const antesSD = peticionesRed;
  await recorrido();
  ok(peticionesRed > antesSD && fs.readdirSync(limpio).length === 0, 'buscar, ficha, texto y verificar: la carpeta de caché queda vacía');
  m.configurar({ tjueCacheDisco: true, vaciarCacheMemoria: true });
  await recorrido();
  ok(fs.readdirSync(limpio).length > 3, 'por defecto (la extensión) las consultas y el texto sí van a disco');
  m.configurar({ cacheDir, vaciarCacheMemoria: true });
  fs.rmSync(limpio, { recursive: true, force: true });

  console.log('\n15) Citas del TJUE en un escrito (fase E)');
  const normas = m.extraerCitas('Conforme al art. 6.1 del Reglamento (UE) 2016/679, al art. 34 del Estatuto de los Trabajadores, a la Ley 30/1992 y al Reglamento (CE) n.º 44/2001.');
  ok(normas.length > 0 && !normas.some((c) => c.tipo === 'jurisprudencia_tjue'), 'no regresión: un escrito solo con normas no produce citas del TJUE ni cambia las de normas');
  ok(m.extraerCitas('La Ley 3/2018, el Real Decreto 1720/2007 y la Orden de 4 de mayo de 2009 (T/12) no son asuntos.').every((c) => c.tipo !== 'jurisprudencia_tjue'), 'números de normas (3/2018, 12/20…) no se toman por asuntos');
  const escrito = 'La sentencia del Tribunal de Justicia de 1 de enero de 2049, asunto C-30/49 (ECLI:EU:C:2049:30), y el auto T\u201145/49 P; además ECLI:EU:C:2049:31 suelto; y C-30/49 repetido; la sentencia recurrida cita el asunto C-99/49.';
  const cs = m.extraerCitasTJUE(escrito);
  ok(cs.length === 4, `detecta 4 citas sin duplicar (${cs.map((c) => c.cita).join(' | ')})`);
  const c30 = cs.find((c) => c.referencia === 'C-30/49');
  ok(c30.tipo_resolucion === 'sentencia' && c30.fecha === '2049-01-01' && c30.ecli === 'ECLI:EU:C:2049:30', 'asunto con tipo, fecha y ECLI cercano de la misma oración');
  ok(cs.some((c) => c.referencia === 'T-45/49 P'), 'guion no separable y sufijo P');
  ok(cs.some((c) => c.referencia === 'ECLI:EU:C:2049:31' && !c.tipo_resolucion), 'ECLI suelto es una cita aparte');
  ok(cs.find((c) => c.referencia === 'C-99/49').fecha === undefined, 'sin Tribunal nombrado en la oración no se toman tipo ni fecha');
  ok(m.esCitaTJUE('asunto C-30/49') && m.esCitaTJUE('ECLI:EU:C:2049:30') && m.esCitaTJUE('T-1/49') && !m.esCitaTJUE('Reglamento (UE) 2016/679') && !m.esCitaTJUE('Ley 30/1992'), 'esCitaTJUE no confunde normas');
  const antesE = peticiones.length;
  const rt = await m.verificarCitaMultifuente('C-30/49', null);
  ok(rt.estado === 'OK' && rt.fuente === m.FUENTE_TJUE && rt.aviso === m.AVISO_TJUE && rt.celex === '62049CJ0030' && peticiones.slice(antesE).every((x) => x.host === 'publications.europa.eu'), 'verificarCitaMultifuente: asunto del TJUE verificado en CELLAR con fuente y aviso del TJUE (nunca el BOE)');
  const ve = await m.verificarEscrito(escrito, { maximo: 10 });
  const porRef = Object.fromEntries(ve.detalle.map((d) => [d.cita, d]));
  ok(ve.citas_detectadas === 4 && porRef['C-30/49 (ECLI:EU:C:2049:30)'].estado === 'OK' && porRef['ECLI:EU:C:2049:31'].estado === 'OK' && porRef['T-45/49 P'].estado === 'NO_RESUELTA' && porRef['C-99/49'].estado === 'NO_RESUELTA', 'verificarEscrito: OK donde existe y NO_RESUELTA (sin inventar) donde CELLAR no la tiene');
  ok(ve.detalle.every((d) => d.fuente === m.FUENTE_TJUE && d.aviso === m.AVISO_TJUE) && ve.resumen.correctas === 2 && ve.resumen.no_resueltas === 2 && ve.resumen.discrepancias === 0, 'todas con procedencia del TJUE y resumen coherente');
  const vd = await m.verificarEscrito('Sentencia del Tribunal de Justicia de 2 de enero de 2049, asunto C-30/49 (ECLI:EU:C:2049:30).');
  ok(vd.detalle[0].estado === 'DISCREPANCIA' && vd.detalle[0].campo === 'fecha' && vd.detalle[0].citado === '02/01/2049' && vd.detalle[0].en_cellar === '01/01/2049' && vd.resumen.discrepancias === 1, 'fecha citada distinta de la de CELLAR: DISCREPANCIA explícita');
  const vx = await m.verificarEscrito('Asunto C-30/49, ECLI:EU:C:2049:31.');
  ok(vx.citas_detectadas === 1 && vx.detalle[0].estado === 'DISCREPANCIA' && vx.detalle[0].campo === 'ecli', 'ECLI pegado a un asunto que no es el suyo: DISCREPANCIA de ECLI, nunca se da por buena')

  console.log('\n16) Detección de citas: siglas, plurales, tramo propio, ECLI y repeticiones');
  const D1 = 'de 1 de enero de 2049';
  const D2 = 'de 2 de febrero de 2049';
  const lee = (t) => m.extraerCitasTJUE(t).map((c) => [c.referencia, c.tipo_resolucion, c.fecha, c.ecli && c.ecli.slice(8)].filter(Boolean).join(' ')).join(' | ');
  const caso = (texto, esperado, msg) => { const r = lee(texto); ok(r === esperado, `${msg} (${r})`); };
  const S1 = 'sentencia 2049-01-01';
  const S2 = 'sentencia 2049-02-02';
  for (const sigla of ['STJUE', 'la STJCE', 'las SSTJUE', 'STGUE', 'las sentencias del Tribunal de Justicia', 'sentencia de la Gran Sala del Tribunal de Justicia']) caso(`${sigla} ${D1} (C-1/49)`, `C-1/49 ${S1}`, `«${sigla} de…»`);
  caso(`ATJUE ${D1}, C-1/49`, 'C-1/49 auto 2049-01-01', 'ATJUE: auto');
  caso(`Conclusiones del Abogado General Sr. Inventado presentadas el 20 de noviembre de 2048, asunto C-1/49`, 'C-1/49 conclusiones 2048-11-20', 'conclusiones con su fecha de presentación');
  caso(`STJUE ${D1}, Alfa SA contra Beta, S.L., C-30/49`, `C-30/49 ${S1}`, 'nombre de las partes entre la fecha y el asunto');
  caso(`Las sentencias del Tribunal de Justicia ${D1}, C-1/49, y ${D2}, C-2/49`, `C-1/49 ${S1} | C-2/49 ${S2}`, 'enumeración: cada una con su fecha');
  caso(`Las SSTJUE ${D1}, C-1/49; y ${D2}, C-2/49`, `C-1/49 ${S1} | C-2/49 ${S2}`, 'enumeración con punto y coma');
  caso(`La sentencia del Tribunal de Justicia ${D1}, C-1/49, y el auto ${D2}, C-2/49`, `C-1/49 ${S1} | C-2/49`, 'el auto no hereda la fecha de la sentencia (y ante la duda, sin datos)');
  caso(`La STJUE ${D1} (C-1/49) y la dictada en C-30/49.`, `C-1/49 ${S1} | C-30/49`, 'la segunda no hereda la fecha de la primera');
  caso(`La STJUE ${D1}, C-30/49, resulta aplicable al expediente C-12/49.`, `C-30/49 ${S1} | C-12/49`, 'un expediente propio en la misma frase no pasa por sentencia');
  caso('La sentencia del TJUE resulta aplicable a nuestro expediente C-12/49.', 'C-12/49', 'ni aunque se nombre al TJUE');
  caso('El Tribunal de Justicia examina los autos C-12/49.', 'C-12/49', '«los autos» no son un auto');
  caso(`La sentencia del Juzgado ${D1} planteó ante el Tribunal de Justicia el asunto C-30/49.`, 'C-30/49', 'sentencia de otro órgano');
  caso(`El asunto C-1/49, sentencia del Tribunal de Justicia ${D1}, C-2/49`, 'C-1/49 | C-2/49', 'cabecera entre dos números: de ninguno');
  caso(`STJUE ${D1}, que anuló el auto del Tribunal General ${D2}, T-5/49`, 'T-5/49', 'dos resoluciones fechadas delante: no se elige');
  caso(`La STJUE ${D1}. Nuestro expediente C-12/49.`, 'C-12/49', 'la frase anterior no cuenta');
  caso('C-30/49, Alfa SA, ECLI:EU:C:2049:30', 'C-30/49 C:2049:30', 'ECLI tras el nombre de las partes');
  caso('ECLI:EU:C:2049:30, asunto C-30/49', 'C-30/49 C:2049:30', 'ECLI delante de su asunto');
  caso('C-30/49 y ECLI:EU:C:2049:31', 'C-30/49 | ECLI:EU:C:2049:31 C:2049:31', 'un ECLI que no acompaña al asunto es otra cita');
  caso('Asunto C-30/49. Se vuelve sobre C-30/49 (ECLI:EU:C:2049:30).', 'C-30/49 C:2049:30', 'repetido: el ECLI de la segunda mención no se pierde');
  caso(`Asunto C-30/49. Así la STJUE ${D1}, C-30/49.`, `C-30/49 ${S1}`, 'repetido: la segunda mención aporta tipo y fecha');
  caso(`STJUE ${D1}, C-1/49. El auto del Tribunal de Justicia ${D2}, C-1/49.`, `C-1/49 ${S1} | C-1/49 auto 2049-02-02`, 'repetido con datos distintos: dos citas');
  const dos = m.extraerCitasTJUE(`STJUE ${D1}, C-1/49. STJUE ${D2}, C-1/49.`);
  ok(dos.length === 2 && new Set(dos.map((c) => c.cita)).size === 2, 'dos citas del mismo asunto llevan etiquetas distintas');
  const antesF = consultas.length;
  const antesP = peticiones.length;
  await m.verificarEscrito(`Doña Persona Ficticia alega la STJUE ${D1}, Mercantil Secreta SL, C-30/49, contra Nombre Reservado.`);
  const enviado = JSON.stringify([consultas.slice(antesF), peticiones.slice(antesP)]);
  ok(!/Ficticia|Secreta|Reservado|alega/.test(decodeURIComponent(enviado)), 'ni la prosa ni los nombres del escrito llegan a una petición');

  fs.rmSync(cacheDir, { recursive: true, force: true });
  console.log(fallos === 0 ? '\n=== TODO CORRECTO ===' : `\n=== ${fallos} FALLOS ===`);
  process.exit(fallos === 0 ? 0 : 1);
})();
