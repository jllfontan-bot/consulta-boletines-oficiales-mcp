'use strict';
/**
 * Fase 3 (idiomas): la pantalla no lleva frases en castellano escritas fuera de textos-es.js. Se miran todos los
 * literales de app.js, busqueda-unica.js, cendoj-campo.js y menu-mac.js, y lo que escribe index.html. Un literal con
 * letras tiene que ser una clave de textos-es.js o estar en las excepciones de abajo (cosas que nadie lee como frase,
 * siglas y nombres propios). Si al añadir algo falla: si se ve en pantalla, va a textos-es.js; si no, a su grupo.
 */
const fs = require('node:fs');
const path = require('node:path');
const { literales } = require('./literales.js');
const TEXTOS = require('../renderer/textos-es.js');
const { crearDocumento } = require('./dom-minimo.js');

let fallos = 0;
const ok = (c, m) => { if (!c) { fallos++; console.log('  FALLO: ' + m); } else console.log('  ok: ' + m); };
const palabras = (s) => s.trim().split(/\s{2,}/);

const EXCEPCIONES = {
  // Elementos, atributos, eventos, teclas, roles y tipos de la página (DOM y ARIA).
  dom: palabras(`use strict  object  string  undefined  class  on  div  span  p  h2  h3  h4  ul  ol  li  dl  dt  dd  br  nav  form  label  input
    textarea  select  option  button  fieldset  legend  details  summary  article  section  table  caption  thead  tbody  tr  th  td  col  row  code  strong
    dialog  text  radio  checkbox  submit  date  number  off  true  false  page  location  list  listbox  listitem  region  status  alert  note  polite
    nearest  radiogroup  combobox  maxlength  tabindex  aria-label  aria-labelledby  aria-live  aria-current  aria-autocomplete  aria-expanded
    aria-controls  aria-activedescendant  aria-selected  aria-hidden  aria-invalid  [aria-current]  [aria-invalid]  data-i18n  data-i18n-aria-label
    [data-i18n]  [data-i18n-aria-label]  dialog[open]  data-cita  [data-cita]  .ayuda h3, section[id^=ayuda-] h3  keydown  change  paste  blur  cancel  ArrowDown  ArrowUp  Escape  Enter`),
  // Clases de estilos.css.
  clases: palabras(`pestana  volver  enlace  banda aviso  banda alerta  banda ok  banda sentencia  banda euskadi  banda ue  banda tjue  aviso
    alerta  ok  mal  duda  etiqueta ok  etiqueta duda  proc  cargando  sugerencias  comunidades  ligera  fila  crece  btn  btn sec  opciones
    meta  meta  meta relleno  meta atribucion  tarjeta  lista  texto apartado  cols  sep  tabla-desliza  citas  suelta  autorizacion  anotar
    aviso-campo  registro-cendoj  ficha-manual  avisos  corto  sangria-  solo-lector  grupo  grupo-cab  datos-fuente  fuente-casilla  casilla  indice-ayuda`),
  // Identificadores de elementos de la página.
  ids: palabras(`principal  migas  secciones  pie  header h1  idioma  q  sug  filtro  art  cita-suelta  contador  cendoj-numero  cendoj-organo
    cendoj-titulo  aut-titulo  tc-desde  tc-hasta  tc-texto  bopv-anio  bopv-mes  bopv-texto  borme-den  borme-prov  borme-desde  borme-hasta  ue-cita
    ue-tipo  ue-idioma  ue-es  ue-en  ue-desde  ue-hasta  ue-idioma-ficha  ue-filtro  ue-art  ue-idioma-art  tjue-ref  tjue-idioma  tjue-tipo  tjue-es
    tjue-en  tjue-tipob  tjue-tribunal  tjue-desde  tjue-hasta  tjue-idioma-ficha  tjue-num  tjue-idioma-texto  tjue-fallo  grupo-  grupo-t-  -desde
    -hasta  ayuda-  ayuda-t-  todas-f-  todas-q  todas-ue-en  todas-ue-idioma  todas-ue-desde  todas-ue-hasta  todas-tc  todas-tjue-valor
    todas-bopv-anio  todas-bopv-mes  todas-borme  todas-borme-den  todas-borme-prov  todas-cendoj-numero  todas-cendoj-organo  todas-tedh-valor`),
  // Nombres internos: vistas, campos, valores y llamadas al puente. No se enseñan.
  internos: palabras(`es  en  todas  buscar  escrito  tc  bopv  borme  ue  tjue  ayuda  ficha  articulo  texto  texto_es  texto_en  desde  hasta  cita  tipo
    tipoBusqueda  tribunal  ref  numero  valor  anio  denominacion  manual  todos  estatal  autonomico  ambito  aproximada  boe  cendoj  tedh  sentencia
    auto  conclusiones  reglamento  directiva  decision  pdf  demanda  ecli  ambos  boe_estatal  boe_autonomico  pais_vasco  tcSentencia  bopvNorma
    bormeAnuncio  ueFicha  ueArticulos  tjueFicha  tjueTexto  ueBuscar  tcBuscar  euskadiBuscarMes  bormeBuscar  tjueBuscar  ui.estado.
    ui.estado_tjue.  NFD  inglés  ui.ficha.figura.  ui.resumen.  ui.rotulo.  ui.panel.  estado_base.  idioma_ue.`),
  // Códigos de estado que devuelven los manejadores (se comparan; su rótulo está en textos-es.js).
  estados: palabras(`OK  ERROR  NO_RESUELTA  SIN_CITA  NO_VERIFICADA_CENDOJ  NO_VERIFICADA_HUDOC  TC_CONSULTABLE  ARTICULO_NO_ENCONTRADO
    SIN_RESULTADOS  NO_ADMITE  FALTAN_DATOS  IDIOMA_NO_DISPONIBLE  SIN_TEXTO  TEXTO_SIN_COMPROBAR  AUN_NO_VIGENTE  NORMA_DEROGADA  NORMA_ANULADA
    NORMA_NO_VIGENTE  VIGENCIA_AGOTADA  EXISTE  AMBIGUA  APARTADO_NO_ENCONTRADO  SIN_ESTRUCTURA  DATOS_NO_VALIDOS  NADA  RELLENAR  AVISAR
    SIN_NUMERO  PANEL_ABIERTO  FORMULARIO_RELLENO  CAPTCHA  SELECTORES_NO_ENCONTRADOS  RELLENO_NO_CONFIRMADO  ERROR_CARGA  NO_AUTORIZADA  ESPERA
    PENDIENTE_AUTORIZACION  VACIO  EXPORTADO  BORRADO  GUARDADO  CANCELADO  PENDIENTE  FICHA`),
  // Siglas y nombres propios que se escriben igual en los tres idiomas.
  nombres: palabras(`DOUE  ELI  ECLI  CELEX  ROJ  EUR-Lex  InfoCuria  TS  AN  TSJ  AP  TJ  TG`),
  // menu-mac.js: roles de Electron y módulos que carga.
  menu: palabras(`separator  about  services  hide  hideOthers  unhide  quit  close  undo  redo  cut  copy  selectAll  resetZoom  zoomIn  zoomOut
    togglefullscreen  Edit  View  CommandOrControl+=  CommandOrControl+numadd  window  minimize  zoom  front  ./renderer/i18n.js  ./renderer/textos-es.js`),
};
// Los que acaban en espacio (se les une algo detrás) van aparte, porque `palabras` recorta.
const CON_ESPACIO = ['banda ', 'etiqueta ', 'meta ', 'BOPV ', ', ROJ '];
const permitidas = new Set([...Object.values(EXCEPCIONES).flat(), ...CON_ESPACIO]);
const usadas = new Set();

