'use strict';
/* Interfaz: sin framework. Todo el texto de la API se inserta con textContent (nunca innerHTML). */

const $main = document.getElementById('principal');
const $migas = document.getElementById('migas');
const $secciones = document.getElementById('secciones');
const $pie = document.getElementById('pie');
const $cabecera = document.querySelector('header h1');
const $idioma = document.getElementById('idioma');

// Textos según el idioma (i18n.js). Se arranca en castellano y se cambia en cuanto responde el proceso principal.
let i18n = window.I18N.crear('es', window.TEXTOS);
const t = (clave, datos) => i18n.t(clave, datos);
// Texto de la app que se guarda en el estado (etiquetas, avisos pendientes): se escribe al pintar, en el idioma de ahora.
const M = (clave, datos) => (datos ? { clave, datos } : { clave });
// Mensajes que llegan del proceso principal ({ clave, datos }, fase 2): se escriben al pintar, en el idioma de ahora.
const tx = (m) => i18n.mensaje(m);
// Un hijo que no es un nodo: texto (dato de la fuente o cadena de la app) o mensaje de la app.
const nodoTexto = (h) => document.createTextNode(typeof h === 'object' ? tx(h) : String(h));

function el(tag, attrs, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const h of hijos.flat(Infinity)) if (h != null && h !== false) e.append(h.nodeType ? h : nodoTexto(h));
  return e;
}

// replaceChildren/append convertirían un null en el texto "null": estos los descartan (y los mensajes, en texto).
const hijosValidos = (hs) => hs.flat(Infinity).filter((h) => h != null && h !== false).map((h) => (h.nodeType || typeof h !== 'object' ? h : nodoTexto(h)));
const rep = (nodo, ...hs) => nodo.replaceChildren(...hijosValidos(hs));
const add = (nodo, ...hs) => nodo.append(...hijosValidos(hs));

/* ---------- Navegación: secciones (pestañas) y, dentro de cada una, pila de vistas para las migas ---------- */

// Cada sección dice de qué fuente es su pie: nunca se mezcla el aviso del BOE con el de Euskadi (regla 7).
// La cabecera nombra la fuente sin parecer el nombre de la app (consejo jurídico: que «BOE» no destaque).
const SECCIONES = [
  // La primera y la de arranque: varias fuentes a la vez, así que su pie no lleva el aviso de ninguna.
  { tipo: 'todas', etiqueta: M('ui.sec.todas'), cabecera: M('ui.cab.todas'),
    pie: M('ui.pie.todas') },
  { tipo: 'buscar', etiqueta: M('ui.sec.buscar'), cabecera: M('ui.cab.buscar'),
    pie: M('ui.pie.buscar') },
  { tipo: 'escrito', etiqueta: M('ui.sec.escrito'), cabecera: M('ui.cab.escrito'),
    pie: M('ui.pie.escrito') },
  { tipo: 'tc', etiqueta: M('ui.sec.tc'), cabecera: M('ui.cab.tc'),
    pie: M('ui.pie.tc') },
  { tipo: 'bopv', etiqueta: M('ui.sec.bopv'), cabecera: M('ui.cab.bopv'),
    pie: M('ui.pie.bopv') },
  { tipo: 'borme', etiqueta: M('ui.sec.borme'), cabecera: M('ui.cab.borme'),
    pie: M('ui.pie.borme') },
  { tipo: 'ue', etiqueta: M('ui.sec.ue'), cabecera: M('ui.cab.ue'),
    pie: M('ui.pie.ue') },
  { tipo: 'tjue', etiqueta: M('ui.sec.tjue'), cabecera: M('ui.cab.tjue'),
    pie: M('ui.pie.tjue') },
  { tipo: 'ayuda', etiqueta: M('ui.sec.ayuda'), cabecera: M('app.titulo'),
    pie: M('ui.pie.ayuda') },
];

const pilas = Object.fromEntries(SECCIONES.map((s) => [s.tipo, [{ tipo: s.tipo, etiqueta: s.etiqueta }]]));
let seccion = 'todas';
let pila = pilas[seccion];
const busqueda = { texto: '', ambito: 'todos', comunidades: [], solo_vigentes: true, resultado: null, cargando: false };

function pintarSelectorIdioma() {
  const sel = el('select', { 'aria-label': t('idioma.etiqueta'), title: t('idioma.etiqueta'), onchange: (ev) => elegirIdioma(ev.target.value) },
    window.I18N.IDIOMAS.map((id) => el('option', { value: id, lang: id }, window.I18N.NOMBRES[id])));
  sel.value = i18n.idioma;
  rep($idioma, sel);
  return sel;
}

function aplicarIdioma(id) {
  const cambia = id !== i18n.idioma;
  i18n = window.I18N.crear(id, window.TEXTOS);
  document.documentElement.lang = i18n.idioma;
  const sel = pintarSelectorIdioma();
  pintarEstaticos();
  if (cambia) pintar();
  return sel;
}

// Los textos fijos de index.html: el elemento dice su clave.
function pintarEstaticos() {
  for (const e of document.querySelectorAll('[data-i18n]')) e.textContent = t(e.getAttribute('data-i18n'));
  for (const e of document.querySelectorAll('[data-i18n-aria-label]')) e.setAttribute('aria-label', t(e.getAttribute('data-i18n-aria-label')));
}

async function elegirIdioma(id) {
  await window.boe.idiomaGuardar({ idioma: id });
  // Si no se pudo guardar, vale igual mientras la aplicación siga abierta.
  aplicarIdioma(id).focus();
}

window.boe.idiomaLeer().then((r) => aplicarIdioma(r.idioma), () => pintarSelectorIdioma());

function irSeccion(tipo) {
  pilas[seccion] = pila;
  seccion = tipo;
  pila = pilas[tipo];
  pintar();
}

// Atajos de teclado para cambiar de sección: Alt+1…Alt+9 (en Mac, ⌘1…⌘9). Ver atajos.js.
const ES_MAC = /^Mac/.test(navigator.platform);
document.addEventListener('keydown', (ev) => {
  if (document.querySelector('dialog[open]')) return; // con una autorización pendiente no se cambia de pestaña
  const i = window.ATAJOS_PESTANAS.indiceAtajo(ev, ES_MAC);
  if (SECCIONES[i]) { ev.preventDefault(); irSeccion(SECCIONES[i].tipo); }
});

// Por defecto, una vista del mismo tipo sustituye a la anterior (y a lo que colgaba de ella);
// con { apilar: true } se añade encima (p. ej. de una ficha a otra norma relacionada).
function ir(vista, { apilar = false } = {}) {
  const i = apilar ? -1 : pila.findIndex((v) => v.tipo === vista.tipo);
  if (i >= 0) pila = pila.slice(0, i);
  pila.push(vista);
  pilas[seccion] = pila;
  pintar();
}

const VISTAS = {
  todas: () => vistaTodas(),
  buscar: () => vistaBuscar(), ficha: (v) => vistaFicha(v), articulo: (v) => vistaArticulo(v),
  escrito: () => vistaEscrito(), tc: () => vistaTC(), tcSentencia: (v) => vistaSentenciaTC(v),
  bopv: () => vistaBopv(), bopvNorma: (v) => vistaNormaBopv(v),
  borme: () => vistaBorme(), bormeAnuncio: (v) => vistaAnuncioBorme(v),
  ue: () => vistaUE(), ueFicha: (v) => vistaFichaUE(v), ueArticulos: (v) => vistaArticulosUE(v),
  tjue: () => vistaTJUE(), tjueFicha: (v) => vistaFichaTJUE(v), tjueTexto: (v) => vistaTextoTJUE(v),
  ayuda: () => vistaAyuda(),
};

function pintar() {
  const v = pila[pila.length - 1];
  const sec = SECCIONES.find((s) => s.tipo === seccion);
  rep($secciones, ...SECCIONES.map((s, i) => el('button', {
    type: 'button', class: 'pestana', 'aria-current': s.tipo === seccion ? 'page' : false,
    title: `${tx(s.etiqueta)} (${window.ATAJOS_PESTANAS.textoAtajo(i + 1, ES_MAC)})`, onclick: () => irSeccion(s.tipo),
  }, s.etiqueta)));
  // Si se llegó aquí desde un resultado de «Buscar en todas», la primera miga devuelve a ellos.
  // Lo mismo con una cita abierta desde «Verificar escrito».
  const origen = pila.some((x) => x.desdeTodas) ? 'todas' : pila.some((x) => x.desdeEscrito) ? 'escrito' : null;
  const volver = origen
    ? [el('button', { type: 'button', class: 'volver', onclick: () => irSeccion(origen) }, `‹ ${tx(SECCIONES.find((s) => s.tipo === origen).etiqueta)}`), ' · '] : [];
  rep($migas, ...volver, ...pila.flatMap((x, i) => {
    const ultimo = i === pila.length - 1;
    const nodo = ultimo
      ? el('span', { 'aria-current': 'location' }, x.etiqueta)
      : el('button', { type: 'button', onclick: () => { pila = pila.slice(0, i + 1); pilas[seccion] = pila; pintar(); } }, x.etiqueta);
    return i ? [' › ', nodo] : [nodo];
  }));
  rep($pie, sec.pie);
  rep($cabecera, sec.cabecera);
  document.title = `${tx(sec.etiqueta)} · ${t('app.titulo')}`;
  rep($main, );
  $main.focus(); // antes de la vista: cada una puede dejar el cursor en su campo
  VISTAS[v.tipo](v);
}

// ¿Sigue siendo `v` la vista visible? (las respuestas asíncronas llegan tarde)
const visible = (v) => pila[pila.length - 1] === v && pilas[seccion] === pila;

/* ---------- Piezas comunes ---------- */

const ESTADOS_CON_TITULO = ['NO_RESUELTA', 'SIN_CITA', 'NO_VERIFICADA_CENDOJ', 'ARTICULO_NO_ENCONTRADO', 'SIN_RESULTADOS', 'NO_ADMITE', 'FALTAN_DATOS', 'IDIOMA_NO_DISPONIBLE', 'SIN_TEXTO', 'ERROR'];

function bandaEstado(estado, detalle) {
  const clase = ['SIN_RESULTADOS', 'SIN_CITA', 'NO_ADMITE', 'FALTAN_DATOS'].includes(estado) ? 'aviso' : 'alerta';
  const titulo = ESTADOS_CON_TITULO.includes(estado) ? t(`ui.estado.${estado}`) : estado;
  return el('div', { class: `banda ${clase}`, role: 'alert' }, el('strong', null, titulo + '. '), detalle || '');
}

function enlaceExterno(texto, url) {
  return el('button', { type: 'button', class: 'enlace', onclick: () => window.boe.abrirEnlace(url) }, texto);
}

function procedenciaBloque(p) {
  if (!p) return null;
  const par = (clave, v) => (v ? [el('dt', null, t(clave)), el('dd', null, v)] : []);
  return el('dl', { class: 'proc' },
    par('ui.proc.fuente', p.fuente),
    par(['boe', 'tc', 'borme'].includes(p.fuente_clave) ? 'ui.proc.id_boe' : ['ue', 'tjue'].includes(p.fuente_clave) ? 'ui.proc.celex' : 'ui.proc.id', p.id),
    par('ui.proc.consultado', p.consultado),
    p.url ? [el('dt', null, t('ui.proc.url')), el('dd', null, enlaceExterno(p.url, p.url))] : [],
    p.url_pdf ? [el('dt', null, t('ui.proc.pdf')), el('dd', null, enlaceExterno(p.url_pdf, p.url_pdf))] : [],
    p.url_doue ? [el('dt', null, t('ui.proc.doue')), el('dd', null, enlaceExterno(p.url_doue, p.url_doue))] : [],
    p.eli ? [el('dt', null, t('ui.proc.eli')), el('dd', null, enlaceExterno(p.eli, p.eli))] : []);
}

function avisoOficial(texto) {
  return el('div', { class: 'banda aviso' }, texto);
}

const cargando = (texto) => el('p', { class: 'cargando', role: 'status' }, texto);

// Las comunidades llegan en el orden oficial, que es el que se mantiene en castellano; en otro idioma, por su nombre.
const ordenarPorNombre = (cs) => (i18n.idioma === 'es' ? cs : [...cs].sort((a, b) => tx(a.nombre).localeCompare(tx(b.nombre), i18n.locale)));

// Para filtrar índices: sin tildes, en minúsculas y con cualquier espacio (también el duro del BOE) como uno normal.
const plano = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Los nombres de idioma con que el núcleo dice dónde encontró un resultado, en el idioma de la interfaz.
const IDIOMA_POR_NOMBRE = { castellano: 'es', 'inglés': 'en' };
const encontradaEn = (x) => t('ui.encontrada_en', { donde: i18n.lista(x.encontrada_por.map((n) => (IDIOMA_POR_NOMBRE[n] ? t(`idioma_ue.${IDIOMA_POR_NOMBRE[n]}`) : n))) });

/* Una consulta puede contestar cuando la pantalla ya se ha repintado (otra pestaña, otro idioma). El estado de la
   búsqueda recuerda la zona de AHORA: quien vuelve ve la espera y, al llegar, el resultado. */
function mostrarConsulta(estado, zona, { btn = null, espera, pintarRes }) {
  estado.vista = { zona, btn, pintarRes };
  if (estado.pendiente) { if (btn) btn.disabled = true; rep(zona, cargando(espera())); }
  else if (estado.resultado) pintarRes(zona, estado.resultado);
}

async function consultar(estado, pedir, juntar = (r) => r) {
  const n = (estado.pedido || 0) + 1;
  estado.pedido = n;
  estado.pendiente = true;
  const ahora = estado.vista;
  if (ahora.btn) ahora.btn.disabled = true;
  let r;
  try { r = await pedir(); } catch (e) { r = { estado: 'ERROR', detalle: M('nucleo.texto', { texto: e && e.message ? e.message : String(e) }) }; }
  if (n !== estado.pedido) return; // hay una consulta posterior, o se ha borrado
  estado.pendiente = false;
  estado.resultado = juntar(r);
  const v = estado.vista;
  if (v.btn) v.btn.disabled = false;
  if (v.zona.isConnected) v.pintarRes(v.zona, estado.resultado);
}

function olvidarConsulta(estado) {
  estado.pedido = (estado.pedido || 0) + 1;
  estado.pendiente = false;
  estado.resultado = null;
  if (estado.vista && estado.vista.btn) estado.vista.btn.disabled = false;
}

/* ---------- Pantalla 1: buscar norma ---------- */

async function vistaBuscar() {
  const inTexto = el('input', {
    type: 'text', id: 'q', value: busqueda.texto, autocomplete: 'off', role: 'combobox',
    'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': 'sugerencias',
    placeholder: t('ui.buscar.placeholder'),
  });
  const lista = el('ul', { id: 'sugerencias', class: 'sugerencias', role: 'listbox', hidden: true });
  let sugs = [];
  let activa = -1;

  const cerrar = () => { lista.hidden = true; inTexto.setAttribute('aria-expanded', 'false'); activa = -1; inTexto.removeAttribute('aria-activedescendant'); };
  const marcar = () => {
    [...lista.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === activa)));
    if (activa >= 0) inTexto.setAttribute('aria-activedescendant', 'sug' + activa); else inTexto.removeAttribute('aria-activedescendant');
  };
  const elegir = (s) => { cerrar(); ir({ tipo: 'ficha', id: s.id, etiqueta: s.siglas[0] || s.nombre }); };

  inTexto.addEventListener('input', async () => {
    busqueda.texto = inTexto.value;
    const r = await window.boe.atajos({ consulta: inTexto.value });
    sugs = r.sugerencias || [];
    rep(lista, ...sugs.map((s, i) => el('li', {
      id: 'sug' + i, role: 'option', 'aria-selected': 'false',
      onmousedown: (ev) => { ev.preventDefault(); elegir(s); },
    }, el('strong', null, s.siglas.join(' / ') || '—'), ' · ', s.nombre)));
    lista.hidden = !sugs.length;
    inTexto.setAttribute('aria-expanded', String(sugs.length > 0));
    activa = -1;
  });
  inTexto.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown' && sugs.length) { ev.preventDefault(); activa = (activa + 1) % sugs.length; marcar(); }
    else if (ev.key === 'ArrowUp' && sugs.length) { ev.preventDefault(); activa = (activa - 1 + sugs.length) % sugs.length; marcar(); }
    else if (ev.key === 'Escape') cerrar();
    else if (ev.key === 'Enter' && activa >= 0) { ev.preventDefault(); elegir(sugs[activa]); }
  });
  inTexto.addEventListener('blur', cerrar);

  const radio = (valor, texto) => el('label', null,
    el('input', { type: 'radio', name: 'ambito', value: valor, checked: busqueda.ambito === valor, onchange: () => { busqueda.ambito = valor; } }), texto);
  const zonaCom = el('div', { class: 'comunidades' });
  window.boe.comunidades().then((cs) => rep(zonaCom, ...ordenarPorNombre(cs).map((c) => el('label', { class: 'ligera' },
    el('input', { type: 'checkbox', value: c.slug, checked: busqueda.comunidades.includes(c.slug),
      onchange: (ev) => { busqueda.comunidades = ev.target.checked ? [...busqueda.comunidades, c.slug] : busqueda.comunidades.filter((x) => x !== c.slug); } }),
    ' ' + tx(c.nombre)))));

  const zonaRes = el('div', { 'aria-live': 'polite' });
  const espera = () => t('ui.espera.boe');
  const buscar = async (offset = 0) => {
    // «Mostrar más» sigue la búsqueda lanzada, aunque después se haya cambiado el texto o los filtros.
    if (!offset) {
      if (inTexto.value.trim().length < 2) { olvidarConsulta(busqueda); rep(zonaRes, bandaEstado('ERROR', t('boe.dos_caracteres'))); return; }
      busqueda.texto = inTexto.value;
      busqueda.consulta = { texto: busqueda.texto, ambito: busqueda.ambito, comunidades: busqueda.comunidades, solo_vigentes: busqueda.solo_vigentes };
    }
    cerrar();
    rep(zonaRes, cargando(espera()));
    const previo = busqueda.resultado;
    await consultar(busqueda, () => window.boe.buscar({ ...busqueda.consulta, offset }),
      (r) => (offset && previo && previo.estado === 'OK' && r.estado === 'OK' ? { ...r, normas: [...previo.normas, ...r.normas] } : r));
  };

  add($main, 
    el('h2', null, t('ui.sec.buscar')),
    el('form', { onsubmit: (ev) => { ev.preventDefault(); buscar(); } },
      el('div', { class: 'fila' },
        el('div', { class: 'crece' }, el('label', { for: 'q' }, t('ui.buscar.campo')), inTexto, lista),
        el('button', { type: 'submit', class: 'btn' }, t('ui.buscar.boton'))),
      el('fieldset', null, el('legend', null, t('ui.buscar.filtros')),
        el('div', { class: 'opciones' },
          el('label', null, el('input', { type: 'checkbox', checked: busqueda.solo_vigentes, onchange: (ev) => { busqueda.solo_vigentes = ev.target.checked; } }), t('ui.buscar.solo_vigentes')),
          radio('todos', t('ui.buscar.ambito_todos')), radio('estatal', t('ui.buscar.ambito_estatal')), radio('autonomico', t('ui.buscar.ambito_autonomico'))),
        el('details', { open: busqueda.comunidades.length > 0 }, el('summary', null, t('ui.buscar.elegir_ccaa')), zonaCom),
        el('p', { class: 'meta' }, t('ui.buscar.nota_ccaa')))),
    zonaRes);
  mostrarConsulta(busqueda, zonaRes, { espera, pintarRes: (z, x) => pintarResultado(z, x, buscar) });
  inTexto.focus();
}

function pintarResultado(zona, r, buscarMas) {
  if (r.estado !== 'OK') { rep(zona, bandaEstado(r.estado, r.detalle), r.aviso ? avisoOficial(r.aviso) : null); return; }
  rep(zona, 
    el('p', { class: 'meta' }, t('ui.buscar.resumen', { n: r.normas.length, fuente: r.fuente, fecha: r.consultado })),
    ...r.normas.map((n) => el('article', { class: 'tarjeta' },
      el('h3', null, el('button', { type: 'button', class: 'enlace', onclick: () => ir({ tipo: 'ficha', id: n.id, etiqueta: n.numero_oficial || n.id }) }, n.titulo)),
      el('div', { class: 'meta' }, [n.rango, n.numero_oficial, t('ui.norma.publicada', { fecha: n.fecha_publicacion }), n.vigencia_agotada ? t('ui.norma.vigencia_agotada') : t('ui.norma.con_vigencia')].filter(Boolean).join(' · ')),
      procedenciaBloque(n.procedencia))),
    r.hay_mas ? el('button', { type: 'button', class: 'btn sec', onclick: () => buscarMas(r.siguiente_offset) }, t('ui.buscar.mas')) : null,
    avisoOficial(r.aviso));
}

