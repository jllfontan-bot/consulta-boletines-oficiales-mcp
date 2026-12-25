'use strict';
/** Atajos de pestañas (renderer/atajos.js): Alt+número en Windows, ⌘+número en macOS; sin chocar con el menú de Mac. */
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { indiceAtajo, textoAtajo } = require('../renderer/atajos.js');

const ev = (extra) => ({ key: '', code: '', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...extra });
for (let n = 1; n <= 9; n++) {
  assert.strictEqual(indiceAtajo(ev({ metaKey: true, code: `Digit${n}`, key: '&' }), true), n - 1, `⌘${n} en Mac`);
  assert.strictEqual(indiceAtajo(ev({ altKey: true, code: `Digit${n}`, key: String(n) }), false), n - 1, `Alt+${n} en Windows`);
}
// En Mac, Opción+8 escribe «“» y no cambia de pestaña; con ⇧ son las capturas de pantalla.
assert.strictEqual(indiceAtajo(ev({ altKey: true, code: 'Digit8', key: '“' }), true), -1);
for (const mod of ['ctrlKey', 'altKey', 'shiftKey']) assert.strictEqual(indiceAtajo(ev({ metaKey: true, code: 'Digit3', [mod]: true }), true), -1, mod);
assert.strictEqual(indiceAtajo(ev({ metaKey: true, code: 'Digit0', key: '0' }), true), -1, '⌘0 es «Tamaño real»');
assert.strictEqual(indiceAtajo(ev({ metaKey: true, code: 'Digit1', key: '1' }), false), -1, 'en Windows, la tecla Windows no');
assert.strictEqual(indiceAtajo(ev({ altKey: true, key: '0' }), false), -1);
assert.strictEqual(textoAtajo(8, true), '⌘8');
assert.strictEqual(textoAtajo(8, false), 'Alt+8');
// El menú de Mac usa solo roles, sin atajos propios que puedan pisar ⌘1…⌘9.
const menu = require('../menu-mac.js').plantillaMenuMac('Prueba');
assert.ok(menu.every((m) => !m.accelerator && m.submenu.every((i) => !i.accelerator)), 'atajo propio en el menú de Mac');
// La pantalla carga el módulo antes que app.js.
const html = fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf8');
assert.ok(html.indexOf('atajos.js') > 0 && html.indexOf('atajos.js') < html.indexOf('app.js'), 'index.html carga atajos.js antes de app.js');
console.log('Atajos: Alt+1…Alt+9 en Windows y ⌘1…⌘9 en Mac, correctos.');
