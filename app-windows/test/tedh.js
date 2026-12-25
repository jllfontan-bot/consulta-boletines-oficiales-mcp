'use strict';
// TEDH: detección local de citas y anotación del usuario. Nombres y números inventados.
const fs = require('node:fs');
const path = require('node:path');
const { extraerCitasTedh, HUDOC_URL } = require('../tedh.js');
const { crearControlCendoj } = require('../cendoj.js');

let fallos = 0;
const ok = (c, m) => { if (!c) { fallos++; console.log('  FALLO: ' + m); } else console.log('  ok: ' + m); };
const una = (t) => extraerCitasTedh(t).map((x) => x.cita);

console.log('\nTEDH');
const a = extraerCitasTedh('Como dijo la STEDH Fulánez Inventado y otros c. España, de 3 de marzo de 2099 (demandas n.º 99999/99 y 99998/99).');
ok(a.length === 1 && a[0].cita === 'STEDH de 3 de marzo de 2099, demandas n.º 99999/99 y 99998/99', `sigla: fecha y demandas (dio ${a.map((x) => x.cita)})`);
ok(!/Inventado|Fulánez/.test(JSON.stringify(a)), 'nunca el nombre del demandante');
ok(una('La sentencia del Tribunal Europeo de Derechos Humanos de 4 de abril de 2098 lo dice.')[0] === 'STEDH de 4 de abril de 2098', 'forma larga');
ok(una('Decisión del TEDH, demanda núm. 12345/98, caso X.')[0] === 'Decisión del TEDH, demanda n.º 12345/98', 'decisión con demanda');
const e = 'ECLI:CE:ECHR:2099:0303JUD009999999';
ok(una(`STEDH de 3 de marzo de 2099, ${e}.`).length === 1, 'ECLI unido a su sentencia, sin repetir');
ok(una(`Véase ${e}.`)[0] === e, 'ECLI suelto');
const otro = 'ECLI:CE:ECHR:2098:0404JUD009999998';
const dos = una(`STEDH de 3 de marzo de 2099 (demanda n.º 99999/99). Véase además ${otro}.`);
ok(dos.length === 2 && !dos[0].includes('ECLI') && dos[1] === otro, `el ECLI de otra fecha no se pega a la cita anterior (dio ${dos})`);
ok(una(`STEDH, demanda n.º 99999/99. Véase además ${otro}.`).length === 2, 'sin fecha, tampoco de otra frase');
ok(una(`STEDH de 04/04/2098, ${otro}.`).length === 1, 'fecha con barras');
ok(!una('El TEDH ha reiterado esa doctrina.').length && !una('STEDH Inventado c. España.').length, 'sin fecha, demanda ni ECLI no se lista');
ok(!una('La STEDH citada; la Ley 1/2000, de 7 de enero de 2000.').length, 'no toma la fecha de una norma');
ok(!una('STS 9999/2099 y Ley 39/2015, de 1 de octubre de 2015.').length, 'ni otras resoluciones o normas');

const control = crearControlCendoj({ abrirPanel: () => {}, registrar: () => {} });
const n = control.anotar({ cita: e, verificada: true, ecli: e, roj: 'STS 1/2020', fuente: 'tedh' });
ok(n.estado === 'OK' && n.anotacion.fuente === 'tedh' && n.anotacion.roj === null && n.anotacion.ecli === e, 'anotación TEDH sin ROJ');
ok(control.anotar({ cita: e, verificada: true, ecli: 'ECLI:ES:TS:2020:1', fuente: 'tedh' }).estado === 'ERROR', 'ECLI de otro formato rechazado');

ok(HUDOC_URL === 'https://hudoc.echr.coe.int/spa', 'dirección fija');
const lee = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
ok(!/echr\.coe\.int/.test(lee('transporte-net.js') + lee('manejadores.js')), 'la app nunca pide nada a HUDOC');
ok(lee('electron-builder.config.js').includes("'tedh.js'"), 'tedh.js entra en el paquete');

console.log(fallos ? `\n=== ${fallos} FALLO(S) ===` : '\n=== TODO CORRECTO ===');
process.exit(fallos ? 1 : 0);
