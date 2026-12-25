'use strict';
/**
 * Recorre todas las pantallas de la app con respuestas inventadas (nada real) y devuelve, pantalla a pantalla, lo que
 * se ve: textos y atributos. test/pantalla-texto.js lo compara con la captura en castellano (pantalla-es.txt.gz).
 */
process.env.TZ = 'Europe/Madrid';
const { cargarPantalla } = require('./dom-minimo.js');

/* ---------- Respuestas inventadas ---------- */

const M = (clave, datos) => ({ clave, ...(datos ? { datos } : {}) });
const proc = (fuente_clave, mas = {}) => ({
  fuente: `Fuente ${fuente_clave}`, fuente_clave, id: `ID-${fuente_clave}`, consultado: '2049-03-15',
  url: 'https://ejemplo.test/u', url_pdf: 'https://ejemplo.test/p', url_doue: 'https://ejemplo.test/d', eli: 'https://ejemplo.test/e', ...mas,
});
const base = (fuente_clave) => ({ fuente: `Fuente ${fuente_clave}`, fuente_clave, consultado: '2049-03-15', aviso: M(`aviso.${fuente_clave}`) });

const norma = (n) => ({ id: `BOE-A-2049-${n}`, titulo: `Ley inventada ${n}`, rango: 'Ley', numero_oficial: `${n}/2049`, fecha_publicacion: '01/02/2049', vigencia_agotada: n === 2, procedencia: proc('boe') });
const BUSCAR = { estado: 'OK', ...base('boe'), normas: [norma(1), norma(2)], hay_mas: true, siguiente_offset: 2 };
const FICHA = (mas = {}) => ({
  estado: 'OK', ficha: { id: 'BOE-A-2049-1', titulo: 'Ley inventada 1', rango: 'Ley', numero_oficial: '1/2049', departamento: 'Ministerio inventado', fecha_disposicion: 'd1', fecha_publicacion: 'd2', fecha_vigencia: 'd3', estado_consolidacion: 'Finalizado' },
  procedencia: proc('boe'), aviso: M('aviso.boe'),
  analisis: { referencias_posteriores: Array.from({ length: 60 }, (_, i) => ({ relacion: 'rel', norma: i ? '' : 'BOE-A-2049-9', detalle: 'det' })), referencias_anteriores: [{ relacion: 'r2', norma: 'BOE-A-2049-8', detalle: '' }], materias: ['m1', 'm2'], notas: ['nota'] },
  ...mas,
});
const INDICE = { estado: 'OK', bloques: [{ bloque: 'a1', titulo: 'Artículo 1' }, { bloque: 'a2', titulo: 'Artículo 2' }], truncado: true };
const ARTICULO = { estado: 'OK', titulo: 'Artículo 1', estado_base: 'NORMA_DEROGADA', coincidencia: 'aproximada', aun_no_vigente: true, version_desde: '01/01/2050', aviso_actualizacion: M('nucleo.boe.aun_no_vigente', { desde: 'x', hoy: 'y' }), norma: 'Ley inventada', texto: 'Texto inventado.', procedencia: proc('boe'), aviso: M('aviso.boe') };

const ESTADOS_CITA = ['OK', 'NORMA_VIGENTE', 'NORMA_DEROGADA', 'NORMA_ANULADA', 'VIGENCIA_AGOTADA', 'AUN_NO_VIGENTE', 'TEXTO_SIN_COMPROBAR',
  'ARTICULO_NO_ENCONTRADO', 'ARTICULO_SIN_CONTENIDO', 'APARTADO_A_REVISAR', 'NORMA_NO_VIGENTE', 'IDIOMA_NO_DISPONIBLE', 'SIN_TEXTO', 'NO_RESUELTA', 'AMBIGUA', 'ESTADO_INCIERTO', 'ERROR', 'OTRO_ESTADO'];
const cita = (estado, i) => ({
  cita: `art. ${i} inventado`, estado, fuente: 'Fuente x', fuente_clave: ['boe', 'bopv', 'ue'][i % 3], aviso: M('aviso.boe'), url: i % 2 ? 'https://ejemplo.test/u' : null,
  url_doue: i === 2 ? 'https://ejemplo.test/d' : null, eli: i === 3 ? 'https://ejemplo.test/e' : null,
  ...(i === 0 ? { norma: 'Ley inventada', norma_id: 'BOE-A-2049-1', articulo_titulo: 'Artículo 1', coincidencia: 'aproximada', version_desde: '01/01/2049', version_texto: 'v', fecha_derogacion: 'fd', fin_de_vigencia: 'fv', vigencia: 'vg', alternativas: [{ titulo: 'Otra', id: 'ID2', url: 'https://ejemplo.test/a' }] } : {}),
  ...(estado === 'OK' || estado === 'TEXTO_SIN_COMPROBAR' || estado.startsWith('NORMA_') || estado === 'VIGENCIA_AGOTADA' || estado === 'AUN_NO_VIGENTE' ? { texto: `Texto ${i}` } : {}),
});
const AVISOS = { boe: M('aviso.boe'), euskadi: M('aviso.bopv'), ue: M('aviso.ue'), tjue: M('aviso.tjue') };
const citaTJUE = (mas) => ({ cita: 'C-99/49', citado_texto: 'sentencia', estado: 'COINCIDE', rotulo: M('tjue.rotulo.COINCIDE'), detalle: M('tjue.cita.por_ecli'), fuente: 'CELLAR', alternativas: [], ...mas });
const TJUE_CITAS = [
  citaTJUE({ resolucion: { tipo_documento: 'Sentencia', asunto: 'C-99/49', tribunal: 'Tribunal de Justicia', fecha: '01/01/2049', ecli: 'ECLI:EU:C:2049:1', celex: '62049CJ0099', atribucion: 'atrib', url: 'https://ejemplo.test/u', url_curia: 'https://ejemplo.test/c' } }),
  citaTJUE({ estado: 'EXISTE', posible_expediente: M('tjue.posible_expediente', { referencia: 'C-1/49' }), resolucion: null, alternativas: [{ tipo_documento: '', celex: '62049CO0001', fecha: '02/02/2049', ecli: 'E', atribucion: 'a2' }] }),
  citaTJUE({ estado: 'NO_RESUELTA', resolucion: null }),
];
const ESCRITO = (mas = {}) => ({
  estado: 'OK', consultado: '2049-03-15', avisos: AVISOS, truncado: { mensaje: M('tope.mensaje', { detectadas: 9, maximo: 3, partes: 'x' }) }, nota: M('escrito.nota_no_resuelta'),
  nota_tjue: M('tjue.nota_citas'), informe_texto: 'INFORME',
  resumen: { citas: ESTADOS_CITA.length, correctas: 2, sin_comprobar: 1, con_problemas: 3, tjue: { citas: 3, no_coinciden: 1, texto: M('tjue.resumen', { citas: 3, coinciden: 1, existen: 1, no_coinciden: 1, ambiguas: 0, no_resueltas: 0, sin_consultar: 0, expedientes: '' }) } },
  citas: ESTADOS_CITA.map(cita), tjue: TJUE_CITAS,
  jurisprudencia: [
    { cita: 'STC 1/2049', estado: 'TC_CONSULTABLE', detalle: M('juris.TC_CONSULTABLE') },
    { cita: 'STS 99999/2001', estado: 'NO_VERIFICADA_CENDOJ', detalle: M('juris.NO_VERIFICADA_CENDOJ'), cendoj: { numero: '99999/2001', organo: 'TS' } },
    { cita: 'STS de tal', estado: 'NO_VERIFICADA_CENDOJ', detalle: M('juris.NO_VERIFICADA_CENDOJ'), cendoj: {} },
    { cita: 'STS 2/2001', estado: 'NO_VERIFICADA_CENDOJ', detalle: M('juris.NO_VERIFICADA_CENDOJ'), cendoj: { numero: '2/2001' } },
    { cita: 'STEDH inventada', estado: 'NO_VERIFICADA_HUDOC', detalle: M('juris.NO_VERIFICADA_HUDOC'), tedh: { demandas: ['1/49', '2/49'], ecli: 'ECLI:CE:ECHR:2049:0101JUD000000149' } },
  ],
  ...mas,
});
const ANOTACIONES = {
  'STS 99999/2001': { roj: 'STS 1/2001', ecli: 'ECLI:ES:TS:2001:1', anotado: '2049-03-15T10:00:00Z', fuente: 'cendoj' },
  'STEDH inventada': { roj: null, ecli: null, anotado: '2049-03-14T10:00:00Z', fuente: 'tedh' },
};

