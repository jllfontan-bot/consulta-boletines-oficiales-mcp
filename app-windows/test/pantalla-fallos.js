'use strict';
/**
 * Fallos de pantalla de la revisión del 25/12/2026 (3 a 8, menú de Windows y Electron): una prueba por fallo.
 * La pantalla se pinta con el DOM mínimo y un puente falso; los manejadores, con un núcleo sin red. Todo inventado.
 */
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { cargarPantalla } = require('./dom-minimo.js');

const reposo = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const diferida = () => { let resolver; const promesa = new Promise((r) => { resolver = r; }); return { promesa, resolver }; };
const M = (clave, datos) => ({ clave, datos });
const ok = (nombre) => console.log(`  ✓ ${nombre}`);
const procedencia = { fuente: 'Fuente', fuente_clave: 'boe', id: 'ID', consultado: '2049-01-01' };

function pantalla(respuestas = {}) {
  const llamadas = [];
  let idioma = 'es';
  const fijas = { idiomaLeer: () => ({ idioma }), cendojAnotaciones: () => ({}), comunidades: () => [], atajos: () => ({ sugerencias: [] }), bormeProvincias: () => [] };
  const boe = new Proxy({}, {
    get: (_o, nombre) => (arg) => {
      if (nombre === 'alEstadoCendoj') return undefined;
      llamadas.push([nombre, arg]);
      const r = respuestas[nombre] || fijas[nombre] || (() => ({ estado: 'OK' }));
      return Promise.resolve(r(arg));
    },
  });
  const p = cargarPantalla({ boe });
  const $ = (id) => p.documento.getElementById(id);
  return {
    ...p, $, llamadas,
    texto: () => $('principal').textContent,
    boton: (rotulo) => p.documento.body.descendientes().find((e) => e.tagName === 'button' && e.textContent === rotulo),
    ir: async (s) => { p.ejecutar(`irSeccion(${JSON.stringify(s)})`); await reposo(); },
    abrir: async (v) => { p.ejecutar(`ir(${JSON.stringify(v)})`); await reposo(); },
    escribir: async (id, valor) => { const c = $(id); c.value = valor; c.disparar('input'); await reposo(); },
    enviar: async (id) => { let f = $(id); while (f.tagName !== 'form') f = f.parentNode; f.disparar('submit'); await reposo(); },
  };
}

async function filtroIndice() {
  const todos = Array.from({ length: 2000 }, (_, i) => ({ bloque: `a${i + 1}`, titulo: `Artículo\u00a0${i + 1}` })).concat({ bloque: 'da', titulo: 'Disposición adicional' }, { bloque: 'c', titulo: 'Art 3000' });
  // El manejador de verdad, sobre un núcleo de mentira: así se prueba que la pantalla lo usa entero.
  const { crearManejadores } = require('../manejadores.js');
  const nucleo = require('../../server/nucleo.js');
  const m = crearManejadores({ ...nucleo, indiceNorma: async () => todos });
  const lenta = diferida();
  const p = pantalla({
    indice: (a) => (a.filtro === 'lento' ? lenta.promesa : m.indice(a)),
  });
  await reposo();
  await p.ir('buscar');
  await p.abrir({ tipo: 'articulo', id: 'BOE-A-1889-4763', etiqueta: 'x' });
  const lista = () => p.documento.querySelectorAll('.lista button').map((b) => b.textContent);
  assert.strictEqual(lista().length, 400);
  await p.escribir('filtro', '1902');
  assert.deepStrictEqual(lista(), ['Artículo\u00a01902'], 'el filtro llega más allá de los 400 primeros');
  await p.escribir('filtro', 'artículo 14');
  assert.strictEqual(lista()[0], 'Artículo\u00a014', 'el espacio duro del BOE no estorba');
  await p.escribir('filtro', 'artículo 3000');
  assert.deepStrictEqual(lista(), ['Art 3000'], '«artículo» encuentra «Art» (Código Civil)');
  await p.escribir('filtro', 'disposicion');
  assert.deepStrictEqual(lista(), ['Disposición adicional'], 'sin tildes');
  await p.escribir('filtro', 'lento');
  await p.escribir('filtro', '1902');
  lenta.resolver({ estado: 'OK', bloques: [{ bloque: 'z', titulo: 'ATRASADA' }] });
  await reposo();
  assert.deepStrictEqual(lista(), ['Artículo\u00a01902'], 'una respuesta atrasada no pisa la última');
  ok('índice del BOE: filtro completo, sin tildes ni espacio duro, sin respuestas atrasadas');

  const primera = diferida();
  const q = pantalla({
    indice: (a) => m.indice(a),
    articulo: (a) => (a.articulo === '1' ? primera.promesa : { estado: 'OK', titulo: 'SEGUNDO', norma: 'n', texto: 't', procedencia }),
  });
  await reposo();
  await q.abrir({ tipo: 'articulo', id: 'BOE-A-1889-4763', etiqueta: 'x' });
  await q.escribir('art', '1');
  await q.enviar('art');
  await q.escribir('art', '2');
  await q.enviar('art');
  primera.resolver({ estado: 'OK', titulo: 'PRIMERO', norma: 'n', texto: 't', procedencia });
  await reposo();
  assert.ok(q.texto().includes('SEGUNDO') && !q.texto().includes('PRIMERO'));
  ok('texto del artículo: se descarta la respuesta atrasada');

  const u = pantalla({
    ueIndice: () => ({ estado: 'OK', fuente: 'F', celex: '3', articulos: [{ numero: '7', rotulo: 'Artículo\u00a07', titulo: 'Protección de datos' }, { numero: '8', rotulo: 'Artículo 8', titulo: 'Otro' }] }),
  });
  await reposo();
  await u.abrir({ tipo: 'ueArticulos', norma: '32016R0679', idioma: 'es', etiqueta: 'x' });
  for (const f of ['proteccion', 'artículo 7']) {
    await u.escribir('ue-filtro', f);
    assert.strictEqual(u.documento.querySelectorAll('.lista button').length, 1, f);
  }
  ok('índice de la UE: filtro sin tildes ni espacio duro');
}

