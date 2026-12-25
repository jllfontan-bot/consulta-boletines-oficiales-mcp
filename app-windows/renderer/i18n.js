'use strict';
/**
 * Textos de la interfaz en castellano, gallego e inglés. Módulo sin DOM, para probarlo con Node.
 * Las tablas van en textos-<idioma>.js. Solo se traduce lo que escribe la app: lo que llega de las fuentes
 * (títulos, articulado, sentencias) se muestra tal cual.
 */
(function (raiz) {
  const IDIOMAS = ['es', 'gl', 'en'];
  // Inglés británico (decisión del plan del 13/12/2026).
  const LOCALES = { es: 'es-ES', gl: 'gl-ES', en: 'en-GB' };
  // Cada idioma, escrito en su propia lengua: el selector se entiende aunque se haya elegido el que no era.
  const NOMBRES = { es: 'Castellano', gl: 'Galego', en: 'English' };
  // El ICU de Chromium (el de la app) no trae el gallego en fechas ni números (comprobado el 13/12/2026 con Electron 44;
  // Node sí): los meses van aquí y los números se formatean como en castellano, que usa las mismas marcas.
  const MESES_GL = ['xaneiro', 'febreiro', 'marzo', 'abril', 'maio', 'xuño', 'xullo', 'agosto', 'setembro', 'outubro', 'novembro', 'decembro'];

  const propio = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);

  /** `tablas` = { es: {...}, gl: {...}, en: {...} }. Un idioma desconocido se trata como inglés. */
  function crear(idioma, tablas) {
    const id = IDIOMAS.includes(idioma) ? idioma : 'en';
    const locale = LOCALES[id];
    const cadena = [...new Set([id, 'en', 'es'])];
    const reglas = new Map();
    const categoria = (l, n) => {
      if (!reglas.has(l)) reglas.set(l, new Intl.PluralRules(LOCALES[l]));
      return reglas.get(l).select(n);
    };

    /**
     * Texto de `clave` con los huecos `{nombre}` rellenos. Si la entrada es un objeto ({ one, other }),
     * el plural lo decide `datos.n`. Sin traducción: inglés y, después, castellano. Sin entrada, la clave.
     */
    function t(clave, datos = {}) {
      const de = cadena.find((l) => propio(tablas && tablas[l], clave));
      if (!de) return clave;
      let texto = tablas[de][clave];
      if (typeof texto === 'object') {
        // La regla de plural es la del idioma del texto que se usa, no la del elegido.
        const c = categoria(de, Number(datos.n));
        texto = propio(texto, c) ? texto[c] : texto.other;
      }
      return String(texto).replace(/\{(\w+)\}/g, (hueco, k) => (propio(datos, k) ? String(datos[k]) : hueco));
    }

    const localeIntl = id === 'gl' ? LOCALES.es : locale;
    const numero = (n, opciones) => new Intl.NumberFormat(localeIntl, opciones).format(n);

    /** Fecha 'AAAA-MM-DD' (sin hora ni desfases de huso), larga y en el idioma; otra cosa se devuelve igual. */
    function fecha(iso) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
      if (!m) return String(iso);
      const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
      if (d.toISOString().slice(0, 10) !== iso) return iso; // 2026-02-30 no se convierte en marzo
      if (id === 'gl') return `${Number(m[3])} de ${MESES_GL[Number(m[2]) - 1]} de ${m[1]}`;
      return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
    }

    /** 'AAAA-MM-DD' -> 'DD/MM/AAAA' (igual en los tres idiomas; en-GB también pone el día delante). */
    function fechaCorta(iso) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
      return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
    }

    /** Mes y año: «marzo de 2024», «marzo de 2024» en gallego con su mes, «March 2024». */
    function mesAnio(anio, mes) {
      const a = Number(anio);
      const n = Number(mes);
      if (!Number.isInteger(a) || !Number.isInteger(n) || n < 1 || n > 12) return `${anio}/${mes}`;
      if (id === 'gl') return `${MESES_GL[n - 1]} de ${a}`;
      return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(a, n - 1, 15)));
    }

    /** Nombre del mes (1 a 12): «enero», «xaneiro», «January». */
    function mes(n) {
      if (id === 'gl') return MESES_GL[n - 1];
      return new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, n - 1, 15)));
    }

    /** Instante (p. ej. ISO) con fecha y hora, en la hora del equipo. */
    const fechaHora = (v) => new Date(v).toLocaleString(localeIntl);

    /** «a, b y c» con la conjunción del idioma (clave 'comun.y'; sin ella, « y »). */
    function lista(elementos) {
      const l = elementos.filter((x) => x !== '' && x != null && x !== false).map(String);
      if (l.length < 2) return l[0] || '';
      const y = propio(tablas && tablas[id], 'comun.y') || propio(tablas && tablas.es, 'comun.y') ? t('comun.y') : 'y';
      return `${l.slice(0, -1).join(', ')} ${y} ${l[l.length - 1]}`;
    }

    /**
     * Texto de un mensaje de la app (lo que devuelven los manejadores en lugar de frases hechas):
     *   - una cadena o un número: tal cual (datos de la fuente);
     *   - { clave, datos }: t(clave, datos), con cada dato convertido también;
     *   - una lista: sus piezas, separadas por un espacio (frases seguidas);
     *   - { fecha_corta: 'AAAA-MM-DD' }, { mes_anio: [AAAA, M] }, { numero: n }, { lista: [...] }: formatos del idioma;
   *   - { partes: [...], sep }: piezas unidas con `sep` (sin las vacías).
     */
    function mensaje(m) {
      if (m == null || m === false) return '';
      if (typeof m !== 'object') return String(m);
      if (Array.isArray(m)) return m.map(mensaje).filter(Boolean).join(' ');
      if (typeof m.clave === 'string') {
        const datos = {};
        for (const [k, v] of Object.entries(m.datos || {})) datos[k] = typeof v === 'object' && v !== null ? mensaje(v) : v;
        return t(m.clave, datos);
      }
      if (propio(m, 'fecha_corta')) return fechaCorta(m.fecha_corta);
      if (propio(m, 'mes_anio')) return mesAnio(m.mes_anio[0], m.mes_anio[1]);
      if (propio(m, 'numero')) return numero(m.numero);
      if (propio(m, 'lista')) return lista((m.lista || []).map(mensaje));
      if (propio(m, 'partes')) return (m.partes || []).map(mensaje).filter(Boolean).join(typeof m.sep === 'string' ? m.sep : ' ');
      return '';
    }

    /** ¿Es `m` un mensaje de la app (y no un dato de la fuente)? */
    const esMensaje = (m) => Boolean(m) && typeof m === 'object' && !Array.isArray(m) && typeof m.clave === 'string';

    return { idioma: id, locale, t, numero, fecha, fechaCorta, fechaHora, mes, mesAnio, lista, mensaje, esMensaje };
  }

  const api = { IDIOMAS, LOCALES, NOMBRES, crear };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.I18N = api;
}(typeof window !== 'undefined' ? window : globalThis));
