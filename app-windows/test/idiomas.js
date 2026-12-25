'use strict';
/** Sin red ni Electron: textos de la interfaz (renderer/i18n.js) y preferencia de idioma (preferencias.js). */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const i18n = require('../renderer/i18n.js');
const { IDIOMAS, idiomaDeSistema, crearPreferencias } = require('../preferencias.js');
const { crearManejadores } = require('../manejadores.js');
const nucleo = require('../../server/nucleo.js');

/* ---------- t(), plurales, fechas y números ---------- */
const tablas = {
  es: { hola: 'Hola, {nombre}', solo_es: 'Solo castellano', citas: { one: '{n} cita', other: '{n} citas' } },
  en: { hola: 'Hello, {nombre}', solo_en: 'English only' },
  gl: { hola: 'Ola, {nombre}', citas: { one: '{n} cita (gl)', other: '{n} citas (gl)' } },
};
const gl = i18n.crear('gl', tablas);
assert.equal(gl.t('hola', { nombre: 'Uxía' }), 'Ola, Uxía');
assert.equal(gl.t('solo_en'), 'English only', 'respaldo: inglés');
assert.equal(gl.t('solo_es'), 'Solo castellano', 'respaldo: castellano');
assert.equal(gl.t('no.existe'), 'no.existe');
assert.equal(gl.t('toString'), 'toString');
assert.equal(gl.t('hola'), 'Ola, {nombre}', 'un hueco sin dato se ve');
assert.equal(gl.t('citas', { n: 1 }), '1 cita (gl)');
assert.equal(gl.t('citas', { n: 0 }), '0 citas (gl)');
assert.equal(i18n.crear('en', tablas).t('citas', { n: 1 }), '1 cita', 'el plural cae con el texto al castellano');
assert.equal(i18n.crear('fr', tablas).idioma, 'en');
assert.equal(i18n.crear('es', tablas).fecha('2026-12-13'), '13 de diciembre de 2026');
assert.equal(i18n.crear('en', tablas).fecha('2026-01-01'), '1 January 2026');
assert.equal(gl.fecha('2026-12-13'), '13 de decembro de 2026');
assert.equal(gl.numero(1234.5), '1234,5');
assert.equal(i18n.crear('es', tablas).fecha('2026-02-30'), '2026-02-30');
assert.equal(i18n.crear('es', tablas).fecha('sin fecha'), 'sin fecha');
assert.equal(i18n.crear('es', tablas).numero(1234.5), '1234,5');
assert.equal(i18n.crear('en', tablas).numero(1234.5), '1,234.5');

// Los ficheros de textos: el castellano es la referencia y ningún idioma tiene claves de más.
const reales = Object.fromEntries(IDIOMAS.map((l) => [l, require(`../renderer/textos-${l}.js`)]));
assert.deepEqual(i18n.IDIOMAS, IDIOMAS, 'i18n.js y preferencias.js, los mismos idiomas');
for (const l of IDIOMAS) {
  assert.deepEqual(Object.keys(reales[l]).filter((k) => !(k in reales.es)), [], `claves de ${l} que no están en es`);
}