async function resultadoAlVolver() {
  const casos = [
    // [sección, canal, id del formulario, preparar, respuesta, lo que debe verse]
    ['buscar', 'buscar', 'q', [['q', 'datos']]],
    ['escrito', 'verificarEscrito', 'escrito', [['escrito', 'art. 1 ET']]],
    ['escrito', 'verificarCitaSuelta', 'cita-suelta', [['cita-suelta', 'art. 1 ET']]],
    ['tc', 'tcBuscar', 'tc-desde', []],
    ['bopv', 'euskadiBuscar', 'bopv-anio', []],
    ['borme', 'bormeBuscar', 'borme-den', [['borme-den', 'Emp']]],
    ['ue', 'ueBuscar', 'ue-es', [['ue-es', 'datos']]],
    ['tjue', 'tjueBuscar', 'tjue-es', [['tjue-es', 'datos']]],
  ];
  for (const [seccion, canal, id, datos] of casos) {
    for (const cambio of ['pestaña', 'idioma']) {
      const lenta = diferida();
      const p = pantalla({ [canal]: () => lenta.promesa });
      await reposo();
      await p.ir(seccion);
      for (const [c, v] of datos) await p.escribir(c, v);
      await p.enviar(id);
      assert.strictEqual(p.documento.querySelectorAll('.cargando').length, 1, `${canal}: espera`);
      if (cambio === 'pestaña') { await p.ir('ayuda'); await p.ir(seccion); } else { p.ejecutar("aplicarIdioma('en')"); await reposo(); }
      assert.strictEqual(p.documento.querySelectorAll('.cargando').length, 1, `${canal} (${cambio}): al volver se ve la espera`);
      lenta.resolver({ estado: 'ERROR', detalle: M('nucleo.texto', { texto: 'LLEGÓ' }) });
      await reposo();
      assert.ok(p.texto().includes('LLEGÓ'), `${canal} (${cambio}): al volver se ve el resultado`);
      assert.strictEqual(p.documento.querySelectorAll('.cargando').length, 0, `${canal} (${cambio})`);
    }
  }
  const lenta = diferida();
  const p = pantalla({ verificarEscrito: () => lenta.promesa });
  await reposo();
  await p.ir('escrito');
  await p.escribir('escrito', 'art. 1 ET');
  await p.enviar('escrito');
  p.boton('Borrar').disparar('click');
  lenta.resolver({ estado: 'ERROR', detalle: M('nucleo.texto', { texto: 'LLEGÓ' }) });
  await reposo();
  assert.ok(!p.texto().includes('LLEGÓ'), 'tras «Borrar» no aparece la respuesta anterior');
  ok('resultado al volver (pestaña e idioma): buscar, escrito, cita suelta, TC, BOPV, BORME, UE y TJUE');
}

