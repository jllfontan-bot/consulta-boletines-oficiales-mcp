'use strict';
// Búsqueda única: plan por fuente, ejecución en paralelo y avisos de cada grupo. Sin Electron y sin red.
const fs = require('node:fs');
const path = require('node:path');
const nucleo = require('../../server/nucleo.js');
const { crearManejadores } = require('../manejadores.js');
const { FUENTES, TOPES, planBusqueda, ejecutarBusqueda } = require('../renderer/busqueda-unica.js');
const TEXTOS = require('../renderer/textos-es.js');
// Desde la fase 3 (idiomas) el plan lleva claves; aquí se comprueba la frase en castellano.
const es = require('../renderer/i18n.js').crear('es', { es: TEXTOS }).mensaje;

let fallos = 0;
const ok = (c, m) => { if (!c) { fallos++; console.log('  FALLO: ' + m); } else console.log('  ok: ' + m); };

const HOY = new Date(2026, 10, 29);
const todasMarcadas = Object.fromEntries(FUENTES.map((f) => [f, true]));
// Entrada completa y válida; cada prueba cambia solo lo suyo.
const entrada = (mas = {}) => ({
  texto: 'protección de datos', fuentes: todasMarcadas, comunidades: [],
  ue: { idioma: 'es', texto_en: '', desde: '', hasta: '' },
  tc: { desde: '2026-10-30', hasta: '2026-11-29' },
  bopv: { anio: '2026', mes: '11' },
  borme: { denominacion: 'Ejemplos Inventados', provincia: '', desde: '2026-10-30', hasta: '2026-11-29' },
  cendoj: { numero: '123/2020', organo: 'TS' },
  tedh: { valor: '12345/20' },
  tjue: { valor: 'C-29/25' },
  ...mas,
});
const solo = (fuente, mas = {}) => planBusqueda(entrada({ fuentes: { [fuente]: true }, ...mas }), HOY)[0];
const falta = (p, campo) => p.estado === 'FALTAN_DATOS' && !p.llamada && p.campo === campo && p.detalle;

console.log('\n1) plan: orden, llamadas y topes');
const plan = planBusqueda(entrada(), HOY);
ok(plan.map((p) => p.fuente).join() === FUENTES.join(), 'un elemento por fuente marcada, en el orden de las casillas');
ok(plan.map((p) => p.llamada || p.estado).join() === 'buscar,buscar,ueBuscar,tcBuscar,tjueFicha,euskadiBuscarMes,bormeBuscar,FICHA,FICHA', 'cada fuente, su llamada; CENDOJ y TEDH, solo la ficha');
ok(planBusqueda(entrada({ fuentes: {} }), HOY).length === 0 && planBusqueda({}, HOY).length === 0, 'sin casillas no hay plan');
ok(planBusqueda(entrada({ fuentes: { cendoj: true, boe_estatal: true } }), HOY).map((p) => p.fuente).join() === 'boe_estatal,cendoj', 'el orden no depende del de marcado');
ok(FUENTES.indexOf('tjue') === FUENTES.indexOf('tc') + 1, 'el TJUE va justo después del Tribunal Constitucional');
ok(plan[0].args.limite === 15 && plan[2].args.limite === 20 && TOPES.tc === 15 && TOPES.borme === 15, 'topes: 15, y 20 en la UE');

console.log('\n2) BOE');
ok(plan[0].args.ambito === 'estatal' && plan[1].args.ambito === 'autonomico' && plan[0].args !== plan[1].args, 'estatal y autonómica son dos llamadas');
ok(plan[1].args.comunidades.length === 0, 'comunidades vacías = todas');
const conPV = solo('boe_autonomico', { comunidades: ['pais_vasco'] });
ok(conPV.args.comunidades.join() === 'pais_vasco' && /País Vasco/.test(es(conPV.nota)), 'País Vasco sin BOPV marcado: nota');
ok(!planBusqueda(entrada({ comunidades: ['pais_vasco'] }), HOY)[1].nota, 'con BOPV marcado, sin nota');
ok(solo('boe_estatal', { comunidades: ['galicia'] }).args.comunidades.length === 0, 'las comunidades no van a la búsqueda estatal');
ok(solo('boe_estatal', { texto: ' a ' }).estado === 'NO_ADMITE' && solo('boe_autonomico', { texto: '' }).estado === 'NO_ADMITE', 'menos de 2 caracteres: NO_ADMITE');

