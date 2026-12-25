'use strict';
/**
 * Fase 2 (idiomas, 13/12/2026): los mensajes y avisos de la app viven en renderer/textos-es.js.
 *  1. Toda clave que usan manejadores.js, cendoj.js, cendoj-panel.js, main.js y la pantalla (renderer/, index.html y
 *     el menú de Mac) tiene texto en castellano.
 *  2. Los avisos de la app son uno por fuente y, en castellano, idénticos a los de la 1.0.0 (sacados del núcleo).
 *  3. «No legislación» en el TC, el BORME y el TJUE.
 *  4. Los mensajes del núcleo se reconocen (plantillas) y salen con las palabras de la persona; si no, sin tocar.
 *  5. El comprobador de «ninguna frase en las salidas» (test/pantalla.js) de verdad detecta frases.
 */
const fs = require('node:fs');
const path = require('node:path');
const nucleo = require('../../server/nucleo.js');
const I18N = require('../renderer/i18n.js');
const TEXTOS = require('../renderer/textos-es.js');
const man = require('../manejadores.js');
const cendoj = require('../cendoj.js');
const { problemasPantalla } = require('./pantalla.js');

let fallos = 0;
const ok = (c, m) => { if (!c) { fallos++; console.log('  FALLO: ' + m); } else console.log('  ok: ' + m); };
const es = (m) => I18N.crear('es', { es: TEXTOS }).mensaje(m);
const hay = (k) => Object.prototype.hasOwnProperty.call(TEXTOS, k);
const leer = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