async function mostrarMas() {
  const norma = (n) => ({ id: `ID${n}`, titulo: `Ley ${n}`, procedencia });
  const p = pantalla({ buscar: (a) => ({ estado: 'OK', normas: [norma(a.offset)], hay_mas: true, siguiente_offset: a.offset + 1, aviso: 'a' }) });
  await reposo();
  await p.ir('buscar');
  await p.escribir('q', 'datos');
  await p.enviar('q');
  await p.escribir('q', 'otra cosa');
  p.documento.querySelectorAll('input').find((e) => e.getAttribute('value') === 'estatal').disparar('change');
  p.boton('Mostrar más resultados').disparar('click');
  await reposo();
  const buscadas = p.llamadas.filter(([n]) => n === 'buscar').map(([, a]) => [a.texto, a.ambito, a.offset]);
  assert.deepStrictEqual(buscadas, [['datos', 'todos', 0], ['datos', 'todos', 1]]);
  assert.ok(p.texto().includes('Ley 0') && p.texto().includes('Ley 1'));
  ok('«Mostrar más» sigue la búsqueda lanzada');
}

async function sinConexion() {
  const nucleo = require('../../server/nucleo.js');
  const { crearManejadores, informeTexto } = require('../manejadores.js');
  const { contarFallos } = require('../transporte-net.js');
  const I18N = require('../renderer/i18n.js');
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'sinred-'));
  const red = contarFallos(async () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); });
  const avisar = console.error;
  console.error = () => {};
  try {
    nucleo.configurar({ cacheDir: carpeta, transporte: red.transporte, vaciarCacheMemoria: true });
    const m = crearManejadores(nucleo, { fallosRed: red.fallos });
    const r = await m.verificarEscrito({ texto: 'El art. 34 ET, la Ley 39/2015 y el art. 6 del Reglamento (UE) 2016/679.' });
    assert.strictEqual(r.resumen.con_problemas, 0, 'sin red nada cuenta como «con problemas»');
    assert.strictEqual(r.resumen.sin_comprobar, 3);
    assert.ok(r.citas.every((c) => c.estado === 'ERROR' && c.detalle.clave === 'red.sin_conexion' && !c.aviso && !c.correcta));
    for (const idioma of ['es', 'gl', 'en']) {
      const d = I18N.crear(idioma, { es: require('../renderer/textos-es.js'), gl: require('../renderer/textos-gl.js'), en: require('../renderer/textos-en.js') }).mensaje;
      assert.ok(!informeTexto(r, d).includes('ERR_'), idioma);
    }
    const suelta = await m.verificarCitaSuelta({ cita: 'art. 34 ET' });
    assert.strictEqual(suelta.citas[0].detalle.clave, 'red.sin_conexion');
    for (const x of [await m.buscar({ texto: 'datos' }), await m.ficha({ id: 'BOE-A-2015-10565' }), await m.ueBuscar({ texto_es: 'datos personales' }),
      await m.tcBuscar({ fecha_desde: '2049-01-01', fecha_hasta: '2049-01-02' }), await m.euskadiBuscar({ anio: 2025 })]) {
      assert.strictEqual(x.detalle.clave, 'red.sin_conexion');
    }
  } finally {
    console.error = avisar;
    nucleo.configurar({ cacheDir: null, transporte: null, vaciarCacheMemoria: true });
    fs.rmSync(carpeta, { recursive: true, force: true });
  }
  ok('sin conexión: mensaje legible en es, gl y en, y las citas quedan sin comprobar');
}