/* ---------- Pantalla 2: ficha de la norma ---------- */

async function vistaFicha(v) {
  add($main, el('h2', null, t('ui.ficha.titulo')), cargando(t('ui.ficha.cargando')));
  const r = await window.boe.ficha({ id: v.id });
  if (!visible(v)) return;
  rep($main, el('h2', null, t('ui.ficha.titulo')));
  if (r.estado !== 'OK') { add($main, bandaEstado(r.estado, r.detalle)); return; }
  const f = r.ficha;
  v.etiqueta = f.numero_oficial || f.id;
  const dato = (k, val) => (val ? el('tr', null, el('th', { scope: 'row' }, k), el('td', null, val)) : null);

  add($main, 
    el('h3', null, f.titulo),
    r.estado_base
      ? el('div', { class: 'banda alerta', role: 'alert' }, el('strong', null, t(`ui.ficha.figura.${r.estado_base}`)), f.fecha_derogacion ? t('ui.ficha.fecha_derogacion', { fecha: f.fecha_derogacion }) : t('ui.ficha.sin_comprobar'))
      : el('div', { class: 'banda ok' }, el('strong', null, t('ui.ficha.sin_derogacion')), t('ui.ficha.sin_derogacion_resto')),
    el('table', null, el('tbody', null,
      dato(t('ui.dato.rango'), f.rango), dato(t('ui.dato.numero'), f.numero_oficial), dato(t('ui.dato.departamento'), f.departamento),
      dato(t('ui.dato.fecha_disposicion'), f.fecha_disposicion), dato(t('ui.dato.fecha_publicacion'), f.fecha_publicacion),
      dato(t('ui.dato.entrada_vigor'), f.fecha_vigencia), dato(t('ui.dato.consolidacion'), f.estado_consolidacion))),
    el('p', null, el('button', { type: 'button', class: 'btn', onclick: () => ir({ tipo: 'articulo', id: f.id, titulo: f.titulo, etiqueta: M('ui.ficha.miga_articulos') }) }, t('ui.ficha.ver_articulos'))),
    procedenciaBloque(r.procedencia),
    avisoOficial(r.aviso));

  const a = r.analisis;
  add($main, el('h3', null, t('ui.analisis.titulo')));
  if (!a) { add($main, bandaEstado('ERROR', t('ui.analisis.error', { detalle: tx(r.analisis_error) || t('ui.analisis.sin_detalle') }))); return; }
  const tablaRefs = (refs) => el('table', null,
    el('thead', null, el('tr', null, el('th', null, t('ui.tabla.relacion')), el('th', null, t('ui.tabla.norma')), el('th', null, t('ui.tabla.detalle')))),
    el('tbody', null, refs.map((x) => el('tr', null,
      el('td', null, x.relacion || ''),
      el('td', null, x.norma ? el('button', { type: 'button', class: 'enlace', onclick: () => ir({ tipo: 'ficha', id: x.norma, etiqueta: x.norma }, { apilar: true }) }, x.norma) : ''),
      el('td', null, x.detalle || '')))));
  const post = a.referencias_posteriores || [];
  const ant = a.referencias_anteriores || [];
  add($main, ...(post.length ? [el('h4', null, t('ui.analisis.posteriores', { n: post.length, limite: post.length >= 60 ? t('ui.analisis.limite') : '' })), tablaRefs(post)]
    : [el('p', { class: 'meta' }, t('ui.analisis.sin_posteriores'))]));
  if (ant.length) add($main, el('h4', null, t('ui.analisis.anteriores', { n: ant.length })), tablaRefs(ant));
  if (a.materias && a.materias.length) add($main, el('h4', null, t('ui.dato.materias')), el('p', null, a.materias.join(' · ')));
  if (a.notas && a.notas.length) add($main, el('h4', null, t('ui.analisis.notas')), el('ul', null, a.notas.map((n) => el('li', null, n))));
}

/* ---------- Pantalla 3: índice y texto del artículo vigente ---------- */

async function vistaArticulo(v) {
  const zonaIdx = el('div');
  const zonaTexto = el('div', { 'aria-live': 'polite' });
  let pedido = 0; // solo se pinta la respuesta del último artículo pedido
  let pedidoIdx = 0; // ídem para el filtro del índice

  const mostrar = async (params) => {
    const n = ++pedido;
    rep(zonaTexto, cargando(t('ui.cargando.texto')));
    const r = await window.boe.articulo({ id: v.id, ...params });
    if (n !== pedido || !zonaTexto.isConnected) return;
    if (r.estado !== 'OK') { rep(zonaTexto, bandaEstado(r.estado, r.detalle)); return; }
    rep(zonaTexto, 
      el('h3', null, r.titulo),
      r.estado_base ? el('div', { class: 'banda alerta', role: 'alert' }, el('strong', null, t('ui.articulo.figura', { estado: t(`estado_base.${r.estado_base}`) }))) : null,
      r.coincidencia === 'aproximada' ? el('div', { class: 'banda aviso' }, t('ui.articulo.aproximada')) : null,
      r.sin_contenido ? el('div', { class: 'banda alerta', role: 'alert' }, el('strong', null, t('ui.articulo.sin_contenido', { nota: r.sin_contenido }))) : null,
      [r.aviso_articulo, r.aviso_rango, r.aviso_apartado].map((m) => (m ? el('div', { class: 'banda aviso' }, m) : null)),
      r.aun_no_vigente ? el('div', { class: 'banda aviso', role: 'alert' }, el('strong', null, t('ui.articulo.no_vigente')), t('ui.articulo.no_vigente_resto', { fecha: r.version_desde })) : null,
      r.aviso_actualizacion ? el('div', { class: 'banda aviso', role: 'alert' }, el('strong', null, t('ui.articulo.sin_comprobar')), r.aviso_actualizacion) : null,
      el('p', { class: 'meta' }, t('ui.articulo.version', { norma: r.norma }), el('strong', null, r.version_desde || t('ui.articulo.no_consta'))),
      el('div', { class: 'texto', tabindex: '0', role: 'region', 'aria-label': t('ui.articulo.aria') }, r.texto),
      procedenciaBloque(r.procedencia),
      avisoOficial(r.aviso));
  };

  // El filtro lo aplica el manejador sobre el índice ENTERO (aquí solo llegan 400 bloques como mucho).
  const pintarIdx = async (filtro) => {
    const n = ++pedidoIdx;
    const r = await window.boe.indice({ id: v.id, filtro });
    if (n !== pedidoIdx || !zonaIdx.isConnected) return;
    if (r.estado !== 'OK' && r.estado !== 'SIN_RESULTADOS') { rep(zonaIdx, bandaEstado(r.estado, r.detalle)); return; }
    rep(zonaIdx, 
      el('div', { class: 'lista', role: 'list' }, r.bloques.length
        ? r.bloques.map((b) => el('button', { type: 'button', role: 'listitem', onclick: (ev) => {
          zonaIdx.querySelectorAll('[aria-current]').forEach((x) => x.removeAttribute('aria-current'));
          ev.currentTarget.setAttribute('aria-current', 'true');
          mostrar({ bloque: b.bloque });
        } }, b.titulo || b.bloque))
        : el('p', { class: 'meta relleno' }, t('ui.articulo.filtro_vacio'))),
      r.truncado ? el('p', { class: 'meta' }, t('ui.articulo.recortado')) : null);
  };

  const inFiltro = el('input', { type: 'text', id: 'filtro', placeholder: t('ui.indice.filtrar'), oninput: () => pintarIdx(inFiltro.value) });
  const inArt = el('input', { type: 'text', id: 'art', placeholder: t('ui.articulo.ejemplo') });

  add($main, 
    el('h2', null, t('ui.articulo.titulo')),
    el('p', { class: 'meta' }, v.titulo || v.id),
    el('div', { class: 'cols' },
      el('div', null,
        el('form', { onsubmit: (ev) => { ev.preventDefault(); if (inArt.value.trim()) mostrar({ articulo: inArt.value }); } },
          el('label', { for: 'art' }, t('ui.articulo.ir')), el('div', { class: 'fila' }, el('div', { class: 'crece' }, inArt), el('button', { type: 'submit', class: 'btn' }, t('ui.ver')))),
        el('label', { for: 'filtro', class: 'sep' }, t('ui.indice.titulo')), inFiltro, zonaIdx),
      zonaTexto));

  add(zonaIdx, cargando(t('ui.articulo.cargando_indice')));
  inArt.focus();
  await pintarIdx('');
}

/* ---------- Pantalla 4: verificar escrito ---------- */

const MAX_ESCRITO = 200000; // el mismo tope se comprueba en el proceso principal
const escrito = { texto: '', resultado: null };
const MAX_CITA_SUELTA = 300; // ídem
const suelta = { texto: '', resultado: null };

const ESTADO_CITA = {
  OK: [M('ui.cita.OK'), 'ok', M('ui.cita_expl.OK')],
  NORMA_VIGENTE: [M('ui.cita.NORMA_VIGENTE'), 'ok', M('ui.cita_expl.NORMA_VIGENTE')],
  NORMA_DEROGADA: [M('ui.cita.NORMA_DEROGADA'), 'mal', M('ui.cita_expl.NORMA_DEROGADA')],
  NORMA_ANULADA: [M('ui.cita.NORMA_ANULADA'), 'mal', M('ui.cita_expl.NORMA_ANULADA')],
  VIGENCIA_AGOTADA: [M('ui.cita.VIGENCIA_AGOTADA'), 'mal', M('ui.cita_expl.VIGENCIA_AGOTADA')],
  AUN_NO_VIGENTE: [M('ui.cita.AUN_NO_VIGENTE'), 'duda', M('ui.cita_expl.AUN_NO_VIGENTE')],
  TEXTO_SIN_COMPROBAR: [M('ui.cita.TEXTO_SIN_COMPROBAR'), 'duda', M('ui.cita_expl.TEXTO_SIN_COMPROBAR')],
  ARTICULO_NO_ENCONTRADO: [M('ui.cita.ARTICULO_NO_ENCONTRADO'), 'mal', ''],
  ARTICULO_SIN_CONTENIDO: [M('ui.cita.ARTICULO_SIN_CONTENIDO'), 'mal', M('ui.cita_expl.ARTICULO_SIN_CONTENIDO')],
  APARTADO_A_REVISAR: [M('ui.cita.APARTADO_A_REVISAR'), 'duda', ''],
  NORMA_NO_VIGENTE: [M('ui.cita.NORMA_NO_VIGENTE'), 'mal', M('ui.cita_expl.NORMA_NO_VIGENTE')],
  IDIOMA_NO_DISPONIBLE: [M('ui.cita.IDIOMA_NO_DISPONIBLE'), 'duda', ''],
  SIN_TEXTO: [M('ui.cita.SIN_TEXTO'), 'duda', ''],
  NO_RESUELTA: [M('ui.cita.NO_RESUELTA'), 'duda', ''],
  AMBIGUA: [M('ui.cita.AMBIGUA'), 'duda', M('ui.cita_expl.AMBIGUA')],
  ESTADO_INCIERTO: [M('ui.cita.ESTADO_INCIERTO'), 'duda', M('ui.cita_expl.ESTADO_INCIERTO')],
  ERROR: [M('ui.cita.ERROR'), 'duda', ''],
};

function filaCita(c) {
  const [etq, clase, expl] = ESTADO_CITA[c.estado] || [c.estado, 'duda', ''];
  const articulo = c.articulo_titulo
    ? [c.articulo_titulo, c.coincidencia === 'aproximada' ? t('informe.aproximada') : '', c.version_desde ? el('div', { class: 'meta' }, t('ui.cita.version_desde', { fecha: c.version_desde })) : null, c.version_texto ? el('div', { class: 'meta' }, c.version_texto) : null]
    : (c.estado === 'ARTICULO_NO_ENCONTRADO' ? t('ui.cita.no_encontrado') : '—');
  const explicacion = [expl, c.aviso_vigencia, c.aviso_version, c.aviso_idioma, c.detalle, c.aviso_apartado, c.aviso_articulo, c.aviso_rango, c.aviso_actualizacion].map(tx).filter(Boolean).join(' ');
  return el('tr', null,
    el('td', null, c.cita),
    el('td', null, c.norma ? [c.norma, el('div', { class: 'meta' }, c.norma_id || '')] : el('span', { class: 'meta' }, t('ui.cita.sin_resolver')),
      (c.alternativas || []).map((a) => el('div', { class: 'meta' }, `¿${a.titulo} (${a.id})? `, a.url ? enlaceExterno(t('ui.abrir'), a.url) : null))),
    el('td', null, el('span', { class: `etiqueta ${clase}` }, etq),
      c.fecha_derogacion ? el('div', { class: 'meta' }, t('ui.cita.derogada_el', { fecha: c.fecha_derogacion })) : null,
      c.fin_de_vigencia ? el('div', { class: 'meta' }, t('informe.fin_de_vigencia', { fecha: c.fin_de_vigencia })) : null,
      c.vigencia ? el('div', { class: 'meta' }, t('ui.cita.bopv', { vigencia: c.vigencia })) : null,
      explicacion ? el('div', { class: 'meta' }, explicacion) : null),
    el('td', null, articulo),
    el('td', null, c.fuente && c.estado !== 'NO_RESUELTA' ? c.fuente : '—'),
    el('td', null, c.url ? enlaceExterno(t('ui.abrir'), c.url) : '—',
      c.url_doue ? [el('br'), enlaceExterno('DOUE', c.url_doue)] : (c.eli ? [el('br'), enlaceExterno('ELI', c.eli)] : null)));
}

function tablaCitas(citas, consultado) {
  return el('div', { class: 'tabla-desliza' }, el('table', { class: 'citas' },
    el('caption', { class: 'meta' }, t('ui.consultado', { fecha: consultado })),
    el('thead', null, el('tr', null, [t('ui.tabla.texto_citado'), t('ui.tabla.norma_resuelta'), t('ui.tabla.estado'), t('ui.tabla.articulo'), t('ui.tabla.fuente'), t('ui.tabla.enlace')].map((h) => el('th', { scope: 'col' }, h)))),
    el('tbody', null, citas.map(filaCita))));
}

// El aviso de cada fuente presente, sin mezclarlos (regla 7): se mira la clave de la fuente, nunca su texto.
function avisosDeCitas(citas, avisos) {
  const fuentes = new Set(citas.filter((c) => c.aviso).map((c) => c.fuente_clave));
  return [
    fuentes.has('boe') ? el('div', { class: 'banda aviso' }, el('strong', null, t('ui.fuente.boe_dos_puntos')), avisos.boe) : null,
    fuentes.has('bopv') ? el('div', { class: 'banda aviso' }, el('strong', null, t('ui.fuente.bopv_dos_puntos')), avisos.euskadi) : null,
    avisos.ue && fuentes.has('ue') ? el('div', { class: 'banda aviso' }, el('strong', null, t('ui.fuente.ue_dos_puntos')), avisos.ue) : null,
  ];
}

/* Citas del TJUE: jurisprudencia comprobada en CELLAR. Tabla, recuento y aviso propios, nunca mezclados con las normas (regla 8). */

const CLASE_CITA_TJUE = { COINCIDE: 'ok', EXISTE: 'ok', DISCREPANCIA: 'mal', AMBIGUA: 'duda', NO_RESUELTA: 'duda', ERROR: 'mal' };

// La ficha se abre en la pestaña TJUE (con su cabecera, pie y aviso); las migas devuelven aquí.
function abrirCitaTJUE(celex) {
  const raiz = { tipo: 'tjue', etiqueta: SECCIONES.find((s) => s.tipo === 'tjue').etiqueta };
  pilas.tjue = [raiz, { tipo: 'tjueFicha', referencia: celex, idioma: tjueEstado.idioma, tipoDoc: '', etiqueta: celex, desdeEscrito: true }];
  irSeccion('tjue');
}
const botonFichaTJUE = (celex) => el('button', { type: 'button', class: 'btn sec', onclick: () => abrirCitaTJUE(celex) }, t('ui.tjue.ver_la_ficha'));

function filaCitaTJUE(c) {
  const r = c.resolucion;
  // «Existe» a secas no va en verde si puede ser un expediente que no es del TJUE.
  const clase = c.posible_expediente && c.estado === 'EXISTE' ? 'duda' : CLASE_CITA_TJUE[c.estado] || 'duda';
  return el('tr', null,
    el('td', null, c.cita, c.citado_texto ? el('div', { class: 'meta' }, t('informe.segun_escrito', { datos: tx(c.citado_texto) })) : null),
    el('td', null,
      r ? [`${r.tipo_documento} · ${r.asunto}`, el('div', { class: 'meta' }, [r.tribunal, r.fecha && t('tjue.de_fecha', { fecha: r.fecha }), r.ecli, t('ui.celex', { celex: r.celex })].filter(Boolean).join(' · ')), atribucionTJUE(r.atribucion)]
        : el('span', { class: 'meta' }, c.alternativas.length ? t('ui.tjue.ninguna_elegida') : t('ui.cita.sin_resolver')),
      c.alternativas.map((a) => el('div', null,
        el('button', { type: 'button', class: 'enlace', onclick: () => abrirCitaTJUE(a.celex) }, t('ui.tjue.documento', { tipo: a.tipo_documento || t('ui.tabla.resolucion'), celex: a.celex })),
        el('div', { class: 'meta' }, [a.fecha && t('tjue.de_fecha', { fecha: a.fecha }), a.ecli].filter(Boolean).join(' · ')), atribucionTJUE(a.atribucion)))),
    el('td', null, el('span', { class: `etiqueta ${clase}` }, c.rotulo),
      el('div', { class: 'meta' }, c.detalle),
      c.posible_expediente ? el('div', { class: 'banda aviso' }, c.posible_expediente) : null),
    el('td', null, c.fuente),
    el('td', null, r ? [botonFichaTJUE(r.celex), r.url ? el('div', null, enlaceExterno('EUR-Lex', r.url)) : null, r.url_curia ? el('div', null, enlaceExterno('InfoCuria', r.url_curia)) : null] : '—'));
}

