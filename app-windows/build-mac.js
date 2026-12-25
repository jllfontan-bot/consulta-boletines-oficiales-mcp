'use strict';
/**
 * Build de macOS (`npm run dist:mac`, solo en un Mac): DMG y ZIP para arm64 y x64, sin certificado de Apple.
 *
 * Por qué no basta con `electron-builder --mac`: con la tilde de «Legislación» en CFBundleName la app empaquetada se
 * cierra al arrancar (código 133; no encuentra sus procesos auxiliares; comprobado el 12/12/2026 con Electron 44.7).
 * Así que se empaqueta con el nombre interno SIN tilde y después se renombra el .app, que es el nombre que ve el usuario
 * en Finder, el Dock y la carpeta Aplicaciones (renombrarlo no rompe el sello de la firma). La barra de menús del
 * sistema sigue mostrando el nombre interno, sin tilde.
 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const config = require('./electron-builder.config.js');

const NOMBRE_VISIBLE = config.productName;
const NOMBRE_INTERNO = NOMBRE_VISIBLE.normalize('NFD').replace(/\p{M}/gu, '');

// Nombre de los archivos que se publican: sin «BOE» delante (decisión de José Luis, 12/12/2026).
const nombreArchivo = (version, arch) => `Consulta-Boletines-Oficiales-Mac-${version}-${arch}`;

// ZIP y DMG con las herramientas de macOS: el DMG de electron-builder mete la app con el nombre interno, sin tilde.
function empaquetar(app, arch) {
  const salida = path.join(__dirname, config.directories.output);
  const { version } = require('./package.json');
  const base = path.join(salida, nombreArchivo(version, arch));
  const montaje = fs.mkdtempSync(path.join(os.tmpdir(), 'dmg-'));
  try {
    execFileSync('ditto', [app, path.join(montaje, path.basename(app))], { stdio: 'inherit' });
    fs.copyFileSync(path.join(__dirname, 'LEEME-MAC.txt'), path.join(montaje, 'LEEME-MAC.txt'));
    // El ZIP lleva la app y el LEEME sueltos (sin --keepParent); el acceso directo a Aplicaciones, solo en el DMG.
    execFileSync('ditto', ['-c', '-k', '--sequesterRsrc', montaje, `${base}.zip`], { stdio: 'inherit' });
    fs.symlinkSync('/Applications', path.join(montaje, 'Applications'));
    execFileSync('hdiutil', ['create', '-volname', `Boletines Oficiales ${version}`, '-srcfolder', montaje, '-fs', 'HFS+',
      '-format', 'UDZO', '-ov', `${base}.dmg`], { stdio: 'inherit' });
  } finally {
    fs.rmSync(montaje, { recursive: true, force: true });
  }
}

function construir() {
  if (process.platform !== 'darwin') throw new Error('El build de macOS solo se puede hacer en un Mac.');
  const cli = require.resolve('electron-builder/cli.js');
  const builder = (...args) => execFileSync(process.execPath, [cli, '--config', 'electron-builder.config.js', '--publish', 'never',
    `-c.productName=${NOMBRE_INTERNO}`, ...args], { cwd: __dirname, stdio: 'inherit' });

  for (const [arch, carpeta] of [['arm64', 'mac-arm64'], ['x64', 'mac']]) {
    const base = path.join(__dirname, config.directories.output, carpeta);
    fs.rmSync(base, { recursive: true, force: true });
    builder('--mac', 'dir', `--${arch}`);
    const app = path.join(base, `${NOMBRE_VISIBLE}.app`);
    fs.renameSync(path.join(base, `${NOMBRE_INTERNO}.app`), app);
    execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
    empaquetar(app, arch);
  }
}

module.exports = { NOMBRE_VISIBLE, NOMBRE_INTERNO, nombreArchivo };
if (require.main === module) construir();
