// Citas con letra, apartado, rango o disposición, y artículos que el BOE titula con palabras (revisión del 25/12/2026).
// Sin red, con transporte falso y textos inventados.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const m = require('../server/nucleo.js');

let fallos = 0;
const ok = (cond, msg) => { console.log(`  ${cond ? 'ok ' : 'FALLO'} ${msg}`); if (!cond) fallos++; };
const igual = (a, b, msg) => ok(a === b, `${msg}${a === b ? '' : ` -> dio «${a}», se esperaba «${b}»`}`);

const bloque = (id, titulo, parrafos) => `<bloque id="${id}" tipo="precepto" titulo="${titulo}"><version id_norma="X" fecha_publicacion="20000101" fecha_vigencia="20000101">${parrafos.map((p) => `<p>${p}</p>`).join('')}</version></bloque>`;
const TEXTO = [
  bloque('a14', 'Artículo\u00a014', ['Artículo 14. Uno.', '1. Primero inventado.', '2. Segundo inventado:', 'a) Letra a.', 'b) Letra b.', '3. Tercero:', 'a) Otra a.', 'c) Otra c.']),
  bloque('a15', 'Artículo 15', ['Artículo 15. Sin numerar.', 'Un párrafo.', 'Otro párrafo.']),
  bloque('a16', 'Artículo 16', ['Artículo 16.', '1. Lista:', '1.º Primera.', '2.º Segunda.', '2. Final.']),
  bloque('a52', 'Artículo 52', ['Artículo 52. Letras.', 'a) Una.', 'b) Dos.', 'c) Tres.', 'd) (Derogada)', 'Se deroga la letra e) por una ley inventada.']),
  bloque('a20', 'Artículo 20', ['Artículo 20.', 'Uno. Exentas:', '1.º Primera.', '18.º Decimoctava:', 'a) Una.', 'Dos. Otra cosa.']),
  bloque('a160', 'Artículo 160', ['Artículo 160.', '1. Texto.']),
  bloque('a1902', 'Art 1902', ['Artículo 1902.', 'Texto inventado.']),
  bloque('a1903', 'Art 1903', ['Artículo 1903.', 'Texto inventado.']),
  bloque('dau', 'Disposición adicional primera', ['Disposición adicional primera.', '1. Texto.']),
  bloque('dat', 'Disposición adicional vigesimotercera', ['Texto.']),
  bloque('dab', 'Disposición adicional vigésima primera bis', ['Texto.']),
  bloque('ddu', 'Disposición derogatoria única', ['Texto.']),
  bloque('dt3', 'Disposición transitoria tercera', ['Texto.']),
].join('');
const PALABRAS = [
  bloque('a5', 'Artículo quinto', ['Artículo quinto.', '1. Texto.']),
  bloque('a5b', 'Artículo quinto bis', ['Texto.']),
  bloque('a22', 'Artículo veintidós', ['Texto.']),
  bloque('a22q', 'Artículo veintidós quáter', ['Texto.']),
  bloque('a101', 'Artículo ciento uno', ['Texto.']),
  bloque('ax', 'Artículos ciento siete a ciento cuarenta y ocho', ['Sin contenido.']),
  bloque('a234', 'Artículo doscientos treinta y cuatro', ['Texto.']),
].join('');
const json = (o) => ({ status: 200, headers: {}, body: JSON.stringify(o) });
m.configurar({
  cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'boe-citas-test-')),
  transporte: async ({ path: ruta }) => {
    const id = (/\/id\/([^/]+)\//.exec(ruta) || [])[1];
    if (ruta.endsWith('/texto')) return { status: 200, headers: {}, body: `<response><data>${id === 'BOE-A-1985-12666' ? PALABRAS : TEXTO}</data></response>` };
    if (ruta.endsWith('/metadatos')) return json({ data: [{ identificador: id, titulo: `Norma ${id}`, rango: { texto: 'Ley' }, fecha_actualizacion: '20260101T000000Z' }] });
    return json({ data: '' });
  },
});