async function anotacionFocoYAtajos() {
  const juris = [{ cita: 'STS 99999/2001', estado: 'NO_VERIFICADA_CENDOJ', detalle: M('juris.NO_VERIFICADA_CENDOJ'), cendoj: { numero: '99999/2001', organo: 'TS' } }];
  const p = pantalla({
    verificarEscrito: () => ({ estado: 'OK', resumen: { citas: 0, tjue: { citas: 0 } }, citas: [], tjue: [], jurisprudencia: juris, avisos: {} }),
    cendojAnotar: () => ({ estado: 'OK', anotacion: { roj: null, ecli: null, anotado: '2049-03-15T00:00:00Z', fuente: 'cendoj' } }),
    cendojSolicitar: () => ({ estado: 'PENDIENTE_AUTORIZACION', token: 't', url: 'u', campos: [], no_se_envia: '', recordatorio: '' }),
  });
  await reposo();
  const foco = () => p.documento.activeElement.id;
  for (const [seccion, id] of [['todas', 'todas-q'], ['buscar', 'q'], ['escrito', 'cita-suelta'], ['tc', 'tc-desde'], ['bopv', 'bopv-anio'], ['borme', 'borme-den'], ['ue', 'ue-cita'], ['tjue', 'tjue-ref']]) {
    await p.ir(seccion);
    assert.strictEqual(foco(), id, `foco en ${seccion}`);
  }
  ok('el cursor queda en el campo de búsqueda');

  await p.ir('escrito');
  await p.escribir('escrito', 'x');
  await p.enviar('escrito');
  const area = p.$('escrito');
  p.boton('Guardar anotación').disparar('click');
  await reposo();
  assert.strictEqual(p.$('escrito'), area, 'no se repinta la pantalla (no sube al principio)');
  assert.ok(p.documento.querySelectorAll('[data-cita]')[0].textContent.includes('CENDOJ'), 'la celda del estado cambia');
  ok('guardar una anotación no repinta la pantalla');

  p.boton('Buscar en el CENDOJ…').disparar('click');
  await reposo();
  const teclear = () => p.documento.oyentes.keydown.forEach((f) => f({ altKey: true, key: '2', preventDefault() {} }));
  teclear();
  assert.strictEqual(p.ejecutar('seccion'), 'escrito');
  p.boton('No autorizar').disparar('click');
  await reposo();
  teclear();
  assert.strictEqual(p.ejecutar('seccion'), 'buscar');
  ok('con el diálogo de autorización abierto los atajos no cambian de pestaña');
}

async function encontradaEn() {
  const resultado = () => ({ estado: 'OK', idioma: 'es', resultados: 1, fuente: 'F',
    normas: [{ celex: 'c', titulo: 't', tipo: 'r', encontrada_por: ['castellano', 'inglés'], procedencia }],
    resoluciones: [{ celex: 'c', titulo: 't', encontrada_por: ['castellano'], procedencia }] });
  const p = pantalla({ ueBuscar: resultado, tjueBuscar: resultado });
  await reposo();
  p.ejecutar("aplicarIdioma('en')");
  await p.ir('ue');
  await p.enviar('ue-es');
  assert.ok(p.texto().includes('found in Spanish and English'), 'UE');
  await p.ir('tjue');
  await p.enviar('tjue-es');
  assert.ok(p.texto().includes('found in Spanish'), 'TJUE');
  assert.ok(!p.texto().includes('castellano'));
  const fuente = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
  assert.strictEqual(fuente.match(/ui\.encontrada_en/g).length, 1, 'los cuatro usos pasan por encontradaEn');
  ok('«encontrada en» con el nombre del idioma traducido');
}

// Lo que la app necesita del núcleo de la R1: artículo suprimido, «52 c)», varios artículos y avisos traducidos.
async function nucleoR1() {
  const { crearManejadores, _deNucleo } = require('../manejadores.js');
  const nucleo = require('../../server/nucleo.js');
  const idx = [{ bloque: 'a9', titulo: 'Artículo 9' }, { bloque: 'a52', titulo: 'Artículo 52' }];
  const m = crearManejadores({ ...nucleo, indiceNorma: async () => idx, fichaNorma: async () => ({ id: 'BOE-A-2049-1', titulo: 'Ley inventada' }),
    textoBloque: async (_id, b) => ({ version_desde: 'd', texto: 'Artículo\n1. Uno.\na) Letra a.\nb) Letra b.', sin_contenido: b === 'a9' ? 'Suprimido' : null }) });
  const pide = (articulo) => m.articulo({ id: 'BOE-A-2049-1', articulo });
  let r = await pide('52 c)');
  assert.ok(r.estado === 'OK' && r.bloque === 'a52' && r.aviso_apartado.clave === 'nucleo.apartado.no_localizado', 'la letra que no está se avisa');
  r = await pide('52 b)');
  assert.ok(r.bloque === 'a52' && !r.aviso_apartado, 'la letra que está no lleva aviso');
  r = await pide('9, 10 y 11');
  assert.ok(r.bloque === 'a9' && r.sin_contenido === 'Suprimido' && r.aviso_rango.clave === 'nucleo.boe.varios');
  for (const [texto, clave] of [
    ['El artículo sigue en el índice de la norma, pero hoy no tiene redacción vigente: consta como "Suprimido".', 'nucleo.boe.sin_contenido'],
    ['Se han indicado varios artículos ("9, 10 y 11"): solo se ha comprobado el 9. Comprueba los demás uno a uno.', 'nucleo.boe.varios'],
    [nucleo.avisoRepetido({ bloque: 'a1-2', repetido: [{ bloque: 'a1' }] }), 'nucleo.boe.repetido'],
    ['El BOE no ha devuelto el articulado de esta norma (respuesta vacía o incompleta). Prueba de nuevo más tarde.', 'nucleo.boe.sin_articulado'],
  ]) assert.strictEqual(_deNucleo(texto).clave, clave);
  ok('núcleo R1: artículo sin contenido, «52 c)», varios artículos y avisos traducidos');
}

