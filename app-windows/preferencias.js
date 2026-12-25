'use strict';
/**
 * Preferencias de la app (userData/preferencias.json): solo el idioma de la interfaz. Sin Electron, para poder
 * probarlo; la versión portátil usa este mismo archivo.
 *
 * Idioma: el guardado por el usuario; si no hay, el del sistema (castellano o gallego si el sistema está en esa
 * lengua; inglés en cualquier otro caso). Quien ya usaba la app sigue en castellano: ver `primeraDecision`.
 */
const IDIOMAS = ['es', 'gl', 'en'];

/** `lista`: idiomas preferidos del sistema ('gl-ES', 'es_ES', …). Manda el primero: es la lengua del sistema. */
function idiomaDeSistema(lista) {
  const primero = Array.isArray(lista) && typeof lista[0] === 'string' ? lista[0] : '';
  const lengua = primero.toLowerCase().split(/[-_]/)[0];
  return lengua === 'es' || lengua === 'gl' ? lengua : 'en';
}

function crearPreferencias({ fs, path, carpeta }) {
  const ruta = path.join(carpeta, 'preferencias.json');
  let memoria = null;

  function leer() {
    if (memoria) return memoria;
    try {
      const d = JSON.parse(fs.readFileSync(ruta, 'utf8'));
      return d && typeof d === 'object' ? d : {};
    } catch {
      return {};
    }
  }

  // Escritura atómica. Si el disco falla, vale para esta sesión: nunca impide arrancar.
  function escribir(datos) {
    memoria = datos;
    try {
      fs.mkdirSync(carpeta, { recursive: true });
      fs.writeFileSync(`${ruta}.tmp`, `${JSON.stringify(datos)}\n`, 'utf8');
      fs.renameSync(`${ruta}.tmp`, ruta);
      return true;
    } catch {
      return false;
    }
  }

  /** ¿Dejó algo una versión anterior? Registro del CENDOJ o algún .json en la caché del núcleo. */
  function huboUsoAnterior() {
    if (fs.existsSync(path.join(carpeta, 'cendoj-autorizaciones.jsonl'))) return true;
    try {
      // En Windows y Mac, «cache» es la misma carpeta que la «Cache» de Chromium, que no tiene .json sueltos.
      return fs.readdirSync(path.join(carpeta, 'cache')).some((n) => n.endsWith('.json'));
    } catch {
      return false;
    }
  }

  /**
   * Una sola vez, sin preferencias todavía. Hay que llamarla ANTES de que esta versión escriba o limpie nada:
   * el núcleo crea la caché y la limpieza de 30 días la vacía. `idioma_auto` deja constancia de que ya se
   * decidió, para no tratar después como usuario anterior a quien es nuevo.
   */
  function primeraDecision() {
    if (fs.existsSync(ruta)) return;
    escribir(huboUsoAnterior() ? { idioma: 'es', idioma_auto: true } : { idioma_auto: true });
  }

  function idioma(idiomasSistema) {
    const guardado = leer().idioma;
    return IDIOMAS.includes(guardado) ? guardado : idiomaDeSistema(idiomasSistema);
  }

  /** El usuario elige en el selector. Devuelve false si el idioma no es de la lista o no se pudo escribir. */
  function guardarIdioma(nuevo) {
    if (!IDIOMAS.includes(nuevo)) return false;
    return escribir({ idioma: nuevo, idioma_auto: true });
  }

  return { ruta, primeraDecision, idioma, guardarIdioma };
}

module.exports = { IDIOMAS, idiomaDeSistema, crearPreferencias };
