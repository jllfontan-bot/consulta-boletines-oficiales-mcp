'use strict';
/**
 * Empaquetado con electron-builder (devDependency de app-windows/; el núcleo y el .mcpb
 * siguen sin dependencias). Uso (ver scripts de package.json):
 *   npm run dist:win        -> NSIS + MSIX, x64 y arm64 (solo en Windows / CI)
 *   npm run dist:linux-dir  -> carpeta de comprobación en Linux (sin instaladores)
 *   npm run dist:mac        -> DMG y ZIP, arm64 y x64 (solo en macOS), sin certificado de Apple. Pasa por build-mac.js:
 *                              `electron-builder --mac` a secas da una app que no arranca (ver ese archivo)
 *
 * IDENTIDAD DEL MSIX -- valores REALES de Partner Center (app "Boe-Legislación consolidada",
 * Store ID 9MWMW2S0WKQX), leídos el 2026-10-13 de  Partner Center > (la app) > Gestión del
 * producto > Identidad del producto:
 *   Package/Identity/Name                -> identityName
 *   Package/Identity/Publisher           -> publisher
 *   Package/Properties/PublisherDisplayName -> publisherDisplayName
 * No son secretos (van dentro de cada paquete publicado). Se pueden sobrescribir con las
 * variables de entorno MSIX_IDENTITY_NAME / MSIX_PUBLISHER / MSIX_PUBLISHER_DISPLAY_NAME.
 * El displayName del MSIX debe ser EXACTAMENTE un nombre reservado en Partner Center
 * (Gestión del producto > Administrar nombres de la app); si no, la Store lo rechaza.
 */
const env = process.env;
const NOMBRE = 'Consulta Boletines Oficiales - Legislación consolidada';

// INSTALADOR NSIS EN WINDOWS ARM64 (arreglado en la 0.2.2). El 7-Zip que trae electron-builder
// (24.09) comprime los .exe/.dll ARM64 con su filtro «ARM64», que el plugin nsis7z del
// instalador (7-Zip antiguo) no sabe descomprimir: con los .exe 0.2.0 y 0.2.1 la instalación en
// ARM64 dejaba la carpeta sin el .exe de la app ni sus DLL (7-Zip 18.05: «Unsupported Method»).
// Forzar BCJ2 (el filtro que ya usa el paquete x64 y que el plugin sí descomprime) lo evita a
// cambio de ~10 MB más por arquitectura. electron-builder lee esta variable en el mismo proceso
// al crear app-<arch>.7z; no afecta al MSIX (no usa 7z). Ver ESTADO.md (18/10/2026).
if (!env.ELECTRON_BUILDER_7Z_FILTER) env.ELECTRON_BUILDER_7Z_FILTER = 'BCJ2';

const MSIX = {
  identityName: env.MSIX_IDENTITY_NAME || 'JosLuisLpezFontn.Boe-Legislacinconsolidada',
  publisher: env.MSIX_PUBLISHER || 'CN=D4ECC9E2-BE4E-46B0-A68D-EF12B55919C3',
  publisherDisplayName: env.MSIX_PUBLISHER_DISPLAY_NAME || 'José Luis López Fontán',
};