/** Frases con letras de `codigo` que no son ni clave ni excepción. */
function sueltas(codigo) {
  return literales(codigo).filter(({ texto }) => {
    if (!/\p{L}/u.test(texto) || Object.prototype.hasOwnProperty.call(TEXTOS, texto)) return false;
    if (permitidas.has(texto)) { usadas.add(texto); return false; }
    return true;
  });
}

console.log('1) El propio comprobador detecta frases');
ok(sueltas("el('p', null, 'Una frase nueva.')").length === 1 && sueltas('const a = `Hay ${n} resultados`;').length === 2, 'en cadenas y en plantillas');
ok(sueltas("t('ui.hasta'); el('div', { class: 'banda aviso' }); // 'comentario'\n/* 'otro' */ x.replace(/'[a-z]+'/g, '')").length === 0, 'claves, clases, comentarios y expresiones regulares no');
usadas.clear();

console.log('\n2) Ningún literal en castellano fuera de textos-es.js');
for (const f of ['renderer/app.js', 'renderer/busqueda-unica.js', 'renderer/cendoj-campo.js', 'menu-mac.js']) {
  const malas = sueltas(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
  ok(malas.length === 0, `${f}${malas.map((m) => `\n      línea ${m.linea}: ${JSON.stringify(m.texto)}`).join('')}`);
}
const sobran = [...permitidas].filter((x) => !usadas.has(x));
ok(sobran.length === 0, `ninguna excepción que ya no haga falta${sobran.length ? `: ${sobran.join(' · ')}` : ''}`);

console.log('\n3) index.html no escribe textos');
const doc = crearDocumento(fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf8'));
const escritos = [];
for (const e of [doc.documentElement, ...doc.documentElement.descendientes()]) {
  for (const c of e.childNodes) if (c.nodeType === 3) escritos.push([e.tagName, c.textContent]);
  for (const a of ['aria-label', 'title', 'placeholder', 'alt']) if (e.getAttribute(a)) escritos.push([e.tagName, e.getAttribute(a)]);
}
// Excepción: <title>, que es el nombre de la aplicación (el de la ventana antes de que cargue la pantalla).
ok(escritos.length === 1 && escritos[0][0] === 'title' && escritos[0][1] === TEXTOS['app.titulo'], `solo el nombre en <title> (${escritos.map((x) => x.join(': ')).join(' | ')})`);

console.log(fallos ? `\n=== ${fallos} FALLO(S) ===` : '\n=== TODO CORRECTO ===');
process.exit(fallos ? 1 : 0);