const sentencia = (n) => ({ id: `BOE-A-2049-T${n}`, titulo: `Sentencia inventada ${n}`, fecha_publicacion: '01/03/2049', url: 'https://ejemplo.test/u' });
const TC = (n, mas = {}) => ({ estado: 'OK', ...base('tc'), dias_revisados: 31, filtrado_local: true, encontradas: n + 1, sentencias: Array.from({ length: n }, (_, i) => sentencia(i)), ...mas });
const SENTENCIA = (mas = {}) => ({ estado: 'OK', ...base('tc'), sentencia: { id: 'BOE-A-2049-T1', titulo: '', organo: 'Pleno', rango: 'Sentencia', numero_oficial: '1/2049', fecha_disposicion: 'a', fecha_publicacion: 'b', materias: ['m1', 'm2'], url: 'https://ejemplo.test/u', url_pdf: null, referencias_a_normas_anteriores: [{ relacion: 'r', norma: 'n', detalle: 'd' }], texto: 'Texto TC.', ...mas } });

const bopvNorma = (n) => ({ id: `2049/1/${n}`, titulo: `Orden inventada ${n}`, rango: 'Orden', fecha_disposicion: 'fd', fecha_publicacion: 'fp', departamento: 'Dep', vigencia: 'Vigente', url: 'https://ejemplo.test/u', descargas: [{ formato: 'pdf', url: 'https://ejemplo.test/p' }] });
const BOPV = (mas = {}) => ({ estado: 'OK', ...base('bopv'), normas: Array.from({ length: 16 }, (_, i) => bopvNorma(i)), total_periodo: 99, total_paginas: 3, pagina: 2, filtrado_local: true, ...mas });
const BOPV_TEXTO = (mas = {}) => ({ estado: 'OK', ...base('bopv'), vigente: false, norma: { id: '2049/1/1', titulo: 'Orden inventada', vigencia: 'Derogada', descargas: [{ formato: 'pdf', url: 'u' }, { formato: 'epub', url: 'u' }], rango: 'Orden', fecha_disposicion: 'a', fecha_publicacion: 'b', organo: 'o', departamento: 'd', seccion: 's', ambito_territorial: 't', materias: ['x'], referencias_anteriores: [{ tipo: 'tipo', titulo: 't1' }], referencias_posteriores: [{ url: 'u2' }], texto: 'Texto BOPV.', url: 'https://ejemplo.test/u', ...mas } });

const acto = (n) => ({ denominacion: `EMPRESA INVENTADA ${n} SL`, tipo: n ? '' : 'Nombramientos', seccion_nombre: n === 1 ? 'Sección' : '', fecha_publicacion: '02/03/2049', numero_acto: n ? '' : '12', fecha_indicada: n ? '' : '01/03/2049', paginas: n ? '' : '1-2', texto: 'Acto inventado.', documento_id: 'BORME-A-2049-1', url: 'u', url_pdf: 'p', fecha_actualizacion: n ? '' : '03/03/2049' });
const anuncio = (n) => ({ id: `BORME-C-2049-${n}`, denominacion: `ANUNCIANTE INVENTADO ${n} SA`, apartado: n ? '' : 'Fusiones', fecha_publicacion: '02/03/2049', paginas: n ? '' : '3-4', url: 'u', url_pdf: 'p' });
const BORME = (mas = {}) => ({
  estado: 'OK', ...base('borme'), encontrados: { actos: 20, anuncios: 2 }, dias_con_borme: 20, dias_revisados: 31, actos: [0, 1, 2].map(acto), anuncios: [0, 1].map(anuncio),
  nota_indice: M('nucleo.borme.nota_indice'), dias_sin_indice: ['d1', 'd2'], truncado: true, provincia: { nombre: 'Álava', codigo: '01' }, denominacion: 'EMPRESA INVENTADA', ...mas,
});
const ANUNCIO = (mas = {}) => ({ estado: 'OK', ...base('borme'), anuncio: { id: 'BORME-C-2049-1', denominacion: 'ANUNCIANTE', url_pdf: 'p', url: 'u', apartado: 'ap', seccion_nombre: 'sec', fecha_publicacion: 'f', diario_numero: '7', pagina_inicial: 1, pagina_final: 2, fecha_actualizacion: 'fa', texto: 'Anuncio.', ...mas } });