module.exports = {
  appId: 'es.boeconsolidada.app',
  productName: NOMBRE,
  copyright: 'MIT. Uso particular. No es una aplicación oficial del BOE.',
  // La versión de la app (package.json) es independiente de la del .mcpb.
  directories: { output: 'dist', buildResources: 'build' },
  // La descripción de package.json acaba en el instalador (FileDescription del .exe, descripción del acceso
  // directo) y en el manifiesto del MSIX, que solo admiten un texto. Se pone el nombre de la aplicación, que no
  // se traduce, para que no salga una frase en castellano a quien instala en gallego o en inglés (1.1.0).
  extraMetadata: { description: NOMBRE },
  // Solo lo necesario de app-windows/ entra en el asar (no tests, ni build/, ni dist/).
  files: ['main.js', 'preload.js', 'manejadores.js', 'transporte-net.js', 'limpieza-cache.js', 'cendoj.js', 'cendoj-panel.js', 'tamano-ventana.js', 'tedh.js', 'menu-mac.js', 'preferencias.js', 'renderer/**/*', 'package.json'],
  // El núcleo está FUERA de app-windows/ (../server/nucleo.js). Se copia a
  // resources/server/nucleo.js; main.js lo carga con require('../server/nucleo.js'), que
  // desde resources/app.asar resuelve a esa carpeta, igual que en desarrollo.
  extraResources: [{ from: '../server/nucleo.js', to: 'server/nucleo.js' }],
  asar: true,
  // FIRMA DE CÓDIGO: sin firma de momento. El MSIX lo firma la Store al certificarlo. Para el
  // .exe (decisión pendiente: SignPath Foundation o Certum Open Source, estudio §5.1) se
  // activaría aquí, p. ej.  win: { signtoolOptions: { certificateSubjectName: '...' } }  o un
  // paso de firma en el workflow tras la compilación.
  win: {
    icon: 'build/icon.ico',
    target: [
      { target: 'nsis', arch: ['x64', 'arm64'] },
      { target: 'appx', arch: ['x64', 'arm64'] },
    ],
  },
  nsis: {
    oneClick: true,
    perMachine: false, // instalación por usuario, sin permisos de administrador
    allowElevation: false,
    deleteAppDataOnUninstall: false,
    // Tres idiomas (1.1.0). NSIS elige solo el del sistema (el idioma de presentación de Windows) y, si no es
    // ninguno de estos, el primero de la lista: inglés, como la aplicación. Sin selector de idioma.
    installerLanguages: ['en_US', 'es_ES', 'gl_ES'],
    include: 'build/installer.nsh', // mensajes en gallego, que electron-builder no trae
    // Un único instalador con x64 y arm64 dentro (el instalador elige el adecuado).
    artifactName: 'Consulta-Boletines-Oficiales-Setup-${version}.${ext}',
  },
  appx: {
    ...MSIX,
    applicationId: 'BOELegislacionConsolidada',
    // Nombre reservado en Partner Center (ver arriba): tiene que coincidir letra a letra.
    // El primer nombre reservado se guardó CON comillas ("Boe-Legislación consolidada"); el
    // 13/10/2026 se reservó "BOE · Legislación consolidada" (publicada así la 0.1.2). Desde la
    // 0.2.1 el nombre es este, sin «BOE» delante, por consejo jurídico (que no parezca una app
    // oficial): HAY QUE RESERVARLO en Partner Center antes de subir el paquete.
    displayName: 'Consulta Boletines Oficiales - Legislación consolidada',
    backgroundColor: '#1f3a5f',
    // El primero es el idioma por defecto del manifiesto (al que recurre Windows si el del sistema no está):
    // inglés, como la aplicación. El displayName es el mismo en los tres (no se traduce).
    languages: ['en-US', 'es-ES', 'gl-ES'],
    artifactName: 'Consulta-Boletines-Oficiales-${version}-${arch}.${ext}',
  },
  // MAC (decisión de José Luis, 12/12/2026): sin certificado ni notarización de Apple. identity '-' es una firma
  // «ad-hoc» local, sin certificado: sin ella el paquete modificado queda con el sello roto y macOS lo da por «dañado».
  // Gatekeeper avisa igualmente la primera vez (ver LEEME-MAC.txt). Con '-' hardenedRuntime tiene que ir en false.
  mac: {
    icon: 'build/icon.icns', // generado de build/icon.png con sips + iconutil (macOS)
    category: 'public.app-category.reference',
    extendInfo: { CFBundleDisplayName: NOMBRE }, // build-mac.js empaqueta con el nombre interno sin tilde
    // Solo la carpeta .app: el DMG y el ZIP (arm64 y x64) los crea build-mac.js.
    target: [{ target: 'dir', arch: ['arm64', 'x64'] }],
    identity: '-',
    hardenedRuntime: false,
    gatekeeperAssess: false,
    notarize: false,
  },
  linux: { target: 'dir', icon: 'build/icon.png', category: 'Office' },
};
