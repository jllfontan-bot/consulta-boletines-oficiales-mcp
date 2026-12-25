'use strict';
/** Sin red ni Electron: todo módulo local que la app carga con require('./…') tiene que ir en `files` del empaquetado. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

const raiz = path.join(__dirname, '..');
const { files } = require('../electron-builder.config.js');

const visto = new Set();
const pendientes = ['main.js', 'preload.js'];
while (pendientes.length) {
  const nombre = pendientes.pop();
  if (visto.has(nombre)) continue;
  visto.add(nombre);
  const codigo = fs.readFileSync(path.join(raiz, nombre), 'utf8');
  for (const [, dep] of codigo.matchAll(/require\('\.\/([^']+)'\)/g)) {
    pendientes.push(path.posix.join(path.posix.dirname(nombre), dep));
  }
}
const faltan = [...visto].filter((n) => !n.startsWith('renderer/') && !files.includes(n));
assert.deepStrictEqual(faltan, [], `módulos que faltan en files de electron-builder.config.js: ${faltan.join(', ')}`);
console.log(`Empaquetado: ${visto.size} módulos comprobados, todos en files.`);

// Mac: con una tilde en el nombre interno la app empaquetada no arranca (ver build-mac.js).
const { NOMBRE_INTERNO, NOMBRE_VISIBLE } = require('../build-mac.js');
assert.match(NOMBRE_INTERNO, /^[\x20-\x7e]+$/, 'el nombre interno de macOS tiene que ser ASCII');
assert.strictEqual(NOMBRE_VISIBLE, require('../electron-builder.config.js').mac.extendInfo.CFBundleDisplayName);

// Menú de Mac: con «Edición» (sin él no hay ⌘C/⌘V), «Salir» y sin herramientas de desarrollo.
const menu = require('../menu-mac.js').plantillaMenuMac('Prueba');
const roles = menu.flatMap((m) => m.submenu.map((i) => i.role)).filter(Boolean);
for (const r of ['about', 'quit', 'close', 'copy', 'paste', 'selectAll']) assert.ok(roles.includes(r), `falta ${r} en el menú de Mac`);
for (const r of ['reload', 'forceReload', 'toggleDevTools']) assert.ok(!roles.includes(r), `sobra ${r} en el menú de Mac`);

// Los archivos que se publican no llevan «BOE» en el nombre (que no parezcan oficiales). La identidad del MSIX no cambia.
const config = require('../electron-builder.config.js');
const nombres = [config.nsis.artifactName, config.appx.artifactName, require('../build-mac.js').nombreArchivo('1.0.0', 'arm64')];
for (const [clave, v] of Object.entries(config)) if (v && v.artifactName && !nombres.includes(v.artifactName)) nombres.push(`${clave}: ${v.artifactName}`);
for (const n of nombres) assert.ok(!/BOE/i.test(n) && /Consulta-Boletines-Oficiales-/.test(n), `nombre de archivo publicado: ${n}`);

// Instaladores en castellano, gallego e inglés (1.1.0).
assert.deepStrictEqual(config.nsis.installerLanguages, ['en_US', 'es_ES', 'gl_ES'], 'NSIS: inglés el primero (reserva)');
assert.deepStrictEqual(config.appx.languages, ['en-US', 'es-ES', 'gl-ES'], 'MSIX: inglés el primero (idioma por defecto)');
assert.strictEqual(config.appx.displayName, 'Consulta Boletines Oficiales - Legislación consolidada', 'nombre reservado en Partner Center');
assert.strictEqual(config.extraMetadata.description, config.productName);
// electron-builder no trae mensajes en gallego: los pone build/installer.nsh, y no puede faltar ninguno.
const nsh = fs.readFileSync(path.join(raiz, config.nsis.include), 'utf8');
assert.match(nsh, /^!macro customHeader$[\s\S]*^LangString [\s\S]*^!macroend$/m, 'el gallego tiene que ir en customHeader (después de los mensajes)');
const enGallego = [...nsh.matchAll(/^LangString (\w+) 1110 "/gm)].map((m) => m[1]).sort();
let mensajes = ['appCannotBeClosed', 'appClosing', 'appRunning', 'areYouSureToUninstall', 'decompressionFailed', 'installing', 'uninstallFailed', 'win7Required', 'x64WinRequired'];
try { // con las dependencias instaladas, la lista sale de la plantilla: avisa si una versión nueva añade mensajes
  const plantilla = path.join(path.dirname(require.resolve('app-builder-lib/package.json')), 'templates/nsis/messages.yml');
  mensajes = [...fs.readFileSync(plantilla, 'utf8').matchAll(/^(\w+):\s*$/gm)].map((m) => m[1]).sort();
} catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
assert.deepStrictEqual(enGallego, mensajes, 'mensajes del instalador en gallego (build/installer.nsh)');

// LEEME-MAC.txt: las tres lenguas, con los mismos apartados.
const leeme = fs.readFileSync(path.join(raiz, 'LEEME-MAC.txt'), 'utf8');
const partes = leeme.split(/^\[(?:CASTELLANO|GALEGO|ENGLISH)\]$/m).slice(1);
assert.strictEqual(partes.length, 3, 'LEEME-MAC.txt: tres secciones');
for (const [i, textos] of [['No es una aplicación oficial', 'Abrir igualmente'], ['Non é unha aplicación oficial', 'Abrir igualmente'], ['not an official application', 'Open Anyway']].entries()) {
  for (const t of [...textos, 'arm64.dmg', 'x64.dmg', '~/Library/Application Support/boe-consolidada-app', '⌘1 … ⌘9']) {
    assert.ok(partes[i].includes(t), `LEEME-MAC.txt, sección ${i + 1}: falta «${t}»`);
  }
}
console.log('Instaladores: NSIS, MSIX y LEEME-MAC en castellano, gallego e inglés.');