const normaUE = (n, mas = {}) => ({ celex: `3204${n}R0001`, titulo: `Reglamento inventado ${n}`, tipo: 'Reglamento', fecha_documento: '01/01/2049', en_vigor: n === 1 ? true : n === 2 ? false : null, fin_de_vigencia: n === 2 ? '01/01/2050' : n === 1 ? '01/01/2060' : '', encontrada_por: ['castellano', 'inglés'], conocido_como: n === 1 ? ['APODO'] : null, aviso_idioma: n === 3 ? M('nucleo.ue.sin_titulo_idioma', { idioma: 'x' }) : null, procedencia: proc('ue'), ...mas });
const UE_BUSCAR = { estado: 'OK', ...base('ue'), idioma: 'es', hay_mas: true, normas: [1, 2, 3, 4].map((n) => normaUE(n)).concat(normaUE(5, { en_vigor: false, fin_de_vigencia: '', titulo: '' })) };
const UE_FICHA = (mas = {}) => ({ estado: 'OK', ...base('ue'), procedencia: proc('ue'), celex: '32049R0001', tipo: 'Reglamento', titulo: '', titulo_es: 'Título castellano', aviso_idioma: M('nucleo.ue.sin_titulo_idioma', { idioma: 'x' }), en_vigor: false, fecha_documento: 'f', fin_de_vigencia: 'fv', version_consolidada_vigente: { desde: 'd', url: 'u' }, url_doue: 'u', versiones_consolidadas: [{ desde: 'a' }, { desde: 'b', futura: true }], modificada_por: ['32049R0002'], ...mas });
const UE_INDICE = { estado: 'NORMA_NO_VIGENTE', ...base('ue'), procedencia: proc('ue'), celex: '32049R0001', tipo: 'Reglamento', titulo: '', en_vigor: false, version: M('nucleo.ue.version_consolidada'), version_desde: '01/01/2049', versiones_futuras: ['z'], aviso_version: M('nucleo.ue.aviso_version', { celex: 'c' }), aviso_idioma: M('nucleo.ue.sin_titulo_idioma', { idioma: 'x' }), articulos: [{ numero: '1', rotulo: 'Artículo 1', titulo: 'Objeto' }, { numero: '2', rotulo: 'Artículo 2' }] };
const UE_ARTICULO = { estado: 'NORMA_NO_VIGENTE', ...base('ue'), procedencia: proc('ue'), articulo: 'Artículo 1', articulo_titulo: 'Objeto', en_vigor: false, version: M('nucleo.ue.version_consolidada'), version_desde: '01/01/2049', aviso_version: M('nucleo.ue.aviso_version', { celex: 'c' }), texto: 'Texto UE.', nota_version: M('nucleo.ue.nota_consolidada'), url_doue: 'u', url_version: 'v' };

const res = (n, mas = {}) => ({ celex: `62049CJ000${n}`, asunto: `C-${n}/49`, titulo: n === 2 ? '' : `Resolución inventada ${n}`, tipo_documento: 'Sentencia', tribunal: 'Tribunal de Justicia', fecha: '01/01/2049', ecli: `ECLI:EU:C:2049:${n}`, encontrada_por: ['castellano', 'inglés'], atribucion: `atrib ${n}`, url: 'u', ...mas });
const TJUE_BUSCAR = { estado: 'OK', ...base('tjue'), idioma: 'es', resultados: 2, hay_mas: true, resoluciones: [res(1), res(2)], atribucion: 'atrib general' };
const TJUE_FICHA = (mas = {}) => ({ estado: 'OK', ...base('tjue'), ...res(1), idioma: 'es', detalle: M('tjue.cita.por_ecli'), formacion: 'f', procedimiento: 'p', pais_origen: 'po', lengua_procedimiento: 'l', materias: ['a', 'b'], resolucion_nacional: 'rn', texto_disponible: { es: true, en: true }, url_curia: 'c', documentos_del_asunto: [{ celex: '62049CJ0001', tipo_documento: 'Sentencia', fecha: 'f', ecli: 'e' }, { celex: '62049CC0001', tipo_documento: 'Conclusiones' }], ...mas });
const TJUE_INDICE = (mas = {}) => ({ estado: 'OK', ...base('tjue'), ...res(1), atribucion: 'atrib', url: 'u', url_curia: 'c', provisional: true, apartados_totales: 30, caracteres_totales: 12345, tiene_fallo: true, indice: [{ titulo: 'Antecedentes', nivel: 1, apartados: '1' }, { titulo: 'Fondo', nivel: 2, apartados: '2-9' }, { titulo: 'Título suelto', nivel: 1 }], ...mas });
const TJUE_TRAMO = (mas = {}) => ({ estado: 'OK', ...base('tjue'), provisional: true, apartados: [{ numero: 1, texto: 'uno', seccion: 'Antecedentes' }, { numero: 2, texto: 'dos', truncado: true }], apartados_no_encontrados: [9, 10], copia: 'copia', siguiente: { apartado_desde: 3, apartado_hasta: 9 }, nota: M('tjue.nota_texto'), atribucion: 'atrib', ...mas });

/* ---------- Recorrido ---------- */

function crearBoe(R) {
  const nombres = ['idiomaLeer', 'idiomaGuardar', 'abrirEnlace', 'atajos', 'comunidades', 'buscar', 'ficha', 'indice', 'articulo', 'copiar', 'verificarEscrito', 'verificarCitaSuelta',
    'hudocAbrirNavegador', 'cendojAnotaciones', 'cendojAnotar', 'cendojSolicitar', 'cendojResponder', 'cendojAbrirNavegador', 'cendojRegistroVer', 'cendojRegistroExportar', 'cendojRegistroBorrar',
    'tcBuscar', 'tcTexto', 'euskadiBuscar', 'euskadiTexto', 'euskadiBuscarMes', 'bormeProvincias', 'bormeBuscar', 'bormeTexto', 'ueBuscar', 'ueFicha', 'ueIndice', 'ueArticulo',
    'tjueBuscar', 'tjueFicha', 'tjueTexto', 'tjueGuardar'];
  const boe = {};
  for (const n of nombres) {
    boe[n] = async (arg) => {
      const v = typeof R[n] === 'function' ? await R[n](arg) : R[n];
      return v;
    };
  }
  boe.alEstadoCendoj = (fn) => { R.avisarCendoj = fn; };
  return boe;
}

function serializar(nodo, fuera, nivel) {
  const sangria = ' '.repeat(nivel);
  if (nodo.nodeType === 3) { fuera.push(`${sangria}"${nodo.data}"`); return; }
  const attrs = [...nodo.attrs].filter(([k]) => !k.startsWith('data-i18n')).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ` ${k}=${JSON.stringify(v)}`);
  if (nodo._value !== undefined) attrs.push(` .value=${JSON.stringify(nodo._value)}`);
  if (nodo._checked !== undefined) attrs.push(` .checked=${nodo._checked}`);
  fuera.push(`${sangria}<${nodo.tagName}${attrs.join('')}>`);
  // Textos seguidos, juntos: da igual en cuántos nodos vaya la misma frase.
  let texto = null;
  const soltar = () => { if (texto !== null && texto !== '') fuera.push(`${sangria} "${texto}"`); texto = null; };
  for (const c of nodo.childNodes) {
    if (c.nodeType === 3) texto = (texto || '') + c.data;
    else { soltar(); serializar(c, fuera, nivel + 1); }
  }
  soltar();
}

/**
 * Recorre la pantalla. `idioma` = el que responde el proceso principal.
 * Devuelve { capturas: [[nombre, texto]], pantalla } (pantalla: acceso al contexto, para otras pruebas).
 */