// Lo que la app necesita del núcleo de la R2: avisos de vigencia de la UE, errores nuevos y asuntos antiguos del TJUE.
function nucleoR2() {
  const { _deNucleo } = require('../manejadores.js');
  for (const cellar of ['CELLAR aún marca este acto como en vigor', 'CELLAR no dice si este acto está en vigor']) {
    for (const [resto, clave] of [
      [', pero consta derogado por 32023L2225 desde el 20/11/2026. Puede seguir aplicándose a situaciones anteriores: mira las disposiciones transitorias del acto que lo deroga.', 'nucleo.ue.derogado'],
      [', pero su fecha de fin de vigencia (19/11/2020) ya ha pasado.', 'nucleo.ue.caducado'],
      [', pero también consta una derogación por 32013L0034 desde el 19/07/2013, que puede ser solo parcial porque este acto modifica varios. Compruébalo en EUR-Lex antes de darlo por vigente.', 'nucleo.ue.derogacion_parcial'],
    ]) assert.strictEqual(_deNucleo(cellar + resto).clave, clave);
  }
  const base = 'El acto existe, pero su texto original no tiene ningún artículo "16 bis" (tiene 7 artículos).';
  assert.strictEqual(_deNucleo(base).datos.insertado, '');
  const x = _deNucleo(`${base} Ese número es de un artículo que este acto inserta o sustituye en otra norma: cítalo por esa otra norma.`);
  assert.deepStrictEqual([x.datos.articulo, x.datos.insertado.clave], ['16 bis', 'nucleo.ue.insertado']);
  assert.strictEqual(_deNucleo('La Oficina de Publicaciones de la UE está limitando las consultas automáticas y no ha respondido. Espera unos minutos y prueba de nuevo.').clave, 'nucleo.ue.limitando');
  assert.strictEqual(_deNucleo('publications.europa.eu ha devuelto incompleto el texto de 32024L0825. Prueba de nuevo más tarde.').clave, 'nucleo.ue.incompleto');
  const { planBusqueda } = require('../renderer/busqueda-unica.js');
  for (const v of ['asunto 6/64', '6/64', 'C-29/25']) {
    const [item] = planBusqueda({ fuentes: { tjue: true }, tjue: { valor: v } });
    assert.strictEqual(item.llamada, 'tjueFicha', v);
  }
  ok('núcleo R2: avisos de vigencia de la UE, errores nuevos y «asunto 6/64»');
}