function bloqueCitasTJUE(r) {
  const citas = r.tjue || [];
  if (!citas.length) return null;
  return [
    el('h3', null, t('ui.tjue.citada')),
    el('div', { class: 'tabla-desliza' }, el('table', { class: 'citas' },
      el('caption', { class: 'meta' }, t('ui.consultado', { fecha: r.consultado })),
      el('thead', null, el('tr', null, [t('ui.tabla.texto_citado'), t('ui.tabla.resolucion'), t('ui.tabla.estado'), t('ui.tabla.fuente'), t('ui.tabla.enlaces')].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', null, citas.map(filaCitaTJUE)))),
    el('p', { class: 'meta' }, r.nota_tjue),
    el('div', { class: 'banda aviso' }, el('strong', null, t('ui.fuente.tjue_dos_puntos')), r.avisos.tjue),
  ];
}

// Banda de resumen propia: estas citas no suman con las de normas.
function bandaResumenTJUE(res) {
  if (!res.citas) return null;
  const clase = res.no_coinciden || res.sin_consultar ? 'alerta' : res.ambiguas || res.no_resueltas || res.posibles_expedientes ? 'aviso' : 'ok';
  return el('div', { class: `banda ${clase}`, role: 'status' }, el('strong', null, tx(res.texto) + '.'));
}

/* Cita suelta: una línea, encima del cuadro del escrito. */

// Cómo se presenta el texto devuelto: nunca como vigente si no lo es o no se ha podido comprobar.
function rotuloTexto(c) {
  if (c.fuente_clave === 'bopv') return t('ui.rotulo.bopv');
  return t(ROTULOS_TEXTO.includes(c.estado) ? `ui.rotulo.${c.estado}` : 'ui.rotulo.literal');
}
const ROTULOS_TEXTO = ['TEXTO_SIN_COMPROBAR', 'AUN_NO_VIGENTE', 'NORMA_DEROGADA', 'NORMA_ANULADA', 'VIGENCIA_AGOTADA'];

function pintarCitaSuelta(zona, r) {
  if (r.estado !== 'OK') { rep(zona, bandaEstado(r.estado, r.detalle)); return; }
  rep(zona,
    r.truncado ? el('div', { class: 'banda aviso' }, r.truncado.mensaje) : null,
    r.citas.length ? tablaCitas(r.citas, r.consultado) : null,
    r.citas.filter((c) => c.texto).map((c) => [
      el('h4', null, `${rotuloTexto(c)} · ${c.cita}`),
      el('div', { class: 'texto', tabindex: '0', role: 'region', 'aria-label': `${rotuloTexto(c)}: ${c.cita}` }, c.texto),
    ]),
    r.nota ? el('p', { class: 'meta' }, r.nota) : null,
    avisosDeCitas(r.citas, r.avisos),
    bloqueCitasTJUE(r),
    r.nota_jurisprudencia ? el('p', { class: 'meta' }, r.nota_jurisprudencia) : null);
}

function bloqueCitaSuelta() {
  const campo = el('input', { type: 'text', id: 'cita-suelta', maxlength: String(MAX_CITA_SUELTA), spellcheck: 'false', autocomplete: 'off',
    placeholder: t('ui.suelta.ejemplo') });
  campo.value = suelta.texto;
  campo.addEventListener('input', () => { suelta.texto = campo.value; });
  const zona = el('div', { 'aria-live': 'polite' });
  const btn = el('button', { type: 'submit', class: 'btn' }, t('ui.suelta.boton'));
  const espera = () => t('ui.suelta.cargando');
  const comprobar = async () => {
    rep(zona, cargando(espera()));
    await consultar(suelta, () => window.boe.verificarCitaSuelta({ cita: campo.value }));
  };
  mostrarConsulta(suelta, zona, { btn, espera, pintarRes: pintarCitaSuelta });
  return el('div', { class: 'suelta' },
    el('form', { onsubmit: (ev) => { ev.preventDefault(); comprobar(); } },
      el('label', { for: 'cita-suelta' }, t('ui.suelta.etiqueta')),
      el('div', { class: 'fila' }, el('div', { class: 'crece' }, campo), btn)),
    zona);
}

function vistaEscrito() {
  const area = el('textarea', { id: 'escrito', rows: '12', maxlength: String(MAX_ESCRITO), spellcheck: 'false',
    placeholder: t('ui.escrito.placeholder') });
  area.value = escrito.texto;
  const contador = el('p', { class: 'meta', id: 'contador', 'aria-live': 'polite' });
  const contar = () => { contador.textContent = t('ui.escrito.contador', { escritos: i18n.numero(area.value.length), maximo: i18n.numero(MAX_ESCRITO) }); };
  area.addEventListener('input', () => { escrito.texto = area.value; contar(); });
  contar();
  const zonaRes = el('div', { 'aria-live': 'polite' });
  const btn = el('button', { type: 'submit', class: 'btn' }, t('ui.escrito.verificar'));

  const espera = () => t('ui.escrito.cargando');
  const verificar = async () => {
    if (!area.value.trim()) { olvidarConsulta(escrito); rep(zonaRes, bandaEstado('ERROR', t('escrito.pega_texto'))); return; }
    rep(zonaRes, cargando(espera()));
    await consultar(escrito, () => window.boe.verificarEscrito({ texto: area.value }));
  };

  add($main,
    el('h2', null, t('ui.escrito.titulo')),
    bloqueCitaSuelta(),
    el('form', { onsubmit: (ev) => { ev.preventDefault(); verificar(); } },
      el('label', { for: 'escrito' }, t('ui.escrito.etiqueta')),
      area, contador,
      el('div', { class: 'fila' }, btn,
        el('button', { type: 'button', class: 'btn sec', onclick: () => { area.value = ''; escrito.texto = ''; olvidarConsulta(escrito); contar(); rep(zonaRes); area.focus(); } }, t('ui.escrito.borrar'))),
      el('p', { class: 'meta' }, t('ui.escrito.nota'))),
    zonaRes,
    bloqueCendojManual());
  mostrarConsulta(escrito, zonaRes, { btn, espera, pintarRes: pintarVerificacion });
  document.getElementById('cita-suelta').focus();
}

function pintarVerificacion(zona, r) {
  if (r.estado === 'ERROR') { rep(zona, bandaEstado(r.estado, r.detalle)); return; }
  if (r.estado === 'SIN_RESULTADOS') { rep(zona, bandaEstado(r.estado, r.detalle)); return; }
  const estadoCopia = el('span', { class: 'meta', role: 'status' });
  const s = r.resumen;
  const juris = r.jurisprudencia;
  rep(zona,
    s.citas ? el('div', { class: `banda ${s.con_problemas ? 'alerta' : s.sin_comprobar ? 'aviso' : 'ok'}`, role: 'status' },
      el('strong', null, [t('ui.escrito.resumen_citas', { n: s.citas }), t('ui.escrito.resumen_correctas', { n: s.correctas }), t('ui.escrito.resumen_sin_comprobar', { n: s.sin_comprobar }), t('ui.escrito.resumen_problemas', { n: s.con_problemas })])) : null,
    bandaResumenTJUE(s.tjue),
    juris.length ? el('div', { class: 'banda aviso', role: 'status' }, t('ui.escrito.juris_resumen', { n: juris.length })) : null,
    r.truncado ? el('div', { class: 'banda alerta', role: 'alert' }, r.truncado.mensaje) : null,
    el('div', { class: 'fila' },
      el('button', { type: 'button', class: 'btn sec', onclick: async () => {
        const ok = await window.boe.copiar(r.informe_texto + textoAnotaciones(r.jurisprudencia));
        estadoCopia.textContent = ok ? t('ui.escrito.informe_copiado') : t('ui.escrito.informe_no_copiado');
      } }, t('ui.escrito.copiar_informe')), estadoCopia),
    s.citas ? tablaCitas(r.citas, r.consultado) : el('p', { class: 'meta' }, t('ui.escrito.sin_normas')),
    r.nota ? el('p', { class: 'meta' }, r.nota) : null,
    avisosDeCitas(r.citas, r.avisos),
    bloqueCitasTJUE(r),
    juris.length ? [
      el('h3', null, t('ui.escrito.otra_juris')),
      el('div', { class: 'tabla-desliza' }, el('table', null,
        el('thead', null, el('tr', null, el('th', { scope: 'col' }, t('ui.tabla.texto_citado')), el('th', { scope: 'col' }, t('ui.tabla.estado')), el('th', { scope: 'col' }, t('ui.tabla.comprobacion')))),
        el('tbody', null, juris.map((j) => el('tr', null,
          el('td', null, j.cita),
          j.estado === 'TC_CONSULTABLE'
            ? [el('td', null, j.detalle, ' · ', el('button', { type: 'button', class: 'enlace', onclick: () => irSeccion('tc') }, t('ui.escrito.ir_tc'))), el('td', null, '—')]
            : j.estado === 'NO_VERIFICADA_HUDOC'
              ? [el('td', { 'data-cita': j.cita }, celdaEstadoCendoj(j)), el('td', null, accionesHudoc(j))]
              : [el('td', { 'data-cita': j.cita }, celdaEstadoCendoj(j)), el('td', null, accionesCendoj(j))]))))),
      juris.some((j) => j.estado === 'NO_VERIFICADA_CENDOJ')
        ? el('p', { class: 'meta' }, t('ui.escrito.nota_cendoj'))
        : null,
      juris.some((j) => j.estado === 'NO_VERIFICADA_HUDOC')
        ? el('p', { class: 'meta' }, t('ui.escrito.nota_hudoc'))
        : null,
    ] : null);
}

/* ---------- TEDH: la comprobación la hace el usuario en HUDOC, en su navegador ---------- */

function accionesHudoc(j) {
  const msg = el('span', { class: 'meta', role: 'status' });
  const copiar = (texto, que, conValor) => el('button', { type: 'button', class: 'btn sec', onclick: async () => {
    msg.textContent = (await window.boe.copiar(texto)) ? t('ui.copiado_valor', { que, valor: texto }) : t('ui.no_copiado');
  } }, t('ui.copiar_que', { que }) + (conValor ? ' ' + texto : ''));
  return [
    el('button', { type: 'button', class: 'btn sec', onclick: () => window.boe.hudocAbrirNavegador() }, t('ui.hudoc.abrir')),
    j.tedh.demandas.map((d) => copiar(d, t('ui.hudoc.demanda'), j.tedh.demandas.length > 1)),
    j.tedh.ecli ? copiar(j.tedh.ecli, 'ECLI', false) : null,
    el('div', null, msg),
    formAnotacion(j)];
}

/* ---------- CENDOJ (nivel 1): búsqueda autorizada por el usuario, una cada vez ---------- */

// Como los llama el propio buscador del CENDOJ.
const ORGANOS_CENDOJ = { TS: M('ui.organo.TS'), AN: M('ui.organo.AN'), TSJ: M('ui.organo.TSJ'), AP: M('ui.organo.AP') };
const cendoj = { anotaciones: {}, manual: { numero: '', organo: '' }, ultimoEstado: null };
let $estadoCendoj = null; // zona de mensajes del CENDOJ en la vista visible

window.boe.cendojAnotaciones().then((a) => { cendoj.anotaciones = a || {}; });
window.boe.alEstadoCendoj((e) => { cendoj.ultimoEstado = e; pintarEstadoCendoj(); });

function celdaEstadoCendoj(j) {
  const a = cendoj.anotaciones[j.cita];
  if (!a) return el('span', { class: 'etiqueta duda' }, j.detalle);
  return [el('span', { class: 'etiqueta ok' }, t(a.fuente === 'tedh' ? 'ui.anotar.verificada_hudoc' : 'ui.anotar.verificada_cendoj')),
    el('div', { class: 'meta' }, [a.roj ? t('ui.anotar.roj', { roj: a.roj }) : null, a.ecli ? t('tjue.archivo.ecli', { ecli: a.ecli }) : null, t('ui.anotar.anotado', { fecha: a.anotado.slice(0, 10) })].filter(Boolean).join(' · '))];
}

function accionesCendoj(j) {
  const p = j.cendoj || {};
  const buscar = el('button', { type: 'button', class: 'btn sec', onclick: () => {
    if (p.numero && p.organo) { pedirAutorizacion({ numero: p.numero, organo: p.organo, origen: 'escrito' }); return; }
    // Sin número de resolución en la cita: lo escribe el usuario en la búsqueda manual (nunca se usa una fecha).
    cendoj.manual = { numero: '', organo: p.organo || '' };
    pintar();
    cendoj.ultimoEstado = { estado: 'SIN_NUMERO' };
    pintarEstadoCendoj();
    const n = document.getElementById('cendoj-numero');
    if (n) n.focus();
  } }, t('ui.cendoj.buscar'));
  return [buscar,
    p.numero ? el('div', { class: 'meta' }, t('ui.cendoj.numero_organo', { numero: p.numero, organo: ORGANOS_CENDOJ[p.organo] ? tx(ORGANOS_CENDOJ[p.organo]) : t('ui.cendoj.organo_a_elegir') })) : el('div', { class: 'meta' }, t('ui.cendoj.sin_numero_en_cita')),
    formAnotacion(j)];
}

function formAnotacion(j) {
  const a = cendoj.anotaciones[j.cita];
  const tedh = j.estado === 'NO_VERIFICADA_HUDOC';
  const chk = el('input', { type: 'checkbox', checked: !!a });
  const roj = el('input', { type: 'text', maxlength: '40', placeholder: t('ui.anotar.roj_opcional'), 'aria-label': 'ROJ' });
  const ecli = el('input', { type: 'text', maxlength: '40', placeholder: t('ui.anotar.ecli_opcional'), 'aria-label': 'ECLI' });
  if (tedh) ecli.setAttribute('maxlength', '50');
  roj.value = a && a.roj ? a.roj : '';
  ecli.value = a && a.ecli ? a.ecli : '';
  const msg = el('span', { class: 'meta', role: 'status' });
  const guardar = async () => {
    const r = await window.boe.cendojAnotar({ cita: j.cita, verificada: chk.checked, roj: roj.value, ecli: ecli.value, fuente: tedh ? 'tedh' : 'cendoj' });
    if (r.estado !== 'OK') { msg.textContent = tx(r.detalle); return; }
    if (r.anotacion) cendoj.anotaciones[j.cita] = r.anotacion; else delete cendoj.anotaciones[j.cita];
    // Solo cambia la celda del estado: repintar la pantalla la subiría al principio.
    msg.textContent = '';
    for (const c of $main.querySelectorAll('[data-cita]')) if (c.getAttribute('data-cita') === j.cita) rep(c, celdaEstadoCendoj(j));
  };
  return el('details', { class: 'anotar', open: !!a },
    el('summary', null, t('ui.anotar.titulo')),
    el('label', { class: 'ligera' }, chk, ' ' + t(tedh ? 'ui.anotar.verificada_hudoc' : 'ui.anotar.verificada_cendoj')),
    tedh ? null : roj, ecli,
    el('div', { class: 'fila' }, el('button', { type: 'button', class: 'btn sec', onclick: guardar }, t('ui.anotar.guardar')), msg),
    el('p', { class: 'meta' }, t('ui.anotar.nota')));
}

function textoAnotaciones(juris) {
  const l = juris.filter((j) => cendoj.anotaciones[j.cita]).map((j) => {
    const a = cendoj.anotaciones[j.cita];
    return t(a.fuente === 'tedh' ? 'ui.anotar.linea_hudoc' : 'ui.anotar.linea_cendoj',
      { cita: j.cita, datos: `${a.roj ? `, ROJ ${a.roj}` : ''}${a.ecli ? `, ${a.ecli}` : ''}`, fecha: a.anotado.slice(0, 10) });
  });
  return l.length ? `\n\n${t('ui.anotar.cabecera')}\n` + l.join('\n') : '';
}

/**
 * Campo «Nº de resolución» del CENDOJ (en «Verificar escrito» y en «Buscar en todas»): sin límite de longitud, para no cortar
 * nunca lo pegado en silencio. Al pegar o terminar de escribir algo con siglas («STS 99999/2001») saca N/AAAA y el tipo de
 * órgano y los pone en sus campos; si no se puede, lo dice y deja lo escrito. Devuelve el aviso (un <p>) y la función `aplicar`.
 */
function enlazarNumeroCendoj(num, sel, alCambiar) {
  const aviso = el('p', { class: 'aviso-campo', role: 'status' });
  let rellenado = null; // último N/AAAA puesto por aplicar(): su mensaje se mantiene mientras el campo no cambie
  const aplicar = () => {
    const r = CENDOJ_CAMPO.interpretarNumeroCendoj(num.value);
    if (r.accion === 'NADA' && num.value === rellenado) return r;
    rellenado = r.accion === 'RELLENAR' ? r.numero : null;
    aviso.textContent = '';
    if (r.accion === 'RELLENAR') {
      num.value = r.numero;
      if (r.organo) sel.value = r.organo;
      aviso.textContent = r.organo
        ? t('ui.cendoj.tomado', { numero: r.numero, organo: tx(ORGANOS_CENDOJ[r.organo]) })
        : t('ui.cendoj.tomado_sin_organo', { numero: r.numero });
      alCambiar(r);
    } else if (r.accion === 'AVISAR') {
      aviso.textContent = tx(r.mensaje);
    }
    return r;
  };
  num.addEventListener('change', aplicar);
  num.addEventListener('paste', () => setTimeout(aplicar, 0));
  return { aviso, aplicar };
}

/** Búsqueda suelta: Nº de resolución + tipo de órgano (nunca fecha ni texto libre). */
function bloqueCendojManual() {
  const num = el('input', { type: 'text', id: 'cendoj-numero', placeholder: t('ui.cendoj.ejemplo_numero'), autocomplete: 'off' });
  num.value = cendoj.manual.numero;
  num.addEventListener('input', () => { cendoj.manual.numero = num.value; });
  const sel = el('select', { id: 'cendoj-organo' },
    el('option', { value: '' }, t('ui.elige')),
    Object.entries(ORGANOS_CENDOJ).map(([k, v]) => el('option', { value: k }, v)));
  sel.value = cendoj.manual.organo;
  sel.addEventListener('change', () => { cendoj.manual.organo = sel.value; });
  const enlace = enlazarNumeroCendoj(num, sel, (r) => { cendoj.manual.numero = r.numero; if (r.organo) cendoj.manual.organo = r.organo; });
  $estadoCendoj = el('div', { 'aria-live': 'polite' });
  const bloque = el('section', { class: 'tarjeta', 'aria-labelledby': 'cendoj-titulo' },
    el('h3', { id: 'cendoj-titulo' }, t('ui.cendoj.titulo')),
    el('form', { onsubmit: (ev) => { ev.preventDefault(); enlace.aplicar(); pedirAutorizacion({ numero: num.value, organo: sel.value, origen: 'manual' }); } },
      el('div', { class: 'fila' },
        el('div', null, el('label', { for: 'cendoj-numero' }, t('ui.cendoj.numero')), num, enlace.aviso),
        el('div', null, el('label', { for: 'cendoj-organo' }, t('ui.cendoj.organo')), sel),
        el('button', { type: 'submit', class: 'btn sec' }, t('ui.cendoj.buscar')),
        el('button', { type: 'button', class: 'btn sec', onclick: () => window.boe.cendojAbrirNavegador() }, t('ui.cendoj.abrir_navegador'))),
      el('p', { class: 'meta' }, t('ui.cendoj.antes'))),
    $estadoCendoj,
    bloqueRegistroCendoj());
  pintarEstadoCendoj();
  return bloque;
}

/** Registro local de autorizaciones: el usuario puede verlo, exportarlo y borrarlo. */
function bloqueRegistroCendoj() {
  const estado = el('p', { class: 'meta', role: 'status' });
  const lista = el('div');
  const MENSAJES = {
    VACIO: M('ui.registro.VACIO'), CANCELADO: M('ui.registro.CANCELADO'), BORRADO: M('ui.registro.BORRADO'), ERROR: M('ui.registro.ERROR'),
  };
  const mensaje = (e) => tx(MENSAJES[e] || MENSAJES.ERROR);
  const ver = async () => {
    const r = await window.boe.cendojRegistroVer();
    if (!r.total) { rep(lista); estado.textContent = mensaje('VACIO'); return; }
    estado.textContent = t('ui.registro.total', { n: r.total }) + (r.ilegibles ? t('ui.registro.ilegibles', { n: r.ilegibles }) : '');
    rep(lista, el('table', null,
      el('thead', null, el('tr', null, [t('ui.registro.fecha_hora'), t('ui.cendoj.numero'), t('ui.cendoj.organo'), t('ui.registro.origen')].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', null, r.entradas.map((e) => el('tr', null,
        el('td', null, i18n.fechaHora(e.fecha_hora)),
        el('td', null, el('code', null, e.numero_resolucion)),
        el('td', null, e.tipo_organo),
        el('td', null, t(e.origen === 'escrito' ? 'ui.registro.desde_escrito' : 'ui.registro.a_mano')))))));
  };
  const exportar = async () => {
    const r = await window.boe.cendojRegistroExportar();
    estado.textContent = r.estado === 'EXPORTADO' ? t('ui.registro.exportado', { archivo: r.archivo }) : mensaje(r.estado);
  };
  const borrar = async () => {
    const r = await window.boe.cendojRegistroBorrar();
    estado.textContent = mensaje(r.estado);
    if (r.estado === 'BORRADO' || r.estado === 'VACIO') rep(lista);
  };
  return el('details', { class: 'registro-cendoj' },
    el('summary', null, t('ui.registro.titulo')),
    el('p', { class: 'meta' }, t('ui.registro.nota')),
    el('div', { class: 'fila' },
      el('button', { type: 'button', class: 'btn sec', onclick: ver }, t('ui.registro.ver')),
      el('button', { type: 'button', class: 'btn sec', onclick: exportar }, t('ui.registro.exportar')),
      el('button', { type: 'button', class: 'btn sec', onclick: borrar }, t('ui.registro.borrar'))),
    estado, lista);
}

function fichaManual(f) {
  const copia = el('span', { class: 'meta', role: 'status' });
  return el('div', { class: 'ficha-manual' },
    el('h4', null, t('ui.manual.titulo')),
    el('dl', null, f.campos.filter((c) => c.valor).map((c) => [
      el('dt', null, tx(c.campo) + ':'),
      el('dd', null, el('code', null, c.valor), ' ', el('button', { type: 'button', class: 'enlace', onclick: async () => {
        copia.textContent = (await window.boe.copiar(c.valor)) ? t('ui.manual.copiado', { campo: tx(c.campo) }) : t('ui.no_copiado');
      } }, t('ui.copiar')))])),
    copia,
    el('div', { class: 'fila' }, el('button', { type: 'button', class: 'btn sec', onclick: () => window.boe.cendojAbrirNavegador() }, t('ui.manual.abrir'))),
    el('ul', { class: 'avisos' }, f.avisos.map((a) => el('li', null, a))));
}

// Los nombres de los campos son los del buscador del CENDOJ.
const FICHA_VACIA = (v) => ({
  campos: [{ campo: t('ui.cendoj.campo_numero'), valor: v && v.numero }, { campo: t('ui.cendoj.organo'), valor: v && v.organo_texto }],
  avisos: AVISOS_CENDOJ,
});
const AVISOS_CENDOJ = [M('cendoj.aviso.fecha'), M('cendoj.aviso.salas'), M('cendoj.aviso.texto_libre')];

function pintarEstadoCendoj() {
  if (!$estadoCendoj || !$estadoCendoj.isConnected) return;
  const e = cendoj.ultimoEstado;
  if (!e) { rep($estadoCendoj); return; }
  const valores = e.valores ? t('ui.cendoj.valores', { numero: e.valores.numero, organo: e.valores.organo_texto }) : '';
  const PANEL = {
    SIN_NUMERO: 'aviso',
    PANEL_ABIERTO: 'aviso',
    FORMULARIO_RELLENO: 'ok',
    CAPTCHA: 'alerta',
    SELECTORES_NO_ENCONTRADOS: 'alerta',
    RELLENO_NO_CONFIRMADO: 'alerta',
    ERROR_CARGA: 'alerta',
    PANEL_CERRADO: 'aviso',
  };
  const conocido = PANEL[e.estado];
  const clase = conocido || (['NO_AUTORIZADA', 'ESPERA'].includes(e.estado) ? 'aviso' : 'alerta');
  const texto = conocido ? t(`ui.panel.${e.estado}`, { valores }) : e.detalle || e.estado;
  const fallo = ['CAPTCHA', 'SELECTORES_NO_ENCONTRADOS', 'RELLENO_NO_CONFIRMADO', 'ERROR_CARGA'].includes(e.estado);
  const manual = e.ficha || (fallo ? FICHA_VACIA(e.valores) : null);
  rep($estadoCendoj,
    el('div', { class: `banda ${clase}`, role: clase === 'alerta' ? 'alert' : 'status' }, texto),
    e.estado === 'FORMULARIO_RELLENO' ? el('ul', { class: 'avisos' }, AVISOS_CENDOJ.slice(1, 2).map((a) => el('li', null, a))) : null,
    manual ? fichaManual(manual) : null);
}

/** Pide la búsqueda al proceso principal y, si procede, muestra la ventana de autorización. */
async function pedirAutorizacion(arg) {
  const r = await window.boe.cendojSolicitar(arg);
  if (r.estado !== 'PENDIENTE_AUTORIZACION') { cendoj.ultimoEstado = r; pintarEstadoCendoj(); return; }
  const dlg = el('dialog', { class: 'autorizacion', 'aria-labelledby': 'aut-titulo' });
  let respondida = false;
  const responder = async (autorizar, manual) => {
    if (respondida) return;
    respondida = true;
    dlg.close();
    dlg.remove();
    const res = await window.boe.cendojResponder({ token: r.token, autorizar });
    if (res.estado === 'NO_AUTORIZADA' && !manual) res.ficha = null;
    if (res.estado === 'NO_AUTORIZADA') res.detalle = manual ? M('ui.cendoj.a_mano') : res.detalle;
    cendoj.ultimoEstado = res.estado === 'PANEL_ABIERTO' ? { estado: 'PANEL_ABIERTO' } : res;
    pintarEstadoCendoj();
  };
  const no = el('button', { type: 'button', class: 'btn sec', onclick: () => responder(false) }, t('ui.autorizar.no'));
  add(dlg,
    el('h2', { id: 'aut-titulo' }, t('ui.autorizar.titulo')),
    el('p', null, t('ui.autorizar.abrira'), el('code', null, r.url), t('ui.autorizar.abrira_resto')),
    el('table', null, el('tbody', null, r.campos.map((c) => el('tr', null, el('th', { scope: 'row' }, c.campo), el('td', null, el('code', null, c.valor)))))),
    el('p', { class: 'meta' }, r.no_se_envia),
    el('div', { class: 'banda aviso' }, r.recordatorio),
    el('p', { class: 'meta' }, t('ui.autorizar.una')),
    el('div', { class: 'fila' },
      el('button', { type: 'button', class: 'btn', onclick: () => responder(true) }, t('ui.autorizar.si')),
      no,
      el('button', { type: 'button', class: 'enlace', onclick: () => responder(false, true) }, t('ui.autorizar.a_mano'))));
  // Esc o cerrar la ventana = no autorizar.
  dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); responder(false); });
  document.body.append(dlg);
  dlg.showModal();
  no.focus();
}

