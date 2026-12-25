'use strict';
/**
 * Fase 3 (idiomas): al cambiar de idioma con el selector, la pantalla se vuelve a pintar sin recargar. Se rellena el
 * inglés con una traducción postiza (⟦texto⟧) y se recorre todo: nada de textos-es.js puede quedarse sin traducir.
 */
const dom = require('./dom-minimo.js');

let fallos = 0;
const ok = (c, m) => { if (!c) { fallos++; console.log('  FALLO: ' + m); } else console.log('  ok: ' + m); };

// Traducción postiza de todas las claves.
const cargar = dom.cargarPantalla;
dom.cargarPantalla = (o) => {
  const p = cargar(o);
  const { es, en } = p.contexto.TEXTOS;
  const marca = (v) => `⟦${v}⟧`;
  for (const [k, v] of Object.entries(es)) en[k] = typeof v === 'object' ? { one: marca(v.one), other: marca(v.other) } : marca(v);
  return p;
};
const { recorrer } = require('./pantalla-escenario.js');

const quitar = (s) => { let r = s; let antes; do { antes = r; r = r.replace(/⟦[^⟦⟧]*⟧/g, ''); } while (r !== antes); return r; };
// Lo que se lee en una captura: textos y atributos visibles.
const visibles = (captura) => captura.split('\n').flatMap((l) => {
  const texto = /^\s*"(.*)"$/.exec(l);
  return [...(texto ? [texto[1]] : []), ...[...l.matchAll(/ (?:title|aria-label|placeholder)="([^"]*)"/g)].map((m) => m[1]), ...(l.startsWith('title=') ? [l.slice(6)] : [])];
});

(async () => {
  console.log('1) Todas las pantallas en otro idioma');
  const TEXTOS = require('../renderer/textos-es.js');
  // Frases de la app (sin huecos, con letras, que no sean a la vez una sigla o un nombre propio de los datos).
  const frases = new Set(Object.values(TEXTOS).filter((v) => typeof v === 'string' && !v.includes('{') && /\p{L}{3}/u.test(v)).map((v) => v.trim()));
  // Coinciden con datos inventados del recorrido (lo que devolvería el núcleo o el buscador del CENDOJ), no con la app.
  const DATOS = ['Sentencia', 'Conclusiones', 'Tribunal de Justicia', 'Tribunal Supremo', 'Nº Resolución', 'Orden', 'Pleno', 'Vigente', 'Derogada', 'Ley', 'Reglamento', 'CELLAR', 'BOPV', 'BORME', 'Artículo 1', 'Apartado',
    'Castellano', 'ECLI']; // el nombre del idioma en el selector (cada uno en su lengua) y la sigla
  const { capturas } = await recorrer({ idioma: 'en' });
  const sin = new Map();
  for (const [nombre, texto] of capturas) {
    if (nombre === 'ayuda' || nombre === 'escrito: texto copiado') continue; // el contenido de la Ayuda va aparte (ayuda-contenido*.js)
    for (const x of visibles(texto)) {
      const resto = quitar(x).trim();
      if (frases.has(resto) && !DATOS.includes(resto) && !sin.has(resto)) sin.set(resto, nombre);
    }
  }
  ok(capturas.length > 150, `${capturas.length} pantallas`);
  ok(sin.size === 0, `ninguna frase de la app sin traducir${[...sin].map(([x, n]) => `\n      «${x}» en «${n}»`).join('')}`);

  console.log('\n2) Cambiar con el selector, sin recargar');
  const sesion = await recorrer();
  const { documento, ir, reposo, captura } = sesion;
  const t = sesion.pantalla.contexto.TEXTOS.es;
  const elegir = async (id) => {
    const sel = documento.querySelector('select');
    sel.value = id;
    await sel.disparar('change');
    await reposo();
  };
  const foto = async () => { await captura('x'); return ['header', 'main', 'footer', 'a'].map((s) => documento.querySelector(s).textContent).join('\n') + documento.title; };
  for (const seccion of ['todas', 'buscar', 'escrito', 'tc', 'bopv', 'borme', 'ue', 'tjue', 'ayuda']) {
    await ir(seccion);
    const antes = await foto();
    await elegir('en');
    const enIngles = await foto();
    const clave = `ui.sec.${seccion}`;
    ok(documento.querySelector('header h1').textContent.startsWith('⟦') && documento.querySelector('footer').textContent.startsWith('⟦') &&
      documento.querySelector('a').textContent === `⟦${t['ui.saltar']}⟧` && documento.title.includes(`⟦${t[clave]}⟧`) && documento.documentElement.lang === 'en' && enIngles !== antes,
      `${seccion}: cabecera, pie, enlace para saltar y título en el idioma nuevo`);
    await elegir('es');
    ok(await foto() === antes, `${seccion}: de vuelta al castellano, igual que antes`);
  }

  console.log('\n3) La Ayuda, en el idioma del selector');
  const ctx = sesion.pantalla.contexto;
  await ir('ayuda');
  for (const [id, A] of [['gl', ctx.AYUDA_GL], ['en', ctx.AYUDA_EN], ['es', ctx.AYUDA]]) {
    await elegir(id);
    const h3 = [...documento.querySelectorAll('h3')].map((h) => h.textContent);
    ok(A && h3.length === A.secciones.length && A.secciones.every((x, i) => h3[i] === x.titulo), `${id}: las secciones de la Ayuda en ese idioma`);
  }

  console.log(fallos ? `\n=== ${fallos} FALLO(S) ===` : '\n=== TODO CORRECTO ===');
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
