'use strict';
/**
 * Campo «Nº de resolución» del CENDOJ: al escribir o pegar algo con siglas («STS 99999/2001»), saca solo el
 * N/AAAA y el tipo de órgano. Nunca recorta lo escrito en silencio. Módulo sin DOM, para probarlo con Node.
 * Misma tabla de siglas que `cendoj.js` (ORGANO_POR_SIGLA; `test/cendoj-campo.js` comprueba que coinciden).
 * Solo se extrae el número y el órgano: nunca una fecha ni texto libre.
 */
(function (raiz) {
  const ORGANO_POR_SIGLA = {
    STS: 'TS', ATS: 'TS', SSTS: 'TS',
    SAN: 'AN', AAN: 'AN',
    STSJ: 'TSJ', ATSJ: 'TSJ',
    SAP: 'AP', AAP: 'AP',
  };

  /**
   * Devuelve { accion, numero?, organo?, mensaje? }:
   *  - 'NADA': vacío o ya es un N/AAAA limpio (sin siglas ni letras); no se toca.
   *  - 'RELLENAR': hay N/AAAA (y quizá órgano): poner `numero` en el campo y, si `organo`, en el desplegable.
   *  - 'AVISAR': trae letras pero no se saca un N/AAAA claro; se deja lo escrito y se dice por qué (clave en textos-es.js).
   */
  function interpretarNumeroCendoj(texto) {
    const t = String(texto == null ? '' : texto).trim();
    if (!t || !/[A-Za-zÁÉÍÓÚáéíóú]/.test(t)) return { accion: 'NADA' };
    const sig = /^(SSTS|STSJ|ATSJ|STS|ATS|SAN|AAN|SAP|AAP)\b/i.exec(t);
    const organo = sig ? ORGANO_POR_SIGLA[sig[1].toUpperCase()] : null;
    const nums = t.match(/\b\d{1,5}\s*\/\s*\d{4}\b/g) || [];
    if (nums.length === 1) {
      return { accion: 'RELLENAR', numero: nums[0].replace(/\s+/g, ''), organo };
    }
    return {
      accion: 'AVISAR',
      mensaje: { clave: nums.length > 1 ? 'campo.varios_numeros' : 'campo.sin_numero' },
    };
  }

  const api = { interpretarNumeroCendoj, ORGANO_POR_SIGLA };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.CENDOJ_CAMPO = api;
}(typeof window !== 'undefined' ? window : globalThis));