/* ---------- Pantalla 5: Tribunal Constitucional ---------- */

const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const tcEstado = (() => {
  const hoy = new Date();
  const hace = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 30);
  return { desde: isoLocal(hace), hasta: isoLocal(hoy), texto: '', resultado: null };
})();

const bandaSentencia = (plural) => el('div', { class: 'banda sentencia', role: 'note' },
  el('strong', null, t(plural ? 'ui.tc.banda_plural' : 'ui.tc.banda_singular')),
  t('ui.tc.banda'));

function vistaTC() {
  const inDesde = el('input', { type: 'date', id: 'tc-desde', value: tcEstado.desde, required: true });
  const inHasta = el('input', { type: 'date', id: 'tc-hasta', value: tcEstado.hasta, required: true });
  const inTexto = el('input', { type: 'text', id: 'tc-texto', value: tcEstado.texto, maxlength: '100', placeholder: t('ui.tc.ejemplo') });
  const zonaRes = el('div', { 'aria-live': 'polite' });
  const btn = el('button', { type: 'submit', class: 'btn' }, t('ui.tc.boton'));

  const espera = () => t('ui.espera.tc');
  const buscar = async () => {
    Object.assign(tcEstado, { desde: inDesde.value, hasta: inHasta.value, texto: inTexto.value });
    rep(zonaRes, cargando(espera()));
    await consultar(tcEstado, () => window.boe.tcBuscar({ fecha_desde: inDesde.value, fecha_hasta: inHasta.value, texto: inTexto.value }));
  };

  add($main,
    el('h2', null, t('ui.tc.titulo')),
    bandaSentencia(true),
    el('form', { onsubmit: (ev) => { ev.preventDefault(); buscar(); } },
      el('div', { class: 'fila' },
        el('div', null, el('label', { for: 'tc-desde' }, t('ui.tc.desde')), inDesde),
        el('div', null, el('label', { for: 'tc-hasta' }, t('ui.hasta')), inHasta),
        el('div', { class: 'crece' }, el('label', { for: 'tc-texto' }, t('ui.tc.filtrar')), inTexto),
        btn),
      el('p', { class: 'meta' }, t('ui.tc.nota'))),
    zonaRes);
  mostrarConsulta(tcEstado, zonaRes, { btn, espera, pintarRes: pintarTC });
  inDesde.focus();
}

function pintarTC(zona, r) {
  if (r.estado !== 'OK') { rep(zona, bandaEstado(r.estado, r.detalle), r.aviso ? avisoOficial(r.aviso) : null); return; }
  rep(zona,
    el('p', { class: 'meta' }, [t('ui.tc.resoluciones', { n: r.sentencias.length }), t('ui.tc.dias', { n: r.dias_revisados }), t('ui.fuente_consultado', { fuente: r.fuente, fecha: r.consultado }),
      r.filtrado_local ? t('ui.tc.filtrado') : '']),
    r.encontradas > r.sentencias.length ? el('div', { class: 'banda aviso' }, t('ui.tc.recortado', { n: r.sentencias.length, total: r.encontradas })) : null,
    ...r.sentencias.map((x) => el('article', { class: 'tarjeta' },
      el('h3', null, el('button', { type: 'button', class: 'enlace', onclick: () => ir({ tipo: 'tcSentencia', id: x.id, etiqueta: x.id }) }, x.titulo)),
      el('div', { class: 'meta' }, t('ui.tc.publicada', { fecha: x.fecha_publicacion })),
      procedenciaBloque({ fuente: r.fuente, fuente_clave: r.fuente_clave, id: x.id, url: x.url, consultado: r.consultado }),
      el('p', { class: 'meta' }, t('ui.tc.pdf_al_abrir')))),
    avisoOficial(r.aviso));
}

async function vistaSentenciaTC(v) {
  add($main, el('h2', null, t('ui.tc.sentencia_titulo')), bandaSentencia(false), cargando(t('ui.tc.cargando')));
  const r = await window.boe.tcTexto({ id: v.id });
  if (!visible(v)) return;
  rep($main, el('h2', null, t('ui.tc.sentencia_titulo')), bandaSentencia(false));
  if (r.estado !== 'OK') {
    add($main, bandaEstado(r.estado, r.detalle),
      r.url_pdf ? el('p', null, enlaceExterno(t('ui.abrir_pdf_boe'), r.url_pdf)) : null);
    return;
  }
  const x = r.sentencia;
  const dato = (k, val) => (val ? el('tr', null, el('th', { scope: 'row' }, k), el('td', null, val)) : null);
  add($main,
    el('h3', null, x.titulo || x.id),
    el('div', { class: 'fila' },
      x.url_pdf ? el('button', { type: 'button', class: 'btn', onclick: () => window.boe.abrirEnlace(x.url_pdf) }, t('ui.abrir_pdf_autentico')) : null,
      x.url ? el('button', { type: 'button', class: 'btn sec', onclick: () => window.boe.abrirEnlace(x.url) }, t('ui.abrir_boe_html')) : null),
    x.url_pdf ? null : el('div', { class: 'banda aviso' }, t('ui.tc.sin_pdf')),
    el('table', null, el('tbody', null,
      dato(t('ui.dato.tipo'), t('ui.tc.tipo')), dato(t('ui.dato.organo'), x.organo), dato(t('ui.dato.rango'), x.rango), dato(t('ui.dato.numero_corto'), x.numero_oficial),
      dato(t('ui.dato.fecha_resolucion'), x.fecha_disposicion), dato(t('ui.dato.publicada_boe'), x.fecha_publicacion),
      dato(t('ui.dato.materias'), x.materias && x.materias.length ? x.materias.join(' · ') : null))),
    x.referencias_a_normas_anteriores && x.referencias_a_normas_anteriores.length ? [
      el('h4', null, t('ui.tc.normas_referidas')),
      el('table', null,
        el('thead', null, el('tr', null, el('th', null, t('ui.tabla.relacion')), el('th', null, t('ui.tabla.norma')), el('th', null, t('ui.tabla.detalle')))),
        el('tbody', null, x.referencias_a_normas_anteriores.map((ref) => el('tr', null,
          el('td', null, ref.relacion || ''), el('td', null, ref.norma || ''), el('td', null, ref.detalle || ''))))),
    ] : null,
    el('h4', null, t('ui.texto')),
    el('div', { class: 'texto', tabindex: '0', role: 'region', 'aria-label': t('ui.tc.aria') }, x.texto),
    procedenciaBloque({ fuente: r.fuente, fuente_clave: r.fuente_clave, id: x.id, url: x.url, url_pdf: x.url_pdf, consultado: r.consultado }),
    avisoOficial(r.aviso));
}

/* ---------- Pantalla 6: País Vasco (BOPV, Open Data Euskadi) ---------- */

const MESES = () => Array.from({ length: 12 }, (_, i) => i18n.mes(i + 1));
const bopvEstado = { anio: String(new Date().getFullYear()), mes: '', texto: '', pagina: 1, resultado: null };

function vistaBopv() {
  const anioMax = new Date().getFullYear();
  const inAnio = el('input', { type: 'number', id: 'bopv-anio', min: '1978', max: String(anioMax), step: '1', value: bopvEstado.anio, required: true });
  const selMes = el('select', { id: 'bopv-mes' }, el('option', { value: '' }, t('ui.bopv.todo_anio')),
    MESES().map((m, i) => el('option', { value: String(i + 1), selected: bopvEstado.mes === String(i + 1) }, m)));
  const inTexto = el('input', { type: 'text', id: 'bopv-texto', value: bopvEstado.texto, maxlength: '100', placeholder: t('ui.bopv.ejemplo') });
  const zonaRes = el('div', { 'aria-live': 'polite' });
  const btn = el('button', { type: 'submit', class: 'btn' }, t('ui.bopv.boton'));

  const espera = () => t('ui.bopv.cargando');
  const buscar = async (pagina = 1) => {
    Object.assign(bopvEstado, { anio: inAnio.value, mes: selMes.value, texto: inTexto.value, pagina });
    rep(zonaRes, cargando(espera()));
    await consultar(bopvEstado, () => window.boe.euskadiBuscar({ anio: Number(inAnio.value), mes: selMes.value ? Number(selMes.value) : null, texto: inTexto.value, pagina }));
  };

  add($main,
    el('h2', null, t('ui.bopv.titulo')),
    el('div', { class: 'banda euskadi', role: 'note' }, el('strong', null, t('ui.bopv.fuente')),
      t('ui.bopv.distinta')),
    el('form', { onsubmit: (ev) => { ev.preventDefault(); buscar(1); } },
      el('div', { class: 'fila' },
        el('div', null, el('label', { for: 'bopv-anio' }, t('ui.bopv.anio')), inAnio),
        el('div', null, el('label', { for: 'bopv-mes' }, t('ui.bopv.mes')), selMes),
        el('div', { class: 'crece' }, el('label', { for: 'bopv-texto' }, t('ui.bopv.filtrar')), inTexto),
        btn),
      el('div', { class: 'banda aviso' }, el('strong', null, t('ui.bopv.local')), t('ui.bopv.local_resto'))),
    zonaRes);
  mostrarConsulta(bopvEstado, zonaRes, { btn, espera, pintarRes: (z, x) => pintarBopv(z, x, buscar) });
  inAnio.focus();
}

function pintarBopv(zona, r, buscar) {
  const paginacion = !r.mes_completo && r.total_paginas > 1 ? el('div', { class: 'fila' },
    r.pagina > 1 ? el('button', { type: 'button', class: 'btn sec', onclick: () => buscar(r.pagina - 1) }, t('ui.bopv.anterior')) : null,
    el('span', { class: 'meta' }, t('ui.bopv.pagina', { n: r.pagina, total: r.total_paginas })),
    r.pagina < r.total_paginas ? el('button', { type: 'button', class: 'btn sec', onclick: () => buscar(r.pagina + 1) }, t('ui.bopv.siguiente')) : null) : null;
  if (r.estado !== 'OK') { rep(zona, bandaEstado(r.estado, r.detalle), paginacion, r.aviso ? avisoOficial(r.aviso) : null); return; }
  rep(zona,
    el('p', { class: 'meta' }, r.mes_completo
      ? [t('ui.bopv.resumen_mes', { n: r.normas.length, periodo: tx(r.periodo), revisadas: r.revisadas, total: r.total_periodo }), t('ui.fuente_consultado', { fuente: r.fuente, fecha: r.consultado }),
        r.filtrado_local ? t('ui.bopv.filtrado_revisado') : '']
      : [t('ui.bopv.resumen_pagina', { n: r.normas.length, total: r.total_periodo }), t('ui.fuente_consultado', { fuente: r.fuente, fecha: r.consultado }),
        r.filtrado_local ? t('ui.bopv.filtrado_pagina') : '']),
    r.mes_completo && !r.completo ? el('div', { class: 'banda aviso' }, t('ui.bopv.incompleto')) : null,
    paginacion,
    ...r.normas.map((n) => el('article', { class: 'tarjeta' },
      el('h3', null, el('button', { type: 'button', class: 'enlace', onclick: () => ir({ tipo: 'bopvNorma', id: n.id, etiqueta: 'BOPV ' + n.id }) }, n.titulo)),
      el('div', { class: 'meta' }, [n.rango, n.fecha_disposicion && t('ui.bopv.disposicion', { fecha: n.fecha_disposicion }), n.fecha_publicacion && t('ui.norma.publicada', { fecha: n.fecha_publicacion }),
        n.departamento, n.vigencia && t('ui.bopv.vigencia', { vigencia: n.vigencia })].filter(Boolean).join(' · ')),
      procedenciaBloque({ fuente: r.fuente, fuente_clave: r.fuente_clave, id: n.id, url: (n.descargas.find((d) => d.formato === 'pdf') || {}).url || n.url, consultado: r.consultado }))),
    paginacion,
    avisoOficial(r.aviso));
}

async function vistaNormaBopv(v) {
  add($main, el('h2', null, t('ui.bopv.disposicion_titulo')), cargando(t('ui.bopv.cargando_disposicion')));
  const r = await window.boe.euskadiTexto({ id: v.id });
  if (!visible(v)) return;
  rep($main, el('h2', null, t('ui.bopv.disposicion_titulo')),
    el('div', { class: 'banda euskadi', role: 'note' }, el('strong', null, t('ui.bopv.fuente')), t('ui.bopv.no_boe')));
  if (r.estado !== 'OK') { add($main, bandaEstado(r.estado, r.detalle)); return; }
  const n = r.norma;
  const dato = (k, val) => (val ? el('tr', null, el('th', { scope: 'row' }, k), el('td', null, val)) : null);
  const vigente = r.vigente === true;
  const refs = (titulo, lista) => (lista && lista.length ? [el('h4', null, titulo), el('ul', null, lista.map((x) => el('li', null,
    x.tipo ? x.tipo + ': ' : '', x.titulo || x.url || '')))] : null);
  add($main,
    el('h3', null, n.titulo),
    n.vigencia ? el('div', { class: `banda ${vigente ? 'ok' : 'alerta'}` }, el('strong', null, t('ui.bopv.vigencia_segun')), n.vigencia,
      vigente ? '' : t('ui.bopv.revisalo')) : el('div', { class: 'banda aviso' }, t('ui.bopv.sin_vigencia')),
    n.descargas.length ? el('div', { class: 'fila' }, n.descargas.map((d) => el('button', { type: 'button', class: d.formato === 'pdf' ? 'btn' : 'btn sec', onclick: () => window.boe.abrirEnlace(d.url) },
      t('ui.bopv.abrir_oficial', { formato: String(d.formato || '').toUpperCase() })))) : el('div', { class: 'banda aviso' }, t('ui.bopv.sin_descargas')),
    el('table', null, el('tbody', null,
      dato(t('ui.dato.rango'), n.rango), dato(t('ui.dato.fecha_disposicion'), n.fecha_disposicion), dato(t('ui.dato.fecha_publicacion'), n.fecha_publicacion),
      dato(t('ui.dato.organo'), n.organo), dato(t('ui.dato.departamento'), n.departamento), dato(t('ui.dato.seccion'), n.seccion), dato(t('ui.dato.ambito'), n.ambito_territorial),
      dato(t('ui.dato.materias'), n.materias.length ? n.materias.join(' · ') : null))),
    refs(t('ui.bopv.ref_anteriores'), n.referencias_anteriores),
    refs(t('ui.bopv.ref_posteriores'), n.referencias_posteriores),
    el('h4', null, t('ui.bopv.texto')),
    n.texto ? el('div', { class: 'texto', tabindex: '0', role: 'region', 'aria-label': t('ui.bopv.aria') }, n.texto)
      : bandaEstado('NO_RESUELTA', t('ui.bopv.sin_texto')),
    procedenciaBloque({ fuente: r.fuente, fuente_clave: r.fuente_clave, id: n.id, url: n.url, consultado: r.consultado }),
    avisoOficial(r.aviso));
}

/* ---------- Pantalla 7: BORME (Registro Mercantil) ---------- */

// Los resultados llevan datos personales (administradores, apoderados…): solo viven en esta memoria,
// mientras la app está abierta. El núcleo no guarda en disco ningún documento del BORME.
const bormeEstado = (() => {
  const hoy = new Date();
  const hace = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 30);
  return { denominacion: '', provincia: '', desde: isoLocal(hace), hasta: isoLocal(hoy), resultado: null };
})();
let bormeProvincias = null;

const bandaBorme = () => el('div', { class: 'banda sentencia', role: 'note' },
  el('strong', null, t('ui.borme.banda_titulo')), t('ui.borme.banda'));

async function vistaBorme() {
  const v = pila[pila.length - 1];
  if (!bormeProvincias) bormeProvincias = await window.boe.bormeProvincias();
  if (!visible(v)) return;
  const inDen = el('input', { type: 'text', id: 'borme-den', value: bormeEstado.denominacion, maxlength: '120', required: true, placeholder: t('ui.borme.ejemplo') });
  const selProv = el('select', { id: 'borme-prov' },
    el('option', { value: '' }, t('ui.borme.todas_provincias')),
    bormeProvincias.map((p) => el('option', { value: p.codigo, selected: p.codigo === bormeEstado.provincia }, p.nombre)));
  const inDesde = el('input', { type: 'date', id: 'borme-desde', value: bormeEstado.desde, min: '2009-01-01', required: true });
  const inHasta = el('input', { type: 'date', id: 'borme-hasta', value: bormeEstado.hasta, min: '2009-01-01', required: true });
  const zonaRes = el('div', { 'aria-live': 'polite' });
  const btn = el('button', { type: 'submit', class: 'btn' }, t('ui.borme.boton'));

  const espera = () => t('ui.espera.borme');
  const buscar = async () => {
    Object.assign(bormeEstado, { denominacion: inDen.value, provincia: selProv.value, desde: inDesde.value, hasta: inHasta.value });
    rep(zonaRes, cargando(espera()));
    await consultar(bormeEstado, () => window.boe.bormeBuscar({ denominacion: inDen.value, provincia: selProv.value, fecha_desde: inDesde.value, fecha_hasta: inHasta.value }));
  };

  add($main,
    el('h2', null, t('ui.borme.titulo')),
    bandaBorme(),
    el('form', { onsubmit: (ev) => { ev.preventDefault(); buscar(); } },
      el('div', { class: 'fila' },
        el('div', { class: 'crece' }, el('label', { for: 'borme-den' }, t('ui.borme.denominacion')), inDen),
        el('div', null, el('label', { for: 'borme-prov' }, t('ui.borme.provincia')), selProv)),
      el('div', { class: 'fila' },
        el('div', null, el('label', { for: 'borme-desde' }, t('ui.borme.desde')), inDesde),
        el('div', null, el('label', { for: 'borme-hasta' }, t('ui.hasta')), inHasta),
        btn),
      el('p', { class: 'meta' }, t('ui.borme.nota'))),
    zonaRes);
  mostrarConsulta(bormeEstado, zonaRes, { btn, espera, pintarRes: pintarBorme });
  inDen.focus();
}

