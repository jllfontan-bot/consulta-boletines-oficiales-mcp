'use strict';
/**
 * Fase 2 (idiomas, 13/12/2026): lo que devuelven los manejadores no lleva frases para la pantalla. Los campos que
 * la pantalla enseña como texto de la APP son mensajes `{ clave, datos }` (o formatos: mes_anio, lista, partes…),
 * y toda clave tiene texto en textos-es.js. Lo que llega de las fuentes (títulos, articulado, análisis) se salta.
 */
const TEXTOS = require('../renderer/textos-es.js');

// Campos con texto de la app (nunca un dato de la fuente).
const PANTALLA = new Set(['detalle', 'mensaje', 'nota', 'nota_tjue', 'nota_jurisprudencia', 'nota_version', 'nota_indice', 'aviso',
  'aviso_version', 'aviso_idioma', 'aviso_vigencia', 'aviso_actualizacion', 'rotulo', 'posible_expediente', 'citado_texto',
  'recordatorio', 'no_se_envia', 'detalle_fallo', 'analisis_error', 'periodo', 'version_texto', 'version', 'tipo_clave']);
// Subárboles con datos de la fuente (pueden tener su propio «detalle», como las referencias del análisis del BOE).
const FUENTE = new Set(['analisis', 'ficha', 'sentencia', 'anuncio', 'actos', 'anuncios', 'apartados', 'indice', 'encabezado', 'fallo',
  'bloques', 'articulos', 'resoluciones', 'documentos_del_asunto', 'resolucion', 'sugerencias', 'provincia']);
const FORMATOS = ['mes_anio', 'lista', 'numero', 'fecha_corta', 'partes'];
const esFormato = (v) => v && typeof v === 'object' && !Array.isArray(v) && FORMATOS.some((k) => k in v);

/** Devuelve la lista de problemas (vacía si todo va bien). */
function problemasPantalla(salida, ruta = '') {
  const malos = [];
  const mensaje = (v, r) => {
    if (v == null || v === '' || typeof v === 'number') return;
    if (typeof v === 'string') { malos.push(`${r}: frase en lugar de clave: ${v.slice(0, 80)}`); return; }
    if (Array.isArray(v)) { v.forEach((x, i) => mensaje(x, `${r}[${i}]`)); return; }
    if (typeof v.clave === 'string') {
      if (!Object.prototype.hasOwnProperty.call(TEXTOS, v.clave)) malos.push(`${r}: clave sin texto en textos-es.js: ${v.clave}`);
      for (const [k, d] of Object.entries(v.datos || {})) if (d && typeof d === 'object') mensaje(d, `${r}.datos.${k}`);
      return;
    }
    if (esFormato(v)) {
      for (const k of ['lista', 'partes']) if (Array.isArray(v[k])) v[k].forEach((x, i) => { if (x && typeof x === 'object') mensaje(x, `${r}.${k}[${i}]`); });
      return;
    }
    // Un objeto con un mensaje por clave (los avisos de cada fuente en «avisos»).
    for (const [k, x] of Object.entries(v)) mensaje(x, `${r}.${k}`);
  };
  const recorrer = (o, r) => {
    if (Array.isArray(o)) { o.forEach((x, i) => recorrer(x, `${r}[${i}]`)); return; }
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (PANTALLA.has(k) || k === 'avisos') mensaje(v, `${r}.${k}`);
      else if (k === 'texto' && v && typeof v === 'object') mensaje(v, `${r}.${k}`); // resumen.tjue.texto (la de los artículos es un dato)
      else if (!FUENTE.has(k)) recorrer(v, `${r}.${k}`);
    }
  };
  recorrer(salida, ruta);
  return malos;
}

/** Envuelve los manejadores para guardar cada respuesta (las pruebas siguen usándolos igual). */
function registrar(manejadores, salidas) {
  return new Proxy(manejadores, {
    get(t, k) {
      if (typeof t[k] !== 'function') return t[k];
      return async (...args) => { const r = await t[k](...args); salidas.push({ manejador: String(k), r }); return r; };
    },
  });
}

module.exports = { problemasPantalla, registrar, PANTALLA };
