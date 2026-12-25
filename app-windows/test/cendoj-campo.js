'use strict';
/** Campo «Nº de resolución» del CENDOJ (renderer/cendoj-campo.js): siglas + N/AAAA, sin cortar nada. Solo números inventados. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { interpretarNumeroCendoj: f, ORGANO_POR_SIGLA } = require('../renderer/cendoj-campo.js');
const cendoj = require('../cendoj.js');

assert.deepStrictEqual(ORGANO_POR_SIGLA, cendoj.ORGANO_POR_SIGLA, 'misma tabla de siglas que cendoj.js');

assert.deepStrictEqual(f('STS 99999/2001'), { accion: 'RELLENAR', numero: '99999/2001', organo: 'TS' });
assert.deepStrictEqual(f('  sap  123 / 2020 '), { accion: 'RELLENAR', numero: '123/2020', organo: 'AP' });
assert.deepStrictEqual(f('STSJ 45/2019'), { accion: 'RELLENAR', numero: '45/2019', organo: 'TSJ' });
assert.deepStrictEqual(f('SAN 7/2018'), { accion: 'RELLENAR', numero: '7/2018', organo: 'AN' });
assert.deepStrictEqual(f('ATS 8/2017').organo, 'TS');
// Número con texto pero sin siglas: se queda el número y el órgano se elige a mano.
assert.deepStrictEqual(f('Sentencia núm. 99999/2001'), { accion: 'RELLENAR', numero: '99999/2001', organo: null });
// Una cita larga no se corta: se saca el número (nunca la fecha).
assert.strictEqual(f('STS 99999/2001, de 3 de marzo de 2001').numero, '99999/2001');
// Limpio o vacío: no se toca.
assert.strictEqual(f('99999/2001').accion, 'NADA');
assert.strictEqual(f('').accion, 'NADA');
assert.strictEqual(f(undefined).accion, 'NADA');
// Con letras pero sin número claro: aviso, sin borrar.
assert.strictEqual(f('STS').accion, 'AVISAR');
assert.ok(require('../renderer/textos-es.js')[f('STS 99999').mensaje.clave].includes('N/AAAA'));
assert.strictEqual(f('STS 1/2001 y 2/2002').accion, 'AVISAR');

// El campo ya no corta en silencio: sin maxlength en el campo del CENDOJ.
const app = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
for (const id of ['cendoj-numero', 'todas-cendoj-numero']) {
  const i = app.indexOf(`'${id}'`);
  assert.ok(i > 0, id);
  assert.ok(!/maxlength/.test(app.slice(i, i + 200).split('\n')[0]), `${id} sin maxlength`);
}
assert.ok(fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf8').includes('cendoj-campo.js'), 'index.html carga cendoj-campo.js');
assert.ok(fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8').includes('opcionesVentana(screen'), 'main.js ajusta la ventana');
assert.ok(fs.readFileSync(path.join(__dirname, '../electron-builder.config.js'), 'utf8').includes('tamano-ventana.js'), 'tamano-ventana.js empaquetado');

console.log('cendoj-campo OK');
