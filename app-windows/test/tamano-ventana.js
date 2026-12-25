'use strict';
/** Tamaño inicial de las ventanas ajustado al área útil (tamano-ventana.js), con pantallas simuladas. Sin red. */
const assert = require('node:assert');
const { tamanoVentana, opcionesVentana } = require('../tamano-ventana.js');

const PRINCIPAL = { width: 1100, height: 780, minWidth: 760, minHeight: 520 };
const PANEL = { width: 1150, height: 820, minWidth: 600, minHeight: 400 };

// Pantalla grande: tamaño pedido, centrada.
let r = tamanoVentana({ x: 0, y: 0, width: 1920, height: 1040 }, PRINCIPAL);
assert.deepStrictEqual(r, { width: 1100, height: 780, minWidth: 760, minHeight: 520, x: 410, y: 130 });

// Pantallas pequeñas: nunca más grande que el área útil, y el mínimo tampoco.
for (const [aw, ah] of [[1280, 720], [1024, 600], [800, 450], [640, 400], [500, 300]]) {
  for (const base of [PRINCIPAL, PANEL]) {
    r = tamanoVentana({ x: 0, y: 25, width: aw, height: ah }, base);
    assert.ok(r.width <= aw && r.height <= ah, `cabe en ${aw}×${ah}`);
    assert.ok(r.minWidth <= aw && r.minHeight <= ah && r.minWidth <= r.width && r.minHeight <= r.height, `mínimo ≤ área útil en ${aw}×${ah}`);
    assert.ok(r.x >= 0 && r.y >= 25 && r.x + r.width <= aw && r.y + r.height <= 25 + ah, `dentro del área útil en ${aw}×${ah}`);
  }
}
r = tamanoVentana({ x: 0, y: 25, width: 1280, height: 720 }, PANEL);
assert.strictEqual(r.height, 720); assert.strictEqual(r.y, 25);

// Segunda pantalla con origen desplazado (p. ej. a la izquierda, x negativa).
r = tamanoVentana({ x: -1440, y: 0, width: 1440, height: 875 }, PRINCIPAL);
assert.ok(r.x >= -1440 && r.x + r.width <= 0);

// Área desconocida o rota: no revienta y devuelve lo pedido.
assert.strictEqual(tamanoVentana(undefined, PRINCIPAL).width, 1100);
assert.strictEqual(tamanoVentana({ width: NaN, height: 0 }, PRINCIPAL).height, 780);

// opcionesVentana con `screen` simulado (pantalla del ratón, o la principal si falla).
const pantalla = { workArea: { x: 0, y: 23, width: 1280, height: 697 } };
const o1 = opcionesVentana({ getDisplayNearestPoint: () => pantalla, getCursorScreenPoint: () => ({ x: 1, y: 1 }), getPrimaryDisplay: () => { throw new Error('no'); } }, PRINCIPAL);
assert.ok(o1.width <= 1280 && o1.height <= 697);
const o2 = opcionesVentana({ getCursorScreenPoint: () => { throw new Error('x'); }, getPrimaryDisplay: () => pantalla }, PANEL);
assert.ok(o2.width <= 1280 && o2.height <= 697);

console.log('tamano-ventana OK');
