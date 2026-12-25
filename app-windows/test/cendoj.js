'use strict';
// Pruebas del módulo CENDOJ sin Electron y sin red. Números de resolución INVENTADOS (regla nº 1:
// nunca se usan ni se nombran sentencias reales del Supremo/Audiencias).
const c = require('../cendoj.js');
const I18N = require('../renderer/i18n.js');
const TEXTOS = require('../renderer/textos-es.js');
// Fase 2 (idiomas): los mensajes van como claves; su texto en castellano está en textos-es.js.
const es = (m) => I18N.crear('es', { es: TEXTOS }).mensaje(m);
const clave = (m) => (m && typeof m === 'object' ? m.clave : undefined);

let fallos = 0;
const ok = (cond, m) => { if (!cond) { fallos++; console.log('  FALLO: ' + m); } else console.log('  ok: ' + m); };

(async () => {
  console.log('\n1) siglas -> tipo de órgano');
  ok(c.organoDeCita('STS 99999/2001') === 'TS' && c.organoDeCita('ATS 99999/2001') === 'TS' && c.organoDeCita('SSTS 99999/2001') === 'TS', 'STS/ATS/SSTS -> Tribunal Supremo');
  ok(c.organoDeCita('SAN 99999/2001') === 'AN' && c.organoDeCita('AAN 99999/2001') === 'AN', 'SAN/AAN -> Audiencia Nacional');
  ok(c.organoDeCita('STSJ Madrid 99999/2001') === 'TSJ' && c.organoDeCita('ATSJ 99999/2001') === 'TSJ', 'STSJ/ATSJ -> Tribunal Superior de Justicia');
  ok(c.organoDeCita('SAP Sevilla 99999/2001') === 'AP' && c.organoDeCita('AAP 99999/2001') === 'AP', 'SAP/AAP -> Audiencia Provincial');
  ok(c.organoDeCita('STC 99999/2001') === null && c.organoDeCita('texto', 'TC') === null, 'TC no es del CENDOJ');
  ok(c.organoDeCita('sentencia del Tribunal Supremo de 1 de enero de 2001', 'TS') === 'TS', 'forma larga: por el código de tribunal');
  ok(c.ORGANOS.TS === 'Tribunal Supremo' && c.ORGANOS.AN === 'Audiencia Nacional' && c.ORGANOS.TSJ === 'Tribunal Superior de Justicia' && c.ORGANOS.AP === 'Audiencia Provincial', 'textos exactos de las opciones de la página');

  console.log('\n2) validación del Nº de resolución');
  const hoy = new Date('2026-10-14T12:00:00Z');
  ok(c.validarNumeroResolucion('99999/2001', hoy).numero === '99999/2001', 'N/AAAA válido');
  ok(c.validarNumeroResolucion(' 0012 / 2001 ', hoy).numero === '12/2001', 'espacios y ceros a la izquierda normalizados');
  ok(!c.validarNumeroResolucion('99999/2099', hoy).ok, 'año futuro rechazado');
  ok(!c.validarNumeroResolucion('99999/1800', hoy).ok, 'año demasiado antiguo rechazado');
  ok(!c.validarNumeroResolucion('0/2001', hoy).ok, 'número 0 rechazado');
  ok(['', '12', '12/01', '12-2001', 'abc/2001', '123456/2001', '12/2001 OR 1=1', '01/01/2001', null, 5].every((x) => !c.validarNumeroResolucion(x, hoy).ok), 'formatos no válidos (incluida una fecha) rechazados');
  const prop = c.propuestaDesdeCita('SAP Sevilla 99999/2001, de 3 de marzo', 'AP');
  ok(prop.numero === '99999/2001' && prop.organo === 'AP' && Object.keys(prop).join() === 'numero,organo', 'propuesta desde cita: solo número y órgano, nunca la fecha');
  ok(c.propuestaDesdeCita('ECLI:ES:TS:2001:99999', 'TS').numero === null, 'ECLI sin N/AAAA: sin número');

  console.log('\n3) sin autorización no se abre nada');
  let t = 1000;
  const abiertos = [];
  const registro = [];
  const control = c.crearControlCendoj({
    abrirPanel: async (v) => { abiertos.push(v); },
    registrar: (e) => registro.push(e),
    ahora: () => t,
  });
  ok(control.solicitar({ numero: 'x', organo: 'TS' }).estado === 'ERROR' && control.solicitar({ numero: '99999/2001', organo: 'TC' }).estado === 'ERROR', 'valores no válidos: ERROR');
  const s1 = control.solicitar({ numero: '99999/2001', organo: 'TS', origen: 'escrito' });
  ok(s1.estado === 'PENDIENTE_AUTORIZACION' && abiertos.length === 0, 'solicitar NO abre el panel');
  ok(s1.campos.length === 2 && s1.campos[0].valor === '99999/2001' && s1.campos[1].valor === 'Tribunal Supremo', 'la ventana muestra exactamente los dos valores');
  ok(!JSON.stringify(s1.campos).toLowerCase().includes('fecha'), 'ningún campo de fecha');
  ok(clave(s1.recordatorio) === 'cendoj.recordatorio' && clave(s1.no_se_envia) === 'cendoj.no_se_envia' && /particular/.test(es(s1.recordatorio)) && /masivas/.test(es(s1.recordatorio)) && /redistribución/.test(es(s1.recordatorio)), 'recordatorio: particular, sin descargas masivas ni redistribución');
  ok((await control.responder({ token: s1.token, autorizar: false })).estado === 'NO_AUTORIZADA' && abiertos.length === 0, '"No autorizar": no se abre nada');
  ok((await control.responder({ token: s1.token, autorizar: true })).estado === 'SIN_SOLICITUD' && abiertos.length === 0, 'el token no sirve dos veces (aunque se denegara)');
  const s2 = control.solicitar({ numero: '99999/2001', organo: 'TS' });
  ok((await control.responder({ token: 'inventado', autorizar: true })).estado === 'SIN_SOLICITUD' && abiertos.length === 0, 'token falso: no se abre nada');
  ok((await control.responder({ token: s2.token, autorizar: 'true' })).estado === 'NO_AUTORIZADA' && abiertos.length === 0, 'autorizar distinto de true: no se abre');
  ok(abiertos.length === 0 && registro.length === 0, 'nada abierto ni registrado sin autorización');
  const s3 = control.solicitar({ numero: '99999/2001', organo: 'TS' });
  t += 6 * 60 * 1000;
  ok((await control.responder({ token: s3.token, autorizar: true })).estado === 'CADUCADA' && abiertos.length === 0, 'solicitud caducada: no se abre');

  console.log('\n4) una autorización = una búsqueda, con pausa entre ellas');
  const s4 = control.solicitar({ numero: '88888/2002', organo: 'AP', origen: 'manual' });
  const s5 = control.solicitar({ numero: '77777/2003', organo: 'AN' });
  ok((await control.responder({ token: s4.token, autorizar: true })).estado === 'SIN_SOLICITUD', 'una solicitud nueva anula la anterior (solo una pendiente)');
  const r5 = await control.responder({ token: s5.token, autorizar: true });
  ok(r5.estado === 'PANEL_ABIERTO' && abiertos.length === 1 && abiertos[0].numero === '77777/2003' && abiertos[0].organo === 'AN', 'autorizada: se abre UN panel con esos valores');
  ok((await control.responder({ token: s5.token, autorizar: true })).estado === 'SIN_SOLICITUD' && abiertos.length === 1, 'la misma autorización no repite la búsqueda');
  t += 2000;
  const s6 = control.solicitar({ numero: '66666/2004', organo: 'TSJ' });
  ok(s6.estado === 'ESPERA' && s6.segundos > 0 && abiertos.length === 1, 'pausa obligatoria entre búsquedas');
  t += c.PAUSA_MIN_MS;
  const s7 = control.solicitar({ numero: '66666/2004', organo: 'TSJ' });
  ok(s7.estado === 'PENDIENTE_AUTORIZACION', 'pasada la pausa, se puede pedir otra (con su propia autorización)');
  await control.responder({ token: s7.token, autorizar: true });
  ok(abiertos.length === 2, 'segunda búsqueda solo con su segunda autorización');

  console.log('\n5) el registro solo guarda metadatos de la autorización');
  ok(registro.length === 2, 'una entrada por búsqueda autorizada (ninguna por las denegadas)');
  ok(registro.every((e) => Object.keys(e).join() === 'fecha_hora,numero_resolucion,tipo_organo,origen'), 'solo fecha_hora, número, tipo de órgano y origen');
  ok(registro[0].numero_resolucion === '77777/2003' && registro[0].tipo_organo === 'Audiencia Nacional' && /^\d{4}-\d{2}-\d{2}T/.test(registro[0].fecha_hora), 'valores buscados y fecha/hora');
  const e = c.entradaRegistro({ numero: '1/2001', organo: 'TS', texto: 'contenido', resumen: 'x' }, 'escrito', new Date(0));
  ok(!('texto' in e) && !('resumen' in e) && JSON.stringify(e).length < 200, 'aunque se le pase más, no guarda contenido');

  console.log('\n6) script de relleno: solo los dos campos, sin pulsar "Buscar"');
  const sc = c.scriptRelleno({ numero: '99999/2001', organo: 'TS' });
  ok(sc.includes('"99999/2001"') && sc.includes('"Tribunal Supremo"') && sc.includes(c.SELECTORES.numero) && sc.includes(c.SELECTORES.organo) && sc.includes(c.SELECTORES.buscar), 'rellena número y órgano (y comprueba que el botón existe)');
  ok(!/\.click\(|\.submit\(|requestSubmit|dispatchEvent\(new (Mouse|Pointer)Event|type\s*=\s*['"]submit/.test(sc) && sc.includes('FORMULARIO_RELLENO') && !sc.includes('BUSQUEDA_LANZADA'), 'NO pulsa "Buscar": lo pulsa el usuario');
  ok(!/FECHA|TEXTOLIBRE|JURISDICCION|TIPORESOLUCION|PONENTE|ROJ|ECLI|recordsPerPage|start/i.test(sc.replace(/\[class\*="captcha" i\]|\[id\*="captcha" i\]/g, '')), 'no toca fecha, texto libre, jurisdicción, tipo de resolución ni paginación');
  ok(!/innerText|innerHTML|textContent\s*\)|outerHTML|fetch\(|XMLHttpRequest|localStorage|\.submit\(/.test(sc), 'no lee el contenido de la página, no hace peticiones propias ni construye el POST');
  ok(/CAPTCHA/.test(sc), 'detecta CAPTCHA y se detiene');
  const sInj = c.scriptRelleno({ numero: '1/2001"; alert(1); "', organo: 'TS' });
  ok(sInj.includes('"1/2001\\"; alert(1); \\""'), 'valores escapados con JSON (además ya vienen validados)');
  ok(c.sanearResultadoScript({ estado: 'FORMULARIO_RELLENO', texto: 'contenido de la página' }).texto === undefined, 'del resultado del script solo pasa el estado');
  ok(c.sanearResultadoScript({ estado: 'otra cosa' }).estado === 'RELLENO_NO_CONFIRMADO' && c.sanearResultadoScript(null).estado === 'RELLENO_NO_CONFIRMADO', 'estado desconocido -> modo manual');
  ok(c.sanearResultadoScript({ estado: 'SELECTORES_NO_ENCONTRADOS', faltan: ['numero', '<b>x</b>'] }).faltan.join() === 'numero', 'faltan: solo nombres conocidos');

  console.log('\n6b) registro de autorizaciones: ver, exportar y borrar');
  const mem = { f: null };
  const fsFalso = {
    existsSync: () => mem.f !== null,
    readFileSync: () => mem.f,
    appendFileSync: (_r, t) => { mem.f = (mem.f || '') + t; },
    unlinkSync: () => { mem.f = null; },
  };
  const reg = c.crearRegistroCendoj({ fs: fsFalso, ruta: '/falsa/cendoj-autorizaciones.jsonl' });
  ok(reg.ver().total === 0 && reg.exportar() === null && reg.borrar().estado === 'VACIO', 'sin registro: vacío, nada que exportar, nada que borrar');
  reg.anadir(c.entradaRegistro({ numero: '99999/2001', organo: 'TS' }, 'manual', new Date('2026-10-18T10:00:00Z')));
  reg.anadir(c.entradaRegistro({ numero: '88888/2002', organo: 'AP' }, 'escrito', new Date('2026-10-18T11:00:00Z')));
  const v = reg.ver();
  ok(v.total === 2 && v.entradas[0].numero_resolucion === '88888/2002' && v.entradas[1].numero_resolucion === '99999/2001', 'ver: las dos entradas, la más reciente primero');
  ok(v.entradas.every((e) => Object.keys(e).join() === 'fecha_hora,numero_resolucion,tipo_organo,origen'), 'ver: solo los cuatro campos conocidos');
  const ex = reg.exportar();
  ok(ex.split('\n').filter(Boolean).length === 2 && JSON.parse(ex.split('\n')[0]).numero_resolucion === '99999/2001', 'exportar: JSON Lines en orden cronológico');
  mem.f += 'no es json\n{"fecha_hora":"x","numero_resolucion":"1/2001","tipo_organo":"T","origen":"manual"}\n{"fecha_hora":"2026-10-18T12:00:00Z","numero_resolucion":"1/2001","tipo_organo":"Tribunal Supremo","origen":"manual","texto":"contenido"}\n';
  const v2 = reg.ver();
  ok(v2.total === 3 && v2.ilegibles === 2, 'líneas corruptas o con fecha no válida: se omiten y se cuentan');
  ok(!reg.exportar().includes('contenido') && v2.entradas.every((e) => !('texto' in e)), 'un campo de más en el fichero no sale ni al ver ni al exportar');
  ok(reg.borrar().estado === 'BORRADO' && mem.f === null && reg.ver().total === 0, 'borrar: elimina el fichero y el registro queda vacío');

  console.log('\n7) navegación del panel y ficha manual');
  ok(c.urlCendoj('https://www.poderjudicial.es/search/indexAN.jsp') && c.urlCendoj('https://www.poderjudicial.es/search/search.action'), 'poderjudicial.es permitido');
  ok(!c.urlCendoj('http://www.poderjudicial.es/') && !c.urlCendoj('https://poderjudicial.es.evil.example/') && !c.urlCendoj('https://www.boe.es/') && !c.urlCendoj('javascript:1'), 'resto fuera del panel');
  const f = c.fichaManual({ numero: '99999/2001', organo: 'AP' });
  ok(f.url === 'https://www.poderjudicial.es/search/indexAN.jsp' && f.campos[1].valor === 'Audiencia Provincial', 'ficha manual con URL indexAN.jsp y valores');
  ok(f.avisos.map(clave).join() === 'cendoj.aviso.fecha,cendoj.aviso.salas,cendoj.aviso.texto_libre' && /fecha/.test(es(f.avisos[0])) && /varias salas/.test(es(f.avisos[1])) && /Texto libre/.test(es(f.avisos[2])), 'los tres avisos de la ficha');

  console.log('\n8) anotaciones del usuario');
  ok(control.anotar({ cita: 'STS 99999/2001', verificada: true, roj: 'sts 99999/2001', ecli: 'ECLI:ES:TS:2001:99999' }).estado === 'OK', 'anotación con ROJ/ECLI');
  ok(control.anotaciones()['STS 99999/2001'].roj === 'STS 99999/2001', 'ROJ normalizado a mayúsculas');
  ok(control.anotar({ cita: 'STS 99999/2001', verificada: true, roj: 'texto libre cualquiera' }).estado === 'ERROR', 'ROJ con formato raro rechazado (no se guarda texto libre)');
  ok(Object.keys(control.anotaciones()['STS 99999/2001']).join() === 'verificada,roj,ecli,anotado', 'solo la marca, ROJ, ECLI y fecha de la anotación');
  control.anotar({ cita: 'STS 99999/2001', verificada: false });
  ok(!control.anotaciones()['STS 99999/2001'], 'desmarcar borra la anotación');
  ok(abiertos.length === 2, 'anotar no abre nada');

  console.log(fallos ? `\n=== ${fallos} FALLO(S) ===` : '\n=== TODO CORRECTO ===');
  process.exit(fallos ? 1 : 0);
})();
