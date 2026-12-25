'use strict';
// TEDH (HUDOC): la app solo DETECTA las citas en el texto pegado, en local, y abre HUDOC vacío en el
// navegador del usuario. Nunca consulta hudoc.echr.coe.int, no rellena nada ni le envía valores
// (sin API publicada ni licencia abierta: docs/estudio-jurisprudencia-tedh.md).
//
// Muchas sentencias del TEDH se conocen por el nombre completo de una persona. Por eso la etiqueta de
// cada cita NO es un trozo del escrito: se compone solo con la forma de la cita, la fecha, el número
// de demanda y el ECLI.

const HUDOC_URL = 'https://hudoc.echr.coe.int/spa';
const RE_ECLI_TEDH = /^ECLI:CE:ECHR:\d{4}:\d{4}[A-Z]{3}\d{9}$/;

const RE_ECLI_EN_TEXTO = /\bECLI:CE:ECHR:\d{4}:\d{4}[A-Z]{3}\d{9}\b/g;
const RE_FORMA = new RegExp(
  '\\b(?:(SSTEDH|STEDH|ATEDH|DTEDH)\\b|' +
  '([Ss]entencias?|[Dd]ecisi[óo]n(?:es)?|[Aa]uto)\\s+(?:de\\s+la\\s+(?:Gran\\s+Sala|Sala(?:\\s+\\p{L}+)?)\\s+)?del\\s+' +
  '(?:TEDH\\b|Tribunal\\s+Europeo\\s+de\\s+(?:los\\s+)?Derechos\\s+Humanos))',
  'gu'
);
// Donde empieza otra cosa (otra resolución o una norma), la fecha que venga ya no es de esta cita.
const RE_CORTE = /[;\n]|\b(?:SSTEDH|STEDH|ATEDH|DTEDH|SSTS|STS|SSTC|STC|STSJ|SAN|SAP|Ley|Real Decreto|Orden|[Ss]entencia|art\.)/;
const RE_FECHA = /\b(\d{1,2}\s+de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\s+de\s+\d{4}|\d{1,2}\/\d{1,2}\/\d{4})\b/i;
// Los números de demanda del TEDH llevan el año con dos cifras (N/AA).
const RE_DEMANDA = /(?:\b(?:demandas?|application|requ[êe]te)\s*(?:(?:n[úu]m(?:ero|s)?|n)\.?\s?[º°]?s?\.?\s*)?|\bn(?:[úu]m)?\.?\s?[º°]s?\.?\s*)(\d{1,6}\/\d{2})(?![\d/])/i;
const RE_OTRA_DEMANDA = /^\s*(?:,|y)\s*(\d{1,6}\/\d{2})(?![\d/])/;
const VENTANA = 200;

function formaDe(m) {
  if (m[1]) return m[1] === 'SSTEDH' ? 'STEDH' : m[1];
  const p = m[2].toLowerCase();
  return p.startsWith('decisi') ? 'Decisión del TEDH' : p === 'auto' ? 'ATEDH' : 'STEDH';
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
// Fin de frase tras un número o un paréntesis: lo que venga después ya es otra frase.
const RE_FIN_FRASE = /[\d)]\.\s+\p{Lu}/u;

/** «AAAA:MMDD», como en el ECLI. */
function claveDeFecha(fecha) {
  const p = fecha.replace('setiembre', 'septiembre').split(/\s+de\s+|\//);
  const mes = MESES.indexOf(p[1]) + 1 || Number(p[1]);
  return `${p[2]}:${String(mes).padStart(2, '0')}${p[0].padStart(2, '0')}`;
}

function datosDe(resto) {
  const corte = RE_CORTE.exec(resto);
  const tramo = corte ? resto.slice(0, corte.index) : resto;
  const f = RE_FECHA.exec(tramo);
  const demandas = [];
  const d = RE_DEMANDA.exec(tramo);
  if (d) {
    demandas.push(d[1]);
    let cola = tramo.slice(d.index + d[0].length);
    for (let x = RE_OTRA_DEMANDA.exec(cola); x; x = RE_OTRA_DEMANDA.exec(cola)) {
      demandas.push(x[1]);
      cola = cola.slice(x[0].length);
    }
  }
  const e = new RegExp(RE_ECLI_EN_TEXTO.source).exec(tramo);
  const fecha = f ? f[1].replace(/\s+/g, ' ').toLowerCase() : null;
  // El ECLI solo se une a la cita si es de su fecha (o, sin fecha, si va en la misma frase);
  // si no, es de otra resolución y se lista aparte.
  const suyo = e && (fecha ? e[0].includes(`:${claveDeFecha(fecha)}`) : !RE_FIN_FRASE.test(tramo.slice(0, e.index)));
  return { fecha, demandas, ecli: suyo ? e[0] : null };
}

/** Citas del TEDH del texto: [{ cita, demandas, ecli }]. Sin fecha, n.º de demanda ni ECLI no se lista nada. */
function extraerCitasTedh(texto) {
  const t = String(texto || '');
  const out = [];
  const vistas = new Set();
  const eclis = new Set();
  const anadir = (cita, demandas, ecli) => {
    if (vistas.has(cita)) return;
    vistas.add(cita);
    if (ecli) eclis.add(ecli);
    out.push({ cita, demandas, ecli });
  };
  for (const m of t.matchAll(RE_FORMA)) {
    const inicio = m.index + m[0].length;
    const { fecha, demandas, ecli } = datosDe(t.slice(inicio, inicio + VENTANA));
    if (!fecha && !demandas.length && !ecli) continue;
    const partes = [fecha ? `${formaDe(m)} de ${fecha}` : formaDe(m)];
    if (demandas.length) partes.push(`${demandas.length > 1 ? 'demandas' : 'demanda'} n.º ${demandas.join(' y ')}`);
    if (ecli) partes.push(ecli);
    anadir(partes.join(', '), demandas, ecli);
  }
  for (const [ecli] of t.matchAll(RE_ECLI_EN_TEXTO)) {
    if (!eclis.has(ecli)) anadir(ecli, [], ecli);
  }
  return out;
}

module.exports = { HUDOC_URL, RE_ECLI_TEDH, extraerCitasTedh };
