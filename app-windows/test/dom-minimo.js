'use strict';
/**
 * DOM mínimo, sin dependencias, para pintar la interfaz (renderer/) con Node: solo lo que usa app.js.
 * No es un navegador: sirve para comparar lo que la pantalla escribe (textos y atributos).
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RENDERER = path.join(__dirname, '../renderer');
const VACIAS = new Set(['meta', 'link', 'img', 'br', 'input']);
const BOOLEANOS = ['hidden', 'disabled', 'open'];

class Texto {
  constructor(t) { this.nodeType = 3; this.data = String(t); this.parentNode = null; }
  get textContent() { return this.data; }
}

// Selectores que usa app.js: «a b», «x, y», etiqueta, .clase, #id, [atributo] y [atributo^=valor].
const compuesto = (s) => {
  const partes = s.match(/^[a-z0-9]+|\.[\w-]+|#[\w-]+|\[[^\]]+\]/gi) || [];
  return (e) => partes.every((p) => {
    if (p[0] === '.') return (e.getAttribute('class') || '').split(/\s+/).includes(p.slice(1));
    if (p[0] === '#') return e.getAttribute('id') === p.slice(1);
    if (p[0] === '[') {
      const m = /^\[([\w-]+)(?:\^=([\w-]+))?\]$/.exec(p);
      const v = e.getAttribute(m[1]);
      return v !== null && (m[2] === undefined || v.startsWith(m[2]));
    }
    return e.tagName === p.toLowerCase();
  });
};

class Elemento {
  constructor(tag, documento) {
    this.nodeType = 1; this.tagName = tag.toLowerCase(); this.ownerDocument = documento;
    this.attrs = new Map(); this.childNodes = []; this.parentNode = null; this.oyentes = {};
  }

  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  removeAttribute(k) { this.attrs.delete(k); }
  hasAttribute(k) { return this.attrs.has(k); }
  get className() { return this.getAttribute('class') || ''; }
  set className(v) { this.setAttribute('class', v); }
  get id() { return this.getAttribute('id') || ''; }
  set id(v) { this.setAttribute('id', v); }
  get title() { return this.getAttribute('title') || ''; }
  set title(v) { this.setAttribute('title', v); }
  get lang() { return this.getAttribute('lang') || ''; }
  set lang(v) { this.setAttribute('lang', v); }
  get value() {
    if (this._value !== undefined) return this._value;
    if (this.tagName === 'select') {
      const o = this.childNodes.filter((c) => c.nodeType === 1);
      const s = o.find((c) => c.hasAttribute('selected')) || o[0];
      return s ? s.getAttribute('value') || '' : '';
    }
    return this.getAttribute('value') || '';
  }
  set value(v) { this._value = String(v); }
  get checked() { return this._checked !== undefined ? this._checked : this.hasAttribute('checked'); }
  set checked(v) { this._checked = Boolean(v); }

  get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
  get nextSibling() { const h = this.parentNode ? this.parentNode.childNodes : []; return h[h.indexOf(this) + 1] || null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.documentElement; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(t) { this.replaceChildren(); if (String(t) !== '') this.append(String(t)); }

  append(...hijos) {
    for (const h of hijos) {
      const n = typeof h === 'object' && h.nodeType ? h : new Texto(h);
      if (n.parentNode) n.parentNode.childNodes = n.parentNode.childNodes.filter((c) => c !== n);
      n.parentNode = this;
      this.childNodes.push(n);
    }
  }

  replaceChildren(...hijos) {
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes = [];
    this.append(...hijos);
  }

  remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((c) => c !== this); this.parentNode = null; }

  descendientes() {
    const r = [];
    for (const c of this.children) r.push(c, ...c.descendientes());
    return r;
  }

  querySelectorAll(selector) {
    const alternativas = selector.split(',').map((s) => s.trim().split(/\s+/).map(compuesto));
    return this.descendientes().filter((e) => alternativas.some((cadena) => {
      let n = e;
      if (!cadena[cadena.length - 1](n)) return false;
      for (let i = cadena.length - 2; i >= 0; i--) {
        do { n = n.parentNode; } while (n && !cadena[i](n));
        if (!n) return false;
      }
      return true;
    }));
  }

  querySelector(s) { return this.querySelectorAll(s)[0] || null; }

  addEventListener(tipo, fn) { (this.oyentes[tipo] = this.oyentes[tipo] || []).push(fn); }
  disparar(tipo, extra = {}) {
    const ev = { type: tipo, target: this, currentTarget: this, preventDefault() {}, ...extra };
    const fns = [...(this.oyentes[tipo] || []), ...(this['on' + tipo] ? [this['on' + tipo]] : [])];
    return Promise.all(fns.map((f) => f.call(this, ev)));
  }

  focus() { this.ownerDocument.activeElement = this; }
  scrollIntoView() {}
  showModal() { this.setAttribute('open', ''); }
  close() { this.removeAttribute('open'); }
}

for (const a of BOOLEANOS) {
  Object.defineProperty(Elemento.prototype, a, {
    get() { return this.hasAttribute(a); },
    set(v) { if (v) this.setAttribute(a, ''); else this.removeAttribute(a); },
  });
}

const entidades = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');

/** Analizador de index.html (HTML propio y sencillo): devuelve el documento con su árbol. */
function crearDocumento(html) {
  const doc = {
    oyentes: {},
    createElement: (tag) => new Elemento(tag, doc),
    createTextNode: (t) => new Texto(t),
    getElementById: (id) => doc.documentElement.descendientes().find((e) => e.id === id) || null,
    querySelector: (s) => doc.documentElement.querySelector(s),
    querySelectorAll: (s) => doc.documentElement.querySelectorAll(s),
    addEventListener: (t, fn) => { (doc.oyentes[t] = doc.oyentes[t] || []).push(fn); },
    title: '',
  };
  const raiz = new Elemento('#documento', doc);
  const pila = [raiz];
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|<\/([a-z0-9]+)>|<([a-z0-9]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/gi)) {
    const [, cierra, abre, atributos, texto] = m;
    const actual = pila[pila.length - 1];
    if (cierra) pila.pop();
    else if (abre) {
      const e = new Elemento(abre, doc);
      for (const a of atributos.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) e.setAttribute(a[1], entidades(a[2] || ''));
      actual.append(e);
      if (!VACIAS.has(e.tagName)) pila.push(e);
    } else if (texto && texto.trim()) actual.append(entidades(texto.trim()));
  }
  doc.documentElement = raiz.children[0];
  doc.documentElement.parentNode = null;
  doc.body = doc.querySelector('body');
  const titulo = doc.querySelector('title');
  doc.title = titulo ? titulo.textContent : '';
  return doc;
}