console.log('\n3) Unión Europea');
const ue = (idioma, mas = {}, texto = 'protección de datos') => solo('ue', { texto, ue: { idioma, texto_en: '', desde: '', hasta: '', ...mas } });
ok(plan[2].args.texto_es === 'protección de datos' && plan[2].args.texto_en === '' && plan[2].args.idioma === 'es', 'en castellano no se rellena texto_en');
ok(falta(ue('en'), 'todas-ue-en') && falta(ue('ambos'), 'todas-ue-en'), 'inglés o los dos sin palabras en inglés: FALTAN_DATOS');
const en = ue('en', { texto_en: 'data protection' });
ok(en.args.texto_es === '' && en.args.texto_en === 'data protection' && en.args.idioma === 'en', 'solo inglés: el texto castellano no se envía');
const dos = ue('ambos', { texto_en: 'data protection' });
ok(dos.args.texto_es === 'protección de datos' && dos.args.texto_en === 'data protection' && dos.args.idioma === 'es', 'los dos');
for (const t of ['3/2018', '2016/679', '95/46/CE', '32016R0679', 'CELEX: 32016R0679', '02016R0679-20160504']) {
  const p = ue('es', {}, t);
  ok(p.estado === 'NO_ADMITE' && !p.llamada && p.abrir === 'ue' && p.cita === t, `solo número o CELEX (${t}): NO_ADMITE con salto a la pestaña`);
}
ok(ue('es', {}, 'x').estado === 'NO_ADMITE', 'texto de un carácter: NO_ADMITE');
ok(falta(ue('es', { hasta: '2020' }), 'todas-ue-desde'), 'año final sin inicial: FALTAN_DATOS');
ok(falta(ue('es', { desde: '2020', hasta: '2018' }), 'todas-ue-hasta') && falta(ue('es', { desde: '1900' }), 'todas-ue-desde'), 'años al revés o fuera de rango');
ok(ue('es', { desde: '2016', hasta: '2018' }).args.anio_desde === '2016', 'años válidos');

console.log('\n4) TC y BOPV');
const tc = (desde, hasta) => solo('tc', { tc: { desde, hasta } });
ok(tc('2026-10-30', '2026-11-29').args.texto === 'protección de datos', 'TC: 31 días justos, con el texto como filtro');
ok(falta(tc('2026-10-29', '2026-11-29'), 'todas-tc-hasta'), 'TC: más de 31 días');
ok(falta(tc('', '2026-11-29'), 'todas-tc-desde') && falta(tc('2026-11-01', ''), 'todas-tc-hasta'), 'TC: sin fechas');
ok(falta(tc('2026-11-29', '2026-11-01'), 'todas-tc-hasta') && falta(tc('2026-02-30', '2026-03-01'), 'todas-tc-desde'), 'TC: fechas al revés o imposibles');
ok(falta(solo('bopv', { bopv: { anio: '2026', mes: '' } }), 'todas-bopv-mes'), 'BOPV sin mes: FALTAN_DATOS');
ok(falta(solo('bopv', { bopv: { anio: '', mes: '3' } }), 'todas-bopv-anio') && falta(solo('bopv', { bopv: { anio: '2027', mes: '3' } }), 'todas-bopv-anio'), 'BOPV: año vacío o futuro');
const planPV = plan.find((p) => p.fuente === 'bopv');
ok(planPV.args.anio === 2026 && planPV.args.mes === 11, 'BOPV: año y mes numéricos');

