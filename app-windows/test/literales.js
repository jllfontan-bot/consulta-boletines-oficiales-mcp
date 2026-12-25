'use strict';
/**
 * Saca de un fichero JavaScript sus literales de texto (cadenas y trozos fijos de las plantillas), sin contar
 * comentarios ni expresiones regulares. Analizador mínimo para test/sin-frases.js: cero dependencias.
 */
function literales(codigo) {
  const fuera = [];
  let i = 0;
  let previo = ''; // último signo o palabra significativos: decide si «/» abre una expresión regular
  const linea = (p) => codigo.slice(0, p).split('\n').length;
  const escape = () => {
    const c = codigo[i + 1];
    i += 2;
    return c === 'n' ? '\n' : c;
  };

  function cadena(comilla) {
    const desde = i++;
    let texto = '';
    while (codigo[i] !== comilla) {
      if (i >= codigo.length) throw new Error(`cadena sin cerrar en la línea ${linea(desde)}`);
      texto += codigo[i] === '\\' ? escape() : codigo[i++];
    }
    i++;
    fuera.push({ texto, linea: linea(desde) });
    previo = 'x';
  }

  function plantilla() {
    let desde = i++;
    let texto = '';
    const soltar = () => { if (texto) fuera.push({ texto, linea: linea(desde) }); texto = ''; };
    while (codigo[i] !== '`') {
      if (i >= codigo.length) throw new Error(`plantilla sin cerrar en la línea ${linea(desde)}`);
      if (codigo[i] === '\\') texto += escape();
      else if (codigo[i] === '$' && codigo[i + 1] === '{') { soltar(); i += 2; previo = '('; bloque('}'); desde = i; } else texto += codigo[i++];
    }
    i++;
    soltar();
    previo = 'x';
  }

  function regular() {
    let clase = false;
    for (i++; codigo[i] !== '/' || clase; i++) {
      if (i >= codigo.length || codigo[i] === '\n') throw new Error(`expresión regular sin cerrar en la línea ${linea(i)}`);
      if (codigo[i] === '\\') i++;
      else if (codigo[i] === '[') clase = true;
      else if (codigo[i] === ']') clase = false;
    }
    i++;
    previo = 'x';
  }

  // Recorre código hasta `cierre` (la llave que cierra un ${…}) o hasta el final.
  function bloque(cierre) {
    let llaves = 0;
    while (i < codigo.length) {
      const c = codigo[i];
      if (c === '/' && codigo[i + 1] === '/') { while (i < codigo.length && codigo[i] !== '\n') i++; } else if (c === '/' && codigo[i + 1] === '*') { i = codigo.indexOf('*/', i + 2) + 2; } else if (c === "'" || c === '"') cadena(c);
      else if (c === '`') plantilla();
      else if (c === '/' && (previo === '' || /^([(,=:[!&|?{};+\-*%<>~^]|return|typeof|case)$/.test(previo))) regular();
      else if (/\s/.test(c)) i++;
      else if (/[\wÀ-ÿ$]/.test(c)) { const p = /^[\wÀ-ÿ$]+/.exec(codigo.slice(i, i + 80))[0]; i += p.length; previo = p; } else {
        if (c === '{') llaves++;
        if (c === '}') { if (cierre && llaves === 0) { i++; return; } llaves--; }
        previo = c;
        i++;
      }
    }
  }

  bloque(null);
  return fuera;
}

module.exports = { literales };
