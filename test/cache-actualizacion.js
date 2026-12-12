// Fallo real del 28/11/2026: una copia del texto consolidado guardada en disco (hasta 7 días) se daba como
// vigente aunque la norma hubiese cambiado después. Ahora la copia solo vale si se guardó con la misma
// `fecha_actualizacion` que dan hoy los metadatos del BOE; sin poder comprobarlo, se avisa.
// Sin red, con transporte falso, datos inventados y carpeta de caché temporal.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const m = require('../server/nucleo.js');

let fallos = 0;
const ok = (cond, msg) => { console.log(`  ${cond ? 'ok ' : 'FALLO'} ${msg}`); if (!cond) fallos++; };
const lanza = async (fn, re, msg) => {
  try { await fn(); ok(false, `${msg} (no lanzó)`); } catch (e) { ok(re.test(e.message) || re.test(String(e.status)), `${msg} (${e.message.slice(0, 60)})`); }
};

const ID = 'BOE-A-2049-77';
const BASE = '/datosabiertos/api/legislacion-consolidada';
const NORMA = {
  identificador: ID,
  titulo: 'Ley 9/2049, de 3 de marzo, de Jornadas de Prueba.',
  rango: { texto: 'Ley' },
  numero_oficial: '9/2049',
  fecha_publicacion: '20490304',
  estatus_derogacion: 'N',
  url_html_consolidada: `https://www.boe.es/buscar/act.php?id=${ID}`,
};
const version = (idNorma, fecha, texto) => `<version id_norma="${idNorma}" fecha_publicacion="${fecha}" fecha_vigencia="${fecha}"><p>${texto}</p></version>`;
const VIEJA = version(ID, '20200101', 'Redacción original inventada.');
const NUEVA = version('BOE-A-2049-99', '20240601', 'Redacción nueva inventada.');
const xmlTexto = (...versiones) => `<response><data><texto><bloque id="a3" tipo="precepto" titulo="Artículo 3">${versiones.join('')}</bloque></texto></data></response>`;

// Estado del "BOE" falso.
let fechaActualizacion = '20490601T094539Z';
let cuerpoTexto = xmlTexto(VIEJA, NUEVA);
let analisis = { data: [{ referencias: { posteriores: [{ posterior: [{ id_norma: 'BOE-A-2049-99', relacion: { texto: 'MODIFICA' }, texto: 'art. 3' }] }] } }] };
let modo = 'normal'; // 'normal' | 'sin-red' | '503' | '404'
const peticiones = [];
const json = (o) => ({ status: 200, headers: {}, body: JSON.stringify(o) });

let dir;
const nuevaCarpeta = () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'boe-cache-act-test-')); m.configurar({ cacheDir: dir, vaciarCacheMemoria: true }); };
const rutaDisco = (clave) => path.join(dir, crypto.createHash('sha256').update(clave).digest('hex') + '.json');
const guardar = (clave, valor, haceMs) => {
  fs.writeFileSync(rutaDisco(clave), JSON.stringify(valor));
  const t = (Date.now() - haceMs) / 1000;
  fs.utimesSync(rutaDisco(clave), t, t);
};
const DIA = 24 * 3600 * 1000;
const pide = (fin) => peticiones.filter((p) => p.endsWith(fin)).length;
const reiniciar = () => { peticiones.length = 0; m.configurar({ vaciarCacheMemoria: true }); }; // como pasados 15 min o un reinicio

m.configurar({
  transporte: async ({ host, path: ruta }) => {
    if (host !== 'www.boe.es') throw new Error('host inesperado ' + host);
    peticiones.push(ruta);
    if (modo === 'sin-red') throw new Error('getaddrinfo ENOTFOUND www.boe.es');
    if (ruta.endsWith('/metadatos')) {
      if (modo === '503') return { status: 503, headers: {}, body: 'Servicio no disponible' };
      if (modo === '404') return { status: 404, headers: {}, body: '' };
      return json({ data: [{ ...NORMA, ...(fechaActualizacion ? { fecha_actualizacion: fechaActualizacion } : {}) }] });
    }
    if (ruta.endsWith('/texto')) return { status: 200, headers: {}, body: cuerpoTexto };
    if (ruta.endsWith('/analisis')) return json(analisis);
    if (ruta.includes('query=')) return json({ data: [NORMA] });
    return { status: 404, headers: {}, body: '' };
  },
});