function pintarBorme(zona, r) {
  if (r.estado !== 'OK') { rep(zona, bandaEstado(r.estado, r.detalle), r.aviso ? avisoOficial(r.aviso) : null); return; }
  const paginas = (x) => (x.paginas ? t('ui.borme.paginas', { paginas: x.paginas }) : '');
  rep(zona,
    el('p', { class: 'meta' }, [t('ui.borme.actos_inscritos', { n: r.encontrados.actos }), t('ui.borme.y_anuncios', { n: r.encontrados.anuncios }), t('ui.borme.dias', { n: r.dias_con_borme, total: r.dias_revisados }), t('ui.fuente_consultado', { fuente: r.fuente, fecha: r.consultado })]),
    r.nota_indice ? el('div', { class: 'banda aviso' }, `${tx(r.nota_indice)} (${r.dias_sin_indice.join(', ')})`) : null,
    r.truncado ? el('div', { class: 'banda aviso' }, t('ui.borme.truncado')) : null,
    r.actos.length ? [
      el('h3', null, t('ui.borme.actos_titulo', { donde: r.provincia ? r.provincia.nombre : t('ui.borme.toda_espana_min') })),
      ...r.actos.map((x) => el('article', { class: 'tarjeta' },
        el('h4', null, x.denominacion),
        el('div', { class: 'meta' }, t('ui.borme.acto', { tipo: x.tipo || x.seccion_nombre || t('ui.borme.acto_inscrito'), fecha: x.fecha_publicacion, numero: x.numero_acto || '—' }) +
          (x.fecha_indicada ? t('ui.borme.fecha_indicada', { fecha: x.fecha_indicada }) : '') + paginas(x)),
        x.texto ? el('div', { class: 'texto', tabindex: '0', role: 'region', 'aria-label': t('ui.borme.aria_acto', { numero: x.numero_acto || '', empresa: x.denominacion }) }, x.texto) : null,
        procedenciaBloque({ fuente: r.fuente, fuente_clave: r.fuente_clave, id: x.documento_id, url: x.url, url_pdf: x.url_pdf, consultado: r.consultado }),
        x.fecha_actualizacion ? el('p', { class: 'meta' }, t('ui.borme.actualizacion', { fecha: x.fecha_actualizacion })) : null)),
    ] : null,
    r.anuncios.length ? [
      el('h3', null, t('ui.borme.anuncios_titulo')),
      ...r.anuncios.map((x) => el('article', { class: 'tarjeta' },
        el('h4', null, el('button', { type: 'button', class: 'enlace', onclick: () => ir({ tipo: 'bormeAnuncio', id: x.id, etiqueta: x.id }) }, x.denominacion)),
        el('div', { class: 'meta' }, t('ui.borme.anuncio', { apartado: x.apartado || t('ui.borme.anuncio_generico'), fecha: x.fecha_publicacion }) + paginas(x)),
        procedenciaBloque({ fuente: r.fuente, fuente_clave: r.fuente_clave, id: x.id, url: x.url, url_pdf: x.url_pdf, consultado: r.consultado }))),
    ] : null,
    avisoOficial(r.aviso));
}

async function vistaAnuncioBorme(v) {
  add($main, el('h2', null, t('ui.borme.anuncio_titulo')), bandaBorme(), cargando(t('ui.borme.cargando')));
  const r = await window.boe.bormeTexto({ id: v.id });
  if (!visible(v)) return;
  rep($main, el('h2', null, t('ui.borme.anuncio_titulo')), bandaBorme());
  if (r.estado !== 'OK') {
    add($main, bandaEstado(r.estado, r.detalle),
      r.url_pdf ? el('p', null, enlaceExterno(t('ui.abrir_pdf_boe'), r.url_pdf)) : null);
    return;
  }
  const x = r.anuncio;
  const dato = (k, val) => (val ? el('tr', null, el('th', { scope: 'row' }, k), el('td', null, val)) : null);
  add($main,
    el('h3', null, x.denominacion || x.id),
    el('div', { class: 'fila' },
      x.url_pdf ? el('button', { type: 'button', class: 'btn', onclick: () => window.boe.abrirEnlace(x.url_pdf) }, t('ui.abrir_pdf_autentico')) : null,
      x.url ? el('button', { type: 'button', class: 'btn sec', onclick: () => window.boe.abrirEnlace(x.url) }, t('ui.abrir_boe_html')) : null),
    el('table', null, el('tbody', null,
      dato(t('ui.dato.tipo'), t('ui.borme.tipo')), dato(t('ui.dato.apartado'), x.apartado), dato(t('ui.dato.seccion'), x.seccion_nombre),
      dato(t('ui.dato.publicado_borme'), x.fecha_publicacion), dato(t('ui.dato.numero_borme'), x.diario_numero),
      dato(t('ui.dato.paginas'), x.pagina_inicial ? `${x.pagina_inicial}-${x.pagina_final}` : null), dato(t('ui.dato.actualizacion'), x.fecha_actualizacion))),
    el('h4', null, t('ui.texto')),
    el('div', { class: 'texto', tabindex: '0', role: 'region', 'aria-label': t('ui.borme.aria') }, x.texto),
    procedenciaBloque({ fuente: r.fuente, fuente_clave: r.fuente_clave, id: x.id, url: x.url, url_pdf: x.url_pdf, consultado: r.consultado }),
    avisoOficial(r.aviso));
}

/* ---------- Unión Europea (CELLAR): fuente distinta del BOE, con su aviso en cada respuesta ---------- */

const ueEstado = { cita: '', texto_es: '', texto_en: '', tipo: '', desde: '', hasta: '', idioma: 'es', resultado: null };
const IDIOMAS_UE = { es: M('ui.ue.castellano'), en: M('ui.ue.ingles') };
const otroIdiomaUE = (i) => (i === 'es' ? 'en' : 'es');
const CARGANDO_UE = M('ui.espera.oficina');
// Un acto no vigente tiene ficha y texto: se muestran, con el aviso bien visible.
const conContenidoUE = (r) => r.estado === 'OK' || r.estado === 'NORMA_NO_VIGENTE';

const bandaUE = () => el('div', { class: 'banda ue', role: 'note' }, el('strong', null, t('ui.ue.fuente')),
  t('ui.ue.distinta'));

function selectorIdiomaUE(id, etiqueta, valor, alCambiar) {
  return el('div', null, el('label', { for: id }, etiqueta),
    el('select', { id, class: 'corto', onchange: (ev) => alCambiar(ev.target.value) },
      Object.entries(IDIOMAS_UE).map(([v, n]) => el('option', { value: v, selected: v === valor }, n))));
}

// Lo que dice CELLAR sobre el vigor, sin completar lo que no consta.
function vigorUE(x) {
  if (x.aviso_vigencia) return t('ui.vigor.revisar'); // lo que dice CELLAR no basta: el detalle va en el aviso
  if (x.en_vigor === false) return t('ui.vigor.no_vigente') + (x.fin_de_vigencia ? t('ui.vigor.fin', { fecha: x.fin_de_vigencia }) : t('ui.vigor.sin_fin'));
  const fin = x.fin_de_vigencia ? t('ui.vigor.fin_previsto', { fecha: x.fin_de_vigencia }) : '';
  return t(x.en_vigor === true ? 'ui.vigor.en_vigor' : 'ui.vigor.no_indicada') + fin;
}

const avisoVigorUE = (x) => (x.aviso_vigencia ? el('div', { class: 'banda alerta', role: 'alert' }, x.aviso_vigencia) : null);

function bandaVigorUE(x) {
  if (x.aviso_vigencia) return avisoVigorUE(x);
  const clase = x.en_vigor === false ? 'alerta' : x.en_vigor === true ? 'ok' : 'aviso';
  const v = vigorUE(x);
  return el('div', { class: `banda ${clase}`, role: x.en_vigor === false ? 'alert' : false }, el('strong', null, v[0].toUpperCase() + v.slice(1) + '.'));
}

// El aviso de la versión; si el texto puede no ser el que rige, se destaca.
const avisoVersionUE = (r) => (!r.aviso_version ? null : r.version_comprobada === false
  ? el('div', { class: 'banda alerta', role: 'alert' }, el('strong', null, t('ui.articulo.sin_comprobar')), r.aviso_version)
  : el('div', { class: 'banda aviso' }, r.aviso_version));
const conocidoUE = (x) => (x.conocido_como ? el('div', { class: 'meta' }, t('ui.ue.conocido', { nombres: x.conocido_como.join(' · ') })) : null);
const botonDOUE = (url) => (url ? el('button', { type: 'button', class: 'btn sec', onclick: () => window.boe.abrirEnlace(url) }, t('ui.ue.abrir_doue')) : null);

// Si no está en el idioma pedido, se dice; el otro solo se pide si el usuario pulsa el botón.
function noDisponibleUE(v, r) {
  const otro = otroIdiomaUE(v.idioma);
  return [bandaEstado(r.estado, r.detalle),
    r.estado === 'IDIOMA_NO_DISPONIBLE'
      ? el('p', null, el('button', { type: 'button', class: 'btn sec', onclick: () => { v.idioma = otro; pintar(); } }, t('ui.ue.probar_en', { idioma: t(`idioma_ue.${otro}`) }))) : null,
    botonDOUE(r.url_doue),
    procedenciaBloque(r.procedencia),
    r.aviso ? avisoOficial(r.aviso) : null];
}

function abrirActoUE(norma, etiqueta, { apilar = false, idioma = ueEstado.idioma } = {}) {
  ir({ tipo: 'ueFicha', norma, idioma, etiqueta }, { apilar });
}

function vistaUE() {
  const campo = (id, clave, attrs) => {
    const c = el('input', { type: 'text', id, oninput: (ev) => { ueEstado[clave] = ev.target.value; }, ...attrs });
    c.value = ueEstado[clave];
    return c;
  };
  const anio = (id, clave) => campo(id, clave, { type: 'number', min: '1952', max: String(new Date().getFullYear() + 1), step: '1' });
  const inCita = campo('ue-cita', 'cita', { maxlength: '200', placeholder: t('ui.ue.ejemplo_cita') });
  const selTipo = el('select', { id: 'ue-tipo', onchange: (ev) => { ueEstado.tipo = ev.target.value; } },
    [['', t('ui.ue.todos')], ['reglamento', t('ui.ue.reglamentos')], ['directiva', t('ui.ue.directivas')], ['decision', t('ui.ue.decisiones')]]
      .map(([v, n]) => el('option', { value: v, selected: v === ueEstado.tipo }, n)));
  const zonaRes = el('div', { 'aria-live': 'polite' });
  const btn = el('button', { type: 'submit', class: 'btn' }, t('ui.buscar_titulo'));

  const espera = () => tx(CARGANDO_UE);
  const buscar = async () => {
    rep(zonaRes, cargando(espera()));
    await consultar(ueEstado, () => window.boe.ueBuscar({
      texto_es: ueEstado.texto_es, texto_en: ueEstado.texto_en, tipo: ueEstado.tipo,
      anio_desde: ueEstado.desde, anio_hasta: ueEstado.hasta, idioma: ueEstado.idioma,
    }));
  };

  add($main,
    el('h2', null, t('ui.ue.titulo')),
    bandaUE(),
    selectorIdiomaUE('ue-idioma', t('ui.ue.idioma_resultados'), ueEstado.idioma, (v) => { ueEstado.idioma = v; }),
    el('form', { class: 'suelta', onsubmit: (ev) => { ev.preventDefault(); const c = inCita.value.trim(); if (c) abrirActoUE(c, c); } },
      el('h3', null, t('ui.ue.ir_acto')),
      el('div', { class: 'fila' },
        el('div', { class: 'crece' }, el('label', { for: 'ue-cita' }, t('ui.ue.cita')), inCita),
        el('button', { type: 'submit', class: 'btn' }, t('ui.ver_ficha')))),
    el('form', { onsubmit: (ev) => { ev.preventDefault(); buscar(); } },
      el('h3', null, t('ui.ue.por_palabras')),
      el('div', { class: 'fila' },
        el('div', { class: 'crece' }, el('label', { for: 'ue-es' }, t('ui.ue.palabras_es')), campo('ue-es', 'texto_es', { maxlength: '200', placeholder: t('ui.ue.ejemplo_es') })),
        el('div', { class: 'crece' }, el('label', { for: 'ue-en' }, t('ui.ue.palabras_en')), campo('ue-en', 'texto_en', { maxlength: '200', placeholder: t('ui.ue.ejemplo_en') }))),
      el('div', { class: 'fila' },
        el('div', null, el('label', { for: 'ue-tipo' }, t('ui.ue.tipo_acto')), selTipo),
        el('div', null, el('label', { for: 'ue-desde' }, t('ui.anio_inicial')), anio('ue-desde', 'desde')),
        el('div', null, el('label', { for: 'ue-hasta' }, t('ui.anio_final')), anio('ue-hasta', 'hasta')),
        btn),
      el('p', { class: 'meta' }, t('ui.ue.nota'))),
    zonaRes);
  mostrarConsulta(ueEstado, zonaRes, { btn, espera, pintarRes: pintarBusquedaUE });
  inCita.focus();
}

function pintarBusquedaUE(zona, r) {
  if (r.estado !== 'OK') { rep(zona, bandaEstado(r.estado, r.detalle), avisoOficial(r.aviso)); return; }
  rep(zona,
    el('p', { class: 'meta' }, [t('ui.ue.resumen', { n: r.normas.length, idioma: t(`idioma_ue.${r.idioma}`) }), t('ui.fuente_consultado', { fuente: r.fuente, fecha: r.consultado })]),
    r.hay_mas ? el('div', { class: 'banda aviso' }, t('ui.ue.hay_mas')) : null,
    ...r.normas.map((n) => el('article', { class: 'tarjeta' },
      el('h3', null, el('button', { type: 'button', class: 'enlace', onclick: () => abrirActoUE(n.celex, n.celex, { idioma: r.idioma }) }, n.titulo || t('ui.tjue.documento', { tipo: n.tipo, celex: n.celex }))),
      n.aviso_idioma ? el('div', { class: 'banda aviso' }, n.aviso_idioma) : null,
      el('div', { class: 'meta' }, [n.tipo, n.fecha_documento && t('tjue.de_fecha', { fecha: n.fecha_documento }), vigorUE(n), encontradaEn(n)].filter(Boolean).join(' · ')),
      avisoVigorUE(n),
      conocidoUE(n),
      procedenciaBloque(n.procedencia))),
    avisoOficial(r.aviso));
}

async function vistaFichaUE(v) {
  const idioma = v.idioma;
  const titulo = () => [el('h2', null, t('ui.ue.ficha_titulo')), bandaUE(),
    selectorIdiomaUE('ue-idioma-ficha', t('idioma.etiqueta'), idioma, (i) => { v.idioma = i; pintar(); })];
  add($main, titulo(), cargando(tx(CARGANDO_UE)));
  const r = await window.boe.ueFicha({ norma: v.norma, idioma });
  if (!visible(v) || v.idioma !== idioma) return;
  rep($main, titulo());
  if (!conContenidoUE(r)) { add($main, noDisponibleUE(v, r)); return; }
  const dato = (k, val) => (val ? el('tr', null, el('th', { scope: 'row' }, k), el('td', null, val)) : null);
  const c = r.version_consolidada_vigente;
  add($main,
    el('h3', null, r.titulo || t('ui.tjue.documento', { tipo: r.tipo, celex: r.celex })),
    r.aviso_idioma ? el('div', { class: 'banda aviso', role: 'alert' }, r.aviso_idioma) : null,
    r.titulo_es && !r.titulo ? el('p', null, t('ui.ue.titulo_es', { titulo: r.titulo_es })) : null,
    conocidoUE(r),
    bandaVigorUE(r),
    el('table', null, el('tbody', null,
      dato(t('ui.dato.tipo'), r.tipo), dato('CELEX', r.celex), dato(t('ui.dato.fecha_documento'), r.fecha_documento), dato(t('ui.dato.fin_vigencia'), r.fin_de_vigencia),
      dato(t('ui.ue.version_vigente'), c ? [t('ui.ue.version_de', { fecha: c.desde }), enlaceExterno(t('ui.abrir_eurlex'), c.url)] : t('ui.ue.sin_version')))),
    el('div', { class: 'fila' },
      el('button', { type: 'button', class: 'btn', onclick: () => ir({ tipo: 'ueArticulos', norma: r.celex, idioma, etiqueta: M('ui.ficha.miga_articulos') }) }, t('ui.ficha.ver_articulos')),
      botonDOUE(r.url_doue)),
    procedenciaBloque(r.procedencia),
    r.versiones_consolidadas.length ? [el('h4', null, t('ui.ue.versiones', { n: r.versiones_consolidadas.length })),
      el('p', null, r.versiones_consolidadas.map((x) => x.desde + (x.futura ? t('ui.ue.futura') : '')).join(' · '))] : null,
    el('h4', null, t('ui.ue.modificada')),
    r.modificada_por.length
      ? el('ul', null, r.modificada_por.map((x) => el('li', null, el('button', { type: 'button', class: 'enlace', onclick: () => abrirActoUE(x, x, { apilar: true, idioma }) }, x))))
      : el('p', { class: 'meta' }, t('ui.ue.sin_modificaciones')),
    avisoOficial(r.aviso));
}

async function vistaArticulosUE(v) {
  const zonaCab = el('div');
  const zonaPie = el('div'); // procedencia y aviso del índice, debajo para no empujar el texto
  const zonaIdx = el('div');
  const zonaTexto = el('div', { 'aria-live': 'polite' });
  const idioma = v.idioma;
  let articulos = [];
  let pedido = 0; // solo se pinta la respuesta del último artículo pedido

  const mostrar = async (articulo) => {
    const n = ++pedido;
    v.articulo = articulo;
    rep(zonaTexto, cargando(t('ui.cargando.texto')));
    const r = await window.boe.ueArticulo({ norma: v.norma, articulo, idioma });
    if (n !== pedido || !zonaTexto.isConnected) return;
    if (!conContenidoUE(r)) { rep(zonaTexto, noDisponibleUE(v, r)); return; }
    rep(zonaTexto,
      el('h3', null, [r.articulo, r.articulo_titulo].filter(Boolean).join('. ')),
      r.estado === 'NORMA_NO_VIGENTE' || r.aviso_vigencia ? bandaVigorUE(r) : null,
      el('p', { class: 'meta' }, r.version_desde ? t('ui.ue.version_coma', { version: tx(r.version) }) : r.version, r.version_desde ? el('strong', null, r.version_desde) : null),
      avisoVersionUE(r),
      el('div', { class: 'texto', tabindex: '0', role: 'region', 'aria-label': t('ui.articulo.aria') }, r.texto),
      el('p', { class: 'meta' }, r.nota_version),
      el('div', { class: 'fila' }, botonDOUE(r.url_doue),
        r.url_version ? el('button', { type: 'button', class: 'btn sec', onclick: () => window.boe.abrirEnlace(r.url_version) }, t('ui.ue.abrir_version')) : null),
      procedenciaBloque(r.procedencia),
      avisoOficial(r.aviso));
  };

  const pintarIdx = (filtro) => {
    const f = plano(filtro);
    const vis = f ? articulos.filter((a) => plano(`${a.rotulo} ${a.titulo || ''}`).includes(f)) : articulos;
    rep(zonaIdx, el('div', { class: 'lista', role: 'list' }, vis.length
      ? vis.map((a) => el('button', { type: 'button', role: 'listitem', onclick: (ev) => {
        zonaIdx.querySelectorAll('[aria-current]').forEach((x) => x.removeAttribute('aria-current'));
        ev.currentTarget.setAttribute('aria-current', 'true');
        mostrar(a.numero);
      } }, [a.rotulo, a.titulo].filter(Boolean).join('. ')))
      : el('p', { class: 'meta relleno' }, t('ui.ue.filtro_vacio'))));
  };

  const inFiltro = el('input', { type: 'text', id: 'ue-filtro', placeholder: t('ui.indice.filtrar'), oninput: () => pintarIdx(inFiltro.value) });
  const inArt = el('input', { type: 'text', id: 'ue-art', maxlength: '80', placeholder: t('ui.ue.ejemplo_art') });

  add($main,
    el('h2', null, t('ui.ue.articulos_titulo')),
    bandaUE(),
    selectorIdiomaUE('ue-idioma-art', t('idioma.etiqueta'), idioma, (i) => { v.idioma = i; pintar(); }),
    zonaCab,
    el('div', { class: 'cols' },
      el('div', null,
        el('form', { onsubmit: (ev) => { ev.preventDefault(); if (inArt.value.trim()) mostrar(inArt.value.trim()); } },
          el('label', { for: 'ue-art' }, t('ui.articulo.ir')), el('div', { class: 'fila' }, el('div', { class: 'crece' }, inArt), el('button', { type: 'submit', class: 'btn' }, t('ui.ver')))),
        el('label', { for: 'ue-filtro', class: 'sep' }, t('ui.indice.titulo')), inFiltro, zonaIdx),
      zonaTexto),
    zonaPie);

  add(zonaIdx, cargando(t('ui.ue.cargando_indice')));
  const r = await window.boe.ueIndice({ norma: v.norma, idioma });
  if (!visible(v) || v.idioma !== idioma || !zonaIdx.isConnected) return;
  if (!conContenidoUE(r)) { rep(zonaIdx); rep(zonaTexto, noDisponibleUE(v, r)); return; }
  articulos = r.articulos;
  rep(zonaCab,
    el('p', null, r.titulo || t('ui.tjue.documento', { tipo: r.tipo, celex: r.celex })),
    r.aviso_idioma ? el('div', { class: 'banda aviso' }, r.aviso_idioma) : null,
    bandaVigorUE(r),
    el('p', { class: 'meta' }, [t('ui.ue.indice_de', { version: tx(r.version) }), r.version_desde ? t('ui.ue.indice_version', { fecha: r.version_desde }) : '', t('ui.ue.indice_articulos', { n: articulos.length }),
      r.versiones_futuras ? t('ui.ue.indice_futuras', { versiones: r.versiones_futuras.join(', ') }) : '']),
    avisoVersionUE(r));
  rep(zonaPie, procedenciaBloque(r.procedencia), avisoOficial(r.aviso));
  pintarIdx('');
  if (v.articulo) mostrar(v.articulo);
  inArt.focus();
}