// Paridad (fase 4): toda clave del castellano está traducida, con los mismos huecos {dato} en cada forma de plural,
// y solo con las formas de plural que da Intl.PluralRules para ese idioma.
const huecos = (s) => [...new Set(String(s).match(/\{\w+\}/g) || [])].sort();
const formas = (v) => (typeof v === 'object' ? Object.values(v) : [v]);
for (const l of ['gl', 'en']) {
  assert.deepEqual(Object.keys(reales.es).filter((k) => !(k in reales[l])), [], `claves de es sin traducir al ${l}`);
  const categorias = new Intl.PluralRules(i18n.LOCALES[l]).resolvedOptions().pluralCategories;
  for (const [k, v] of Object.entries(reales[l])) {
    const ref = formas(reales.es[k]).map(huecos);
    for (const f of formas(v)) {
      assert.ok(typeof f === 'string' && f.trim() !== '', `${l} ${k}: texto vacío`);
      assert.ok(ref.some((h) => JSON.stringify(h) === JSON.stringify(huecos(f))), `${l} ${k}: huecos ${huecos(f)} distintos de es ${ref[0]}`);
    }
    if (typeof v === 'object') {
      assert.ok('other' in v, `${l} ${k}: plural sin «other»`);
      for (const c of Object.keys(v)) assert.ok(categorias.includes(c), `${l} ${k}: «${c}» no es una forma de plural de ${l}`);
    }
  }
}
// Siglas de cada idioma (decisión del 13/12/2026): TXUE/CJEU, RXPD/GDPR, ECHR; nunca la castellana en la frase.
// («RGPD» y «STJUE» solo como lo que el usuario escribe: ejemplos entre comillas.)
const sinEjemplos = (s) => String(s).replace(/[«"“][^»"”]*[»"”]/g, '');
for (const [l, prohibidas] of [['gl', /\bTJUE\b|\bRGPD\b|\bCGPJ\b/], ['en', /\bTJUE\b|\bTXUE\b|\bTEDH\b|\bRGPD\b/]]) {
  for (const [k, v] of Object.entries(reales[l])) {
    if (/^Ej\.:/.test(reales.es[k])) continue; // ejemplos de lo que se escribe en un campo
    for (const f of formas(v)) assert.ok(!prohibidas.test(sinEjemplos(f)), `${l} ${k}: sigla castellana en «${f}»`);
  }
}
// «No es legislación» en cada idioma, donde lo dice el castellano (regla 8), y en los avisos de TC, BORME y TJUE.
const noLegislacion = { gl: /non (é )?lexislación/, en: /not legislation/ };
for (const l of ['gl', 'en']) {
  for (const k of Object.keys(reales.es).filter((c) => /no (es )?legislación/.test(formas(reales.es[c]).join(' ')))) {
    assert.ok(noLegislacion[l].test(formas(reales[l][k]).join(' ')), `${l} ${k}: falta «no legislación»`);
  }
  for (const f of ['tc', 'borme', 'tjue']) assert.ok(noLegislacion[l].test(reales[l][`aviso.${f}`]), `${l} aviso.${f}: «no legislación»`);
}
// Ejemplos dentro de campos estrechos (medido con Electron el 13/12/2026: el de «Nº de resolución» del CENDOJ mide
// 196 px y el de la referencia del TJUE, 336 px a 760 de ancho, en inglés). Con más letras se cortaban en los tres idiomas.
for (const l of IDIOMAS) {
  assert.ok(reales[l]['ui.cendoj.ejemplo_numero'].length <= 17, `${l}: el ejemplo del CENDOJ no cabe en su campo`);
  assert.ok(reales[l]['ui.tjue.ejemplo_ref'].length <= 36, `${l}: el ejemplo del TJUE no cabe en su campo a 760 px`);
}
// El nombre de la app no se traduce.
for (const l of ['gl', 'en']) assert.equal(reales[l]['app.titulo'], reales.es['app.titulo']);

// La pantalla carga i18n.js y los tres ficheros antes de app.js.
const leer = (r) => fs.readFileSync(path.join(__dirname, '..', r), 'utf8');
const html = leer('renderer/index.html');
const posApp = html.indexOf('"app.js"');
for (const f of ['textos-es.js', 'textos-gl.js', 'textos-en.js', 'i18n.js', 'ayuda-contenido.js', 'ayuda-contenido-gl.js', 'ayuda-contenido-en.js']) {
  const pos = html.indexOf(`<script src="${f}"></script>`);
  assert.ok(pos > 0 && pos < posApp, `index.html no carga ${f} antes de app.js`);
}

/* ---------- Idioma del sistema ---------- */
for (const [lista, esperado] of [
  [['es-ES'], 'es'], [['es-AR', 'en-US'], 'es'], [['gl-ES', 'es-ES'], 'gl'], [['gl'], 'gl'], [['ES_es'], 'es'],
  [['en-US'], 'en'], [['fr-FR', 'es-ES'], 'en'], [['ca-ES'], 'en'], [['eu-ES'], 'en'], [[], 'en'], [undefined, 'en'],
]) assert.equal(idiomaDeSistema(lista), esperado, JSON.stringify(lista));

/* ---------- Preferencia guardada y usuarios actuales ---------- */
const temporal = fs.mkdtempSync(path.join(os.tmpdir(), 'idiomas-'));
let n = 0;
const carpetaNueva = (archivos = []) => {
  const c = path.join(temporal, String(++n));
  fs.mkdirSync(c);
  for (const a of archivos) {
    fs.mkdirSync(path.dirname(path.join(c, a)), { recursive: true });
    fs.writeFileSync(path.join(c, a), 'x');
  }
  return c;
};
const abrir = (carpeta) => crearPreferencias({ fs, path, carpeta });
const guardado = (carpeta) => JSON.parse(fs.readFileSync(path.join(carpeta, 'preferencias.json'), 'utf8'));
const arrancar = (carpeta) => { const p = abrir(carpeta); p.primeraDecision(); return p; };

// Usuario nuevo: sigue al sistema, y sigue siendo nuevo aunque después tenga caché.
const nuevo = carpetaNueva(['Cache/Cache_Data/index']);
assert.equal(arrancar(nuevo).idioma(['en-US']), 'en');
assert.deepEqual(guardado(nuevo), { idioma_auto: true });
fs.mkdirSync(path.join(nuevo, 'cache'), { recursive: true });
fs.writeFileSync(path.join(nuevo, 'cache', 'a.json'), '{}');
assert.equal(arrancar(nuevo).idioma(['en-US']), 'en');
assert.equal(arrancar(nuevo).idioma(['gl-ES']), 'gl', 'sin preferencia, cambia con el sistema');

// Usuario anterior, con caché o con registro del CENDOJ: castellano aunque el sistema esté en inglés.
for (const archivo of ['cache/J123.json', 'cendoj-autorizaciones.jsonl']) {
  const c = carpetaNueva([archivo]);
  assert.equal(arrancar(c).idioma(['en-US']), 'es', archivo);
  assert.deepEqual(guardado(c), { idioma: 'es', idioma_auto: true });
}
assert.equal(arrancar(carpetaNueva(['cache/nota.tmp'])).idioma(['en-US']), 'en', 'un .tmp no es caché');

// La preferencia guardada manda sobre el sistema y sobre la regla de usuarios actuales.
const elegido = carpetaNueva(['cendoj-autorizaciones.jsonl']);
assert.equal(arrancar(elegido).guardarIdioma('gl'), true);
assert.equal(arrancar(elegido).idioma(['en-US']), 'gl');
assert.equal(abrir(elegido).guardarIdioma('fr'), false);
assert.deepEqual(guardado(elegido), { idioma: 'gl', idioma_auto: true });

// Archivo estropeado: idioma del sistema, sin reinterpretar como usuario anterior.
const roto = carpetaNueva(['preferencias.json', 'cache/a.json']);
assert.equal(arrancar(roto).idioma(['en-US']), 'en');

// Sin poder escribir, la decisión vale para la sesión y no lanza.
const sinDisco = crearPreferencias({ path, carpeta: carpetaNueva(), fs: { ...fs, writeFileSync: () => { throw new Error('lleno'); } } });
sinDisco.primeraDecision();
assert.equal(sinDisco.guardarIdioma('gl'), false);
assert.equal(sinDisco.idioma(['en-US']), 'gl');

/* ---------- Manejadores ---------- */
const prefs = arrancar(carpetaNueva());
const app = crearManejadores(nucleo, { preferencias: prefs, idiomasSistema: () => ['gl-ES'] });
assert.deepEqual(app.idiomaLeer(), { estado: 'OK', idioma: 'gl' });
assert.deepEqual(app.idiomaLeer({ sistema: ['en-US'] }), { estado: 'OK', idioma: 'gl' }, 'en la app manda lo que dice Electron');
assert.deepEqual(app.idiomaGuardar({ idioma: 'en' }), { estado: 'OK', idioma: 'en' });
assert.deepEqual(app.idiomaLeer(), { estado: 'OK', idioma: 'en' });
for (const malo of [undefined, null, {}, { idioma: 'fr' }, { idioma: ['es'] }]) assert.equal(app.idiomaGuardar(malo).estado, 'ERROR');
const portatil = crearManejadores(nucleo, { preferencias: arrancar(carpetaNueva()) });
assert.deepEqual(portatil.idiomaLeer({ sistema: ['es-ES'] }), { estado: 'OK', idioma: 'es' }, 'en la portátil, el del navegador');

// El arranque decide el idioma antes de que el núcleo cree la caché o la limpieza la vacíe.
for (const [archivo, despues] of [['main.js', 'iniciarNucleo();\n']]) {
  const codigo = leer(archivo);
  const decision = codigo.indexOf('preferencias.primeraDecision()');
  assert.ok(decision > 0 && decision < codigo.lastIndexOf(despues), `${archivo}: la decisión del idioma va antes`);
}

fs.rmSync(temporal, { recursive: true, force: true });
console.log('Idiomas: textos, detección del sistema, usuarios actuales y preferencia, correctos.');