console.log('1) Toda clave usada tiene texto en textos-es.js');
const usadas = new Set();
const fijas = (texto, re) => { for (const m of texto.matchAll(re)) usadas.add(m[1]); };
for (const f of ['manejadores.js', 'cendoj.js']) fijas(leer(f), /\bM\('([\w.]+)'/g);
fijas(leer('manejadores.js'), /\blinea\('([\w.]+)'/g);
for (const m of leer('manejadores.js').matchAll(/M\([\w.!]+ \? '([\w.]+)' : '([\w.]+)'/g)) { usadas.add(m[1]); usadas.add(m[2]); }
for (const f of ['main.js', 'cendoj-panel.js']) fijas(leer(f), /\btextos\('([\w.]+)'/g);
fijas(leer('renderer/app.js'), /\bt\('([\w.]+)'/g);
for (const f of ['renderer/app.js', 'renderer/busqueda-unica.js']) fijas(leer(f), /\bM\('([\w.]+)'/g);
fijas(leer('renderer/cendoj-campo.js'), /'(campo\.\w+)'/g);
fijas(leer('renderer/index.html'), /data-i18n(?:-aria-label)?="([\w.]+)"/g);
fijas(leer('menu-mac.js'), /'(menu\.\w+)'/g);
fijas(leer('renderer/busqueda-unica.js'), /'(plan\.\w+)'/g);
fijas(leer('renderer/app.js'), /'((?:ui|informe|tjue|escrito|boe|cendoj)\.[\w.]+)'/g);
// Claves que app.js compone con un estado: se enumeran con las listas que él mismo declara.
const app = leer('renderer/app.js');
const lista = (nombre) => [...new RegExp(`const ${nombre} = \\[([^\\]]*)\\]`).exec(app)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
lista('ESTADOS_CON_TITULO').forEach((e) => usadas.add(`ui.estado.${e}`));
lista('ESTADOS_TJUE_CON_TITULO').forEach((e) => usadas.add(`ui.estado_tjue.${e}`));
lista('ESTADOS_RESUMEN').forEach((e) => usadas.add(`ui.resumen.${e}`));
lista('ROTULOS_TEXTO').forEach((e) => usadas.add(`ui.rotulo.${e}`));
['NORMA_ANULADA', 'NORMA_DEROGADA', 'VIGENCIA_AGOTADA'].forEach((e) => usadas.add(`ui.ficha.figura.${e}`));
[...app.matchAll(/^    (\w+): '(?:aviso|ok|alerta)',$/gm)].forEach((m) => usadas.add(`ui.panel.${m[1]}`));
// Claves que se componen con una variable: se enumeran sus valores posibles.
['es', 'en'].forEach((l) => usadas.add(`idioma_ue.${l}`));
man._ESTADOS_CITA.forEach((e) => usadas.add(`estado_cita.${e}`));
Object.keys(nucleo.COMUNIDADES_AUTONOMAS).forEach((s) => usadas.add(`ccaa.${s}`));
['NORMA_ANULADA', 'NORMA_DEROGADA', 'VIGENCIA_AGOTADA'].forEach((e) => usadas.add(`estado_base.${e}`));
['sentencia', 'auto', 'conclusiones', 'ninguna'].forEach((x) => usadas.add(`tjue.falta.${x}`));
['TC_CONSULTABLE', 'NO_VERIFICADA_CENDOJ', 'NO_VERIFICADA_HUDOC'].forEach((x) => usadas.add(`juris.${x}`));
['por_ecli', 'nada_que_comparar'].forEach((x) => usadas.add(`tjue.cita.${x}`));
['tc.sin_resultados', 'tc.sin_resultados_filtro', 'borme.sin_resultados', 'borme.sin_resultados_provincia', 'comun.y',
  'nucleo.ue.idioma_no_disponible', 'nucleo.ue.idioma_no_disponible_consolidado',
  'nucleo.ue.articulo_no_encontrado_consolidado', 'nucleo.ue.articulo_no_encontrado_original'].forEach((k) => usadas.add(k));
const sinTexto = [...usadas].filter((k) => !hay(k));
ok(usadas.size > 250 && sinTexto.length === 0, `${usadas.size} claves usadas; sin texto: ${sinTexto.join(', ') || 'ninguna'}`);
// Un texto, o las dos formas del plural ({ one, other }).
const lleno = (v) => typeof v === 'string' && v.length > 0;
ok(Object.values(TEXTOS).every((v) => lleno(v) || (lleno(v.one) && lleno(v.other))), 'ningún texto vacío');
const sobran = Object.keys(TEXTOS).filter((k) => /^(ui|plan|campo|menu)\./.test(k) && !usadas.has(k));
ok(sobran.length === 0, `ninguna clave de pantalla sin usar: ${sobran.join(', ') || 'ninguna'}`);

console.log('\n2) Avisos de la app: uno por fuente e idénticos a los de la 1.0.0');
const esperado = {
  boe: nucleo.AVISO,
  bopv: nucleo.AVISO_EUSKADI,
  tc: nucleo.AVISO_TC,
  ue: nucleo.AVISO_UE.replace('usa el enlace "url_doue"', 'usa el enlace al Diario Oficial (DOUE)'),
  borme: nucleo.AVISO_BORME.replace('usa el PDF enlazado en "url_pdf"', 'usa el PDF enlazado (botón «Abrir PDF oficial»)'),
};
for (const [f, txt] of Object.entries(esperado)) ok(TEXTOS[`aviso.${f}`] === txt, `aviso.${f} igual que el que se veía`);
ok(/^Fuente: EUR-Lex, © Unión Europea/.test(TEXTOS['aviso.tjue']) && TEXTOS['aviso.tjue'] !== nucleo.AVISO_TJUE, 'aviso.tjue: el de la app, no el que lee Claude');
const avisos = ['boe', 'bopv', 'tc', 'ue', 'borme', 'tjue'].map((f) => TEXTOS[`aviso.${f}`]);
ok(new Set(avisos).size === 6, 'seis avisos distintos: ninguno compartido (regla 7)');
ok(!/url_doue/.test(TEXTOS['aviso.ue']) && !/"url_pdf"/.test(TEXTOS['aviso.borme']), 'UE y BORME: a la persona, sin nombres de campos');

console.log('\n3) «No legislación» (regla 8)');
for (const k of ['tipo.tc', 'tipo.tc_sentencia', 'tipo.borme', 'tipo.tjue']) ok(/no legislación/.test(TEXTOS[k]), `${k} lo dice`);
ok(TEXTOS['tipo.borme'] === nucleo.TIPO_BORME && TEXTOS['tipo.tjue'] === nucleo.TIPO_TJUE, 'BORME y TJUE: el mismo tipo que el núcleo');
ok(/no legislación/.test(TEXTOS['aviso.tjue']) && /no es legislación/.test(TEXTOS['informe.tjue_titulo']), 'TJUE: también en su aviso y en el informe');

console.log('\n4) Procedencias conocidas: las del núcleo');
const claves = man._CLAVE_DE_FUENTE;
ok(claves.get(nucleo.FUENTE_UE) === 'ue' && claves.get(nucleo.FUENTE_TJUE) === 'tjue' && claves.get(nucleo.FUENTE_BORME) === 'borme',
  'UE, TJUE y BORME: la clave sale de la misma procedencia que da el núcleo');
ok([...claves.values()].sort().join() === 'boe,bopv,borme,tc,tjue,ue', 'una clave por fuente consultada (CENDOJ y TEDH no pasan por el núcleo)');

console.log('\n5) Mensajes del núcleo -> mensajes de la app (castellano igual que en la 1.0.0)');
const fuenteNucleo = fs.readFileSync(path.join(__dirname, '..', '..', 'server', 'nucleo.js'), 'utf8');
// [texto del núcleo, clave esperada, texto que se veía en la app]. Solo con datos inventados.
const CASOS = [
  ['Hay 3 normas que encajan igual con "Ley 7/2001" y no elijo ninguna: añade el rango completo, el título o la comunidad autónoma (ver "alternativas").', 'nucleo.boe.ambigua'],
  ['La norma existe, pero no contiene ningún bloque que corresponda a "999". Revise la numeración.', 'nucleo.boe.articulo_no_encontrado'],
  ['No he localizado ninguna norma consolidada que corresponda a "Ley 9/2099". Puede que no esté consolidada en el BOE (p. ej. normativa autonómica no incluida) o que la referencia sea incorrecta.', 'nucleo.boe.no_resuelta'],
  ['No he localizado ninguna norma que corresponda a "Ley 9/2099" ni en el BOE ni en el BOPV (Open Data Euskadi). Puede ser de otra comunidad autónoma no integrada en este conector, o la referencia puede ser incorrecta.', 'nucleo.multifuente.no_resuelta'],
  ['El BOPV da como estado "Suspendida", que no se reconoce como "vigente" ni como derogada/anulada -- revísalo a mano en la URL antes de dar la norma por aplicable.', 'nucleo.bopv.estado_incierto'],
  ['La disposición existe, pero no se ha localizado un "Artículo 9" en su texto. Muchas disposiciones del BOPV no se numeran en artículos (van por apartados "Primero/Segundo..."); revísalo a mano en la URL.', 'nucleo.bopv.articulo_no_encontrado'],
  ['Esta redacción entra en vigor el 01/01/2099, aún no vigente hoy (13/12/2026).', 'nucleo.boe.aun_no_vigente'],
  ['No se ha podido comprobar en el BOE si esta norma ha cambiado (sin red). Se muestra la copia guardada el 01/12/2026, que puede no recoger modificaciones posteriores: no la des como la redacción vigente hoy sin volver a consultarla con conexión.', 'nucleo.boe.sin_comprobar'],
  ['No se ha podido comprobar en el BOE si esta norma ha cambiado. Se muestra la copia guardada, que puede no recoger modificaciones posteriores: no la des como la redacción vigente hoy sin volver a consultarla con conexión.', 'nucleo.boe.sin_comprobar'],
  ['La versión 02016R0679-20160504 no tiene articulado (lo habitual cuando el acto ya está derogado): se muestra la última versión con texto.', 'nucleo.ue.aviso_version'],
  ['El acto existe, pero su texto consolidado no tiene ningún artículo "999" (tiene 99 artículos).', 'nucleo.ue.articulo_no_encontrado_consolidado'],
  ['CELLAR no tiene título en inglés para este acto.', 'nucleo.ue.sin_titulo_idioma'],
  ['Esos días el BORME no trae índice alfabético: sus actos inscritos no se han revisado. Indica la provincia para buscarlos.', 'nucleo.borme.nota_indice'],
  ['texto consolidado', 'nucleo.ue.version_consolidada'],
  ['Se ha comprobado el artículo, pero no el apartado, párrafo o inciso citado ("14, párrafo segundo").', 'nucleo.apartado.no_comprobado'],
  ['El artículo existe, pero en su texto no se ha localizado lo citado ("14.9"). Revisa el apartado o la letra leyendo el artículo.', 'nucleo.apartado.no_localizado'],
  ['El artículo existe, pero lo citado ("52 d)") consta en su texto como derogado, suprimido o sin contenido.', 'nucleo.apartado.sin_contenido'],
  ['El escrito cita los artículos 14 a 16: se comprueban solo el primero y el último, no los intermedios.', 'nucleo.rango.extremos'],
  ['El escrito cita el artículo 9 y los siguientes: solo se comprueba el 9.', 'nucleo.rango.siguientes'],
  ['Junto a esta cita el escrito no nombra la norma, así que no se ha podido comprobar. Mira a qué ley se refiere.', 'nucleo.sin_norma'],
];
for (const [txt, clave] of CASOS) {
  const m = man._deNucleo(txt);
  ok(m.clave === clave && es(m) === txt, `${clave}: reconocido y, en castellano, el mismo texto`);
}
// Los que antes reescribía `paraPersona` (núcleo -> palabras de la persona).
const PERSONA = [
  ['CELLAR no tiene el texto consolidado de 32016R0679 en inglés. Puedes pedirlo en castellano ("es").', 'nucleo.ue.idioma_no_disponible_consolidado',
    'CELLAR no tiene el texto consolidado de 32016R0679 en inglés. Puedes probar en castellano.'],
  ['CELLAR no tiene el texto de 32016R0679 en castellano. Puedes pedirlo en inglés ("en").', 'nucleo.ue.idioma_no_disponible',
    'CELLAR no tiene el texto de 32016R0679 en castellano. Puedes probar en inglés.'],
  ['CELLAR no devuelve articulado para 32016R0679 en castellano. Consulta el DOUE ("url_doue").', 'nucleo.ue.sin_texto',
    'CELLAR no devuelve articulado para 32016R0679 en castellano. Consulta el DOUE.'],
  ['version_desde es la fecha de la versión consolidada que rige hoy, no necesariamente la fecha en que cambió este artículo.', 'nucleo.ue.nota_consolidada',
    'La fecha indicada es la de la versión consolidada que rige hoy, no necesariamente la fecha en que cambió este artículo.'],
  ['No hay versión consolidada: es el texto tal como se publicó, sin las modificaciones posteriores que pueda haber (ver "modificada_por" en ue_ficha_norma).', 'nucleo.ue.nota_original',
    'No hay versión consolidada: es el texto tal como se publicó, sin las modificaciones posteriores que pueda haber (ver «Modificada por» en la ficha del acto).'],
];
for (const [txt, clave, persona] of PERSONA) {
  const m = man._deNucleo(txt);
  ok(m.clave === clave && es(m) === persona, `${clave}: con las palabras de la persona`);
}
// El núcleo no cambia (la .mcpb 1.8.1 está publicada), pero si cambiara una frase, la plantilla dejaría de reconocerla.
for (const [txt] of [...CASOS, ...PERSONA]) {
  const fijo = txt.split(/"|\d/)[0].slice(0, 20);
  ok(fuenteNucleo.includes(fijo), `el núcleo sigue diciendo «${fijo}…»`);
}
const raro = man._deNucleo('Mensaje del núcleo que la app no conoce.');
ok(raro.clave === 'nucleo.texto' && es(raro) === 'Mensaje del núcleo que la app no conoce.', 'sin plantilla: el texto va como dato, sin reescribir');

console.log('\n6) El comprobador de salidas detecta frases y claves sin texto');
ok(problemasPantalla({ estado: 'ERROR', detalle: 'Una frase.' }).length === 1, 'una frase en «detalle»');
ok(problemasPantalla({ aviso: { clave: 'aviso.inventado' } }).length === 1, 'una clave sin texto');
ok(problemasPantalla({ avisos: { boe: 'Aviso suelto' } }).length === 1, 'un aviso en texto dentro de «avisos»');
ok(problemasPantalla({ estado: 'OK', analisis: { referencias: [{ detalle: 'dato del BOE' }] }, aviso: { clave: 'aviso.boe' } }).length === 0, 'los datos de la fuente no cuentan');

console.log('\n7) CENDOJ: mensajes con clave');
let n = 0;
const control = cendoj.crearControlCendoj({ abrirPanel: async () => { n++; }, registrar: () => {}, ahora: () => 1e12, generarToken: () => 'tok' });
const salidasCendoj = [
  control.solicitar({ numero: 'x', organo: 'TS' }),
  control.solicitar({ numero: '12/2001', organo: 'XX' }),
  control.solicitar({ numero: '12/2001', organo: 'TS' }),
  control.anotar({ cita: '', verificada: true }),
  control.anotar({ cita: 'STS 99999/2001', verificada: true, roj: 'raro' }),
  control.anotar({ cita: 'STEDH inventada', verificada: true, ecli: 'malo', fuente: 'tedh' }),
];
ok(salidasCendoj.flatMap((r) => problemasPantalla(r)).length === 0, 'solicitar y anotar: solo claves con texto');
ok(cendoj.validarNumeroResolucion('0/2001').detalle.clave === 'cendoj.numero_cero', 'validación del número con clave');
(async () => {
  const r = await control.responder({ token: 'tok', autorizar: false });
  ok(r.estado === 'NO_AUTORIZADA' && r.detalle.clave === 'cendoj.no_autorizada' && problemasPantalla(r).length === 0 && n === 0, 'responder: clave y nada abierto');

  console.log('\n8) Formatos del idioma (i18n.mensaje)');
  const en = I18N.crear('en', { es: TEXTOS, en: { 'comun.y': 'and' } });
  ok(es({ mes_anio: [2024, 3] }) === 'marzo de 2024' && en.mensaje({ mes_anio: [2024, 3] }) === 'March 2024', 'mes y año');
  ok(es({ lista: ['tipo', 'fecha', 'ECLI'] }) === 'tipo, fecha y ECLI' && en.mensaje({ lista: ['a', 'b'] }) === 'a and b', 'listas con la conjunción del idioma');
  ok(es({ numero: 200000 }) === '200.000' && es({ partes: ['a', '', 'b'], sep: ', ' }) === 'a, b', 'números y piezas');
  ok(I18N.crear('gl', { es: TEXTOS }).mensaje({ clave: 'aviso.boe' }) === TEXTOS['aviso.boe'], 'sin esa clave en la tabla: el castellano (respaldo)');
  // Fase 4: con las tablas reales, cada idioma dice su propio aviso (traducido), nunca el castellano.
  const tablas = { es: TEXTOS, gl: require('../renderer/textos-gl.js'), en: require('../renderer/textos-en.js') };
  for (const l of ['gl', 'en']) {
    const aviso = I18N.crear(l, tablas).mensaje({ clave: 'aviso.boe' });
    ok(aviso === tablas[l]['aviso.boe'] && aviso !== TEXTOS['aviso.boe'] && /181\/2008/.test(aviso), `aviso.boe en ${l}: traducido, con su RD 181/2008`);
  }

  console.log(fallos ? `\n=== ${fallos} FALLO(S) ===` : '\n=== TODO CORRECTO ===');
  process.exit(fallos ? 1 : 0);
})();