/* ---------- Jurisprudencia del TJUE (CELLAR): no es legislación; fuente, banda y aviso propios (reglas 7 y 8) ---------- */

const tjueEstado = { ref: '', tipo: '', texto_es: '', texto_en: '', tribunal: '', tipoBusqueda: '', desde: '', hasta: '', idioma: 'es', resultado: null };
const CARGANDO_TJUE = M('ui.espera.oficina');
const TIPOS_TJUE = [['', M('ui.tjue.los_tres')], ['sentencia', M('ui.tjue.sentencias')], ['auto', M('ui.tjue.autos')], ['conclusiones', M('ui.tjue.conclusiones_ag')]];
const ESTADOS_TJUE_CON_TITULO = ['NO_RESUELTA', 'AMBIGUA', 'SIN_RESULTADOS', 'APARTADO_NO_ENCONTRADO', 'IDIOMA_NO_DISPONIBLE', 'SIN_TEXTO', 'SIN_ESTRUCTURA', 'DATOS_NO_VALIDOS', 'ERROR'];
const tituloEstadoTJUE = (estado) => (ESTADOS_TJUE_CON_TITULO.includes(estado) ? t(`ui.estado_tjue.${estado}`) : estado);

const bandaEstadoTJUE = (r) => el('div', { class: `banda ${['SIN_RESULTADOS', 'DATOS_NO_VALIDOS'].includes(r.estado) ? 'aviso' : 'alerta'}`, role: 'alert' },
  el('strong', null, tituloEstadoTJUE(r.estado) + '. '), r.detalle || '');

// Siempre visible en la pestaña: lo que se ve es jurisprudencia, no una norma (regla 8).
const bandaTJUE = () => el('div', { class: 'banda tjue', role: 'note' },
  el('strong', null, t('ui.tjue.banda_titulo')), t('ui.tjue.banda'));
// El aviso sobre personas físicas va junto a los campos: no se puede detectar técnicamente.
const avisoPersonasTJUE = () => el('div', { class: 'banda aviso', role: 'note' },
  el('strong', null, t('ui.tjue.personas_titulo')), t('ui.tjue.personas'));
const bandaProvisionalTJUE = () => el('div', { class: 'banda aviso', role: 'note' },
  el('strong', null, t('ui.tjue.provisional')), t('ui.tjue.provisional_resto'));
const atribucionTJUE = (a) => (a ? el('p', { class: 'meta atribucion' }, a) : null);
const avisoTJUE = (r) => (r && r.aviso ? el('div', { class: 'banda aviso' }, r.aviso) : null);

function selectorIdiomaTJUE(id, valor, alCambiar) {
  return selectorIdiomaUE(id, t('ui.tjue.idioma_titulos'), valor, alCambiar);
}

const fichaMeta = (x) => [x.tipo_documento, x.tribunal, x.fecha && t('tjue.de_fecha', { fecha: x.fecha }), x.ecli].filter(Boolean).join(' · ');

function abrirResolucionTJUE(referencia, { apilar = false, idioma = tjueEstado.idioma, tipo = '' } = {}) {
  ir({ tipo: 'tjueFicha', referencia, idioma, tipoDoc: tipo, etiqueta: referencia }, { apilar });
}

// Enlaces a EUR-Lex y al asunto en InfoCuria: solo se abren en el navegador del usuario si los pulsa; la app no los consulta.
const enlacesTJUE = (r) => [
  r.url ? el('button', { type: 'button', class: 'btn sec', onclick: () => window.boe.abrirEnlace(r.url) }, t('ui.abrir_eurlex')) : null,
  r.url_curia ? el('button', { type: 'button', class: 'btn sec', onclick: () => window.boe.abrirEnlace(r.url_curia) }, t('ui.tjue.infocuria')) : null,
];
const notaCuriaTJUE = (r) => (r.url_curia ? el('p', { class: 'meta' }, t('ui.tjue.nota_infocuria')) : null);

function vistaTJUE() {
  const campo = (id, clave, attrs) => {
    const c = el('input', { type: 'text', id, oninput: (ev) => { tjueEstado[clave] = ev.target.value; }, ...attrs });
    c.value = tjueEstado[clave];
    return c;
  };
  const anio = (id, clave) => campo(id, clave, { type: 'number', min: '1952', max: String(new Date().getFullYear() + 1), step: '1' });
  const inRef = campo('tjue-ref', 'ref', { maxlength: '100', placeholder: t('ui.tjue.ejemplo_ref'), autocomplete: 'off' });
  const select = (id, clave, opciones) => el('select', { id, onchange: (ev) => { tjueEstado[clave] = ev.target.value; } },
    opciones.map(([v, n]) => el('option', { value: v, selected: v === tjueEstado[clave] }, n)));
  const zonaRes = el('div', { 'aria-live': 'polite' });
  const btn = el('button', { type: 'submit', class: 'btn' }, t('ui.buscar_titulo'));

  const espera = () => tx(CARGANDO_TJUE);
  const buscar = async () => {
    rep(zonaRes, cargando(espera()));
    await consultar(tjueEstado, () => window.boe.tjueBuscar({
      texto_es: tjueEstado.texto_es, texto_en: tjueEstado.texto_en, tipo: tjueEstado.tipoBusqueda, tribunal: tjueEstado.tribunal,
      anio_desde: tjueEstado.desde, anio_hasta: tjueEstado.hasta, idioma: tjueEstado.idioma,
    }));
  };

  add($main,
    el('h2', null, t('ui.tjue.titulo')),
    bandaTJUE(),
    avisoPersonasTJUE(),
    selectorIdiomaTJUE('tjue-idioma', tjueEstado.idioma, (v) => { tjueEstado.idioma = v; }),
    el('form', { class: 'suelta', onsubmit: (ev) => { ev.preventDefault(); const c = inRef.value.trim(); if (c) abrirResolucionTJUE(c, { tipo: tjueEstado.tipo }); } },
      el('h3', null, t('ui.tjue.ir')),
      el('div', { class: 'fila' },
        el('div', { class: 'crece' }, el('label', { for: 'tjue-ref' }, t('ui.tjue.ref')), inRef),
        el('div', null, el('label', { for: 'tjue-tipo' }, t('ui.tjue.si_asunto')), select('tjue-tipo', 'tipo', [['', t('ui.tjue.sentencia_o_auto')], ['sentencia', t('ui.tjue.sentencia')], ['auto', t('ui.tjue.auto')], ['conclusiones', t('ui.tjue.conclusiones')]])),
        el('button', { type: 'submit', class: 'btn' }, t('ui.ver_ficha')))),
    el('form', { onsubmit: (ev) => { ev.preventDefault(); buscar(); } },
      el('h3', null, t('ui.ue.por_palabras')),
      el('div', { class: 'fila' },
        el('div', { class: 'crece' }, el('label', { for: 'tjue-es' }, t('ui.ue.palabras_es')), campo('tjue-es', 'texto_es', { maxlength: '200', placeholder: t('ui.tjue.ejemplo_es') })),
        el('div', { class: 'crece' }, el('label', { for: 'tjue-en' }, t('ui.ue.palabras_en')), campo('tjue-en', 'texto_en', { maxlength: '200', placeholder: t('ui.tjue.ejemplo_en') }))),
      el('div', { class: 'fila' },
        el('div', null, el('label', { for: 'tjue-tipob' }, t('ui.dato.tipo')), select('tjue-tipob', 'tipoBusqueda', TIPOS_TJUE)),
        el('div', null, el('label', { for: 'tjue-tribunal' }, t('ui.dato.tribunal')), select('tjue-tribunal', 'tribunal', [['', t('ui.tjue.los_dos')], ['TJ', t('ui.tjue.tj')], ['TG', t('ui.tjue.tg')]])),
        el('div', null, el('label', { for: 'tjue-desde' }, t('ui.anio_inicial')), anio('tjue-desde', 'desde')),
        el('div', null, el('label', { for: 'tjue-hasta' }, t('ui.anio_final')), anio('tjue-hasta', 'hasta')),
        btn),
      el('p', { class: 'meta' }, t('ui.tjue.nota'))),
    zonaRes);
  mostrarConsulta(tjueEstado, zonaRes, { btn, espera, pintarRes: pintarBusquedaTJUE });
  inRef.focus();
}

function pintarBusquedaTJUE(zona, r) {
  if (r.estado !== 'OK') { rep(zona, bandaEstadoTJUE(r), atribucionTJUE(r.atribucion), avisoTJUE(r)); return; }
  rep(zona,
    el('p', { class: 'meta' }, [t('ui.ue.resumen', { n: r.resultados, idioma: t(`idioma_ue.${r.idioma}`) }), t('ui.fuente_consultado', { fuente: r.fuente, fecha: r.consultado })]),
    r.hay_mas ? el('div', { class: 'banda aviso' }, t('ui.tjue.hay_mas')) : null,
    ...r.resoluciones.map((x) => el('article', { class: 'tarjeta' },
      el('h3', null, el('button', { type: 'button', class: 'enlace', onclick: () => abrirResolucionTJUE(x.celex, { idioma: r.idioma }) }, x.titulo || `${x.tipo_documento} · ${x.asunto}`)),
      el('div', { class: 'meta' }, [x.asunto && t('ui.tjue.asunto', { asunto: x.asunto }), fichaMeta(x), encontradaEn(x)].filter(Boolean).join(' · ')),
      atribucionTJUE(x.atribucion))),
    atribucionTJUE(r.atribucion),
    avisoTJUE(r));
}

function botonesAlternativasTJUE(r, idioma, abrir = (celex) => abrirResolucionTJUE(celex, { apilar: true, idioma })) {
  // AMBIGUA, o NO_RESUELTA cuando CELLAR tiene el asunto con otros documentos: se enseñan todos y no se elige ninguno.
  return (r.estado === 'AMBIGUA' || r.estado === 'NO_RESUELTA') && r.alternativas && r.alternativas.length
    ? el('ul', null, r.alternativas.map((a) => el('li', null,
      el('button', { type: 'button', class: 'enlace', onclick: () => abrir(a.celex) }, t('ui.tjue.documento', { tipo: a.tipo_documento || t('ui.tabla.resolucion'), celex: a.celex })),
      a.fecha || a.ecli ? ' · ' + [a.fecha && t('tjue.de_fecha', { fecha: a.fecha }), a.ecli].filter(Boolean).join(' · ') : '',
      atribucionTJUE(a.atribucion))))
    : null;
}

async function vistaFichaTJUE(v) {
  const idioma = v.idioma;
  const cab = () => [el('h2', null, t('ui.tjue.ficha_titulo')), bandaTJUE(),
    selectorIdiomaTJUE('tjue-idioma-ficha', idioma, (i) => { v.idioma = i; tjueEstado.idioma = i; pintar(); })];
  add($main, cab(), cargando(tx(CARGANDO_TJUE)));
  const r = await window.boe.tjueFicha({ referencia: v.referencia, idioma, tipo: v.tipoDoc });
  if (!visible(v) || v.idioma !== idioma) return;
  rep($main, cab());
  if (r.estado !== 'OK') {
    add($main, bandaEstadoTJUE(r), botonesAlternativasTJUE(r, idioma), atribucionTJUE(r.atribucion), avisoTJUE(r));
    return;
  }
  v.etiqueta = r.asunto || r.celex;
  const dato = (k, val) => (val ? el('tr', null, el('th', { scope: 'row' }, k), el('td', null, val)) : null);
  add($main,
    el('h3', null, r.titulo || `${r.tipo_documento} · ${r.asunto}`),
    r.detalle ? el('div', { class: 'banda aviso', role: 'alert' }, r.detalle) : null,
    el('table', null, el('tbody', null,
      dato(t('ui.dato.asunto'), r.asunto), dato(t('ui.dato.tipo'), r.tipo_documento), dato(t('ui.dato.tribunal'), r.tribunal), dato(t('ui.dato.fecha'), r.fecha), dato('ECLI', r.ecli), dato('CELEX', r.celex),
      dato(t('ui.dato.formacion'), r.formacion), dato(t('ui.dato.procedimiento'), r.procedimiento), dato(t('ui.dato.pais'), r.pais_origen), dato(t('ui.dato.lengua'), r.lengua_procedimiento),
      dato(t('ui.dato.materias'), r.materias && r.materias.length ? r.materias.join(' · ') : null), dato(t('ui.dato.resolucion_nacional'), r.resolucion_nacional),
      dato(t('ui.dato.texto_en'), i18n.lista([r.texto_disponible.es && t('idioma_ue.es'), r.texto_disponible.en && t('idioma_ue.en')]) || t('ui.tjue.ningun_idioma')))),
    atribucionTJUE(r.atribucion),
    el('div', { class: 'fila' },
      el('button', { type: 'button', class: 'btn', onclick: () => ir({ tipo: 'tjueTexto', referencia: r.celex, idioma, etiqueta: M('ui.texto') }) }, t('ui.tjue.leer')),
      enlacesTJUE(r)),
    notaCuriaTJUE(r),
    el('h4', null, t('ui.tjue.mismo_asunto')),
    r.documentos_del_asunto.length
      ? el('ul', null, r.documentos_del_asunto.map((d) => el('li', null,
        d.celex === r.celex ? el('strong', null, t('ui.tjue.esta', { tipo: d.tipo_documento })) : el('button', { type: 'button', class: 'enlace', onclick: () => abrirResolucionTJUE(d.celex, { apilar: true, idioma }) }, d.tipo_documento),
        ' · ' + [d.fecha && t('tjue.de_fecha', { fecha: d.fecha }), d.ecli, t('ui.celex', { celex: d.celex })].filter(Boolean).join(' · '))))
      : el('p', { class: 'meta' }, t('ui.tjue.sin_otros')),
    avisoTJUE(r));
}

// «3-12» o «7» → { desde, hasta }; null si el título no tiene apartados.
function rangoApartadosTJUE(txt) {
  const m = /^(\d+)(?:-(\d+))?$/.exec(txt || '');
  return m ? { desde: Number(m[1]), hasta: Number(m[2] || m[1]) } : null;
}