console.log('\n5) BORME: nunca el texto general');
const borme = (mas) => solo('borme', { texto: 'Persona Inventada', borme: { denominacion: '', provincia: '', desde: '2026-11-01', hasta: '2026-11-29', ...mas } });
ok(falta(borme({}), 'todas-borme-den') && !JSON.stringify(borme({})).includes('Persona'), 'con texto general y sin denominación: FALTAN_DATOS');
const b = borme({ denominacion: 'Ejemplos Inventados', provincia: '28' });
ok(b.args.denominacion === 'Ejemplos Inventados' && b.args.provincia === '28' && !JSON.stringify(b).includes('Persona'), 'solo su campo de denominación');
ok(falta(borme({ denominacion: 'Ejemplos', desde: '2026-09-01' }), 'todas-borme-hasta'), 'BORME: más de 31 días');
ok(falta(borme({ denominacion: 'Ejemplos', desde: '2008-12-20', hasta: '2008-12-31' }), 'todas-borme-desde'), 'BORME: antes de 2009');

console.log('\n6) CENDOJ: nunca una llamada');
const cendoj = (numero, organo) => solo('cendoj', { cendoj: { numero, organo } });
const casos = [cendoj('', ''), cendoj('', 'TS'), cendoj('123/2020', ''), cendoj('123', 'TS'), cendoj('1/2030', 'TS'), cendoj('123/2020', 'TS'), cendoj(' 0123 / 2020 ', 'AP')];
ok(casos.every((p) => !p.llamada && !p.args), 'ni con número y órgano: solo la ficha');
ok(casos.map((p) => p.estado).join() === 'NO_ADMITE,NO_ADMITE,FALTAN_DATOS,FALTAN_DATOS,FALTAN_DATOS,FICHA,FICHA', 'estados según número y órgano');
ok(casos[2].campo === 'todas-cendoj-organo' && casos[3].campo === 'todas-cendoj-numero', 'marca el campo que falta');
ok(casos[6].valores.numero === '123/2020' && casos[6].valores.organo === 'AP', 'número normalizado');
ok(casos.every((p) => Object.keys(p.valores || { numero: '', organo: '' }).join() === 'numero,organo' && !/protección|20\d\d-\d\d-\d\d/.test(JSON.stringify(p.valores || {}))), 'los valores son solo número y órgano: ni texto ni fechas');

console.log('\n6b) TEDH (HUDOC): nunca una llamada ni el texto general');
const tedh = (valor) => solo('tedh', { tedh: { valor } });
ok(tedh('12345/20').estado === 'FICHA' && tedh('12345/20').valores.tipo === 'demanda' && tedh(' 012345 / 20 ').valores.valor === '12345/20', 'TEDH: n.º de demanda válido, normalizado');
ok(tedh('ecli:ce:echr:2020:0101jud001234520').valores.valor === 'ECLI:CE:ECHR:2020:0101JUD001234520' && tedh('ECLI:CE:ECHR:2020:0101JUD001234520').valores.tipo === 'ecli', 'TEDH: ECLI válido, en mayúsculas');
ok(tedh('').estado === 'NO_ADMITE' && /no se le envía/.test(es(tedh('').detalle)), 'TEDH vacío: NO_ADMITE, y dice que el texto no se envía');
for (const malo of ['Persona Inventada contra España', '12345/2020', '123', 'ECLI:EU:C:2020:1', 'C-29/25']) {
  ok(falta(tedh(malo), 'todas-tedh-valor') && tedh(malo).valores.valor === '', `TEDH: «${malo}» no vale (FALTAN_DATOS, sin devolver el valor)`);
}
ok([tedh('12345/20'), tedh(''), tedh('xx')].every((p) => !p.llamada && !p.args && !/protección/.test(JSON.stringify(p))), 'TEDH: ni llamada ni el texto general');

console.log('\n6c) TJUE: CELLAR con su propio campo, nunca el texto general');
const tjue = (valor, texto = 'Persona Inventada') => solo('tjue', { texto, tjue: { valor } });
for (const ref of ['C-29/25', 'c‑29 / 25', 'Asunto T-7/21', 'C-29/25 P', 'ECLI:EU:C:2025:123', 'eu:t:2025:5', '62025CJ0029', '62025cc0029']) {
  const p = tjue(ref);
  ok(p.llamada === 'tjueFicha' && p.args.referencia === ref && p.args.idioma === 'es' && p.args.tipo === '', `«${ref}» va a la ficha`);
}
const palabras = tjue('  cláusulas abusivas  ');
ok(palabras.llamada === 'tjueBuscar' && palabras.args.texto_es === 'cláusulas abusivas' && palabras.args.texto_en === '' && palabras.args.idioma === 'es' && palabras.args.limite === 15 &&
  !palabras.args.anio_desde && !palabras.args.tribunal && !palabras.args.tipo, 'palabras: búsqueda por título en castellano, sin filtros');