(async () => {
  console.log('\n1) Copia antigua en disco (formato de antes, sin fecha de actualización), como la del usuario');
  nuevaCarpeta();
  // Lo que guardaba la 1.7.2: el array de bloques, sin la redacción nueva, de hace 2 días.
  guardar('B' + ID, [{ id: 'a3', titulo: 'Artículo 3', versiones: [{ meta: { id_norma: ID, fecha_publicacion: '20200101', fecha_vigencia: '20200101' }, texto: 'Redacción original inventada.' }] }], 2 * DIA);
  const antiguoAntes = fs.readFileSync(rutaDisco('B' + ID), 'utf8');
  const mtimeAntes = fs.statSync(rutaDisco('B' + ID)).mtimeMs;
  let r = await m.verificarCita('Ley 9/2049', 'artículo 3');
  ok(r.estado === 'OK' && r.version_desde === '01/06/2024' && /nueva/.test(r.texto), `da la redacción nueva, no la de la copia (${r.estado}, ${r.version_desde})`);
  ok(pide('/texto') === 1, 'la copia antigua no se da por buena: se vuelve a bajar el texto una vez');
  const guardado = JSON.parse(fs.readFileSync(rutaDisco('B2' + ID), 'utf8'));
  ok(guardado.formato === 2 && guardado.fecha_actualizacion === fechaActualizacion && Array.isArray(guardado.valor), 'la copia nueva se guarda con su fecha de actualización');
  ok(!('actualizacion_comprobada' in r), 'comprobada: sin marca ni aviso');
  ok(fs.readFileSync(rutaDisco('B' + ID), 'utf8') === antiguoAntes && fs.statSync(rutaDisco('B' + ID)).mtimeMs === mtimeAntes,
    'el fichero en formato antiguo no se pisa (lo siguen leyendo la 1.7.2 y la 1.7.3, que esperan un array)');
  ok(Array.isArray(JSON.parse(antiguoAntes)), 'y sigue siendo un array');

  console.log('\n2) Norma sin cambios: se ahorra la descarga');
  peticiones.length = 0;
  r = await m.verificarCita('Ley 9/2049', 'artículo 3');
  ok(pide('/texto') === 0 && pide('/metadatos') === 0, 'en los 15 min siguientes, nada a la red');
  reiniciar();
  r = await m.verificarCita('Ley 9/2049', 'artículo 3');
  ok(pide('/metadatos') === 1 && pide('/texto') === 0 && r.version_desde === '01/06/2024', 'tras 15 min o un reinicio: solo los metadatos (la copia del disco vale)');

  console.log('\n3) La norma cambia en el BOE: la copia guardada deja de valer');
  fechaActualizacion = '20490710T080000Z';
  cuerpoTexto = xmlTexto(VIEJA, NUEVA, version('BOE-A-2049-120', '20250101', 'Redacción novísima inventada.'));
  reiniciar();
  r = await m.verificarCita('Ley 9/2049', 'artículo 3');
  ok(pide('/texto') === 1 && r.version_desde === '01/01/2025' && /novísima/.test(r.texto), `se vuelve a bajar y sale la redacción que rige (${r.version_desde})`);
  const idx = await m.indiceNormaDetalle(ID);
  ok(idx.actualizacion_comprobada === true && idx.bloques[0].actualizado === '01/01/2025', 'el índice también va al día');

  console.log('\n4) Sin red: copia guardada, pero sin darla como vigente');
  modo = 'sin-red';
  reiniciar();
  r = await m.verificarCita('Ley 9/2049', 'artículo 3');
  ok(r.estado === 'TEXTO_SIN_COMPROBAR', `estado TEXTO_SIN_COMPROBAR, no OK (${r.estado})`);
  ok(r.actualizacion_comprobada === false && /No se ha podido comprobar/.test(r.aviso_actualizacion) && /copia guardada el \d\d\/\d\d\/\d{4}/.test(r.aviso_actualizacion), 'con aviso y la fecha de la copia');
  ok(r.version_desde === '01/01/2025' && r.norma_id === ID && r.url, 'sigue con texto y procedencia');
  const ficha = await m.fichaNorma(ID);
  ok(ficha.actualizacion_comprobada === false && ficha.aviso_actualizacion && ficha.titulo === NORMA.titulo, 'la ficha sale de la copia guardada, avisando');
  const tb = await m.textoBloque(ID, 'a3');
  ok(tb.actualizacion_comprobada === false && tb.aviso_actualizacion, 'textoBloque lo marca');
  const an = await m.analisisNorma(ID).catch((e) => ({ error: e.message }));
  ok(an.error && /ENOTFOUND/.test(an.error), 'análisis nunca guardado y sin red: error, no un análisis vacío');
  // Desde el 12/12/2026 «artículo 3 de la Ley 9/2049» da una sola fila (la de la norma sobraba): la norma sola va aparte.
  const esc = await m.verificarEscrito('Según el artículo 3 de la Ley 9/2049, procede.', { maximo: 5 });
  const delArt = esc.detalle.find((d) => d.articulo_titulo);
  ok(esc.detalle.length === 1 && delArt.estado === 'TEXTO_SIN_COMPROBAR' && esc.resumen.sin_comprobar === 1 && esc.resumen.correctas === 0, 'en el escrito, la cita del artículo no cuenta como correcta (y sale una sola fila)');
  const esc2 = await m.verificarEscrito('Lo regula la Ley 9/2049.', { maximo: 5 });
  const soloNorma = esc2.detalle[0];
  ok(soloNorma.estado === 'NORMA_VIGENTE' && soloNorma.actualizacion_comprobada === false && soloNorma.aviso_actualizacion, 'la de la norma sola lleva el aviso de ficha sin comprobar');
  const pedidas = peticiones.length;
  await m.fichaNorma(ID);
  ok(peticiones.length === pedidas, 'sin red no se reintenta en cada llamada (espera 1 min)');

  console.log('\n5) Sin red y solo copias de antes del arreglo');
  nuevaCarpeta();
  guardar('B' + ID, [{ id: 'a3', titulo: 'Artículo 3', versiones: [{ meta: { id_norma: ID, fecha_publicacion: '20200101', fecha_vigencia: '20200101' }, texto: 'Redacción original inventada.' }] }], 3 * DIA);
  guardar('J' + 'www.boe.es' + `${BASE}/id/${ID}/metadatos`, { data: [NORMA] }, 2 * 3600 * 1000);
  const vieja = await m.textoBloque(ID, 'a3');
  ok(vieja.version_desde === '01/01/2020' && vieja.actualizacion_comprobada === false && /copia guardada el \d\d\//.test(vieja.aviso_actualizacion), 'la copia vieja sale, pero marcada y con su fecha');
  const fv = await m.fichaNorma(ID);
  ok(fv.titulo === NORMA.titulo && fv.actualizacion_comprobada === false, 'la ficha guardada antes del arreglo sirve de reserva, avisando');

  console.log('\n6) Sin red y sin copia: error, nunca un texto');
  nuevaCarpeta();
  await lanza(() => m.textoBloque(ID, 'a3'), /ENOTFOUND/, 'textoBloque lanza el error de red');
  r = await m.verificarEscrito('Según el artículo 3 de la Ley 9/2049, procede.', { maximo: 5 });
  ok(r.detalle[0].estado === 'ERROR' && !r.detalle[0].texto, 'en el escrito, ERROR sin texto');

  console.log('\n7) BOE con error 5xx: igual que sin red; 404: no se tapa con la copia');
  modo = 'normal';
  nuevaCarpeta();
  await m.verificarCita('Ley 9/2049', 'artículo 3');
  modo = '503';
  reiniciar();
  r = await m.verificarCita('Ley 9/2049', 'artículo 3');
  ok(r.estado === 'TEXTO_SIN_COMPROBAR' && /503/.test(r.aviso_actualizacion), `503 -> TEXTO_SIN_COMPROBAR (${r.estado})`);
  modo = '404';
  reiniciar();
  await lanza(() => m.fichaNorma(ID), /404|no existe/, '404 de los metadatos: error, aunque haya copia');

  console.log('\n8) Análisis: misma regla');
  modo = 'normal';
  nuevaCarpeta();
  // Copia antigua del análisis (formato de apiJSON), sin la modificación nueva.
  guardar('J' + 'www.boe.es' + `${BASE}/id/${ID}/analisis`, { data: [{ referencias: { posteriores: [] } }] }, 3600 * 1000);
  let a = await m.analisisNorma(ID);
  ok(a.referencias_posteriores.length === 1 && a.actualizacion_comprobada === true && pide('/analisis') === 1, 'la copia antigua del análisis no vale: sale la modificación nueva');
  reiniciar();
  a = await m.analisisNorma(ID);
  ok(pide('/analisis') === 0 && a.referencias_posteriores.length === 1, 'sin cambios en la norma, del disco');
  analisis = { data: [{ referencias: { posteriores: [{ posterior: [{ id_norma: 'BOE-A-2049-99', relacion: { texto: 'MODIFICA' }, texto: 'art. 3' }, { id_norma: 'BOE-A-2049-120', relacion: { texto: 'MODIFICA' }, texto: 'art. 3' }] }] } }] };
  fechaActualizacion = '20490801T080000Z';
  reiniciar();
  a = await m.analisisNorma(ID);
  ok(pide('/analisis') === 1 && a.referencias_posteriores.length === 2, 'con la norma cambiada, se vuelve a pedir');

  console.log('\n9) Metadatos sin fecha de actualización: no se fía del disco');
  fechaActualizacion = null;
  nuevaCarpeta();
  await m.textoBloque(ID, 'a3');
  await m.indiceNorma(ID);
  ok(pide('/texto') === 1, 'una descarga por consulta (memoria 15 min)');
  ok(!fs.existsSync(rutaDisco('B2' + ID)), 'y no se guarda en disco una copia que no se podría comprobar');
  reiniciar();
  await m.textoBloque(ID, 'a3');
  ok(pide('/texto') === 1, 'pasados 15 min, se vuelve a bajar');

  console.log('\n10) Las claves que leen las versiones anteriores nunca se escriben en otro formato');
  fechaActualizacion = '20490901T080000Z';
  nuevaCarpeta();
  await m.verificarCita('Ley 9/2049', 'artículo 3');
  await m.analisisNorma(ID);
  fechaActualizacion = '20490902T080000Z';
  reiniciar();
  await m.verificarCita('Ley 9/2049', 'artículo 3');
  await m.analisisNorma(ID);
  ok(!fs.existsSync(rutaDisco('B' + ID)), 'texto: nada en la clave antigua (B+id)');
  ok(!fs.existsSync(rutaDisco('J' + 'www.boe.es' + `${BASE}/id/${ID}/analisis`)), 'análisis: nada en la clave antigua (J+ruta)');
  const meta = JSON.parse(fs.readFileSync(rutaDisco('J' + 'www.boe.es' + `${BASE}/id/${ID}/metadatos`), 'utf8'));
  ok(Array.isArray(meta.data) && meta.data[0].identificador === ID && !('formato' in meta), 'metadatos: misma clave y mismo formato que leía la 1.7.2 (respuesta del BOE tal cual)');
  ok(fs.existsSync(rutaDisco('B2' + ID)) && fs.existsSync(rutaDisco('A' + ID)), 'lo nuevo va en B2+id y A+id');

  console.log(`\n${fallos ? `=== ${fallos} FALLO(S) ===` : '=== TODO CORRECTO ==='}`);
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