const citas = (t) => m.extraerCitas(t).map((c) => c.cita).join(' | ');
const una = async (t) => (await m.verificarEscrito(t, { maximo: 40 })).detalle;
const estado = async (t) => (await una(t)).map((d) => d.estado).join(',');

(async () => {
  console.log('\n1) La letra no se come el nombre de la norma');
  igual(citas('art. 52 c) del ET'), 'art. 52 c) ET', 'letra con paréntesis');
  igual(citas('artículo 54.2.b) del Estatuto de los Trabajadores'), 'art. 54.2.b) Estatuto de los Trabajadores', 'letra tras punto');
  igual(citas('el art. 54.2.b ET'), 'art. 54.2.b ET', 'letra sin paréntesis');
  igual(citas('el art. 52 c del ET'), 'art. 52 c ET', 'letra suelta');
  igual(citas('artículo 6.1 f) del Reglamento (UE) 2016/679'), 'art. 6.1 f) Reglamento UE 2016/679', 'acto de la UE');
  igual(citas('artículo 22.2, letra a), de la Ley 39/2015, de 1 de octubre'), 'art. 22.2, letra a) Ley 39/2015, de 1 de octubre', '«letra a)»');
  igual(citas('artículo 14, apartado 2, párrafo segundo, de la LPAC'), 'art. 14, apartado 2, párrafo segundo LPAC', 'apartado y párrafo');
  igual(citas('art. 14.2 a) y b) LPAC'), 'art. 14.2 a) y b) LPAC', 'dos letras');
  igual(citas('arts. 52 c) y 54 del ET'), 'art. 52 c) ET | art. 54 ET', 'letra dentro de una enumeración');
  igual(citas('art. 20.Uno.18.º a) LIVA'), 'art. 20.Uno.18.º a) LIVA', 'numeración con palabras');
  igual(citas('art. 517.2.9.º LEC'), 'art. 517.2.9.º LEC', 'ordinal');
  igual(citas('conforme al artículo 14. La empresa a) no pagó'), 'art. 14', 'el punto y seguido sigue cortando');
  igual(citas('el art. 14 a la vista de la Ley 39/2015'), 'art. 14 | Ley 39/2015', 'la preposición «a» no es una letra ni una norma');
  ok(!m.extraerCitas('el art. 14 a la vista de la Ley 39/2015')[0].subdivision, 'y no queda como subdivisión');

  console.log('\n2) Enumeraciones, rangos y «siguientes»');
  igual(citas('arts. 1.902 y 1.903 CC'), 'art. 1.902 CC | art. 1.903 CC', 'punto de millares en una enumeración');
  igual(citas('arts. 5 o 6 del ET'), 'art. 5 ET | art. 6 ET', 'enumeración con «o»');
  igual(citas('los artículos 14 a 160 de la Ley 39/2015'), 'art. 14 (de «14 a 160») Ley 39/2015 | art. 160 (de «14 a 160») Ley 39/2015', 'rango: los dos extremos');
  igual(citas('arts. 14-16 LPAC'), 'art. 14 (de «14-16») LPAC | art. 16 (de «14-16») LPAC', 'rango con guion');
  igual(citas('en el art. 14 a 30 días de la Ley 39/2015').includes('30'), false, 'una cantidad no es un rango');
  igual(citas('arts. 9 y ss. de la LOPJ'), 'art. 9 y ss. LOPJ', '«y ss.»');
  igual(citas('el art. 24.1 CE y el 120.3 CE'), 'art. 24.1 CE | art. 120.3 CE', 'segundo artículo sin «art.»');
  igual(citas('el art. 24.1 CE y el 15 de marzo de 2020'), 'art. 24.1 CE', 'una fecha no es un artículo');
  igual(citas('el art. 24.1 CE y el 30 de los trabajadores'), 'art. 24.1 CE', 'sin norma conocida detrás, no se toma');
  let d = await una('los artículos 14 a 160 de la LPAC');
  ok(d.length === 2 && d.every((x) => x.estado === 'OK' && /solo el primero y el último/.test(x.aviso_rango)), 'el rango avisa de que no se miran los intermedios');
  d = await una('arts. 14 y siguientes de la LPAC');
  ok(d[0].estado === 'OK' && /solo se comprueba el 14/.test(d[0].aviso_rango), '«y siguientes» avisa');

  igual(citas('art. 5 de la Ley 39/2015 y 6 de la Ley 40/2015'), 'art. 5 Ley 39/2015 | art. 6 Ley 40/2015', 'segundo artículo sin «art.» ni «el»');
  igual(citas('art. 24.2 C.E. y art. 517 L.E.C.'), 'art. 24.2 CE | art. 517 LEC', 'siglas con puntos');
  igual(citas('Infringe el art. 24 C.E. La Ley 39/2015 no'), 'art. 24 CE | Ley 39/2015', 'siglas con puntos al final de la frase');
  igual(citas('artículo 211-5 de la Ley 25/2010'), 'art. 211-5 Ley 25/2010', 'numeración con guion (Cataluña)');
  igual(citas('D. Antonio G. B. y el art. 3 CC'), 'art. 3 CC', 'unas iniciales no son una sigla');
  const t0 = Date.now();
  citas('art. 5' + ' '.repeat(190000) + 'x');
  ok(Date.now() - t0 < 1000, `190.000 espacios seguidos no paran la aplicación (${Date.now() - t0} ms)`);

  console.log('\n3) El apartado citado se busca en el texto del artículo');
  igual(await estado('art. 14.2 b) LPAC'), 'OK', 'apartado y letra que existen');
  igual(await estado('art. 14.2 c) LPAC'), 'APARTADO_A_REVISAR', 'la letra c) es del apartado 3, no del 2');
  igual(await estado('art. 14.9 LPAC'), 'APARTADO_A_REVISAR', 'apartado que no existe');
  igual(await estado('art. 52 c) LPAC'), 'OK', 'letra sin apartado');
  igual(await estado('art. 52 e) LPAC'), 'APARTADO_A_REVISAR', 'una letra nombrada solo en una nota no cuenta');
  d = await una('art. 52 d) LPAC');
  ok(d[0].estado === 'APARTADO_A_REVISAR' && /derogad/.test(d[0].detalle), 'letra derogada: se dice');
  igual(await estado('art. 16.1.2.º LPAC'), 'OK', 'ordinal dentro del apartado');
  igual(await estado('art. 20.Uno.18.º a) LPAC'), 'OK', 'Uno / 18.º / a)');
  d = await una('art. 15.2 LPAC');
  ok(d[0].estado === 'OK' && /no el apartado/.test(d[0].aviso_apartado), 'artículo sin numerar: correcto, con aviso de que no se comprueba');
  d = await una('art. 14, párrafo segundo, LPAC');
  ok(d[0].estado === 'OK' && /no el apartado/.test(d[0].aviso_apartado), 'un párrafo no se comprueba, y se dice');
  d = await una('la letra b) del artículo 14.2 de la LPAC');
  ok(d[0].estado === 'OK' && !d[0].aviso_apartado, 'letra delante del artículo');
  igual(await estado('la letra z) del artículo 14.2 de la LPAC'), 'APARTADO_A_REVISAR', 'letra inexistente delante del artículo');
  d = await una('art. 14 LPAC');
  ok(d[0].estado === 'OK' && !d[0].aviso_apartado && !d[0].aviso_rango, 'sin apartado no hay aviso');
  igual(await estado('art. 1.902 CC'), 'OK', '1.902 no es el apartado 902');
  let r = await m.verificarCitaMultifuente('LPAC', '14.2 b)');
  ok(r.estado === 'OK' && r.articulo_titulo, 'boe_verificar_cita admite «14.2 b)»');
  r = await m.verificarEscrito('art. 14.9 LPAC');
  ok(r.resumen.correctas === 0 && r.resumen.apartados_a_revisar === 1, 'no suma como correcta');

  igual(await estado('art. 14.2 a) b) LPAC'), 'OK', 'letras seguidas sin coma: mismo nivel');
  igual(citas('art. 14, supuestos del LPAC').includes('supuestos'), false, 'una palabra en plural no se parte en «supuesto» y «s»');

  console.log('\n3b) Tras un nombre conocido, otra ley cercana no cambia la norma citada');
  const norma = async (t) => (await una(t))[0].norma_id;
  igual(await norma('art. 14 del Código Civil en la redacción dada por la Ley 8/2021, de 2 de junio'), 'BOE-A-1889-4763', '«en la redacción dada por la Ley…»');
  igual(await norma('los arts. 14 CE y 40 LOTC'), 'BOE-A-1978-31229', '«CE y 40 LOTC»');
  ok(/1\/1995/.test(m.extraerCitas('art. 14 del Estatuto de los Trabajadores aprobado por RDLeg 1/1995')[0].contexto || ''), 'la norma que lo aprobó sí cuenta');

  console.log('\n4) Disposiciones');
  igual(citas('la disposición adicional tercera de la Ley 39/2015'), 'disposición adicional tercera Ley 39/2015', 'se detecta y no se repite la ley');
  igual(citas('la D.A. 3.ª LGSS y la DT 2ª de la LGSS'), 'disposición adicional 3.ª LGSS | disposición transitoria 2ª LGSS', 'abreviaturas');
  igual(citas('disposiciones adicionales primera y segunda de la LPAC'), 'disposición adicional primera LPAC | disposición adicional segunda LPAC', 'varias');
  igual(await estado('la disposición adicional primera de la LPAC'), 'OK', 'existe');
  igual(await estado('la DA 1ª LPAC'), 'OK', 'abreviada');
  igual(await estado('la disposición adicional nonagésima de la LPAC'), 'ARTICULO_NO_ENCONTRADO', 'no existe: ya no sale correcta');
  igual(await estado('la disposición adicional vigésima tercera de la LPAC'), 'OK', '«vigésima tercera» = «vigesimotercera»');
  igual(await estado('la disposición adicional vigésima primera de la LPAC'), 'ARTICULO_NO_ENCONTRADO', 'la «bis» no vale por la que no existe');
  igual(await estado('la disposición derogatoria única de la LPAC'), 'OK', 'única');
  igual(await estado('la disposición transitoria primera de la LPAC'), 'ARTICULO_NO_ENCONTRADO', 'no se confunde con la adicional');

  console.log('\n5) Artículos titulados con palabras (LOPJ, LCS, LOTC)');
  const idx = await m.indiceNorma('BOE-A-1985-12666');
  const loc = (n) => (m.localizarBloque(idx, n) || {}).bloque || null;
  igual(loc('5'), 'a5', '5 = quinto');
  igual(loc('5 bis'), 'a5b', '5 bis = quinto bis');
  igual(loc('22.1'), 'a22', '22.1 -> veintidós');
  igual(loc('22 quater'), 'a22q', '22 quáter');
  igual(loc('101'), 'a101', '101 = ciento uno');
  igual(loc('234'), 'a234', '234 = doscientos treinta y cuatro');
  igual(loc('107'), null, 'un título con varios artículos no se da por bueno');
  igual(loc('6'), null, 'el que no está, no está');
  igual(await estado('art. 5.1 LOPJ'), 'OK', 'cita entera');

  console.log(fallos ? `\n=== ${fallos} FALLO(S) ===` : '\n=== TODO CORRECTO ===');
  process.exit(fallos ? 1 : 0);
})();