async function vistaTextoTJUE(v) {
  const idioma = v.idioma;
  const zonaCab = el('div');
  const zonaIdx = el('div');
  const zonaTexto = el('div', { 'aria-live': 'polite' });
  const zonaGuardar = el('div', { 'aria-live': 'polite' });
  const zonaAviso = el('div'); // aviso de la fuente: fuera del texto, para que siga a la vista al leer cualquier tramo
  let datos = null; // lo del índice: meta, provisional, índice
  let pedido = 0; // solo se pinta la respuesta de la última petición
  const inNum = el('input', { type: 'number', id: 'tjue-num', min: '1', step: '1', placeholder: t('ui.tjue.ejemplo_num') });

  // Un tramo (hasta 10 apartados o 12 000 caracteres por pantalla; sin botón de cargar todo) o el fallo.
  const pedirTramo = async (params, anterior) => {
    const n = ++pedido;
    rep(zonaTexto, cargando(t('ui.cargando.texto')));
    const r = await window.boe.tjueTexto({ referencia: v.referencia, idioma, ...params });
    if (n !== pedido || !zonaTexto.isConnected) return;
    if (r.estado !== 'OK') { rep(zonaTexto, bandaEstadoTJUE(r), atribucionTJUE(r.atribucion)); return; }
    const partes = [];
    if (r.provisional) partes.push(bandaProvisionalTJUE());
    if (r.apartados && r.apartados.length) {
      const nums = r.apartados.map((a) => a.numero);
      partes.push(el('h3', null, nums.length > 1 ? t('ui.tjue.apartados_rango', { desde: nums[0], hasta: nums[nums.length - 1] }) : t('ui.tjue.apartado_uno', { numero: nums[0] })));
      let seccion = null;
      for (const a of r.apartados) {
        if (a.seccion && a.seccion !== seccion) { seccion = a.seccion; partes.push(el('h4', null, seccion)); }
        partes.push(el('div', { class: 'texto apartado', tabindex: '0' }, `${a.numero}. ${a.texto}`));
        if (a.truncado) partes.push(el('p', { class: 'meta' }, t('ui.tjue.cortado', { numero: a.numero })));
      }
      if (r.apartados_no_encontrados && r.apartados_no_encontrados.length) partes.push(el('div', { class: 'banda aviso' }, t('ui.tjue.no_existen', { apartados: r.apartados_no_encontrados.join(', ') })));
      partes.push(el('div', { class: 'fila' },
        el('button', { type: 'button', class: 'btn sec', onclick: async (ev) => {
          const estado = ev.currentTarget.nextSibling; // currentTarget se anula tras el await
          // El texto lo arma el manejador: cabecera, «Edición provisional» si lo es, apartados (un apartado cortado lo dice) y atribución.
          estado.textContent = (await window.boe.copiar(r.copia)) ? t('ui.tjue.copiado') : t('ui.no_copiado');
        } }, t('ui.tjue.copiar_atribucion')), el('span', { class: 'meta', role: 'status' }, '')));
      if (r.siguiente) {
        const sig = r.siguiente;
        partes.push(el('p', null, el('button', { type: 'button', class: 'btn', onclick: () => pedirTramo(sig.apartados ? { apartados: sig.apartados } : { apartado_desde: sig.apartado_desde, ...(sig.apartado_hasta ? { apartado_hasta: sig.apartado_hasta } : {}) }) },
          t('ui.tjue.siguiente')), el('span', { class: 'meta' }, r.siguiente.apartados ? '' : t('ui.tjue.desde_apartado', { numero: sig.apartado_desde }))));
      }
    }
    if (r.fallo !== undefined) {
      partes.push(el('h3', null, t('ui.tjue.fallo')));
      if (r.fallo) {
        const lineas = [r.fallo.introduccion, ...(r.fallo.puntos || [])].filter(Boolean);
        partes.push(el('div', { class: 'texto', tabindex: '0' }, lineas.join('\n')));
        partes.push(el('div', { class: 'fila' }, el('button', { type: 'button', class: 'btn sec', onclick: async (ev) => {
          const estado = ev.currentTarget.nextSibling;
          const ok = await window.boe.copiar(r.copia_fallo);
          estado.textContent = ok ? t('ui.tjue.copiado') : t('ui.no_copiado');
        } }, t('ui.tjue.copiar_atribucion')), el('span', { class: 'meta', role: 'status' }, '')));
      } else partes.push(el('div', { class: 'banda aviso' }, r.detalle_fallo || t('ui.tjue.sin_fallo')));
    }
    partes.push(el('p', { class: 'meta' }, r.nota), atribucionTJUE(r.atribucion));
    rep(zonaTexto, ...partes);
    if (anterior) zonaTexto.scrollIntoView({ block: 'nearest' });
  };

  const guardar = el('button', { type: 'button', class: 'btn sec', onclick: async (ev) => {
    const b = ev.currentTarget;
    b.disabled = true;
    rep(zonaGuardar, cargando(t('ui.tjue.preparando')));
    const r = await window.boe.tjueGuardar({ referencia: v.referencia, idioma });
    b.disabled = false;
    if (r.estado === 'GUARDADO') rep(zonaGuardar, el('div', { class: 'banda ok', role: 'status' }, t('ui.tjue.guardado', { archivo: r.archivo })));
    else if (r.estado === 'CANCELADO') rep(zonaGuardar, el('p', { class: 'meta', role: 'status' }, t('ui.tjue.no_guardado')));
    else rep(zonaGuardar, bandaEstadoTJUE(r));
  } }, t('ui.tjue.guardar'));

  const pintarIdx = () => {
    const filas = datos.indice.map((i) => {
      const rango = rangoApartadosTJUE(i.apartados);
      // Sangría por clase (la CSP `style-src 'self'` bloquea los estilos en línea): niveles 1 a 8.
      const sangria = `sangria-${Math.min(8, Math.max(1, Number(i.nivel) || 1))}`;
      return rango
        ? el('button', { type: 'button', role: 'listitem', class: sangria, onclick: (ev) => {
          zonaIdx.querySelectorAll('[aria-current]').forEach((x) => x.removeAttribute('aria-current'));
          ev.currentTarget.setAttribute('aria-current', 'true');
          pedirTramo({ apartado_desde: rango.desde, apartado_hasta: rango.hasta });
        } }, t(i.apartados === String(rango.desde) ? 'ui.tjue.seccion_apartado' : 'ui.tjue.seccion_apartados', { titulo: i.titulo, apartados: i.apartados }))
        : el('div', { role: 'listitem', class: `meta ${sangria}` }, i.titulo);
    });
    rep(zonaIdx, el('div', { class: 'lista', role: 'list' }, filas.length ? filas : el('p', { class: 'meta relleno' }, t('ui.tjue.sin_secciones'))));
  };

  add($main,
    el('h2', null, t('ui.tjue.texto_titulo')),
    bandaTJUE(),
    selectorIdiomaTJUE('tjue-idioma-texto', idioma, (i) => { v.idioma = i; tjueEstado.idioma = i; pintar(); }),
    zonaCab,
    el('div', { class: 'cols' },
      el('div', null,
        el('form', { onsubmit: (ev) => { ev.preventDefault(); const n = Number(inNum.value); if (Number.isInteger(n) && n >= 1) pedirTramo({ apartados: [n] }); } },
          el('label', { for: 'tjue-num' }, t('ui.tjue.ir_apartado')), el('div', { class: 'fila' }, el('div', { class: 'crece' }, inNum), el('button', { type: 'submit', class: 'btn' }, t('ui.ver')))),
        el('p', null, el('button', { type: 'button', class: 'btn sec', id: 'tjue-fallo', hidden: true, onclick: () => pedirTramo({ fallo: true }) }, t('ui.tjue.ver_fallo'))),
        el('label', { class: 'sep' }, t('ui.tjue.secciones')), zonaIdx),
      zonaTexto),
    zonaGuardar, zonaAviso);

  add(zonaIdx, cargando(t('ui.tjue.cargando_indice')));
  const r = await window.boe.tjueTexto({ referencia: v.referencia, idioma });
  if (!visible(v) || v.idioma !== idioma || !zonaIdx.isConnected) return;
  rep(zonaIdx);
  if (r.estado !== 'OK') {
    const otra = r.estado === 'IDIOMA_NO_DISPONIBLE' ? r.otra_lengua_disponible : null;
    rep(zonaTexto, bandaEstadoTJUE(r),
      // El otro idioma solo se pide si la persona pulsa el botón.
      otra ? el('p', null, el('button', { type: 'button', class: 'btn sec', onclick: () => { v.idioma = otra; pintar(); } }, t('ui.ue.probar_en', { idioma: t(`idioma_ue.${otra}`) }))) : null,
      el('div', { class: 'fila' }, enlacesTJUE(r)), atribucionTJUE(r.atribucion), avisoTJUE(r));
    return;
  }
  datos = r;
  rep(zonaCab,
    el('p', null, el('strong', null, r.asunto || r.celex), ` · ${fichaMeta(r)}`),
    r.provisional ? bandaProvisionalTJUE() : null,
    el('p', { class: 'meta' }, t('ui.tjue.totales', { apartados: r.apartados_totales, caracteres: r.caracteres_totales })),
    atribucionTJUE(r.atribucion),
    el('div', { class: 'fila' }, enlacesTJUE(r), guardar),
    el('p', { class: 'meta' }, t('ui.tjue.nota_guardar')),
    notaCuriaTJUE(r));
  if (r.tiene_fallo) document.getElementById('tjue-fallo').hidden = false;
  pintarIdx();
  rep(zonaAviso, avisoTJUE(r));
}

/* ---------- Búsqueda única «qué buscar y dónde» (docs/diseno-busqueda-unica.md; lógica en busqueda-unica.js) ---------- */

// Lo marcado, escrito y encontrado vive solo en memoria, mientras la app está abierta.
const todas = (() => {
  const hoy = new Date();
  const desde = isoLocal(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 30));
  const hasta = isoLocal(hoy);
  return {
    texto: '', fuentes: { boe_estatal: true }, comunidades: [],
    ue: { idioma: 'es', texto_en: '', desde: '', hasta: '' },
    tc: { desde, hasta },
    bopv: { anio: String(hoy.getFullYear()), mes: String(hoy.getMonth() + 1) },
    borme: { denominacion: '', provincia: '', desde, hasta },
    cendoj: { numero: '', organo: '' },
    tedh: { valor: '' },
    tjue: { valor: '' },
    grupos: [], mensaje: '', ejecucion: null, cendojPedido: false,
    porRellenar: new Set(), // campos que faltaban al buscar y aún no se han tocado
  };
})();
let nodosTodas = new Map(); // fuente -> nodos de su grupo en la vista visible

// Cada grupo con su fuente y su aviso (regla 7). Sin aviso en la respuesta, el del pie de la pestaña de esa fuente.
const GRUPOS_TODAS = {
  boe_estatal: { nombre: M('ui.todas.boe_estatal'), fuente: M('ui.fuente.boe'), seccion: 'buscar', espera: M('ui.espera.boe') },
  boe_autonomico: { nombre: M('ui.todas.boe_autonomico'), fuente: M('ui.fuente.boe'), seccion: 'buscar', espera: M('ui.espera.boe') },
  ue: { nombre: M('ui.todas.ue'), fuente: M('ui.fuente.ue'), seccion: 'ue', espera: CARGANDO_UE, banda: bandaUE },
  tc: { nombre: M('ui.todas.tc'), fuente: M('ui.fuente.tc'), seccion: 'tc', espera: M('ui.espera.tc'), banda: () => bandaSentencia(true) },
  bopv: { nombre: M('ui.todas.bopv'), fuente: M('ui.fuente.bopv'), seccion: 'bopv', espera: M('ui.espera.bopv') },
  borme: { nombre: M('ui.todas.borme'), fuente: M('ui.fuente.borme'), seccion: 'borme', espera: M('ui.espera.borme'), banda: bandaBorme },
  cendoj: { nombre: M('ui.todas.cendoj'), fuente: M('ui.fuente.cendoj'), aviso: M('ui.todas.aviso_cendoj') },
  tedh: { nombre: M('ui.todas.tedh'), fuente: M('ui.fuente.tedh'), aviso: M('ui.todas.aviso_tedh') },
  tjue: { nombre: M('ui.todas.tjue'), fuente: M('ui.fuente.ue'), seccion: 'tjue', espera: CARGANDO_TJUE, banda: bandaTJUE },
};

// Un resultado se abre en la pestaña de su fuente (con su cabecera, pie y avisos); las migas devuelven aquí.
function abrirDesdeTodas(destino, vista) {
  const raiz = { tipo: destino, etiqueta: SECCIONES.find((s) => s.tipo === destino).etiqueta };
  pilas[destino] = vista ? [raiz, { ...vista, desdeTodas: true }] : [{ ...raiz, desdeTodas: true }];
  irSeccion(destino);
}

// «Ver más»: la pestaña de la fuente recibe la búsqueda lanzada (no lo que se haya cambiado después) y su respuesta.
function verMasEnPestana(g) {
  const a = g.item.args;
  const resultado = g.respuesta;
  if (g.item.llamada === 'buscar') Object.assign(busqueda, { texto: a.texto, ambito: a.ambito, comunidades: [...a.comunidades], solo_vigentes: a.solo_vigentes, resultado });
  else if (g.fuente === 'ue') Object.assign(ueEstado, { texto_es: a.texto_es, texto_en: a.texto_en, tipo: a.tipo, desde: a.anio_desde, hasta: a.anio_hasta, idioma: a.idioma, resultado });
  else if (g.fuente === 'tc') Object.assign(tcEstado, { desde: a.fecha_desde, hasta: a.fecha_hasta, texto: a.texto, resultado });
  else if (g.fuente === 'bopv') Object.assign(bopvEstado, { anio: String(a.anio), mes: String(a.mes), texto: a.texto, pagina: 1, resultado });
  else if (g.fuente === 'borme') Object.assign(bormeEstado, { denominacion: a.denominacion, provincia: a.provincia, desde: a.fecha_desde, hasta: a.fecha_hasta, resultado });
  else if (g.fuente === 'tjue') Object.assign(tjueEstado, { texto_es: a.texto_es, texto_en: a.texto_en, tipoBusqueda: a.tipo, tribunal: a.tribunal, desde: a.anio_desde, hasta: a.anio_hasta, idioma: a.idioma, resultado });
  abrirDesdeTodas(GRUPOS_TODAS[g.fuente].seccion);
}

const botonVerMas = (g, texto) => el('button', { type: 'button', class: 'btn sec', onclick: () => verMasEnPestana(g) }, texto);
const tituloEnlace = (texto, alPulsar) => el('h4', null, el('button', { type: 'button', class: 'enlace', onclick: alPulsar }, texto));
const seMuestran = (n, total) => (total > n ? el('p', { class: 'meta' }, t('ui.todas.se_muestran', { n, total })) : null);

// La ficha de una resolución se abre en la pestaña TJUE (con su cabecera, pie y aviso); las migas devuelven aquí.
const abrirTjueDesdeTodas = (celex, idioma) => abrirDesdeTodas('tjue', { tipo: 'tjueFicha', referencia: celex, idioma, tipoDoc: '', etiqueta: celex });

function tarjetaTJUE(x, idioma, mas) {
  return el('article', { class: 'tarjeta' },
    tituloEnlace(x.titulo || `${x.tipo_documento} · ${x.asunto}`, () => abrirTjueDesdeTodas(x.celex, idioma)),
    el('div', { class: 'meta' }, [x.asunto && t('ui.tjue.asunto', { asunto: x.asunto }), fichaMeta(x), mas].filter(Boolean).join(' · ')),
    atribucionTJUE(x.atribucion),
    x.url ? el('div', null, enlaceExterno('EUR-Lex', x.url)) : null);
}

// Resultados de cada fuente (estado OK), con la procedencia en cada fila.
const LISTAS_TODAS = {
  boe(g) {
    const r = g.respuesta;
    return [
      r.normas.map((n) => el('article', { class: 'tarjeta' },
        tituloEnlace(n.titulo, () => abrirDesdeTodas('buscar', { tipo: 'ficha', id: n.id, etiqueta: n.numero_oficial || n.id })),
        el('div', { class: 'meta' }, [n.rango, n.numero_oficial, t('ui.norma.publicada', { fecha: n.fecha_publicacion }), n.vigencia_agotada ? t('ui.norma.vigencia_agotada') : t('ui.norma.con_vigencia')].filter(Boolean).join(' · ')),
        procedenciaBloque(n.procedencia))),
      r.hay_mas ? botonVerMas(g, t('ui.todas.mas_buscar')) : null,
    ];
  },
  ue(g) {
    const r = g.respuesta;
    return [
      r.hay_mas ? el('div', { class: 'banda aviso' }, t('ui.todas.hay_mas_ue')) : null,
      r.normas.map((n) => el('article', { class: 'tarjeta' },
        tituloEnlace(n.titulo || t('ui.tjue.documento', { tipo: n.tipo, celex: n.celex }), () => abrirDesdeTodas('ue', { tipo: 'ueFicha', norma: n.celex, idioma: r.idioma, etiqueta: n.celex })),
        n.aviso_idioma ? el('div', { class: 'banda aviso' }, n.aviso_idioma) : null,
        el('div', { class: 'meta' }, [n.tipo, n.fecha_documento && t('tjue.de_fecha', { fecha: n.fecha_documento }), vigorUE(n), encontradaEn(n)].filter(Boolean).join(' · ')),
      avisoVigorUE(n),
        conocidoUE(n),
        procedenciaBloque(n.procedencia))),
      r.hay_mas ? botonVerMas(g, t('ui.todas.mas_ue')) : null,
    ];
  },
  tjue(g) {
    const r = g.respuesta;
    if (g.item.llamada === 'tjueFicha') {
      return [r.detalle ? el('div', { class: 'banda aviso' }, r.detalle) : null, tarjetaTJUE(r, r.idioma, t('ui.celex', { celex: r.celex }))];
    }
    return [
      r.hay_mas ? el('div', { class: 'banda aviso' }, t('ui.todas.hay_mas_tjue')) : null,
      r.resoluciones.map((x) => tarjetaTJUE(x, r.idioma, encontradaEn(x))),
      atribucionTJUE(r.atribucion),
      r.hay_mas ? botonVerMas(g, t('ui.todas.mas_tjue')) : null,
    ];
  },
  tc(g) {
    const r = g.respuesta;
    const vistas = r.sentencias.slice(0, BUSQUEDA_UNICA.TOPES.tc);
    return [
      seMuestran(vistas.length, r.encontradas),
      vistas.map((x) => el('article', { class: 'tarjeta' },
        tituloEnlace(x.titulo, () => abrirDesdeTodas('tc', { tipo: 'tcSentencia', id: x.id, etiqueta: x.id })),
        el('div', { class: 'meta' }, t('ui.tc.publicada', { fecha: x.fecha_publicacion })),
        procedenciaBloque({ fuente: r.fuente, fuente_clave: r.fuente_clave, id: x.id, url: x.url, consultado: r.consultado }))),
      r.sentencias.length > vistas.length ? botonVerMas(g, t('ui.todas.mas_tc')) : null,
    ];
  },
  bopv(g) {
    const r = g.respuesta;
    const vistas = r.normas.slice(0, BUSQUEDA_UNICA.TOPES.bopv);
    return [
      seMuestran(vistas.length, r.normas.length),
      vistas.map((n) => el('article', { class: 'tarjeta' },
        tituloEnlace(n.titulo, () => abrirDesdeTodas('bopv', { tipo: 'bopvNorma', id: n.id, etiqueta: 'BOPV ' + n.id })),
        el('div', { class: 'meta' }, [n.rango, n.fecha_disposicion && t('ui.bopv.disposicion', { fecha: n.fecha_disposicion }), n.fecha_publicacion && t('ui.norma.publicada', { fecha: n.fecha_publicacion }),
          n.departamento, n.vigencia && t('ui.bopv.vigencia', { vigencia: n.vigencia })].filter(Boolean).join(' · ')),
        procedenciaBloque({ fuente: r.fuente, fuente_clave: r.fuente_clave, id: n.id, url: (n.descargas.find((d) => d.formato === 'pdf') || {}).url || n.url, consultado: r.consultado }))),
      r.normas.length > vistas.length ? botonVerMas(g, t('ui.todas.mas_bopv')) : null,
    ];
  },
  borme(g) {
    const r = g.respuesta;
    const actos = r.actos.slice(0, BUSQUEDA_UNICA.TOPES.borme);
    const anuncios = r.anuncios.slice(0, BUSQUEDA_UNICA.TOPES.borme - actos.length);
    const vistos = actos.length + anuncios.length;
    return [
      r.nota_indice ? el('div', { class: 'banda aviso' }, `${tx(r.nota_indice)} (${r.dias_sin_indice.join(', ')})`) : null,
      r.truncado ? el('div', { class: 'banda aviso' }, t('ui.todas.truncado_borme')) : null,
      seMuestran(vistos, r.actos.length + r.anuncios.length),
      // El texto de los actos (con nombres de personas) se lee en la pestaña BORME.
      actos.map((x) => el('article', { class: 'tarjeta' },
        tituloEnlace(x.denominacion, () => verMasEnPestana(g)),
        el('div', { class: 'meta' }, [t('ui.borme.acto', { tipo: x.tipo || x.seccion_nombre || t('ui.borme.acto_inscrito'), fecha: x.fecha_publicacion, numero: x.numero_acto || '—' }), t('ui.todas.texto_en_borme')]),
        procedenciaBloque({ fuente: r.fuente, fuente_clave: r.fuente_clave, id: x.documento_id, url: x.url, url_pdf: x.url_pdf, consultado: r.consultado }))),
      anuncios.map((x) => el('article', { class: 'tarjeta' },
        tituloEnlace(x.denominacion, () => abrirDesdeTodas('borme', { tipo: 'bormeAnuncio', id: x.id, etiqueta: x.id })),
        el('div', { class: 'meta' }, t('ui.borme.anuncio', { apartado: x.apartado || t('ui.borme.anuncio_generico'), fecha: x.fecha_publicacion })),
        procedenciaBloque({ fuente: r.fuente, fuente_clave: r.fuente_clave, id: x.id, url: x.url, url_pdf: x.url_pdf, consultado: r.consultado }))),
      r.actos.length + r.anuncios.length > vistos ? botonVerMas(g, t('ui.todas.mas_borme')) : null,
    ];
  },
};

// Qué se ha mirado exactamente, para que ni un resultado ni su falta se lean como más de lo que son.
function loMirado(g) {
  const a = g.item.args;
  const r = g.respuesta;
  if (g.item.llamada === 'buscar') {
    return t(/^\d+\/\d{4}$/.test(a.texto) ? 'ui.mirado.boe_numero' : 'ui.mirado.boe_titulo', { texto: a.texto }) +
      (a.ambito === 'estatal' ? t('ui.mirado.estatal') : a.comunidades.length ? t('ui.mirado.comunidades', { n: a.comunidades.length }) : t('ui.mirado.todas_ccaa'));
  }
  if (g.item.llamada === 'tjueFicha') return t('ui.mirado.tjue_ref', { referencia: a.referencia });
  if (g.fuente === 'tjue') return t('ui.mirado.tjue_palabras', { texto: a.texto_es });
  if (g.fuente === 'ue') {
    return t('ui.mirado.ue', { palabras: i18n.lista([a.texto_es && t('ui.mirado.ue_es', { texto: a.texto_es }), a.texto_en && t('ui.mirado.ue_en', { texto: a.texto_en })]) }) +
      (a.anio_desde ? t('ui.mirado.anios', { anios: a.anio_desde + (a.anio_hasta ? '–' + a.anio_hasta : '') }) : t('ui.mirado.todos_anios')) +
      t('ui.mirado.titulos_en', { idioma: t(`idioma_ue.${a.idioma}`) });
  }
  if (g.fuente === 'tc') {
    return t('ui.mirado.tc', { n: r.dias_revisados, desde: a.fecha_desde, hasta: a.fecha_hasta }) +
      (a.texto ? t('ui.mirado.tc_filtro', { texto: a.texto }) : t('ui.mirado.sin_filtro'));
  }
  if (g.fuente === 'bopv') {
    return t('ui.mirado.bopv', { periodo: tx(r.periodo), revisadas: r.revisadas, total: r.total_periodo }) +
      (a.texto ? t('ui.mirado.bopv_filtro', { texto: a.texto }) : t('ui.mirado.sin_filtro')) +
      (r.completo ? '' : t('ui.mirado.bopv_incompleto'));
  }
  return t('ui.mirado.borme', { denominacion: r.denominacion || a.denominacion, desde: a.fecha_desde, hasta: a.fecha_hasta }) +
    (r.provincia ? t('ui.mirado.borme_provincia', { provincia: r.provincia.nombre }) : t('ui.mirado.borme_toda'));
}

