# Consulta Boletines Oficiales - Legislación consolidada (aplicación de escritorio)

Código de la aplicación de escritorio para Windows y Mac (Electron), en castellano, gallego e inglés. Consulta directamente
las fuentes oficiales, sin cuentas ni intermediarios. Es un producto distinto de la extensión para Claude Desktop (`.mcpb`)
de este mismo repositorio y tiene su propia numeración. **No es una aplicación oficial** del BOE, de la Unión Europea ni de
ningún organismo.

*Source code of the desktop app for Windows and Mac (Electron), in Spanish, Galician and English. It is a separate product
from the Claude Desktop extension in this repository, with its own version numbers. It is not an official app of the BOE, the
European Union or any public body.*

- **Descargar:** [Microsoft Store](https://apps.microsoft.com/detail/9MWMW2S0WKQX) o las releases `app-v…` de este repositorio.
- **Privacidad y condiciones de uso:** https://jllfontan-bot.github.io/consulta-boletines-oficiales/

## Ejecutar desde el código

Hace falta Node.js 22.12 o posterior y el repositorio completo: la aplicación usa el núcleo de `../server/nucleo.js`.

```bash
cd app-windows
npm ci
npm test        # sin red y sin abrir Electron
npm start
```

`npm run dist:win` (en Windows) y `npm run dist:mac` (en un Mac) generan los instaladores, sin firmar.

Algunos comentarios citan documentos internos del desarrollo (`docs/…`, `ESTADO.md`, `CLAUDE.md`) que no están en este repositorio.

## Licencia

Esta carpeta, MIT (`LICENSE`). El núcleo, `server/nucleo.js`, se publica en este repositorio con la licencia de la extensión:
`EUPL-1.2 OR AGPL-3.0-only`. Los textos que se consultan tienen las condiciones de reutilización de cada fuente, que la
aplicación muestra con cada resultado.