async function recorrer({ idioma = 'es', plataforma } = {}) {
  const R = {
    idiomaLeer: { estado: 'OK', idioma }, idiomaGuardar: { estado: 'OK' }, cendojAnotaciones: {}, copiar: true, cendojSolicitar: { estado: 'ESPERA', detalle: M('cendoj.espera', { segundos: 9 }) },
    comunidades: [{ slug: 'galicia', nombre: M('ccaa.galicia') }, { slug: 'madrid', nombre: M('ccaa.madrid') }, { slug: 'baleares', nombre: M('ccaa.baleares') }, { slug: 'pais_vasco', nombre: M('ccaa.pais_vasco') }],
    bormeProvincias: [{ codigo: '01', nombre: 'Álava' }, { codigo: '15', nombre: 'A Coruña' }],
    atajos: { sugerencias: [{ id: 'BOE-A-2049-1', nombre: 'Ley inventada', siglas: ['LI', 'LINV'] }, { id: 'BOE-A-2049-2', nombre: 'Otra', siglas: [] }] },
  };
  const pantalla = cargarPantalla({ boe: crearBoe(R), plataforma });
  const { documento, ejecutar } = pantalla;
  const $ = (id) => documento.getElementById(id);
  const $main = () => $('principal');
  const reposo = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
  const capturas = [];
  let cabecera = '';
  const captura = async (nombre) => {
    await reposo();
    const cab = [`title=${documento.title}`, `lang=${documento.documentElement.lang}`];
    serializar(documento.querySelector('header'), cab, 0);
    serializar(documento.querySelector('footer'), cab, 0);
    const salida = cab.join('\n') === cabecera ? [] : cab.slice();
    cabecera = cab.join('\n');
    for (const e of documento.body.childNodes.filter((c) => c.nodeType === 1 && ['a', 'main', 'dialog'].includes(c.tagName))) serializar(e, salida, 0);
    capturas.push([nombre, salida.join('\n')]);
  };
  const botones = (dentro = documento.body) => dentro.descendientes().filter((e) => e.tagName === 'button');
  const pulsar = async (texto, { n = 0, dentro } = {}) => {
    // En la prueba del cambio de idioma (pantalla-idioma.js), lo traducido va entre ⟦ ⟧.
    const b = botones(dentro).filter((e) => e.textContent.replace(/[⟦⟧]/g, '') === texto)[n];
    if (!b) throw new Error(`No hay botón «${texto}»`);
    const r = b.disparar('click');
    await reposo();
    return r;
  };
  // Pulsa por posición (para textos que cambian con el idioma): el n-ésimo botón que cumpla el selector.
  const pulsarSel = async (selector, n = 0, dentro = documento.body) => {
    const b = dentro.querySelectorAll(selector)[n];
    if (!b) throw new Error(`No hay ${selector} [${n}]`);
    b.disparar('click');
    await reposo();
    return b;
  };
  const escribir = async (id, valor, evento = 'input') => { const c = $(id); c.value = valor; await c.disparar(evento); await reposo(); };
  const enviar = async (idDentro) => {
    let f = $(idDentro);
    while (f && f.tagName !== 'form') f = f.parentNode;
    f.disparar('submit');
    await reposo();
  };
  const ir = async (tipo) => { ejecutar(`irSeccion(${JSON.stringify(tipo)})`); await reposo(); };
  const abrir = async (vista, apilar) => { ejecutar(`ir(${JSON.stringify(vista)}, ${JSON.stringify({ apilar: !!apilar })})`); await reposo(); };
  const enMain = (selector) => $main().querySelectorAll(selector);

  await reposo();
  await captura('arranque: buscar en todas');

  /* Buscar en todas: todas las casillas, sin datos y con datos */
  const FUENTES = ['boe_estatal', 'boe_autonomico', 'ue', 'tc', 'tjue', 'bopv', 'borme', 'cendoj', 'tedh'];
  const marcar = async (lista) => {
    for (const f of FUENTES) { const c = $('todas-f-' + f); c.checked = lista.includes(f); await c.disparar('change'); }
  };
  await marcar([]);
  await enviar('todas-q');
  await captura('todas: sin fuentes');
  await marcar(FUENTES);
  await escribir('todas-bopv-mes', '', 'change');
  await escribir('todas-tc-desde', '');
  await enviar('todas-q');
  await captura('todas: faltan datos');
  for (const [id, v] of [['todas-q', 'xx'], ['todas-ue-desde', '1900'], ['todas-tc-desde', '2049-03-01'], ['todas-tc-hasta', '2049-02-01'], ['todas-borme-den', 'Emp'], ['todas-borme-desde', '2001-01-01'],
    ['todas-borme-hasta', '2001-01-02'], ['todas-bopv-anio', '1900'], ['todas-cendoj-numero', 'abc'], ['todas-tedh-valor', 'nombre'], ['todas-tjue-valor', 'C-29']]) await escribir(id, v);
  await enviar('todas-q');
  await captura('todas: datos malos');
  for (const [id, v] of [['todas-ue-desde', '2049'], ['todas-ue-hasta', 'x'], ['todas-tc-hasta', '2049-04-30'], ['todas-borme-desde', '2049-03-01'], ['todas-borme-hasta', ''], ['todas-bopv-anio', '2049'],
    ['todas-cendoj-numero', '123/2020'], ['todas-tjue-valor', 'ab'], ['todas-tedh-valor', '']]) await escribir(id, v);
  await enviar('todas-q');
  await captura('todas: datos malos 2');
  for (const [id, v] of [['todas-ue-hasta', '2001'], ['todas-tc-hasta', '2049-03-02'], ['todas-borme-hasta', '2049-02-01'], ['todas-tjue-valor', ''], ['todas-cendoj-numero', ''], ['todas-q', 'a']]) await escribir(id, v);
  await enviar('todas-q');
  await captura('todas: datos malos 3');
  await escribir('todas-q', '32049R0001');
  await escribir('todas-ue-desde', '');
  await escribir('todas-ue-hasta', '2001');
  await enviar('todas-q');
  await captura('todas: ue celex y año final sin inicial');
  await escribir('todas-q', '3/2018');
  await enviar('todas-q');
  await captura('todas: ue número');
  const radios = enMain('input').filter((e) => e.getAttribute('name') === 'todas-ue-idioma');
  await radios[1].disparar('change');
  await escribir('todas-q', 'datos');
  await escribir('todas-ue-en', '');
  await enviar('todas-q');
  await captura('todas: ue sin inglés');
  await radios[0].disparar('change');
  await escribir('todas-ue-hasta', '');

  const resultados = () => Object.assign(R, {
    buscar: BUSCAR, ueBuscar: UE_BUSCAR, tcBuscar: TC(16), tjueFicha: TJUE_FICHA(), tjueBuscar: TJUE_BUSCAR, euskadiBuscarMes: BOPV({ periodo: { mes_anio: [2049, 3] }, revisadas: 50, completo: false, mes_completo: true }), bormeBuscar: BORME({ actos: Array.from({ length: 10 }, (_, i) => acto(i)), anuncios: Array.from({ length: 8 }, (_, i) => anuncio(i)) }),
  });
  resultados();
  for (const [id, v] of [['todas-q', 'datos'], ['todas-tc-desde', '2049-03-01'], ['todas-tc-hasta', '2049-03-02'], ['todas-borme-hasta', '2049-03-02'], ['todas-cendoj-numero', '123/2020'],
    ['todas-tjue-valor', 'C-29/25'], ['todas-tedh-valor', '12345/20']]) await escribir(id, v);
  await escribir('todas-bopv-mes', '3', 'change');
  await escribir('todas-cendoj-organo', 'TS', 'change');
  await enviar('todas-q');
  await captura('todas: resultados');
  await pulsar('Copiar n.º de demanda');
  await captura('todas: demanda copiada');
  R.copiar = false;
  await pulsar('Copiar n.º de demanda');
  await captura('todas: demanda no copiada');
  R.copiar = true;
  await escribir('todas-tedh-valor', 'ECLI:CE:ECHR:2049:0101JUD000000149');
  await escribir('todas-tjue-valor', 'cláusulas abusivas');
  await enviar('todas-q');
  await captura('todas: resultados con ECLI y palabras');
  await pulsar('Copiar ECLI');
  await captura('todas: ECLI copiado');
  R.buscar = { estado: 'ERROR', detalle: M('boe.dos_caracteres'), ...base('boe') };
  R.ueBuscar = async () => undefined;
  R.tcBuscar = async () => { throw new Error('red cortada'); };
  R.tjueBuscar = { estado: 'AMBIGUA', ...base('tjue'), idioma: 'es', detalle: M('tjue.estado.AMBIGUA'), alternativas: [{ tipo_documento: '', celex: '62049CJ0001', fecha: 'f', ecli: 'e' }], atribucion: 'x' };
  R.euskadiBuscarMes = BOPV({ periodo: { mes_anio: [2049, 3] }, revisadas: 99, completo: true, mes_completo: true, filtrado_local: false, normas: [bopvNorma(1)] });
  R.bormeBuscar = { estado: 'SIN_RESULTADOS', detalle: M('borme.sin_resultados', { desde: 'a', hasta: 'b', denominacion: 'c' }), ...base('borme') };
  await escribir('todas-q', '');
  await escribir('todas-q', 'datos');
  await enviar('todas-q');
  await captura('todas: errores y ambigua');
  for (const estado of ['NO_RESUELTA', 'IDIOMA_NO_DISPONIBLE', 'SIN_TEXTO', 'SIN_ESTRUCTURA', 'APARTADO_NO_ENCONTRADO', 'DATOS_NO_VALIDOS', 'SIN_RESULTADOS']) {
    R.tjueBuscar = { ...R.tjueBuscar, estado, alternativas: [] };
    await marcar(['tjue']);
    await enviar('todas-q');
    await captura(`todas: tjue ${estado}`);
  }
  resultados();
  R.tcBuscar = TC(2, { encontradas: 2 });
  R.buscar = { ...BUSCAR, hay_mas: false };
  await marcar(['boe_autonomico', 'tc', 'cendoj']);
  const com = enMain('input').filter((e) => e.getAttribute('type') === 'checkbox' && e.getAttribute('value') === 'galicia')[0];
  com.checked = true;
  await com.disparar('change');
  await enviar('todas-q');
  await captura('todas: autonómica y tc');
  await pulsar('Buscar en el CENDOJ…', { dentro: $('grupo-cendoj') });
  await captura('todas: cendoj sin respuesta');
  await marcar(['boe_estatal', 'ue', 'bopv', 'borme', 'tjue']);
  resultados();
  R.buscar = BUSCAR;
  await enviar('todas-q');

  /* Buscar norma */
  await pulsar('Ver más en «Buscar norma»');
  await captura('buscar: con resultado y miga de vuelta');
  await escribir('q', 'a');
  await enviar('q');
  await captura('buscar: corto y sugerencias');
  R.buscar = { ...BUSCAR, hay_mas: false };
  await escribir('q', 'datos');
  await enviar('q');
  await captura('buscar: resultado');
  R.buscar = { estado: 'SIN_RESULTADOS', detalle: M('boe.sin_resultados'), aviso: M('aviso.boe') };
  await enviar('q');
  await captura('buscar: sin resultados');
  for (const [estado, extra] of [['ANULADA', { estado_base: 'NORMA_ANULADA' }], ['DEROGADA', { estado_base: 'NORMA_DEROGADA', ficha: { ...FICHA().ficha, fecha_derogacion: '01/01/2049' } }], ['AGOTADA', { estado_base: 'VIGENCIA_AGOTADA' }], ['bien', {}], ['sin análisis', { analisis: null, analisis_error: M('boe.no_existe') }], ['sin análisis ni detalle', { analisis: null }], ['análisis vacío', { analisis: {} }]]) {
    R.ficha = FICHA(extra);
    await abrir({ tipo: 'ficha', id: 'BOE-A-2049-1', etiqueta: 'LI' });
    await captura(`ficha: ${estado}`);
  }
  R.ficha = { estado: 'ERROR', detalle: M('boe.no_existe') };
  await abrir({ tipo: 'ficha', id: 'BOE-A-2049-1', etiqueta: 'LI' });
  await captura('ficha: error');
  R.ficha = FICHA();
  await abrir({ tipo: 'ficha', id: 'BOE-A-2049-1', etiqueta: 'LI' });
  R.indice = (a) => (a.filtro ? { estado: 'SIN_RESULTADOS', bloques: [] } : INDICE);
  await pulsar('Ver índice y texto de artículos');
  await captura('artículo: índice');
  R.articulo = ARTICULO;
  await escribir('art', '1');
  await enviar('art');
  await captura('artículo: texto con avisos');
  await escribir('filtro', 'zzz');
  await captura('artículo: filtro sin resultados');
  R.articulo = { estado: 'ARTICULO_NO_ENCONTRADO', detalle: M('boe.indica_articulo') };
  await enviar('art');
  await captura('artículo: no encontrado');
  R.articulo = { ...ARTICULO, estado_base: null, coincidencia: null, aun_no_vigente: false, aviso_actualizacion: null, version_desde: null };
  await enviar('art');
  await captura('artículo: sin versión');

  /* Verificar escrito */
  await ir('escrito');
  await captura('escrito: vacío');
  await enviar('escrito');
  await captura('escrito: sin texto');
  R.verificarCitaSuelta = { estado: 'OK', consultado: '2049-03-15', avisos: AVISOS, citas: ESTADOS_CITA.map(cita).concat(ESTADOS_CITA.slice(2, 7).map((e, i) => ({ ...cita(e, i), fuente_clave: 'boe', texto: 't' })), { ...cita('OK', 1), fuente_clave: 'bopv', texto: 't' }), truncado: { mensaje: M('tope.mensaje', { detectadas: 9, maximo: 3, partes: 'x' }) }, nota: M('cita.nota_no_resuelta'), nota_jurisprudencia: M('cita.nota_jurisprudencia'), tjue: TJUE_CITAS, nota_tjue: M('tjue.nota_citas') };
  await escribir('cita-suelta', 'art. 1 ET');
  await enviar('cita-suelta');
  await captura('escrito: cita suelta');
  R.verificarCitaSuelta = { estado: 'NO_RESUELTA', detalle: M('cita.falta_norma') };
  await enviar('cita-suelta');
  await captura('escrito: cita suelta no resuelta');
  R.cendojAnotaciones = ANOTACIONES;
  ejecutar(`Object.assign(cendoj.anotaciones, ${JSON.stringify(ANOTACIONES)})`);
  R.verificarEscrito = ESCRITO();
  await escribir('escrito', 'x'.repeat(12345));
  await enviar('escrito');
  await captura('escrito: informe completo');
  await pulsar('Copiar informe como texto');
  await captura('escrito: informe copiado');
  let copiado = '';
  R.copiar = (t) => { copiado = t; return false; };
  await pulsar('Copiar informe como texto');
  await captura('escrito: informe no copiado');
  capturas.push(['escrito: texto copiado', copiado]);
  R.copiar = true;
  await pulsar('Copiar n.º de demanda 1/49');
  await captura('escrito: hudoc copiado');
  await pulsar('Copiar ECLI');
  R.copiar = false;
  await pulsar('Copiar n.º de demanda 2/49');
  await captura('escrito: hudoc no copiado');
  R.copiar = true;
  R.cendojAnotar = { estado: 'ERROR', detalle: M('cendoj.roj_no_valido') };
  await pulsar('Guardar anotación');
  await captura('escrito: anotación mala');

  /* CENDOJ: estados del panel */
  const avisar = async (e) => { R.avisarCendoj(e); await reposo(); };
  const valores = { numero: '1/2001', organo_texto: 'Tribunal Supremo' };
  for (const estado of ['PANEL_ABIERTO', 'FORMULARIO_RELLENO', 'CAPTCHA', 'SELECTORES_NO_ENCONTRADOS', 'RELLENO_NO_CONFIRMADO', 'ERROR_CARGA', 'PANEL_CERRADO', 'ESPERA', 'OTRO']) {
    await avisar({ estado, valores, detalle: estado === 'ESPERA' ? M('cendoj.espera', { segundos: 9 }) : undefined });
    await captura(`cendoj: ${estado}`);
  }
  await avisar({ estado: 'CAPTCHA' });
  await captura('cendoj: captcha sin valores');
  R.copiar = true;
  const fichaM = () => $main().querySelectorAll('.ficha-manual')[0];
  await avisar({ estado: 'CAPTCHA', valores });
  await pulsar('Copiar', { dentro: fichaM() });
  await captura('cendoj: campo copiado');
  R.copiar = false;
  await pulsar('Copiar', { dentro: fichaM() });
  await captura('cendoj: campo no copiado');
  R.copiar = true;
  await pulsar('Buscar en el CENDOJ…', { n: 1 });
  await captura('cendoj: cita sin número');
  for (const v of ['STS 123/2020', '123/2020 de la SAP', 'STS', 'STS 1/2001 y 2/2002']) {
    await escribir('cendoj-numero', v, 'change');
    await captura(`cendoj: campo «${v}»`);
  }
  const solicitud = { estado: 'PENDIENTE_AUTORIZACION', token: 't', url: 'https://ejemplo.test/cendoj', campos: [{ campo: 'Nº Resolución', valor: '1/2001' }], no_se_envia: M('cendoj.no_se_envia'), recordatorio: M('cendoj.recordatorio') };
  R.cendojSolicitar = solicitud;
  R.cendojResponder = () => ({ estado: 'NO_AUTORIZADA', detalle: M('cendoj.no_autorizada'), ficha: { campos: [{ campo: 'Nº Resolución', valor: '1/2001' }], avisos: [M('cendoj.aviso.fecha')] } });
  await escribir('cendoj-numero', '1/2001');
  await enviar('cendoj-numero');
  await captura('cendoj: diálogo');
  await pulsar('No autorizar');
  await captura('cendoj: no autorizada');
  await enviar('cendoj-numero');
  await pulsar('Prefiero hacerla yo a mano');
  await captura('cendoj: a mano');
  R.cendojResponder = { estado: 'PANEL_ABIERTO' };
  await enviar('cendoj-numero');
  await pulsar('Autorizar esta búsqueda');
  await captura('cendoj: autorizada');

  /* Registro de autorizaciones */
  const entradas = [{ fecha_hora: '2049-03-15T10:30:05Z', numero_resolucion: '1/2001', tipo_organo: 'TS', origen: 'escrito' }, { fecha_hora: '2049-03-01T08:05:00Z', numero_resolucion: '2/2001', tipo_organo: 'AN', origen: 'manual' }];
  for (const [nombre, v] of [['vacío', { total: 0 }], ['dos', { total: 2, ilegibles: 2, entradas }], ['una', { total: 1, ilegibles: 1, entradas: entradas.slice(1) }]]) {
    R.cendojRegistroVer = v;
    await pulsar('Ver el registro');
    await captura(`registro: ${nombre}`);
  }
  for (const v of [{ estado: 'EXPORTADO', archivo: 'r.jsonl' }, { estado: 'VACIO' }, { estado: 'CANCELADO' }, { estado: 'ERROR' }, { estado: 'RARO' }]) {
    R.cendojRegistroExportar = v;
    await pulsar('Exportar…');
    await captura(`registro: exportar ${v.estado}`);
  }
  R.cendojRegistroBorrar = { estado: 'BORRADO' };
  await pulsar('Borrar el registro…');
  await captura('registro: borrado');

  R.verificarEscrito = ESCRITO({ truncado: null, nota: null, citas: [], tjue: [], jurisprudencia: [], resumen: { citas: 0, correctas: 0, sin_comprobar: 0, con_problemas: 0, tjue: { citas: 0 } } });
  await enviar('escrito');
  await captura('escrito: sin citas de normas');
  R.verificarEscrito = { estado: 'SIN_RESULTADOS', detalle: M('escrito.sin_citas') };
  await enviar('escrito');
  await captura('escrito: sin resultados');
  R.verificarEscrito = ESCRITO({ resumen: { citas: 2, correctas: 0, sin_comprobar: 1, con_problemas: 0, tjue: { citas: 0 } } });
  await enviar('escrito');
  await captura('escrito: sin comprobar');
  // Ficha abierta desde una cita del TJUE: las migas vuelven al escrito.
  R.tjueFicha = TJUE_FICHA();
  await pulsar('Ver la ficha');
  await captura('tjue: ficha desde escrito');

  /* Tribunal Constitucional */
  await ir('tc');
  await captura('tc: vacío');
  R.tcBuscar = TC(3);
  await enviar('tc-desde');
  await captura('tc: resultados recortados');
  R.tcBuscar = TC(1, { encontradas: 1, filtrado_local: false });
  await enviar('tc-desde');
  await captura('tc: un resultado');
  R.tcBuscar = { estado: 'SIN_RESULTADOS', detalle: M('tc.sin_resultados', { desde: 'a', hasta: 'b' }), aviso: M('aviso.tc') };
  await enviar('tc-desde');
  await captura('tc: nada');
  for (const [n, v] of [['completa', SENTENCIA()], ['con pdf', SENTENCIA({ url_pdf: 'p', titulo: 'T', materias: [], referencias_a_normas_anteriores: [] })], ['error', { estado: 'ERROR', detalle: M('tc.no_existe', { id: 'x' }), url_pdf: 'p' }]]) {
    R.tcTexto = v;
    await abrir({ tipo: 'tcSentencia', id: 'BOE-A-2049-T1', etiqueta: 'T1' });
    await captura(`tc: sentencia ${n}`);
  }

  /* BOPV */
  await ir('bopv');
  await captura('bopv: vacío');
  R.euskadiBuscar = BOPV();
  await enviar('bopv-anio');
  await captura('bopv: página');
  R.euskadiBuscar = BOPV({ filtrado_local: false, pagina: 1, total_paginas: 1 });
  await enviar('bopv-anio');
  await captura('bopv: sin filtro');
  ejecutar(`bopvEstado.resultado = ${JSON.stringify(BOPV({ periodo: { mes_anio: [2049, 9] }, revisadas: 3, completo: false, mes_completo: true }))}; pintar()`);
  await captura('bopv: mes entero');
  R.euskadiBuscar = { estado: 'SIN_RESULTADOS', detalle: M('bopv.pagina_vacia'), aviso: M('aviso.bopv'), total_paginas: 3, pagina: 1 };
  await enviar('bopv-anio');
  await captura('bopv: nada');
  for (const [n, v] of [['derogada', BOPV_TEXTO()], ['vigente sin descargas ni texto', { ...BOPV_TEXTO({ descargas: [], texto: '', vigencia: 'Vigente', materias: [], referencias_anteriores: [], referencias_posteriores: [] }), vigente: true }], ['sin vigencia', BOPV_TEXTO({ vigencia: '' })], ['error', { estado: 'ERROR', detalle: M('bopv.no_existe', { id: 'x' }) }]]) {
    R.euskadiTexto = v;
    await abrir({ tipo: 'bopvNorma', id: '2049/1/1', etiqueta: 'BOPV 2049/1/1' });
    await captura(`bopv: norma ${n}`);
  }

  /* BORME */
  await ir('borme');
  await captura('borme: vacío');
  R.bormeBuscar = BORME();
  await escribir('borme-den', 'Emp');
  await enviar('borme-den');
  await captura('borme: resultados');
  R.bormeBuscar = BORME({ provincia: null, nota_indice: null, truncado: false, actos: [], anuncios: [anuncio(1)] });
  await enviar('borme-den');
  await captura('borme: solo anuncios');
  R.bormeBuscar = BORME({ provincia: null, actos: [acto(1), acto(2)], anuncios: [] });
  await enviar('borme-den');
  await captura('borme: solo actos, toda España');
  R.bormeBuscar = { estado: 'ERROR', detalle: M('borme.desde_2009'), aviso: M('aviso.borme') };
  await enviar('borme-den');
  await captura('borme: error');
  for (const [n, v] of [['completo', ANUNCIO()], ['mínimo', ANUNCIO({ url_pdf: null, url: null, pagina_inicial: null, denominacion: '' })], ['error', { estado: 'ERROR', detalle: M('borme.no_existe', { id: 'x' }), url_pdf: 'p' }]]) {
    R.bormeTexto = v;
    await abrir({ tipo: 'bormeAnuncio', id: 'BORME-C-2049-1', etiqueta: 'B1' });
    await captura(`borme: anuncio ${n}`);
  }

  /* Unión Europea */
  await ir('ue');
  await captura('ue: vacío');
  R.ueBuscar = UE_BUSCAR;
  await enviar('ue-es');
  await captura('ue: resultados');
  R.ueBuscar = { ...UE_BUSCAR, hay_mas: false, idioma: 'en', normas: [] };
  await enviar('ue-es');
  await captura('ue: resultados en inglés');
  R.ueBuscar = { estado: 'SIN_RESULTADOS', detalle: M('ue.sin_resultados'), aviso: M('aviso.ue') };
  await enviar('ue-es');
  await captura('ue: nada');
  for (const [n, v] of [['derogado', UE_FICHA()], ['vigente', UE_FICHA({ titulo: 'T', en_vigor: true, fin_de_vigencia: '', aviso_idioma: null, version_consolidada_vigente: null, versiones_consolidadas: [], modificada_por: [] })], ['sin dato', UE_FICHA({ en_vigor: null, fin_de_vigencia: '' })],
    ['otro idioma', { estado: 'IDIOMA_NO_DISPONIBLE', detalle: M('nucleo.ue.idioma_no_disponible', { celex: 'c', idioma: 'i', otro: 'o' }), url_doue: 'u', procedencia: proc('ue'), aviso: M('aviso.ue') }], ['error', { estado: 'ERROR', detalle: M('ue.no_devuelve') }]]) {
    R.ueFicha = v;
    await abrir({ tipo: 'ueFicha', norma: '32049R0001', idioma: 'es', etiqueta: 'R1' });
    await captura(`ue: ficha ${n}`);
  }
  R.ueIndice = UE_INDICE;
  R.ueArticulo = UE_ARTICULO;
  R.ueFicha = UE_FICHA();
  await abrir({ tipo: 'ueFicha', norma: '32049R0001', idioma: 'es', etiqueta: 'R1' });
  await pulsar('Ver índice y texto de artículos');
  await captura('ue: índice');
  await escribir('ue-art', '1');
  await enviar('ue-art');
  await captura('ue: artículo');
  await escribir('ue-filtro', 'zzz');
  await captura('ue: filtro vacío');
  R.ueArticulo = { ...UE_ARTICULO, estado: 'OK', version_desde: '', aviso_version: null };
  await enviar('ue-art');
  await captura('ue: artículo vigente');
  R.ueArticulo = { estado: 'IDIOMA_NO_DISPONIBLE', detalle: M('nucleo.ue.sin_texto', { celex: 'c', idioma: 'i' }) };
  await enviar('ue-art');
  await captura('ue: artículo sin idioma');
  R.ueIndice = { ...UE_INDICE, estado: 'OK', versiones_futuras: null, version_desde: '', titulo: 'T', aviso_version: null, aviso_idioma: null };
  ejecutar('pintar()');
  await captura('ue: índice sin futuras');

  /* TJUE */
  await ir('ue');
  await ir('tjue');
  ejecutar("pilas.tjue.length = 1; tjueEstado.resultado = null; delete pilas.tjue[0].desdeEscrito; pintar()");
  await captura('tjue: vacío');
  R.tjueBuscar = TJUE_BUSCAR;
  await enviar('tjue-es');
  await captura('tjue: resultados');
  R.tjueBuscar = { ...TJUE_BUSCAR, hay_mas: false, idioma: 'en' };
  await enviar('tjue-es');
  await captura('tjue: resultados en inglés');
  R.tjueBuscar = { estado: 'SIN_RESULTADOS', detalle: M('tjue.sin_resultados'), aviso: M('aviso.tjue') };
  await enviar('tjue-es');
  await captura('tjue: nada');
  for (const estado of ['NO_RESUELTA', 'AMBIGUA', 'APARTADO_NO_ENCONTRADO', 'IDIOMA_NO_DISPONIBLE', 'SIN_TEXTO', 'SIN_ESTRUCTURA', 'DATOS_NO_VALIDOS', 'ERROR', 'RARO']) {
    R.tjueFicha = { estado, detalle: M('tjue.estado.AMBIGUA'), atribucion: 'a', aviso: M('aviso.tjue'), alternativas: estado === 'AMBIGUA' ? [{ tipo_documento: '', celex: '62049CJ0001' }] : null };
    await abrir({ tipo: 'tjueFicha', referencia: 'C-1/49', idioma: 'es', tipoDoc: '', etiqueta: 'C-1/49' });
    await captura(`tjue: ficha ${estado}`);
  }
  for (const [n, v] of [['completa', TJUE_FICHA()], ['mínima', TJUE_FICHA({ titulo: '', detalle: null, texto_disponible: { es: false, en: false }, url_curia: null, url: null, documentos_del_asunto: [], materias: [] })]]) {
    R.tjueFicha = v;
    await abrir({ tipo: 'tjueFicha', referencia: 'C-1/49', idioma: 'es', tipoDoc: '', etiqueta: 'C-1/49' });
    await captura(`tjue: ficha ${n}`);
  }
  R.tjueFicha = TJUE_FICHA();
  await abrir({ tipo: 'tjueFicha', referencia: 'C-1/49', idioma: 'es', tipoDoc: '', etiqueta: 'C-1/49' });
  R.tjueTexto = (a) => (a.apartados || a.apartado_desde || a.fallo ? TJUE_TRAMO() : TJUE_INDICE());
  await pulsar('Leer la resolución');
  await captura('tjue: texto, índice');
  await pulsarSel('.sangria-2', 0);
  await captura('tjue: tramo');
  await pulsar('Copiar con atribución');
  await captura('tjue: tramo copiado');
  R.copiar = false;
  await pulsar('Copiar con atribución');
  await captura('tjue: tramo no copiado');
  R.copiar = true;
  R.tjueTexto = TJUE_TRAMO({ apartados: [{ numero: 5, texto: 'cinco' }], apartados_no_encontrados: [], provisional: false, siguiente: { apartados: [6] } });
  await pulsarSel('.sangria-1', 0);
  await captura('tjue: un apartado');
  R.tjueTexto = { estado: 'OK', provisional: false, fallo: { introduccion: 'En virtud…', puntos: ['1) punto'] }, copia_fallo: 'c', nota: M('tjue.nota_texto'), atribucion: 'a' };
  await pulsar('Ver el fallo');
  await captura('tjue: fallo');
  await pulsar('Copiar con atribución');
  await captura('tjue: fallo copiado');
  R.copiar = false;
  await pulsar('Copiar con atribución');
  await captura('tjue: fallo no copiado');
  R.copiar = true;
  R.tjueTexto = { estado: 'OK', fallo: null, detalle_fallo: M('tjue.sin_fallo'), nota: M('tjue.nota_texto') };
  await pulsar('Ver el fallo');
  await captura('tjue: sin fallo');
  R.tjueTexto = { estado: 'OK', fallo: null, nota: M('tjue.nota_texto') };
  await pulsar('Ver el fallo');
  await captura('tjue: sin fallo ni detalle');
  R.tjueTexto = { estado: 'ERROR', detalle: M('tjue.no_consultado', { codigo: '' }), atribucion: 'a' };
  await pulsar('Ver el fallo');
  await captura('tjue: tramo con error');
  for (const [n, v] of [['guardado', { estado: 'GUARDADO', archivo: 'x.txt' }], ['cancelado', { estado: 'CANCELADO' }], ['fallo', { estado: 'ERROR', detalle: M('dialogo.tjue.no_guardado') }]]) {
    R.tjueGuardar = v;
    await pulsar('Guardar en mi ordenador…');
    await captura(`tjue: ${n}`);
  }
  for (const [n, v] of [['otro idioma', { estado: 'IDIOMA_NO_DISPONIBLE', otra_lengua_disponible: 'en', detalle: M('tjue.idioma_otra', { idioma: 'a', otra: 'b' }), url: 'u', url_curia: 'c', atribucion: 'a', aviso: M('aviso.tjue') }], ['sin secciones', TJUE_INDICE({ indice: [], provisional: false, tiene_fallo: false, url_curia: null, asunto: '' })]]) {
    R.tjueTexto = v;
    ejecutar('pintar()');
    await captura(`tjue: texto ${n}`);
  }

  /* Ramas sueltas: estados de la banda y «lo mirado» de Buscar en todas */
  await ir('escrito');
  for (const estado of ['SIN_CITA', 'NO_VERIFICADA_CENDOJ', 'SIN_TEXTO', 'SIN_RESULTADOS', 'ERROR']) {
    R.verificarCitaSuelta = { estado, detalle: M('cita.falta_norma') };
    await enviar('cita-suelta');
    await captura(`escrito: cita suelta ${estado}`);
  }
  await ir('todas');
  R.buscar = BUSCAR;
  R.ueBuscar = UE_BUSCAR;
  R.tcBuscar = TC(1, { encontradas: 1 });
  R.euskadiBuscarMes = BOPV({ periodo: { mes_anio: [2049, 3] }, revisadas: 9, completo: true, mes_completo: true, normas: [bopvNorma(1)] });
  await captura('todas: al volver');
  await marcar(['boe_estatal', 'boe_autonomico', 'ue', 'tc', 'bopv']);
  const pv = enMain('input').filter((e) => e.getAttribute('type') === 'checkbox' && e.getAttribute('value') === 'pais_vasco')[0];
  pv.checked = true;
  await pv.disparar('change');
  const idiomas = enMain('input').filter((e) => e.getAttribute('name') === 'todas-ue-idioma');
  await idiomas[2].disparar('change');
  await escribir('todas-q', 'datos');
  await escribir('todas-ue-en', 'data');
  await escribir('todas-ue-desde', '2040');
  await escribir('todas-ue-hasta', '2045');
  await escribir('todas-tc-desde', '2049-03-01');
  await escribir('todas-tc-hasta', '2049-03-02');
  await enviar('todas-q');
  await captura('todas: país vasco, los dos idiomas y años');
  await marcar(['boe_autonomico']);
  await enviar('todas-q');
  await captura('todas: país vasco sin BOPV');
  await marcar(['boe_estatal', 'bopv']);
  await escribir('todas-q', '3/2018');
  await enviar('todas-q');
  await captura('todas: número oficial');
  await marcar(['tc', 'bopv']);
  await escribir('todas-q', '');
  R.tcBuscar = TC(1, { encontradas: 1, filtrado_local: false });
  R.euskadiBuscarMes = BOPV({ periodo: { mes_anio: [2049, 3] }, revisadas: 9, completo: true, mes_completo: true, filtrado_local: false, normas: [bopvNorma(1)] });
  await enviar('todas-q');
  await captura('todas: sin filtro de palabras');

  /* Ayuda */
  await ir('ayuda');
  await captura('ayuda');

  return { capturas, pantalla, R, captura, ir, abrir, reposo, documento, ejecutar };
}

const serie = (capturas) => capturas.map(([n, t]) => `===== ${n} =====\n${t}`).join('\n') + '\n';

module.exports = { recorrer, serie };