ok(falta(tjue(''), 'todas-tjue-valor') && falta(tjue('   '), 'todas-tjue-valor') && /Nunca un nombre de persona/.test(es(tjue('').detalle)), 'vacío: FALTAN_DATOS, aunque haya texto general');
for (const malo of ['C-29', 'c-29', 'asunto C-29', 'C 29/25', 'T-145', 'C-29/2025', 'X-29/25', '29/25', 'ECLI:CE:ECHR:2020:0101JUD001234520', 'C-29/25 y otra cosa', '32016R0679', 'ab']) {
  ok(falta(tjue(malo), 'todas-tjue-valor'), `«${malo}» no vale: FALTAN_DATOS, no se busca como palabras`);
}
for (const v of ['', 'C-29/25', 'hipoteca', 'xx/1']) {
  ok(!JSON.stringify(tjue(v)).includes('Persona'), `el texto general nunca aparece en el plan del TJUE («${v}»)`);
}
ok(!JSON.stringify(planBusqueda(entrada({ texto: 'Persona Inventada', fuentes: { tjue: true, tedh: true }, tedh: { valor: '' } }), HOY)).includes('Persona'), 'ni con TEDH a la vez');

// Ya no hay acceso a InfoCuria vacío en ninguna capa (solo el enlace al asunto de una resolución).
for (const f of ['../main.js', '../preload.js', '../renderer/app.js']) {
  ok(!/curiaAbrirNavegador|tjue:abrir-navegador|INFOCURIA_URL/.test(fs.readFileSync(path.join(__dirname, f), 'utf8')), `${f}: sin InfoCuria vacío`);
}
// Sin estilos en línea en el renderer: la CSP (`style-src 'self'`) los bloquea (prueba en Windows, 12/12/2026: índice del TJUE sin sangría).
{
  const app = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
  ok(!/\bstyle\s*:/.test(app) && !/style\s*=\s*["'`]/.test(app) && !/\.style\.\w+\s*=|setAttribute\(\s*['"]style/.test(app), 'renderer/app.js: ningún estilo en línea');
  const css = fs.readFileSync(path.join(__dirname, '../renderer/estilos.css'), 'utf8');
  ok([1, 2, 3, 4, 5, 6, 7, 8].every((n) => css.includes(`.lista .sangria-${n} `)), 'estilos.css: sangría del índice para los niveles 1 a 8');
}
// El renderer solo pide la autorización desde botones: nunca al lanzar la búsqueda.
const appJs = fs.readFileSync(path.join(__dirname, '../renderer/app.js'), 'utf8');
const unica = appJs.slice(appJs.indexOf('/* ---------- Búsqueda única'), appJs.indexOf('/* ---------- Ayuda'));
ok(appJs.match(/\.cendojSolicitar\(/g).length === 1, 'el renderer solo llama a cendojSolicitar desde pedirAutorizacion');
ok((unica.match(/pedirAutorizacion\(/g) || []).length === 1 && /onclick: \(\) => \{\s*todas\.cendojPedido = true;\s*pedirAutorizacion\(/.test(unica), 'en la búsqueda única, solo desde el botón del grupo del CENDOJ');

(async () => {
  console.log('\n7) ejecución');
  const pendientes = {};
  const llamadas = [];
  // `api` falso: cada llamada queda en suspenso hasta que la prueba la resuelve.
  const api = new Proxy({}, { get: (_t, nombre) => (args) => {
    llamadas.push(nombre);
    return new Promise((resolve, reject) => { (pendientes[nombre] = pendientes[nombre] || []).push({ resolve, reject, args }); });
  } });
  const tick = () => new Promise((r) => setImmediate(r));
  const dosFuentes = planBusqueda(entrada({ fuentes: { boe_estatal: true, ue: true, tc: true, cendoj: true } }), HOY);
  const vistos = [];
  const e1 = ejecutarBusqueda(dosFuentes, api, (g) => vistos.push(g));
  ok(llamadas.join() === 'buscar,ueBuscar,tcBuscar', 'lanza todas a la vez; el CENDOJ no llama a nada');
  ok(vistos.map((g) => g.estado).join() === 'PENDIENTE,PENDIENTE,PENDIENTE,FICHA', 'estado inicial de cada grupo');
  pendientes.buscar[0].resolve({ estado: 'OK', normas: [] });
  await tick();
  ok(vistos.at(-1).fuente === 'boe_estatal' && vistos.at(-1).estado === 'OK' && vistos.length === 5, 'una fuente lenta no retrasa a otra');
  pendientes.tcBuscar[0].reject(new Error('red cortada'));
  await tick();
  ok(vistos.at(-1).fuente === 'tc' && vistos.at(-1).estado === 'ERROR' && vistos.at(-1).detalle === 'red cortada' && vistos.length === 6, 'una excepción da ERROR solo en su grupo');

  const antes = vistos.length;
  const re = e1.reintentar('tc');
  ok(vistos.at(-1).estado === 'PENDIENTE' && llamadas.filter((x) => x === 'tcBuscar').length === 2 && vistos.length === antes + 1, 'Reintentar relanza solo ese grupo');
  pendientes.tcBuscar[1].resolve({ estado: 'SIN_RESULTADOS', detalle: 'nada en esas fechas' });
  await re;
  ok(vistos.at(-1).estado === 'SIN_RESULTADOS' && vistos.at(-1).detalle === 'nada en esas fechas', 'y conserva el detalle del manejador');
  await e1.reintentar('cendoj');
  ok(llamadas.length === 4, 'el CENDOJ no se puede «reintentar»: no tiene llamada');

  // Segunda búsqueda: lo que llegue de la primera se descarta.
  const nuevos = [];
  const e2 = ejecutarBusqueda(planBusqueda(entrada({ fuentes: { boe_estatal: true } }), HOY), api, (g) => nuevos.push(g));
  const n = vistos.length;
  pendientes.ueBuscar[0].resolve({ estado: 'OK', normas: [] });
  await e1.terminado;
  await e1.reintentar('tc');
  ok(vistos.length === n && nuevos.length === 1 && llamadas.length === 5, 'las respuestas y los reintentos de un lanzamiento viejo se descartan');
  pendientes.buscar[1].resolve({ estado: 'NO_RESUELTA', detalle: '404' });
  await e2.terminado;
  ok(nuevos.at(-1).estado === 'ERROR' && nuevos.at(-1).detalle === '404', 'cualquier otro estado del manejador es ERROR del grupo');
  const sincrono = [];
  await ejecutarBusqueda(dosFuentes.slice(0, 2), { buscar() { throw new Error('roto'); }, async ueBuscar() {} }, (g) => sincrono.push(g)).terminado;
  ok(sincrono.filter((g) => g.estado === 'ERROR').length === 2, 'ni una excepción inmediata ni una respuesta vacía rompen las demás');

  // Estados del TJUE que no son un fallo: se conservan con su respuesta; los de otras fuentes siguen siendo ERROR.
  const conTJUE = planBusqueda(entrada({ fuentes: { tjue: true, boe_estatal: true } }), HOY);
  for (const estado of ['NO_RESUELTA', 'AMBIGUA', 'IDIOMA_NO_DISPONIBLE', 'SIN_RESULTADOS', 'DATOS_NO_VALIDOS']) {
    const g = {};
    await ejecutarBusqueda(conTJUE, {
      async buscar() { return { estado }; },
      async tjueFicha() { return { estado, detalle: 'mensaje de la app', alternativas: [{ celex: '62025CJ0029' }] }; },
    }, (x) => { g[x.fuente] = x; }).terminado;
    ok(g.tjue.estado === estado && g.tjue.detalle === 'mensaje de la app' && g.tjue.respuesta.alternativas.length === 1, `TJUE ${estado}: se conserva con su mensaje`);
    ok(g.boe_estatal.estado === (estado === 'SIN_RESULTADOS' ? estado : 'ERROR'), `BOE ${estado}: como antes`);
  }
  const roto = {};
  await ejecutarBusqueda(conTJUE, { async buscar() {}, async tjueFicha() { return { estado: 'ERROR', detalle: 'CELLAR caído' }; } }, (x) => { roto[x.fuente] = x; }).terminado;
  ok(roto.tjue.estado === 'ERROR' && roto.tjue.detalle === 'CELLAR caído', 'TJUE ERROR sigue siendo ERROR');

  console.log('\n8) cada grupo con la fuente y el aviso de su manejador (regla 7)');
  const pedidas = [];
  const m = crearManejadores({
    ...nucleo,
    buscarNormas: async (p) => { pedidas.push(p); return []; },
    buscarNormasUE: async () => ({ idioma: 'es', normas: [] }),
    buscarSentenciasTC: async () => ({ sentencias: [], diasRevisados: 31, encontradas: 0, filtradoLocalPorTexto: true }),
    buscarNormativaEuskadi: async () => ({ totalItemsPeriodo: 0, totalPaginas: 0, normas: [] }),
    buscarBorme: async () => ({ actos: [], anuncios: [] }),
    fichaJurisprudenciaTJUE: async () => ({ estado: 'NO_RESUELTA' }),
  });
  const grupos = {};
  await ejecutarBusqueda(planBusqueda(entrada({ texto: '3/2018', ue: { idioma: 'en', texto_en: 'data' } }), HOY), m, (g) => { grupos[g.fuente] = g; }).terminado;
  ok(pedidas.length === 2 && pedidas.every((p) => p.numero_oficial === '3/2018' && !p.titulo) && pedidas.map((p) => p.ambito_codigo).join() === '1,2', 'N/AAAA llega al BOE como número oficial');
  const aviso = (f) => grupos[f].respuesta.aviso;
  ok(['boe_estatal', 'boe_autonomico', 'ue', 'tc', 'bopv', 'borme'].every((f) => grupos[f].estado === 'SIN_RESULTADOS' && grupos[f].respuesta.fuente && grupos[f].detalle), 'todos con fuente y detalle');
  // Fase 2 (idiomas): el aviso es una clave por fuente (texto en textos-es.js), nunca uno compartido.
  const claveAviso = (f) => aviso(f) && aviso(f).clave;
  ok(claveAviso('boe_estatal') === 'aviso.boe' && claveAviso('boe_autonomico') === 'aviso.boe', 'BOE: su aviso');
  ok(claveAviso('tc') === 'aviso.tc' && claveAviso('bopv') === 'aviso.bopv' && claveAviso('ue') === 'aviso.ue' && claveAviso('borme') === 'aviso.borme', 'TC, BOPV, UE y BORME: el suyo');
  ok(grupos.tjue.estado === 'NO_RESUELTA' && grupos.tjue.respuesta.fuente === nucleo.FUENTE_TJUE && claveAviso('tjue') === 'aviso.tjue' && grupos.tjue.respuesta.atribucion, 'TJUE: su fuente, su aviso y su atribución');
  ok(aviso('tjue') !== nucleo.AVISO_UE && aviso('tjue') !== aviso('ue'), 'el aviso del TJUE nunca es el de la normativa de la UE');
  ok(new Set(['boe_estatal', 'ue', 'tc', 'tjue', 'bopv', 'borme'].map(aviso)).size === 6, 'ningún aviso se repite entre fuentes');
  ok(!('respuesta' in grupos.cendoj) && !('respuesta' in grupos.tedh), 'CENDOJ y TEDH no tienen respuesta de ningún manejador');

  console.log(fallos ? `\n=== ${fallos} FALLO(S) ===` : '\n=== TODO CORRECTO ===');
  process.exit(fallos ? 1 : 0);
})();
