// Fallos de la revisión de la extensión antes de la 1.8.2 (25/12/2026), fase R3: recorte y resumen del escrito,
// avisos y procedencia, lectura de artículos y textos para el modelo. Sin red: arranca el servidor real por stdio
// con un `https.request` simulado y normas inventadas.
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');
let fallos = 0;
const ok = (c, m) => { console.log(`  ${c ? 'ok ' : 'FALLO'} ${m}`); if (!c) fallos++; };

// La red simulada. FALLA: regex de «host+ruta» que da error de conexión.
const RED = `
const https = require('node:https');
const { EventEmitter } = require('node:events');
const art = (n) => '<bloque id="a' + n + '" tipo="precepto" titulo="Artículo ' + n + '"><version fecha_publicacion="20000101" fecha_vigencia="20000101"><p>Artículo ' + n + '.</p><p>1. Uno.</p><p>a) Letra inventada.</p><p>b) Otra.</p><p>2. Dos.</p></version></bloque>';
const TEXTO = '<response><data><texto>' + Array.from({ length: 70 }, (_, i) => art(i + 1)).join('') + '</texto></data></response>';
const EXTRA = { 'BOE-A-2000-323': { estatus_anulacion: 'S' }, 'BOE-A-1995-25444': { vigencia_agotada: 'S' } };
https.request = (o, cb) => {
  const u = o.host + o.path;
  const req = new EventEmitter();
  req.destroy = (e) => { if (e) req.emit('error', e); };
  req.end = () => setImmediate(() => {
    if (process.env.FALLA && new RegExp(process.env.FALLA).test(u)) return req.emit('error', new Error('getaddrinfo ENOTFOUND ' + o.host));
    const id = (/\\/id\\/([^/]+)\\//.exec(o.path) || [])[1];
    let body = '{"data":[]}';
    if (o.host === 'api.github.com') body = '{"tag_name":"v99.0.0"}';
    else if (o.host === 'publications.europa.eu') body = '{"results":{"bindings":[]}}';
    else if (o.path.endsWith('/texto')) body = TEXTO;
    else if (o.path.endsWith('/metadatos')) body = JSON.stringify({ data: [{ identificador: id, titulo: 'Norma inventada ' + id, rango: { texto: 'Ley' }, fecha_actualizacion: '20260101T000000Z', fecha_vigencia: '20000101', ...EXTRA[id] }] });
    const res = new EventEmitter();
    res.statusCode = 200; res.headers = {}; res.complete = true; res.setEncoding = () => {};
    cb(res);
    setImmediate(() => { res.emit('data', body); res.emit('end'); });
  });
  return req;
};
`;

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'boe-r3-test-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const RUTA_RED = path.join(TMP, 'red.js');
fs.writeFileSync(RUTA_RED, RED);