function resumenGrupo(g) {
  const r = g.respuesta;
  if (g.estado === 'OK') {
    const n = g.fuente === 'borme' ? t('ui.resumen.actos', { n: r.encontrados.actos }) + t('ui.borme.y_anuncios', { n: r.encontrados.anuncios })
      : g.fuente === 'tc' ? t('ui.tc.resoluciones', { n: r.encontradas })
        : g.item.llamada === 'tjueFicha' ? t('ui.resumen.una_resolucion')
        : g.fuente === 'tjue' ? t(r.hay_mas ? 'ui.resumen.resultados_o_mas' : 'ui.resumen.resultados', { n: r.resultados })
        : t(r.hay_mas ? 'ui.resumen.resultados_o_mas' : 'ui.resumen.resultados', { n: r.normas.length });
    return t('ui.resumen.consultado', { resumen: n, fecha: r.consultado });
  }
  if (g.fuente === 'tjue' && !['PENDIENTE', 'FALTAN_DATOS', 'ERROR', 'SIN_RESULTADOS'].includes(g.estado)) return tituloEstadoTJUE(g.estado);
  if (g.estado === 'FICHA') return t(g.fuente === 'cendoj' ? 'ui.resumen.con_autorizacion' : 'ui.resumen.en_navegador');
  return ESTADOS_RESUMEN.includes(g.estado) ? t(`ui.resumen.${g.estado}`) : g.estado;
}
const ESTADOS_RESUMEN = ['PENDIENTE', 'SIN_RESULTADOS', 'NO_ADMITE', 'FALTAN_DATOS', 'ERROR'];

// Segundos de espera, fuera de la región que se anuncia al lector de pantalla.
function esperaGrupo(g) {
  const crono = el('span', { 'aria-hidden': 'true' });
  const poner = () => {
    const s = Math.max(0, Math.floor((Date.now() - g.desde) / 1000));
    crono.textContent = ` (${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')})`;
  };
  poner();
  const reloj = setInterval(() => { if (crono.isConnected) poner(); else clearInterval(reloj); }, 1000);
  return el('p', { class: 'cargando' }, GRUPOS_TODAS[g.fuente].espera, crono);
}

// El CENDOJ no se consulta al buscar: solo este botón pide la autorización, una por búsqueda.
function grupoCendoj(g) {
  const v = g.item.valores;
  $estadoCendoj = el('div', { 'aria-live': 'polite' });
  return [
    g.estado === 'FICHA' ? [
      el('p', null, t('ui.todas.cendoj_datos', { numero: v.numero, organo: tx(ORGANOS_CENDOJ[v.organo]) }), t('ui.todas.cendoj_casilla')),
      el('p', null, el('button', { type: 'button', class: 'btn', onclick: () => {
        todas.cendojPedido = true;
        pedirAutorizacion({ numero: v.numero, organo: v.organo, origen: 'manual' });
      } }, t('ui.cendoj.buscar'))),
    ] : bandaEstado(g.estado, g.detalle),
    $estadoCendoj,
    fichaManual(FICHA_VACIA({ numero: v.numero, organo_texto: tx(ORGANOS_CENDOJ[v.organo]) })),
  ];
}

// TEDH: la app no consulta nada. Enseña el identificador para copiar y abre HUDOC VACÍO en el navegador del usuario.
const COMO_BUSCAR_HUDOC = { demanda: M('ui.hudoc.como_demanda'), ecli: M('ui.hudoc.como_ecli') };

function grupoHudoc(g) {
  const v = g.item.valores;
  const msg = el('span', { class: 'meta', role: 'status' });
  const dato = { demanda: t('ui.hudoc.demanda'), ecli: 'ECLI' }[v.tipo];
  const abrir = () => window.boe.hudocAbrirNavegador();
  return [
    g.estado === 'FICHA' ? [
      el('p', null, `${dato.charAt(0).toUpperCase() + dato.slice(1)}: `, el('strong', null, v.valor), '. ', t('ui.hudoc.casilla')),
      el('p', { class: 'fila' },
        el('button', { type: 'button', class: 'btn sec', onclick: async () => {
          msg.textContent = (await window.boe.copiar(v.valor)) ? t('ui.copiado_valor', { que: dato, valor: v.valor }) : t('ui.no_copiado');
        } }, t('ui.copiar_que', { que: dato })),
        el('button', { type: 'button', class: 'btn', onclick: abrir }, t('ui.hudoc.abrir'))),
      el('div', { 'aria-live': 'polite' }, msg),
      el('p', { class: 'meta' }, COMO_BUSCAR_HUDOC[v.tipo]),
    ] : bandaEstado(g.estado, g.detalle),
    g.estado !== 'FICHA' ? el('p', null, el('button', { type: 'button', class: 'btn sec', onclick: abrir }, t('ui.hudoc.abrir'))) : null,
  ];
}

function contenidoGrupo(g) {
  if (g.fuente === 'cendoj') return grupoCendoj(g);
  if (g.fuente === 'tedh') return grupoHudoc(g);
  const f = GRUPOS_TODAS[g.fuente];
  if (g.estado === 'PENDIENTE') return esperaGrupo(g);
  if (g.estado === 'ERROR') {
    return [el('div', { class: 'banda alerta', role: 'alert' }, el('strong', null, t('ui.todas.no_consultado', { fuente: tx(f.nombre) })), g.detalle || ''),
      el('p', null, el('button', { type: 'button', class: 'btn sec', onclick: () => todas.ejecucion.reintentar(g.fuente) }, t('ui.todas.reintentar')))];
  }
  if (g.estado === 'FALTAN_DATOS') return bandaEstado(g.estado, g.detalle);
  if (g.estado === 'NO_ADMITE') {
    return [bandaEstado(g.estado, g.detalle),
      g.item.abrir === 'ue' ? el('p', null, el('button', { type: 'button', class: 'btn sec', onclick: () => { ueEstado.cita = g.item.cita; abrirDesdeTodas('ue'); } },
        t('ui.todas.abrir_ue'))) : null];
  }
  // Los estados propios del TJUE (no resuelta, ambigua…), con su rótulo y su mensaje; nunca se elige entre alternativas.
  if (g.fuente === 'tjue' && g.estado !== 'OK') {
    const r = g.respuesta;
    return [el('p', { class: 'meta' }, loMirado(g)), bandaEstadoTJUE(r),
      botonesAlternativasTJUE(r, r.idioma, (celex) => abrirTjueDesdeTodas(celex, r.idioma)), atribucionTJUE(r.atribucion)];
  }
  return [el('p', { class: 'meta' }, loMirado(g)),
    g.estado === 'OK' ? LISTAS_TODAS[g.item.llamada === 'buscar' ? 'boe' : g.fuente](g) : bandaEstado(g.estado, g.detalle)];
}

function pintarGrupo(clave) {
  const n = nodosTodas.get(clave);
  const g = todas.grupos.find((x) => x.fuente === clave);
  if (!n || !g || !n.cuerpo.isConnected) return;
  const f = GRUPOS_TODAS[clave];
  const r = g.respuesta || {};
  n.resumen.textContent = resumenGrupo(g);
  n.anuncio.textContent = `${tx(f.nombre)}: ${resumenGrupo(g)}`;
  rep(n.cuerpo,
    el('p', { class: 'meta' }, t('informe.fuente', { fuente: r.fuente || tx(f.fuente) })),
    f.banda ? f.banda() : null,
    g.item.nota ? el('div', { class: 'banda aviso' }, g.item.nota) : null,
    contenidoGrupo(g),
    avisoOficial(r.aviso || f.aviso || SECCIONES.find((s) => s.tipo === f.seccion).pie));
  if (clave === 'cendoj' && todas.cendojPedido) pintarEstadoCendoj();
}

// Los grupos, siempre en el orden de las casillas: la pantalla no salta según quién conteste antes.
function pintarGrupos(zona) {
  nodosTodas = new Map();
  rep(zona, todas.mensaje ? el('div', { class: 'banda aviso', role: 'alert' }, todas.mensaje) : null,
    todas.grupos.map((g) => {
      const n = { resumen: el('span', { class: 'meta' }), anuncio: el('span', { class: 'solo-lector', role: 'status' }), cuerpo: el('div') };
      nodosTodas.set(g.fuente, n);
      return el('section', { class: 'grupo', id: 'grupo-' + g.fuente, 'aria-labelledby': 'grupo-t-' + g.fuente },
        el('div', { class: 'grupo-cab' }, el('h3', { id: 'grupo-t-' + g.fuente }, GRUPOS_TODAS[g.fuente].nombre), n.resumen),
        n.anuncio, n.cuerpo);
    }));
  todas.grupos.forEach((g) => pintarGrupo(g.fuente));
}

function marcarCamposQueFaltan() {
  const campos = [...todas.porRellenar].map((id) => document.getElementById(id)).filter(Boolean);
  campos.forEach((c) => c.setAttribute('aria-invalid', 'true'));
  return campos;
}

function campoTocado(c) {
  c.removeAttribute('aria-invalid');
  todas.porRellenar.delete(c.id);
}

function lanzarTodas(zona) {
  const plan = BUSQUEDA_UNICA.planBusqueda(todas);
  $main.querySelectorAll('[aria-invalid]').forEach((c) => c.removeAttribute('aria-invalid'));
  todas.cendojPedido = false;
  cendoj.ultimoEstado = null;
  todas.mensaje = plan.length ? '' : M('ui.todas.marca_fuente');
  todas.grupos = plan.map((item) => ({ fuente: item.fuente, estado: item.estado || 'PENDIENTE', detalle: item.detalle, desde: Date.now(), item }));
  todas.porRellenar = new Set(plan.filter((p) => p.estado === 'FALTAN_DATOS').map((p) => p.campo));
  pintarGrupos(zona);
  const campos = marcarCamposQueFaltan();
  todas.ejecucion = BUSQUEDA_UNICA.ejecutarBusqueda(plan, window.boe, (grupo) => {
    todas.grupos = todas.grupos.map((g) => (g.fuente === grupo.fuente ? grupo : g));
    pintarGrupo(grupo.fuente); // si se está en otra pestaña, queda guardado y se pinta al volver
  });
  if (campos.length) campos[0].focus();
}

function vistaTodas() {
  const campo = (id, obj, clave, attrs) => {
    const c = el('input', { type: 'text', id, ...attrs, oninput: (ev) => { obj[clave] = ev.target.value; campoTocado(ev.target); } });
    c.value = obj[clave];
    return c;
  };
  const conRotulo = (rotulo, c, clase) => el('div', { class: clase }, el('label', { for: c.id }, rotulo), c);
  const fechas = (prefijo, obj, rotulo, attrs) => [
    conRotulo(rotulo, campo(`${prefijo}-desde`, obj, 'desde', { type: 'date', ...attrs })),
    conRotulo(t('ui.hasta'), campo(`${prefijo}-hasta`, obj, 'hasta', { type: 'date', ...attrs })),
  ];
  const casilla = (clave, rotulo, ...datos) => {
    const zona = datos.length ? el('div', { class: 'datos-fuente', hidden: !todas.fuentes[clave] }, datos) : null;
    const chk = el('input', { type: 'checkbox', id: 'todas-f-' + clave, checked: !!todas.fuentes[clave], onchange: (ev) => {
      todas.fuentes[clave] = ev.target.checked;
      if (zona) zona.hidden = !ev.target.checked;
    } });
    return el('div', { class: 'fuente-casilla' }, el('label', { class: 'casilla' }, chk, rotulo), zona);
  };

  const zonaCom = el('div', { class: 'comunidades' });
  window.boe.comunidades().then((cs) => rep(zonaCom, ...ordenarPorNombre(cs).map((c) => el('label', { class: 'ligera' },
    el('input', { type: 'checkbox', value: c.slug, checked: todas.comunidades.includes(c.slug),
      onchange: (ev) => { todas.comunidades = ev.target.checked ? [...todas.comunidades, c.slug] : todas.comunidades.filter((x) => x !== c.slug); } }),
    ' ' + tx(c.nombre)))));

  const zonaEn = conRotulo(t('ui.ue.palabras_en'),
    campo('todas-ue-en', todas.ue, 'texto_en', { maxlength: '200', placeholder: t('ui.todas.ejemplo_en') }), 'crece');
  zonaEn.hidden = todas.ue.idioma === 'es';
  const idiomaUE = (valor, rotulo) => el('label', null, el('input', { type: 'radio', name: 'todas-ue-idioma', value: valor, checked: todas.ue.idioma === valor,
    onchange: () => { todas.ue.idioma = valor; zonaEn.hidden = valor === 'es'; } }), rotulo);
  const anioUE = (id, clave) => campo(id, todas.ue, clave, { type: 'number', min: '1952', max: String(new Date().getFullYear() + 1), step: '1' });

  const selMes = el('select', { id: 'todas-bopv-mes', class: 'corto', onchange: (ev) => { todas.bopv.mes = ev.target.value; campoTocado(ev.target); } },
    el('option', { value: '' }, t('ui.elige')),
    MESES().map((m, i) => el('option', { value: String(i + 1), selected: todas.bopv.mes === String(i + 1) }, m)));

  const selProv = el('select', { id: 'todas-borme-prov', class: 'corto', onchange: (ev) => { todas.borme.provincia = ev.target.value; } },
    el('option', { value: '' }, t('ui.todas.toda_espana')));
  Promise.resolve(bormeProvincias || window.boe.bormeProvincias()).then((ps) => {
    bormeProvincias = ps;
    add(selProv, ps.map((p) => el('option', { value: p.codigo }, p.nombre)));
    selProv.value = todas.borme.provincia;
  });

  const selOrgano = el('select', { id: 'todas-cendoj-organo', class: 'corto', onchange: (ev) => { todas.cendoj.organo = ev.target.value; campoTocado(ev.target); } },
    el('option', { value: '' }, t('ui.elige')),
    Object.entries(ORGANOS_CENDOJ).map(([k, n]) => el('option', { value: k, selected: todas.cendoj.organo === k }, n)));

  const inCendojNum = campo('todas-cendoj-numero', todas.cendoj, 'numero', { placeholder: t('ui.cendoj.ejemplo_numero'), autocomplete: 'off' });
  const { aviso: avisoCendojNum } = enlazarNumeroCendoj(inCendojNum, selOrgano, (r) => {
    todas.cendoj.numero = r.numero; if (r.organo) todas.cendoj.organo = r.organo; campoTocado(inCendojNum);
  });

  const inTexto = campo('todas-q', todas, 'texto', { maxlength: '100', autocomplete: 'off', placeholder: t('ui.todas.ejemplo') });
  const zonaGrupos = el('div');

  add($main,
    el('h2', null, t('ui.todas.titulo')),
    el('form', { onsubmit: (ev) => { ev.preventDefault(); lanzarTodas(zonaGrupos); } },
      el('div', { class: 'fila' }, conRotulo(t('ui.todas.que'), inTexto, 'crece'), el('button', { type: 'submit', class: 'btn' }, t('ui.buscar.boton'))),
      el('p', { class: 'meta' }, t('ui.todas.que_nota')),
      el('fieldset', null, el('legend', null, t('ui.todas.donde')),
        casilla('boe_estatal', t('ui.todas.c_boe_estatal')),
        casilla('boe_autonomico', t('ui.todas.c_boe_autonomico'),
          el('p', { class: 'meta' }, t('ui.todas.comunidades')), zonaCom),
        casilla('ue', t('ui.todas.c_ue'),
          el('div', { class: 'opciones', role: 'radiogroup', 'aria-label': t('ui.todas.idioma_ue') },
            el('span', null, t('ui.todas.buscar_en')), idiomaUE('es', t('idioma_ue.es')), idiomaUE('en', t('idioma_ue.en')), idiomaUE('ambos', t('ui.todas.los_dos'))),
          el('div', { class: 'fila' }, zonaEn,
            conRotulo(t('ui.anio_inicial'), anioUE('todas-ue-desde', 'desde')),
            conRotulo(t('ui.anio_final'), anioUE('todas-ue-hasta', 'hasta')))),
        casilla('tc', t('ui.todas.c_tc'),
          el('div', { class: 'fila' }, fechas('todas-tc', todas.tc, t('ui.tc.desde'))),
          el('p', { class: 'meta' }, t('ui.todas.nota_tc'))),
        casilla('tjue', t('ui.todas.c_tjue'),
          el('div', { class: 'fila' },
            conRotulo(t('ui.todas.tjue_campo'), campo('todas-tjue-valor', todas.tjue, 'valor', { maxlength: '100', placeholder: t('ui.todas.tjue_ejemplo'), autocomplete: 'off' }), 'crece')),
          el('p', { class: 'meta' }, t('ui.todas.tjue_nota'))),
        casilla('bopv', t('ui.todas.c_bopv'),
          el('div', { class: 'fila' },
            conRotulo(t('ui.todas.anio'), campo('todas-bopv-anio', todas.bopv, 'anio', { type: 'number', min: '1978', max: String(new Date().getFullYear()), step: '1' })),
            conRotulo(t('ui.todas.mes'), selMes)),
          el('p', { class: 'meta' }, t('ui.todas.nota_bopv'))),
        casilla('borme', t('ui.todas.c_borme'),
          el('div', { class: 'fila' },
            conRotulo(t('ui.borme.denominacion'), campo('todas-borme-den', todas.borme, 'denominacion', { maxlength: '120', autocomplete: 'off', placeholder: t('ui.borme.ejemplo') }), 'crece'),
            conRotulo(t('ui.todas.provincia'), selProv)),
          el('div', { class: 'fila' }, fechas('todas-borme', todas.borme, t('ui.borme.desde'), { min: '2009-01-01' })),
          el('p', { class: 'meta' }, t('ui.todas.nota_borme'))),
        casilla('cendoj', t('ui.todas.c_cendoj'),
          el('div', { class: 'fila' },
            conRotulo(t('ui.cendoj.numero'), inCendojNum),
            conRotulo(t('ui.cendoj.organo'), selOrgano)),
          avisoCendojNum,
          el('p', { class: 'meta' }, t('ui.todas.nota_cendoj'))),
        casilla('tedh', t('ui.todas.c_tedh'),
          el('div', { class: 'fila' },
            conRotulo(t('ui.todas.tedh_campo'), campo('todas-tedh-valor', todas.tedh, 'valor', { maxlength: '40', placeholder: t('ui.todas.tedh_ejemplo'), autocomplete: 'off' }), 'crece')),
          el('p', { class: 'meta' }, t('ui.todas.tedh_nota')))),
      el('p', { class: 'meta' }, t('ui.todas.envios'))),
    zonaGrupos);
  pintarGrupos(zonaGrupos);
  marcarCamposQueFaltan();
  document.getElementById('todas-q').focus();
}

pintarEstaticos();
pintar();

/* ---------- Ayuda: el mismo contenido que la guía en PDF (renderer/ayuda-contenido.js, -gl.js y -en.js) ---------- */

// La del idioma de la pantalla; aplicarIdioma() repinta, así que cambia con el selector.
const ayudaDelIdioma = () => ({ gl: globalThis.AYUDA_GL, en: globalThis.AYUDA_EN })[i18n.idioma] || globalThis.AYUDA;

// Marcas en línea del contenido: **negrita** y `código`. Todo como texto (nunca innerHTML).
function enLinea(marcado) {
  return String(marcado).split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map((x) => {
    if (x.startsWith('**') && x.endsWith('**')) return el('strong', null, x.slice(2, -2));
    if (x.startsWith('`') && x.endsWith('`')) return el('code', null, x.slice(1, -1));
    return x;
  });
}

function bloqueAyuda(b) {
  if (typeof b === 'string') return el('p', null, enLinea(b));
  if (b.sub) return el('h4', null, b.sub);
  if (b.lista) return el('ul', null, b.lista.map((x) => el('li', null, enLinea(x))));
  if (b.pasos) return el('ol', null, b.pasos.map((x) => el('li', null, enLinea(x))));
  if (b.aviso) return el('div', { class: 'banda aviso' }, enLinea(b.aviso));
  if (b.alerta) return el('div', { class: 'banda alerta' }, enLinea(b.alerta));
  if (b.tabla) {
    return el('div', { class: 'tabla-desliza' }, el('table', null,
      el('thead', null, el('tr', null, b.tabla.cab.map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', null, b.tabla.filas.map((f) => el('tr', null, f.map((c) => el('td', null, enLinea(c))))))));
  }
  return null; // { img } solo va en la guía en PDF
}

function vistaAyuda() {
  const A = ayudaDelIdioma();
  const secciones = A.secciones.map((s) => el('section', { id: 'ayuda-' + s.id, 'aria-labelledby': 'ayuda-t-' + s.id },
    el('h3', { id: 'ayuda-t-' + s.id }, s.titulo), s.bloques.map(bloqueAyuda)));
  add($main,
    el('h2', null, t('ui.sec.ayuda')),
    el('p', { class: 'meta' }, t('ui.ayuda.version', { version: A.version, fecha: A.actualizado })),
    el('nav', { class: 'indice-ayuda', 'aria-label': t('ui.ayuda.indice') }, el('ol', null, A.secciones.map((s) => el('li', null,
      el('button', { type: 'button', class: 'enlace', onclick: () => { const d = document.getElementById('ayuda-' + s.id); d.scrollIntoView(); d.querySelector('h3').focus(); } }, s.titulo))))),
    secciones);
  document.querySelectorAll('.ayuda h3, section[id^=ayuda-] h3').forEach((h) => h.setAttribute('tabindex', '-1'));
}