/**
 * Carga la pantalla como la carga index.html (mismos <script>, en su orden) en un contexto aislado.
 * `boe` es el puente falso; `ahora`, la fecha fija; `antes`, propiedades extra del contexto.
 */
function cargarPantalla({ boe, ahora = Date.UTC(2049, 2, 15, 11, 0, 0), plataforma = 'Win32' }) {
  const html = fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8');
  const documento = crearDocumento(html);
  class Fecha extends Date {
    constructor(...a) { if (a.length) super(...a); else super(ahora); }
    static now() { return ahora; }
  }
  const sandbox = {
    document: documento, navigator: { platform: plataforma }, Date: Fecha, Intl, console, boe,
    setInterval: () => 0, clearInterval: () => {}, setTimeout: (fn) => setImmediate(fn), setImmediate,
  };
  sandbox.window = sandbox;
  const contexto = vm.createContext(sandbox);
  for (const s of documento.querySelectorAll('script')) {
    const nombre = s.getAttribute('src');
    vm.runInContext(fs.readFileSync(path.join(RENDERER, nombre), 'utf8'), contexto, { filename: nombre });
  }
  return { documento, contexto, ejecutar: (codigo) => vm.runInContext(codigo, contexto) };
}

module.exports = { cargarPantalla, crearDocumento };