/** Arranca el servidor, hace las llamadas en orden y devuelve sus respuestas ya leídas. */
function servidor(llamadas, { casa = 'casa', env = {}, espera = 0 } = {}) {
  const HOME = path.join(TMP, casa);
  fs.mkdirSync(HOME, { recursive: true });
  const srv = spawn('node', ['--require', RUTA_RED, path.join(RAIZ, 'server', 'index.js')], {
    env: { ...process.env, HOME, USERPROFILE: HOME, BOE_CONSOLIDADA_SIN_AVISO_ACTUALIZACION: '1', ...env }, stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = '';
  const pendientes = new Map();
  srv.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (pendientes.has(m.id)) pendientes.get(m.id)(m);
    }
  });
  let seq = 0;
  const pedir = (method, params) => new Promise((res, rej) => {
    const id = ++seq;
    const t = setTimeout(() => rej(new Error('sin respuesta a ' + method)), 20000);
    pendientes.set(id, (m) => { clearTimeout(t); res(m); });
    srv.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  return (async () => {
    try {
      await pedir('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
      if (espera) await new Promise((r) => setTimeout(r, espera));
      const out = [];
      for (const [nombre, args] of llamadas) {
        const r = nombre === 'tools/list' ? await pedir(nombre) : await pedir('tools/call', { name: nombre, arguments: args });
        out.push(nombre === 'tools/list' ? r.result.tools : JSON.parse(r.result.content[0].text));
      }
      return out;
    } finally {
      srv.kill();
    }
  })();
}

const escrito = (n) => Array.from({ length: n }, (_, i) => `El art. ${i + 1} CE.`).join(' ');
const suma = (r) => Object.values(r.resumen).reduce((a, b) => a + b, 0);
const BOE = 'BOE · legislación consolidada';
const EUSKADI = 'Open Data Euskadi · BOPV (Gobierno Vasco)';
const UE = 'Oficina de Publicaciones de la UE · CELLAR (EUR-Lex)';
const TJUE = 'Oficina de Publicaciones de la UE · CELLAR (jurisprudencia del TJUE)';

(async () => {
  console.log('\nA9) Un escrito con más citas que el tope lo dice');
  let [a, b, c] = await servidor([
    ['boe_verificar_escrito', { texto: escrito(40) }],
    ['boe_verificar_escrito', { texto: escrito(40), maximo: 60 }],
    ['boe_verificar_escrito', { texto: escrito(70), maximo: 60 }],
  ]);
  ok(a.citas_detectadas === 40 && a.citas_comprobadas === 25 && a.detalle.length === 25 && a.resumen.sin_revisar === 15, `total y comprobadas (${a.citas_detectadas}/${a.citas_comprobadas})`);
  ok(/las 15 restantes NO se han revisado/.test(a.aviso_recorte) && /"maximo"/.test(a.aviso_recorte), 'aviso de recorte');
  ok(suma(a) === 40 && suma(b) === 40 && !b.aviso_recorte && b.resumen.sin_revisar === 0, 'los contadores suman el total; sin recorte no hay aviso');
  ok(c.citas_detectadas === 70 && /Divide el escrito/.test(c.aviso_recorte) && !/"maximo"/.test(c.aviso_recorte) && suma(c) === 70, 'con el tope máximo pide dividir');

  console.log('\nB10) Cada estado suma en un contador');
  [a] = await servidor([['boe_verificar_escrito', { texto: 'El art. 1 LEC. El art. 2 CP. El art. 3 CE. El art. 999 CE. El art. 4.9 CE.' }]]);
  ok(a.resumen.normas_anuladas === 1 && a.resumen.vigencia_agotada === 1 && a.resumen.correctas === 1 && a.resumen.articulos_inexistentes === 1 && a.resumen.apartados_a_revisar === 1, JSON.stringify(a.resumen));
  ok(suma(a) === a.citas_detectadas && a.resumen.otros === 0, 'suma el total, sin «otros»');
  const nucleo = fs.readFileSync(path.join(RAIZ, 'server', 'nucleo.js'), 'utf8');
  const tabla = /const CONTADORES_ESCRITO = \{[\s\S]*?\n\};/.exec(nucleo)[0];
  const sinContador = ['OK', 'NORMA_VIGENTE', 'NORMA_DEROGADA', 'NORMA_NO_VIGENTE', 'NORMA_ANULADA', 'VIGENCIA_AGOTADA', 'ESTADO_INCIERTO', 'SIN_TEXTO', 'SIN_ESTRUCTURA', 'IDIOMA_NO_DISPONIBLE', 'NO_RESUELTA', 'AMBIGUA', 'ARTICULO_NO_ENCONTRADO', 'ARTICULO_SIN_CONTENIDO', 'APARTADO_A_REVISAR', 'AUN_NO_VIGENTE', 'TEXTO_SIN_COMPROBAR', 'DISCREPANCIA', 'ERROR'].filter((e) => !tabla.includes(`'${e}'`));
  ok(sinContador.length === 0, `todos los estados tienen contador${sinContador.length ? ' (faltan ' + sinContador.join(', ') + ')' : ''}`);

  console.log('\nB2) El aviso de versión nueva no pisa el de texto sin comprobar');
  await servidor([['boe_verificar_cita', { norma: 'CE', articulo: '1' }]], { casa: 'b2' });
  [a] = await servidor([['boe_verificar_cita', { norma: 'CE', articulo: '1' }]], { casa: 'b2', env: { FALLA: 'metadatos', BOE_CONSOLIDADA_SIN_AVISO_ACTUALIZACION: '' }, espera: 500 });
  ok(a.estado === 'TEXTO_SIN_COMPROBAR' && /copia/i.test(a.aviso_actualizacion) && !/versión nueva/.test(a.aviso_actualizacion), `aviso_actualizacion es el del texto (${a.estado})`);
  ok(/versión nueva/.test(a.aviso_version_nueva || ''), 'el de versión nueva va en su campo');

  console.log('\nB3) Cada respuesta y cada error con la procedencia de su fuente');
  [a, b, c] = await servidor([
    ['boe_verificar_cita', { norma: 'C-99/46' }],
    ['boe_verificar_cita', { norma: 'CE', articulo: '1' }],
    ['boe_verificar_escrito', { texto: 'El art. 1 CE. El Reglamento (UE) 2046/1. La Orden de 4 de mayo de 2046. El asunto C-99/46.' }],
  ]);
  ok(a.fuente === TJUE && !/Texto consolidado del BOE/.test(a.aviso) && /TJUE|Unión Europea/.test(a.aviso), 'una cita del TJUE no lleva el aviso del BOE');
  ok(/Texto consolidado del BOE/.test(b.aviso), 'la del BOE, el suyo');
  const fuentes = c.detalle.map((d) => d.fuente);
  ok(fuentes.every((f) => f.split(' + Open').every(Boolean)) && c.avisos[BOE] && c.avisos[UE] && c.avisos[EUSKADI] && c.avisos[TJUE], `avisos de cada fuente (${Object.keys(c.avisos).length})`);
  ok(/"avisos"/.test(c.nota) && !/lleva el aviso de su propia fuente/.test(c.nota), 'la nota dice dónde están');
  const errores = await servidor([
    ['euskadi_texto_norma', { id: '2046/5/1' }],
    ['ue_ficha_norma', { norma: 'Reglamento (UE) 2016/1' }],
    ['ue_ficha_jurisprudencia', { referencia: 'C-99/46' }],
    ['boe_tc_texto_sentencia', { id: 'BOE-A-2046-1' }],
    ['boe_ficha_norma', { id: 'BOE-A-2046-1' }],
    ['boe_verificar_cita', { norma: 'Reglamento (UE) 2016/1' }],
    ['boe_verificar_cita', { norma: 'C-99/46' }],
    ['boe_verificar_cita', { norma: 'Orden de 4 de mayo de 2046' }],
    ['boe_verificar_escrito', { texto: 'El Reglamento (UE) 2016/1. El asunto C-99/46. La Orden de 4 de mayo de 2046.' }],
  ], { casa: 'b3', env: { FALLA: 'europa|euskadi|diario_boe|BOE-A-2046' } });
  const esperadas = [EUSKADI, UE, TJUE, 'BOE · sumario diario (Tribunal Constitucional)', BOE, UE, TJUE, EUSKADI];
  esperadas.forEach((f, i) => ok(errores[i].error && errores[i].fuente === f, `error ${i + 1}: ${f}${errores[i].fuente === f ? '' : ' -> ' + JSON.stringify(errores[i]).slice(0, 150)}`));
  ok(errores[8].detalle.map((d) => d.fuente).sort().join() === [EUSKADI, TJUE, UE].sort().join() && errores[8].detalle.every((d) => d.estado === 'ERROR'), 'las citas con error del escrito, cada una con su fuente');

  console.log('\nB6) boe_texto_articulo lee lo mismo que boe_verificar_cita');
  [a, b, c] = await servidor([
    ['boe_texto_articulo', { id: 'BOE-A-1978-31229', articulo: '52 a)' }],
    ['boe_texto_articulo', { id: 'BOE-A-1978-31229', articulo: '52.9' }],
    ['boe_texto_articulo', { id: 'BOE-A-1978-31229', articulo: '9, 10 y 11' }],
  ]);
  ok(a.bloque === 'a52' && a.coincidencia === 'exacta' && !a.aviso_apartado, `«52 a)» (${a.bloque || a.error})`);
  ok(b.bloque === 'a52' && /no se ha localizado/.test(b.aviso_apartado || ''), 'un apartado que no está se avisa');
  ok(c.bloque === 'a9' && /solo se ha comprobado el 9/.test(c.aviso_rango || ''), 'varios artículos: se lee el primero y se dice');

  console.log('\nB14) Los textos para el modelo nombran los estados y campos');
  const [tools] = await servidor([['tools/list']]);
  const d = (n) => tools.find((t) => t.name === n).description;
  const faltan = (texto, lista) => lista.filter((x) => !texto.includes(x));
  const ESTADOS = ['APARTADO_A_REVISAR', 'ARTICULO_SIN_CONTENIDO', 'AUN_NO_VIGENTE', 'NORMA_ANULADA', 'VIGENCIA_AGOTADA', 'ESTADO_INCIERTO'];
  const AVISOS = ['aviso_apartado', 'aviso_articulo', 'aviso_rango', 'aviso_vigencia', 'aproximada'];
  const DE_UE = ['aviso_version', 'version_comprobada', 'TEXTO_SIN_COMPROBAR'];
  for (const [n, lista] of [['boe_verificar_cita', [...ESTADOS, ...AVISOS, ...DE_UE]], ['boe_verificar_escrito', [...ESTADOS, ...AVISOS, ...DE_UE, 'aviso_recorte', 'TJUE', 'Unión Europea']],
    ['boe_texto_articulo', ['sin_contenido', 'aviso_apartado', 'aviso_articulo', 'aviso_rango', 'aproximada']], ['euskadi_verificar_cita', ['ESTADO_INCIERTO']]]) {
    const f = faltan(d(n), lista);
    ok(f.length === 0, `${n}${f.length ? ': faltan ' + f.join(', ') : ''}`);
  }
  const f = faltan(fs.readFileSync(path.join(RAIZ, 'Texto_para_Claude_Desktop.txt'), 'utf8'), [...ESTADOS, ...AVISOS, ...DE_UE, 'aviso_recorte', 'UE y TJUE']);
  ok(f.length === 0, `texto del proyecto${f.length ? ': faltan ' + f.join(', ') : ''}`);

  console.log(fallos ? `\n=== ${fallos} FALLOS ===` : '\n=== TODO CORRECTO ===');
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
