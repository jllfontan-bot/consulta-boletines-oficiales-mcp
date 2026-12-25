/**
 * Búsqueda única «qué buscar y dónde» (docs/diseno-busqueda-unica.md). Módulo PURO: sin Electron, sin DOM
 * y sin red propia. Lo carga el renderer (globalThis.BUSQUEDA_UNICA) y las pruebas (module.exports).
 *
 * Nadie interpreta lo escrito: cada fuente marcada recibe la búsqueda que sabe hacer, con sus propios datos.
 * Reglas que no se relajan: el BORME y el TJUE solo reciben su propio campo (nunca el texto general, que es donde
 * alguien escribiría un nombre de persona); el CENDOJ y el TEDH (HUDOC) nunca producen una llamada ni reciben el
 * texto general: como mucho una ficha con un identificador validado (el CENDOJ se abre desde el botón de su grupo,
 * con autorización; HUDOC, en el navegador del usuario, con su buscador vacío).
 */
(function (global) {
  'use strict';

  // En el orden de las casillas, que es también el de los grupos.
  const FUENTES = ['boe_estatal', 'boe_autonomico', 'ue', 'tc', 'tjue', 'bopv', 'borme', 'cendoj', 'tedh'];
  // Resultados por grupo en la pantalla; el resto se ve en la pestaña de la fuente.
  const TOPES = { boe_estatal: 15, boe_autonomico: 15, ue: 20, tc: 15, tjue: 15, bopv: 15, borme: 15 };
  // Estados del TJUE que no son un fallo de la consulta: se enseñan con su rótulo y su mensaje.
  const ESTADOS_TJUE = ['DATOS_NO_VALIDOS', 'NO_RESUELTA', 'AMBIGUA', 'IDIOMA_NO_DISPONIBLE', 'SIN_TEXTO', 'SIN_ESTRUCTURA', 'APARTADO_NO_ENCONTRADO'];
  const MAX_DIAS = 31;
  const RE_SOLO_NUMERO = /^(?:n\.?\s*º\s*)?\d+(?:\s*\/\s*\d+)*(?:\s*\/\s*(?:UE|CE|CEE|EU|EC|EEC))?$/i;
  const RE_CELEX = /^(?:celex\s*:?\s*)?\d{5}[A-Z]{1,2}\d{4}(?:\(\d+\))?(?:-\d{8})?$/i;
  const RE_RESOLUCION = /^(\d{1,5})\s*\/\s*(\d{4})$/;

  // Las frases van por clave (textos-es.js): la pantalla las escribe en el idioma elegido.
  const M = (clave, datos) => (datos ? { clave, datos } : { clave });
  const cadena = (v) => (typeof v === 'string' ? v.trim() : '');
  const faltan = (fuente, campo, detalle) => ({ fuente, estado: 'FALTAN_DATOS', campo, detalle });
  const noAdmite = (fuente, detalle, mas) => ({ fuente, estado: 'NO_ADMITE', detalle, ...mas });

  function fechaReal(f) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
    const t = Date.parse(f);
    return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === f;
  }

  /** Rango de fechas obligatorio de hasta 31 días. `prefijo` es el de los campos de la pantalla. */
  function rango(fuente, prefijo, d, minima) {
    const desde = cadena(d.desde);
    const hasta = cadena(d.hasta);
    if (!fechaReal(desde)) return faltan(fuente, `${prefijo}-desde`, M('plan.fecha_inicial'));
    if (!fechaReal(hasta)) return faltan(fuente, `${prefijo}-hasta`, M('plan.fecha_final'));
    const dias = Math.round((Date.parse(hasta) - Date.parse(desde)) / 86400000) + 1;
    if (dias < 1) return faltan(fuente, `${prefijo}-hasta`, M('fechas.final_anterior'));
    if (dias > MAX_DIAS) return faltan(fuente, `${prefijo}-hasta`, M('plan.rango_maximo', { dias, maximo: MAX_DIAS }));
    if (minima && desde < minima) return faltan(fuente, `${prefijo}-desde`, M('plan.borme_2009'));
    return null;
  }

  function planBoe(fuente, texto, e) {
    if (texto.length < 2) {
      return noAdmite(fuente, M('plan.boe_corto'));
    }
    const autonomico = fuente === 'boe_autonomico';
    const comunidades = autonomico && Array.isArray(e.comunidades) ? e.comunidades.filter((c) => typeof c === 'string') : [];
    return {
      fuente,
      llamada: 'buscar',
      args: { texto, ambito: autonomico ? 'autonomico' : 'estatal', comunidades, solo_vigentes: true, limite: TOPES[fuente] },
      ...(comunidades.includes('pais_vasco') && !(e.fuentes || {}).bopv
        ? { nota: M('plan.nota_vasco') } : {}),
    };
  }

  function planUE(texto, d, anioActual) {
    const busca = d.idioma === 'en' || d.idioma === 'ambos' ? d.idioma : 'es';
    const castellano = busca === 'en' ? '' : texto;
    const ingles = busca === 'es' ? '' : cadena(d.texto_en);
    const pestana = (clave) => noAdmite('ue', M(clave),
      { abrir: 'ue', cita: busca === 'en' ? ingles : texto });
    const principal = busca === 'en' ? ingles : castellano;
    if (RE_CELEX.test(principal)) return pestana('plan.ue_por_celex');
    if (RE_SOLO_NUMERO.test(principal) && principal.length > 1) return pestana('plan.ue_por_numero');
    if (busca !== 'en' && castellano.length < 2) {
      return noAdmite('ue', M('plan.ue_corto'));
    }
    // El texto en castellano no se manda nunca como inglés: hacen falta las palabras en inglés.
    if (busca !== 'es' && ingles.length < 2) return faltan('ue', 'todas-ue-en', M('plan.ue_en_ingles'));
    const desde = cadena(d.desde);
    const hasta = cadena(d.hasta);
    const anioValido = (a) => /^\d{4}$/.test(a) && Number(a) >= 1952 && Number(a) <= anioActual + 1;
    if (desde && !anioValido(desde)) return faltan('ue', 'todas-ue-desde', M('plan.anio_inicial', { maximo: anioActual + 1 }));
    if (hasta && !anioValido(hasta)) return faltan('ue', 'todas-ue-hasta', M('plan.anio_final', { maximo: anioActual + 1 }));
    if (hasta && !desde) return faltan('ue', 'todas-ue-desde', M('ue.anio_inicial'));
    if (desde && hasta && Number(hasta) < Number(desde)) return faltan('ue', 'todas-ue-hasta', M('anios.final_anterior'));
    return {
      fuente: 'ue',
      llamada: 'ueBuscar',
      args: { texto_es: castellano, texto_en: ingles, tipo: '', anio_desde: desde, anio_hasta: hasta, idioma: busca === 'en' ? 'en' : 'es', limite: TOPES.ue },
    };
  }

  function planTC(texto, d) {
    return rango('tc', 'todas-tc', d) ||
      { fuente: 'tc', llamada: 'tcBuscar', args: { fecha_desde: cadena(d.desde), fecha_hasta: cadena(d.hasta), texto } };
  }

  function planBopv(texto, d, anioActual) {
    const anio = Number(cadena(d.anio));
    if (!Number.isInteger(anio) || anio < 1978 || anio > anioActual) return faltan('bopv', 'todas-bopv-anio', M('plan.bopv_anio', { maximo: anioActual }));
    const mes = Number(cadena(d.mes));
    if (!Number.isInteger(mes) || mes < 1 || mes > 12) return faltan('bopv', 'todas-bopv-mes', M('plan.bopv_mes'));
    return { fuente: 'bopv', llamada: 'euskadiBuscarMes', args: { anio, mes, texto } };
  }

  // No recibe el texto general a propósito (regla 14: solo una denominación de empresa escrita como tal).
  function planBorme(d) {
    const denominacion = cadena(d.denominacion);
    if (denominacion.length < 3) return faltan('borme', 'todas-borme-den', M('plan.borme_denominacion'));
    return rango('borme', 'todas-borme', d, '2009-01-01') || {
      fuente: 'borme',
      llamada: 'bormeBuscar',
      args: { denominacion, provincia: cadena(d.provincia), fecha_desde: cadena(d.desde), fecha_hasta: cadena(d.hasta) },
    };
  }

  // Nunca lleva `llamada`, ni el texto general, ni fechas: como mucho la ficha con número y órgano.
  function planCendoj(d, anioActual) {
    const numero = cadena(d.numero);
    const organo = cadena(d.organo);
    const valores = { numero: '', organo };
    if (!numero) {
      return noAdmite('cendoj', M('plan.cendoj_sin_numero'), { valores });
    }
    const m = RE_RESOLUCION.exec(numero);
    if (!m || Number(m[1]) === 0 || Number(m[2]) < 1900 || Number(m[2]) > anioActual) {
      return { ...faltan('cendoj', 'todas-cendoj-numero', M('plan.cendoj_numero')), valores };
    }
    valores.numero = `${Number(m[1])}/${m[2]}`;
    if (!['TS', 'AN', 'TSJ', 'AP'].includes(organo)) return { ...faltan('cendoj', 'todas-cendoj-organo', M('plan.cendoj_organo')), valores: { ...valores, organo: '' } };
    return { fuente: 'cendoj', estado: 'FICHA', valores };
  }

  // TEDH: igual que el CENDOJ, nunca una llamada ni el texto general. Solo un identificador con forma estricta
  // (nunca un nombre de persona, que muchas sentencias llevan en el título): la ficha lo enseña para copiar.
  const RE_DEMANDA_TEDH = /^(\d{1,6})\s*\/\s*(\d{2})$/;
  const RE_ECLI_TEDH = /^ECLI:CE:ECHR:\d{4}:\d{4}[A-Z]{3}\d{9}$/i;

  function planTedh(d) {
    const valor = cadena(d.valor);
    if (!valor) {
      return noAdmite('tedh', M('plan.tedh_sin_dato'), { valores: { valor: '' } });
    }
    const m = RE_DEMANDA_TEDH.exec(valor);
    if (m) return { fuente: 'tedh', estado: 'FICHA', valores: { valor: `${Number(m[1])}/${m[2]}`, tipo: 'demanda' } };
    if (RE_ECLI_TEDH.test(valor)) return { fuente: 'tedh', estado: 'FICHA', valores: { valor: valor.toUpperCase(), tipo: 'ecli' } };
    return { ...faltan('tedh', 'todas-tedh-valor', M('plan.tedh_formato')), valores: { valor: '' } };
  }

  // TJUE: se consulta en CELLAR, pero solo con SU campo (no recibe el texto general). Asunto, ECLI o CELEX van a la
  // ficha; palabras, a la búsqueda por título en castellano. Las mismas formas que valida el manejador.
  const RE_ASUNTO_TJUE = /^(?:asuntos?\s+)?[CT]\s*[-‑–—]\s*\d{1,4}\s*\/\s*\d{2}(?:\s+(?:P|RENV|REV|INT|DEP|OP|AJ|R|PPU))?$/i;
  // Anteriores a 1989, sin letra («asunto 6/64», «6/64»): el núcleo los admite con año de 1954 a 1989.
  const RE_ASUNTO_ANTIGUO_TJUE = /^(?:asuntos?\s+)?\d{1,4}\s*[\/-]\s*(?:5[4-9]|[67]\d|8\d)(?:\s+(?:R|REV|INT|DEP|OP|AJ))?$/i;
  const RE_ECLI_TJUE = /^(?:ECLI\s*:\s*)?EU\s*:\s*[CT]\s*:\s*\d{4}\s*:\s*\d{1,5}$/i;
  const RE_CELEX_TJUE = /^6\d{4}(?:CJ|CO|CC|TJ|TO|TC)\d{4}$/i;
  // Parece un identificador pero no tiene una forma válida: se dice, en vez de buscarlo como palabras del título. También «C-29» o «C 29/25»
  // (sin barra o sin guion), que como palabras del título no darían nada.
  const RE_PARECE_REFERENCIA = /^(?:ECLI\b|EU\s*:|CELEX\b|\d{5}[A-Z]{1,2}\d|(?:asuntos?\s+)?[CT]\s*[-‑–—\s]\s*\d+\b|(?:asuntos?\s+)?(?:[A-Z]\s*[-‑–—]\s*)?\d+\s*\/\s*\d+)/i;

  function planTjue(d) {
    const valor = cadena(d.valor);
    if (!valor) return faltan('tjue', 'todas-tjue-valor', M('plan.tjue_vacio'));
    if (RE_ASUNTO_TJUE.test(valor) || RE_ASUNTO_ANTIGUO_TJUE.test(valor) || RE_ECLI_TJUE.test(valor) || RE_CELEX_TJUE.test(valor)) {
      return { fuente: 'tjue', llamada: 'tjueFicha', args: { referencia: valor, idioma: 'es', tipo: '' } };
    }
    if (RE_PARECE_REFERENCIA.test(valor)) {
      return faltan('tjue', 'todas-tjue-valor', M('plan.tjue_formato'));
    }
    if (valor.length < 3) return faltan('tjue', 'todas-tjue-valor', M('plan.tjue_corto'));
    return {
      fuente: 'tjue',
      llamada: 'tjueBuscar',
      args: { texto_es: valor, texto_en: '', tipo: '', tribunal: '', anio_desde: '', anio_hasta: '', idioma: 'es', limite: TOPES.tjue },
    };
  }

  /**
   * De lo escrito en la pantalla a lo que se hará con cada fuente marcada, en el orden de las casillas:
   * { fuente, llamada, args } o { fuente, estado: 'NO_ADMITE' | 'FALTAN_DATOS' | 'FICHA', … } (sin consulta).
   */
  function planBusqueda(entrada, hoy = new Date()) {
    const e = entrada || {};
    const texto = cadena(e.texto);
    const anio = hoy.getFullYear();
    const planes = {
      boe_estatal: () => planBoe('boe_estatal', texto, e),
      boe_autonomico: () => planBoe('boe_autonomico', texto, e),
      ue: () => planUE(texto, e.ue || {}, anio),
      tc: () => planTC(texto, e.tc || {}),
      tjue: () => planTjue(e.tjue || {}),
      bopv: () => planBopv(texto, e.bopv || {}, anio),
      borme: () => planBorme(e.borme || {}),
      cendoj: () => planCendoj(e.cendoj || {}, anio),
      tedh: () => planTedh(e.tedh || {}),
    };
    return FUENTES.filter((f) => e.fuentes && e.fuentes[f] === true).map((f) => planes[f]());
  }

  let lanzamientos = 0;

  /**
   * Lanza en paralelo las consultas del plan. `alCambiar(grupo)` se llama por fuente cada vez que cambia:
   * { fuente, estado, item, respuesta?, detalle?, desde? }. Una llamada nueva a esta función deja viejas las
   * anteriores: lo que contesten después se descarta (la petición de red no se cancela).
   * Devuelve { terminado, reintentar(fuente) }.
   */
  function ejecutarBusqueda(plan, api, alCambiar) {
    const numero = ++lanzamientos;
    const turnos = {};

    const lanzar = async (item) => {
      if (numero !== lanzamientos) return;
      const { fuente } = item;
      if (!item.llamada) { alCambiar({ fuente, estado: item.estado, detalle: item.detalle, item }); return; }
      const turno = (turnos[fuente] || 0) + 1;
      turnos[fuente] = turno;
      alCambiar({ fuente, estado: 'PENDIENTE', desde: Date.now(), item });
      let grupo;
      try {
        const r = await api[item.llamada](item.args);
        const conocido = r && (r.estado === 'OK' || r.estado === 'SIN_RESULTADOS' || (fuente === 'tjue' && ESTADOS_TJUE.includes(r.estado)));
        const estado = conocido ? r.estado : 'ERROR';
        grupo = { fuente, estado, respuesta: r, detalle: (r && r.detalle) || (estado === 'ERROR' ? M('plan.sin_respuesta') : undefined), item };
      } catch (err) {
        grupo = { fuente, estado: 'ERROR', detalle: err && err.message ? err.message : String(err), item };
      }
      if (numero === lanzamientos && turnos[fuente] === turno) alCambiar(grupo);
    };

    return {
      terminado: Promise.all(plan.map(lanzar)),
      reintentar(fuente) {
        const item = plan.find((x) => x.fuente === fuente && x.llamada);
        return item ? lanzar(item) : Promise.resolve();
      },
    };
  }

  const modulo = { FUENTES, TOPES, planBusqueda, ejecutarBusqueda };
  if (typeof module !== 'undefined' && module.exports) module.exports = modulo;
  else global.BUSQUEDA_UNICA = modulo;
})(globalThis);
