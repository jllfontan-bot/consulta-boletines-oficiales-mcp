'use strict';
/**
 * Fase 3 (idiomas): la pantalla en castellano, letra a letra. Recorre todas las pantallas (pantalla-escenario.js) y las
 * compara con test/pantalla-es.txt.gz, capturada con la interfaz de ANTES de sacar los textos a textos-es.js.
 * Si cambias a propósito algo que se ve: `node test/pantalla-texto.js --escribir` y mira el cambio con
 * `git show HEAD:app-windows/test/pantalla-es.txt.gz | gunzip` frente al nuevo.
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { recorrer, serie } = require('./pantalla-escenario.js');

const REFERENCIA = path.join(__dirname, 'pantalla-es.txt.gz');

(async () => {
  const { capturas } = await recorrer();
  const ahora = serie(capturas);
  if (process.argv.includes('--escribir')) {
    fs.writeFileSync(REFERENCIA, zlib.gzipSync(ahora, { level: 9 }));
    console.log(`pantalla-es.txt.gz escrito: ${capturas.length} pantallas.`);
    return;
  }
  const antes = zlib.gunzipSync(fs.readFileSync(REFERENCIA)).toString('utf8').replace(/\r\n/g, '\n');
  if (antes === ahora) { console.log(`Pantalla en castellano: ${capturas.length} pantallas idénticas a la referencia.`); return; }
  const a = antes.split('\n');
  const b = ahora.split('\n');
  const i = a.findIndex((l, n) => l !== b[n]);
  const n = i < 0 ? a.length : i;
  const titulo = b.slice(0, n + 1).reverse().find((l) => l.startsWith('=====')) || '';
  console.log(`FALLO: la pantalla en castellano cambia en la línea ${n + 1} ${titulo}\n  referencia: ${a[n]}\n  ahora:      ${b[n]}`);
  process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