// Y del B15: CELLAR no da la última versión consolidada. Nada de «BOE» ni de «copia guardada» para la UE.
function nucleoB15() {
  const { _deNucleo } = require('../manejadores.js');
  const I18N = require('../renderer/i18n.js');
  const tablas = { es: require('../renderer/textos-es.js'), gl: require('../renderer/textos-gl.js'), en: require('../renderer/textos-en.js') };
  const ultima = (muestra, final) => `CELLAR no ha dado en castellano el texto de la última versión consolidada (02005L0014-20091027): se muestra ${muestra}, que puede no recoger las últimas modificaciones. No lo des como la redacción vigente. ${final}`;
  for (const texto of [
    'CELLAR no ha dado en castellano el texto de la única versión consolidada (02022R2065-20221027), que es la inicial: se muestra el texto original del DOUE, que puede no incluir correcciones de errores.',
    ultima('el texto original del DOUE', 'Prueba de nuevo más tarde: CELLAR responde a veces incompleto.'),
    ultima('una anterior (02005L0014-20070611)', 'La última sí está en inglés ("en").'),
    'texto original publicado en el DOUE',
    'Es el texto tal como se publicó en el DOUE, no el consolidado (ver "aviso_version").',
    'version_desde es la fecha de la versión consolidada que se muestra, que no es la última (ver "aviso_version").',
    'CELLAR no ha dado el texto consolidado de 32022R2065 ni en castellano ni en inglés. Consulta el DOUE ("url_doue") o prueba de nuevo más tarde.',
  ]) {
    const m = _deNucleo(texto);
    assert.notStrictEqual(m.clave, 'nucleo.texto', texto);
    for (const id of ['es', 'gl', 'en']) assert.ok(!/\{|"url_doue"|aviso_version/.test(I18N.crear(id, tablas).mensaje(m)), `${id}: ${texto}`);
  }
  for (const id of ['es', 'gl', 'en']) {
    for (const k of ['estado_cita.TEXTO_SIN_COMPROBAR', 'ui.cita_expl.TEXTO_SIN_COMPROBAR', 'ui.rotulo.TEXTO_SIN_COMPROBAR']) assert.ok(!/BOE|copia/i.test(tablas[id][k]), `${id} ${k}`);
  }
  ok('B15: avisos de versión de la UE y «sin comprobar» sin hablar del BOE');
}

// Y de la R3: un fallo al consultar dice de qué fuente es, y la app cuenta lo detectado con su propio tope.
async function nucleoR3() {
  const nucleo = require('../../server/nucleo.js');
  const { crearManejadores } = require('../manejadores.js');
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'r3-'));
  const avisar = console.error;
  console.error = () => {};
  try {
    nucleo.configurar({ cacheDir: carpeta, transporte: async () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); }, vaciarCacheMemoria: true });
    const m = crearManejadores(nucleo);
    const r = await m.verificarEscrito({ texto: 'art. 6 del Reglamento (UE) 2016/679.' });
    assert.strictEqual(r.citas[0].fuente_clave, 'ue', 'el error de una cita de la UE no sale como del BOE');
    const muchas = Array.from({ length: 70 }, (_, i) => `Ley ${i + 1}/2015`).join('; ');
    const t = await m.verificarEscrito({ texto: muchas });
    assert.ok(t.truncado.detectadas === 70 && t.truncado.verificadas === 60 && t.resumen.citas === 60);
  } finally {
    console.error = avisar;
    nucleo.configurar({ cacheDir: null, transporte: null, vaciarCacheMemoria: true });
    fs.rmSync(carpeta, { recursive: true, force: true });
  }
  ok('núcleo R3: la fuente de cada error y el tope del escrito');
}

function menuYElectron() {
  const { plantillaMenuResto } = require('../menu-mac.js');
  const roles = plantillaMenuResto().flatMap((m) => m.submenu.map((x) => x.role)).filter(Boolean);
  for (const r of ['copy', 'paste', 'cut', 'undo', 'redo', 'selectAll', 'zoomIn', 'zoomOut', 'resetZoom']) assert.ok(roles.includes(r), r);
  for (const r of ['reload', 'forceReload', 'toggleDevTools', 'viewMenu', 'close']) assert.ok(!roles.includes(r), r);
  const atajos = plantillaMenuResto().flatMap((x) => x.submenu).filter((x) => x.role === 'zoomIn').map((x) => x.accelerator);
  assert.ok(atajos.includes('CommandOrControl+=') && atajos.includes('CommandOrControl+numadd'), 'ampliar con el teclado español y el numérico');
  const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  assert.ok(/ponerMenuResto\(\);\s*crearVentana\(\);/.test(main) && /process\.platform !== 'darwin'\) Menu\.setApplicationMenu/.test(main));
  ok('menú de Windows sin recargar ni herramientas, con copiar, pegar, deshacer y zoom');

  const v = require('../package-lock.json').packages['node_modules/electron'].version.split('.').map(Number);
  assert.ok(v[0] === 44 && (v[1] > 9 || (v[1] === 9 && v[2] >= 1)), `Electron ${v.join('.')}`);
  ok('Electron sin el aviso GHSA-jr5w-w6x2-84p9');
}

(async () => {
  console.log('Fallos de pantalla (25/12/2026):');
  await filtroIndice();
  await resultadoAlVolver();
  await mostrarMas();
  await sinConexion();
  await anotacionFocoYAtajos();
  await encontradaEn();
  await nucleoR1();
  nucleoR2();
  nucleoB15();
  await nucleoR3();
  menuYElectron();
})().catch((e) => { console.error(e); process.exit(1); });
