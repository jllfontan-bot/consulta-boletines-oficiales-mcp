'use strict';
/**
 * Manejadores IPC de la app: funciones puras sobre el núcleo (../server/nucleo.js),
 * SIN dependencia de Electron, para poder probarlas con `node`.
 *
 * Contrato: cada manejador recibe un único objeto (ya serializado por IPC, así que
 * NO es de fiar: se valida todo aquí) y devuelve SIEMPRE un objeto con `estado`:
 *   'OK' | 'SIN_RESULTADOS' | 'SIN_CITA' | 'NO_RESUELTA' | 'ARTICULO_NO_ENCONTRADO' | 'ERROR'
 *   y, en la Unión Europea, además 'NORMA_NO_VIGENTE' | 'IDIOMA_NO_DISPONIBLE' | 'SIN_TEXTO'
 * Nunca se rellena con texto plausible (regla 4 de CLAUDE.md). Los resultados con
 * contenido llevan `procedencia` (fuente, id, url, eli, consultado) y `aviso`
 * (reglas 5 y 7).
 *
 * Idiomas (fase 2 del plan del 13/12/2026): aquí no se escriben frases para la pantalla. Lo que la app dice
 * (detalle, notas, avisos, rótulos) va como mensaje `{ clave, datos }`; el texto lo pone el renderer con
 * renderer/textos-<idioma>.js (I18N.mensaje). `fuente` sigue siendo la procedencia tal cual (dato), y
 * `fuente_clave` (boe, tc, borme, bopv, ue, tjue, cendoj, tedh) es lo que se compara. Lo que llega de las
 * fuentes (títulos, articulado) va tal cual. Los mensajes del núcleo (que habla con Claude, en castellano)
 * se pasan a una clave con `deNucleo`; si no se reconocen, van como dato (`nucleo.texto`), nunca reescritos.
 */

const FUENTE_BOE = 'BOE · legislación consolidada';
const FUENTE_TC = 'BOE · sumario diario (Tribunal Constitucional)';
const FUENTE_EUSKADI = 'Open Data Euskadi · BOPV (Gobierno Vasco)';
const RE_ID_BOE = /^BOE-[A-Z]-\d{4}-\d{1,7}$/;
const RE_ID_BOPV = /^\d{4}\/\d{1,2}\/\d{1,7}$/;
const RE_ID_BORME_ANUNCIO = /^BORME-C-\d{4}-\d{1,6}$/;
const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
// Enlaces que se pueden abrir en el navegador del usuario. EUR-Lex y data.europa.eu (ELI del DOUE) son solo
// enlaces: la app nunca los consulta (las peticiones de la UE van a publications.europa.eu, ver transporte-net.js).
// curia.europa.eu (InfoCuria): solo enlace al asunto, abierto en el navegador del usuario; la app nunca lo consulta (regla 2).
const HOSTS_ENLACE = new Set(['www.boe.es', 'www.euskadi.eus', 'api.euskadi.eus', 'eur-lex.europa.eu', 'data.europa.eu', 'curia.europa.eu']);
const IDIOMAS_UE_APP = new Set(['es', 'en']);
const TIPOS_UE_APP = new Set(['reglamento', 'directiva', 'decision']);
const { propuestaDesdeCita } = require('./cendoj.js');
const { extraerCitasTedh } = require('./tedh.js');

const MAX_ESCRITO = 200000; // caracteres de texto pegado
const MAX_CITAS = 60; // tope del núcleo (verificarEscrito)
const MAX_COPIA = 1000000;
const MAX_PAGINAS_MES = 20; // BOPV, 50 actos por página (el mismo tope que resolverNormaEuskadi)
// Cita suelta: una línea. El tope de citas cubre una enumeración («arts. 9, 10 y 11…»).
const MAX_CITA_SUELTA = 300;
const MAX_CITAS_SUELTA = 12;
const I18N = require('./renderer/i18n.js');
const TEXTOS_ES = require('./renderer/textos-es.js');
const TABLAS = { es: TEXTOS_ES, gl: require('./renderer/textos-gl.js'), en: require('./renderer/textos-en.js') };

/** Mensaje de la app: clave de renderer/textos-*.js y, si hace falta, sus datos. */
const M = (clave, datos) => (datos ? { clave, datos } : { clave });
// Avisos de la app, uno por fuente (regla 7). En castellano, idénticos a los que se veían en la 1.0.0.
const AVISO_APP = {
  boe: M('aviso.boe'), tc: M('aviso.tc'), borme: M('aviso.borme'), bopv: M('aviso.bopv'), ue: M('aviso.ue'), tjue: M('aviso.tjue'),
};
// «No legislación» (regla 8): TC, BORME y TJUE llevan además su tipo como clave.
const TIPO_APP = { tc: M('tipo.tc'), tc_sentencia: M('tipo.tc_sentencia'), borme: M('tipo.borme'), tjue: M('tipo.tjue') };

/**
 * Mensajes del núcleo que llegan a la pantalla. El núcleo (y la .mcpb 1.8.1) no se toca: su texto se reconoce aquí y
 * se pasa a una clave con sus datos. En castellano, el texto de la clave es el que se veía en la 1.0.0 (con las
 * palabras para la persona que antes ponía `paraPersona`). Lo que no se reconoce no se reescribe: `nucleo.texto`.
 */
const IDIOMA_UE_POR_NOMBRE = { castellano: 'es', 'inglés': 'en' };
const idiomaUE = (nombre) => M(`idioma_ue.${IDIOMA_UE_POR_NOMBRE[nombre] || 'es'}`);
const PLANTILLAS_NUCLEO = [
  [/^El artículo sigue en el índice de la norma, pero hoy no tiene redacción vigente: consta como "(.*)"\.$/s,
    (m) => M('nucleo.boe.sin_contenido', { nota: m[1] })],
  [/^Se han indicado varios artículos \("(.*)"\): solo se ha comprobado el (.*)\. Comprueba los demás uno a uno\.$/s,
    (m) => M('nucleo.boe.varios', { citado: m[1], articulo: m[2] })],
  [/^Esta norma tiene más de un artículo con ese número \(por ejemplo, el de la disposición que aprueba el texto y el del propio texto\)\. Se ha tomado el bloque "(.*)"; también existe (.*)\.$/s,
    (m) => M('nucleo.boe.repetido', { bloque: m[1], otros: m[2].replace(/"/g, '') })],
  [/^El BOE no ha devuelto el articulado de esta norma \(respuesta vacía o incompleta\)\. Prueba de nuevo más tarde\.$/,
    () => M('nucleo.boe.sin_articulado')],
  [/^Hay (\d+) normas que encajan igual con "(.*)" y no elijo ninguna: añade el rango completo, el título o la comunidad autónoma \(ver "alternativas"\)\.$/s,
    (m) => M('nucleo.boe.ambigua', { n: Number(m[1]), norma: m[2] })],
  [/^Se ha comprobado el artículo, pero no el apartado, párrafo o inciso citado \("(.*)"\)\.$/s,
    (m) => M('nucleo.apartado.no_comprobado', { citado: m[1] })],
  [/^El artículo existe, pero en su texto no se ha localizado lo citado \("(.*)"\)\. Revisa el apartado o la letra leyendo el artículo\.$/s,
    (m) => M('nucleo.apartado.no_localizado', { citado: m[1] })],
  [/^El artículo existe, pero lo citado \("(.*)"\) consta en su texto como derogado, suprimido o sin contenido\.$/s,
    (m) => M('nucleo.apartado.sin_contenido', { citado: m[1] })],
  [/^El escrito cita los artículos (.*) a (.*): se comprueban solo el primero y el último, no los intermedios\.$/s,
    (m) => M('nucleo.rango.extremos', { desde: m[1], hasta: m[2] })],
  [/^El escrito cita el artículo (.*) y los siguientes: solo se comprueba el \1\.$/s,
    (m) => M('nucleo.rango.siguientes', { articulo: m[1] })],
  [/^Junto a esta cita el escrito no nombra la norma, así que no se ha podido comprobar\. Mira a qué ley se refiere\.$/,
    () => M('nucleo.sin_norma')],
  [/^La norma existe, pero no contiene ningún bloque que corresponda a "(.*)"\. Revise la numeración\.$/s,
    (m) => M('nucleo.boe.articulo_no_encontrado', { articulo: m[1] })],
  [/^No he localizado ninguna norma consolidada que corresponda a "(.*)"\. Puede que no esté consolidada en el BOE \(p\. ej\. normativa autonómica no incluida\) o que la referencia sea incorrecta\.$/s,
    (m) => M('nucleo.boe.no_resuelta', { norma: m[1] })],
  [/^No he localizado ninguna norma que corresponda a "(.*)" ni en el BOE ni en el BOPV \(Open Data Euskadi\)\. Puede ser de otra comunidad autónoma no integrada en este conector, o la referencia puede ser incorrecta\.$/s,
    (m) => M('nucleo.multifuente.no_resuelta', { norma: m[1] })],
  [/^No he localizado sin duda ninguna disposición del BOPV que corresponda a "(.*)"\. O no es del País Vasco, o la fecha citada no coincide, o se publicó más de un mes después de firmarse, o hay disposiciones de esa fecha pero no se puede saber cuál es: indica el órgano y la materia\.$/s,
    (m) => M('nucleo.bopv.no_resuelta', { norma: m[1] })],
  [/^El BOPV da como estado "(.*)", que no se reconoce como "vigente" ni como derogada\/anulada -- revísalo a mano en la URL antes de dar la norma por aplicable\.$/s,
    (m) => M('nucleo.bopv.estado_incierto', { vigencia: m[1] })],
  [/^La disposición existe, pero no se ha localizado un "Artículo (.*)" en su texto\. Muchas disposiciones del BOPV no se numeran en artículos \(van por apartados "Primero\/Segundo\.\.\."\); revísalo a mano en la URL\.$/s,
    (m) => M('nucleo.bopv.articulo_no_encontrado', { articulo: m[1] })],
  [/^"(.*)" es un acto de la Unión Europea y la consulta de normativa europea no está disponible aquí\.$/s,
    (m) => M('nucleo.ue.no_disponible', { norma: m[1] })],
  [/^Esta redacción entra en vigor el (.*), aún no vigente hoy \((.*)\)\.$/s,
    (m) => M('nucleo.boe.aun_no_vigente', { desde: m[1], hoy: m[2] })],
  [/^No se ha podido comprobar en el BOE si esta norma ha cambiado(?: \((.*)\))?\. Se muestra la copia guardada(?: el (\S+))?, que puede no recoger modificaciones posteriores: no la des como la redacción vigente hoy sin volver a consultarla con conexión\.$/s,
    (m) => M('nucleo.boe.sin_comprobar', {
      motivo: m[1] === undefined || RE_SIN_RED.test(m[1]) ? '' : M('nucleo.boe.sin_comprobar_motivo', { motivo: m[1] }),
      desde: m[2] === undefined ? '' : M('nucleo.boe.sin_comprobar_desde', { desde: m[2] }),
    })],
  [/^No he localizado en CELLAR \(EUR-Lex\) ningún acto que corresponda a "(.*)"\. Cita el tipo y el número tal como aparecen en el DOUE \(p\. ej\. "Reglamento \(UE\) 2016\/679", "Directiva 95\/46\/CE", "Reglamento \(CE\) n\.º 44\/2001"\) o el número CELEX\. Los Tratados y la Carta de Derechos Fundamentales no están cubiertos\.$/s,
    (m) => M('nucleo.ue.no_resuelta', { norma: m[1] })],
  [/^CELLAR no tiene el texto (consolidado )?de (\S+) en (castellano|inglés)\. Puedes pedirlo en (?:inglés \("en"\)|castellano \("es"\))\.$/s,
    (m) => M(m[1] ? 'nucleo.ue.idioma_no_disponible_consolidado' : 'nucleo.ue.idioma_no_disponible',
      { celex: m[2], idioma: idiomaUE(m[3]), otro: M(`idioma_ue.${IDIOMA_UE_POR_NOMBRE[m[3]] === 'es' ? 'en' : 'es'}`) })],
  [/^CELLAR no devuelve articulado para (\S+) en (castellano|inglés)\. Consulta el DOUE \("url_doue"\)\.$/s,
    (m) => M('nucleo.ue.sin_texto', { celex: m[1], idioma: idiomaUE(m[2]) })],
  [/^La versión (\S+) no tiene articulado \(lo habitual cuando el acto ya está derogado\): se muestra la última versión con texto\.$/s,
    (m) => M('nucleo.ue.aviso_version', { celex: m[1] })],
  [/^version_desde es la fecha de la versión consolidada que rige hoy, no necesariamente la fecha en que cambió este artículo\.$/s,
    () => M('nucleo.ue.nota_consolidada')],
  [/^No hay versión consolidada: es el texto tal como se publicó, sin las modificaciones posteriores que pueda haber \(ver "modificada_por" en ue_ficha_norma\)\.$/s,
    () => M('nucleo.ue.nota_original')],
  [/^El acto existe, pero su texto (consolidado|original) no tiene ningún artículo "(.*?)" \(tiene (\d+) artículos\)\.( Ese número es de un artículo que este acto inserta o sustituye en otra norma: cítalo por esa otra norma\.)?$/s,
    (m) => M(m[1] === 'consolidado' ? 'nucleo.ue.articulo_no_encontrado_consolidado' : 'nucleo.ue.articulo_no_encontrado_original',
      { articulo: m[2], n: Number(m[3]), insertado: m[4] ? M('nucleo.ue.insertado') : '' })],
  [/^(CELLAR aún marca este acto como en vigor|CELLAR no dice si este acto está en vigor), pero consta derogado por (.*) desde el (\S+)\. Puede seguir aplicándose a situaciones anteriores: mira las disposiciones transitorias del acto que lo deroga\.$/s,
    (m) => M('nucleo.ue.derogado', { cellar: cellarDice(m[1]), por: m[2], desde: m[3] })],
  [/^(CELLAR aún marca este acto como en vigor|CELLAR no dice si este acto está en vigor), pero su fecha de fin de vigencia \((.*)\) ya ha pasado\.$/s,
    (m) => M('nucleo.ue.caducado', { cellar: cellarDice(m[1]), fin: m[2] })],
  [/^(CELLAR aún marca este acto como en vigor|CELLAR no dice si este acto está en vigor), pero también consta una derogación por (.*) desde el (\S+), que puede ser solo parcial porque este acto modifica varios\. Compruébalo en EUR-Lex antes de darlo por vigente\.$/s,
    (m) => M('nucleo.ue.derogacion_parcial', { cellar: cellarDice(m[1]), por: m[2], desde: m[3] })],
  [/^La Oficina de Publicaciones de la UE está limitando las consultas automáticas y no ha respondido\. Espera unos minutos y prueba de nuevo\.$/,
    () => M('nucleo.ue.limitando')],
  [/^publications\.europa\.eu ha devuelto incompleto el texto de (\S+)\. Prueba de nuevo más tarde\.$/,
    (m) => M('nucleo.ue.incompleto', { celex: m[1] })],
  [/^CELLAR no tiene título en (castellano|inglés) para este acto\.$/s, (m) => M('nucleo.ue.sin_titulo_idioma', { idioma: idiomaUE(m[1]) })],
  [/^texto consolidado$/, () => M('nucleo.ue.version_consolidada')],
  [/^texto original publicado en el DOUE$/, () => M('nucleo.ue.version_original_doue')],
  [/^Es el texto tal como se publicó en el DOUE, no el consolidado \(ver "aviso_version"\)\.$/, () => M('nucleo.ue.nota_original_doue')],
  [/^version_desde es la fecha de la versión consolidada que se muestra, que no es la última \(ver "aviso_version"\)\.$/, () => M('nucleo.ue.nota_anterior')],
  [/^CELLAR no ha dado en (castellano|inglés) el texto de la única versión consolidada \((\S+)\), que es la inicial: se muestra el texto original del DOUE, que puede no incluir correcciones de errores\.$/s,
    (m) => M('nucleo.ue.solo_inicial', { idioma: idiomaUE(m[1]), celex: m[2] })],
  [/^CELLAR no ha dado en (castellano|inglés) el texto de la última versión consolidada \((\S+)\): se muestra (?:una anterior \((\S+)\)|el texto original del DOUE), que puede no recoger las últimas modificaciones\. No lo des como la redacción vigente\. (?:Prueba de nuevo más tarde: CELLAR responde a veces incompleto\.|La última sí está en (castellano|inglés) \("(?:es|en)"\)\.)$/s,
    (m) => M('nucleo.ue.ultima_no_dada', {
      idioma: idiomaUE(m[1]), celex: m[2],
      muestra: m[3] ? M('nucleo.ue.muestra_anterior', { celex: m[3] }) : M('nucleo.ue.muestra_original'),
      final: m[4] ? M('nucleo.ue.ultima_en_otro', { idioma: idiomaUE(m[4]) }) : M('nucleo.ue.reintenta'),
    })],
  [/^CELLAR no ha dado el texto (consolidado )?de (\S+) ni en castellano ni en inglés\. Consulta el DOUE \("url_doue"\) o prueba de nuevo más tarde\.$/s,
    (m) => M(m[1] ? 'nucleo.ue.texto_no_dado_consolidado' : 'nucleo.ue.texto_no_dado', { celex: m[2] })],
  [/^texto original publicado en el DOUE \(sin versión consolidada\)$/, () => M('nucleo.ue.version_original')],
  [/^Esos días el BORME no trae índice alfabético: sus actos inscritos no se han revisado\. Indica la provincia para buscarlos\.$/s,
    () => M('nucleo.borme.nota_indice')],
];
// Fallos de conexión (códigos de Chromium y de Node, y el plazo agotado): a la persona se le dicen con palabras.
// Los de certificado o proxy no entran: ahí el código es lo que permite saber qué pasa.
const RE_SIN_RED = /net::ERR_(INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|NAME_RESOLUTION_FAILED|NETWORK_CHANGED|NETWORK_IO_SUSPENDED|NETWORK_ACCESS_DENIED|ADDRESS_UNREACHABLE|CONNECTION_[A-Z_]+|TIMED_OUT|EMPTY_RESPONSE|PROXY_CONNECTION_FAILED)\b|\b(ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|ENETDOWN)\b|^timeout tras /;
const mensajeFallo = (texto) => (RE_SIN_RED.test(texto) ? M('red.sin_conexion') : M('nucleo.texto', { texto }));

const cellarDice = (frase) => M(frase.startsWith('CELLAR aún') ? 'nucleo.ue.cellar_en_vigor' : 'nucleo.ue.cellar_no_dice');
/** Texto del núcleo -> mensaje de la app. Sin plantilla, el texto va como dato y sin tocar (en castellano). */
function deNucleo(texto) {
  if (typeof texto !== 'string') return texto;
  for (const [re, aMensaje] of PLANTILLAS_NUCLEO) {
    const m = re.exec(texto);
    if (m) return aMensaje(m);
  }
  return mensajeFallo(texto);
}

// Procedencia (dato) -> clave estable de la fuente. Una procedencia desconocida no tiene clave (ni aviso).
const FUENTE_BORME = 'BOE · BORME (Boletín Oficial del Registro Mercantil)';
const FUENTE_UE_TXT = 'Oficina de Publicaciones de la UE · CELLAR (EUR-Lex)';
const FUENTE_TJUE_TXT = 'Oficina de Publicaciones de la UE · CELLAR (jurisprudencia del TJUE)';
const CLAVE_DE_FUENTE = new Map([
  [FUENTE_BOE, 'boe'], [FUENTE_TC, 'tc'], [FUENTE_BORME, 'borme'], [FUENTE_EUSKADI, 'bopv'], [FUENTE_UE_TXT, 'ue'], [FUENTE_TJUE_TXT, 'tjue'],
]);
const claveFuente = (fuente) => CLAVE_DE_FUENTE.get(fuente) || null;
// Estados de verificarCitaMultifuente que cuentan como cita correcta.
const ESTADOS_CORRECTOS = new Set(['OK', 'NORMA_VIGENTE']);

function crearManejadores(nucleo, { preferencias = null, idiomasSistema = null, fallosRed = () => 0 } = {}) {
  const { AVISO, ATAJOS, COMUNIDADES_AUTONOMAS, ApiError, norm, hoyISO } = nucleo;

  const cadena = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

  const procedencia = (obj) => ({
    fuente: FUENTE_BOE,
    fuente_clave: 'boe',
    id: obj.id || null,
    url: obj.url || null,
    eli: obj.eli || null,
    consultado: hoyISO(),
  });

  // Sin conexión el núcleo puede contestar «no la he localizado» a una norma que no ha podido buscar: se dice lo que pasó.
  const noComprobada = (d, sinRed) => (sinRed && d.estado === 'NO_RESUELTA' ? { ...d, estado: 'ERROR', detalle: M('red.sin_conexion') } : d);

  // Fila de resultado de una cita, común al escrito entero y a la cita suelta.
  // Las citas europeas pasan antes por filaCitaUE (más abajo) para tener norma, norma_id y versión.
  const filaCita = (d0) => {
    const d = filaCitaUE(enPalabras(d0));
    const clave = claveFuente(d.fuente);
    return {
      ...d,
      fuente_clave: clave,
      correcta: ESTADOS_CORRECTOS.has(d.estado),
      // Cada cita con el aviso de SU fuente (regla 7); sin fuente no hay aviso que dar.
      aviso: clave && d.estado !== 'NO_RESUELTA' && d.estado !== 'ERROR' ? avisoDe(clave) : null,
      procedencia: d.norma_id
        ? { fuente: d.fuente, fuente_clave: clave, id: d.norma_id, url: d.url || null, ...(d.url_doue ? { url_doue: d.url_doue } : {}), eli: d.eli || null, consultado: hoyISO() }
        : null,
    };
  };

  // Un fallo de la consulta: el mensaje técnico (red, código HTTP) es un dato; el 404 se dice con un mensaje de la app.
  const error = (e, detalle404 = M('boe.no_existe')) => {
    if (e instanceof ApiError && e.status === 404) {
      return { estado: 'NO_RESUELTA', detalle: detalle404 };
    }
    return { estado: 'ERROR', detalle: deNucleo(e && e.message ? e.message : String(e)) };
  };

  const { FUENTE_UE, fechaCalendarioValida } = nucleo;
  // Lo que el núcleo escribe para Claude pasa a un mensaje de la app (deNucleo), con las palabras de la persona.
  const CAMPOS_NUCLEO = ['detalle', 'nota_version', 'aviso_version', 'aviso_idioma', 'aviso_vigencia', 'aviso_actualizacion', 'version', 'nota_indice', 'aviso_apartado', 'aviso_rango', 'aviso_articulo'];
  const enPalabras = (r) => {
    const x = { ...r };
    for (const k of CAMPOS_NUCLEO) if (typeof x[k] === 'string') x[k] = deNucleo(x[k]);
    return x;
  };
  // Cada fuente, su aviso (regla 7). Una fuente sin aviso conocido no hereda el del BOE.
  const avisoDe = (clave) => AVISO_APP[clave] || null;
  const fechaValida = (f) => typeof f === 'string' && RE_FECHA.test(f) && fechaCalendarioValida(f.replace(/-/g, ''));

  // Unión Europea: toda respuesta, también los errores, lleva su fuente y su aviso (nunca los del BOE).
  const respuestaUE = (r) => ({ fuente: FUENTE_UE, fuente_clave: 'ue', consultado: hoyISO(), ...enPalabras(r), aviso: AVISO_APP.ue });
  const falloUE = (detalle) => respuestaUE({ estado: 'ERROR', detalle });
  const errorUE = (e) => {
    if (e instanceof ApiError && e.status === 404) return respuestaUE({ estado: 'NO_RESUELTA', detalle: M('ue.no_devuelve') });
    return falloUE(deNucleo(e && e.message ? e.message : String(e)));
  };
  // Solo "es" o "en" (sin indicar: castellano). Cualquier otra cosa es un error: no se cambia de idioma por nadie.
  const idiomaPedido = (v) => (v === undefined || v === null || v === '' ? 'es' : IDIOMAS_UE_APP.has(v) ? v : null);
  const IDIOMA_NO_VALIDO = M('ue.idioma_no_valido');
  const IDIOMA_NO_VALIDO_TJUE = M('tjue.idioma_no_valido');
  // El texto citado no se recorta en silencio: si no cabe, se rechaza.
  const referencia = (v, max) => (typeof v === 'string' && v.trim().length <= max ? v.trim() : '');
  const procedenciaUE = (o) => (o.celex
    ? { fuente: FUENTE_UE, fuente_clave: 'ue', id: o.celex, url: o.url || null, url_doue: o.url_doue || null, eli: o.eli || null, consultado: hoyISO() }
    : null);

  /**
   * Los resultados de CELLAR nombran los campos de otra forma (titulo, celex, version…): se añaden los de la
   * tabla de «Verificar escrito». La fecha de una versión consolidada no es la del cambio del artículo, así
   * que no va en `version_desde` («vigente desde»), sino en `version_texto`.
   */
  const filaCitaUE = (d) => {
    if (d.fuente !== FUENTE_UE || !d.celex) return d;
    const { version_desde, articulo, articulo_titulo, ...resto } = d;
    return {
      ...resto,
      norma: d.titulo || `CELEX ${d.celex}`,
      norma_id: d.celex,
      ...(articulo ? { articulo_titulo: [articulo, articulo_titulo].filter(Boolean).join('. ') } : {}),
      ...(d.version ? { version_texto: version_desde ? M('ue.version_de', { version: d.version, desde: version_desde }) : d.version } : {}),
    };
  };

  // ---- Jurisprudencia del TJUE (CELLAR): fuente, tipo y aviso propios, nunca el del BOE ni el de las normas de la UE (reglas 7 y 8) ----
  const { FUENTE_TJUE, TIPO_TJUE, RE_CELEX_TJUE, RE_ECLI_TJUE } = nucleo;
  const TIPOS_TJUE_APP = new Set(['sentencia', 'auto', 'conclusiones']);
  const TRIBUNALES_TJUE_APP = new Set(['TJ', 'TG']);
  // El aviso del núcleo habla con Claude (campos, «AL PRESENTAR…»); a la persona se le dice con palabras: AVISO_APP.tjue.
  const respuestaTJUE = (r) => ({ fuente: FUENTE_TJUE, fuente_clave: 'tjue', tipo: TIPO_TJUE, tipo_clave: TIPO_APP.tjue, consultado: hoyISO(), ...r, aviso: AVISO_APP.tjue });
  const falloTJUE = (detalle) => respuestaTJUE({ estado: 'ERROR', detalle });
  // Lo escrito no vale (formato, tipo, año…): no es un fallo de la red, y no se ofrece «Reintentar».
  const datosTJUE = (detalle) => respuestaTJUE({ estado: 'DATOS_NO_VALIDOS', detalle });
  const errorTJUE = (e) => {
    if (e instanceof ApiError && e.status === 404) return respuestaTJUE({ estado: 'NO_RESUELTA', detalle: M('ue.no_devuelve') });
    if (e && /Hacen falta palabras/.test(e.message || '')) return datosTJUE(M('tjue.palabra_significativa'));
    const codigo = e instanceof ApiError && e.status ? M('tjue.codigo', { codigo: e.status }) : '';
    return falloTJUE(M('tjue.no_consultado', { codigo }));
  };
  /** Asunto, ECLI o CELEX → forma canónica (solo lo que pasa la regex del núcleo; nada más llega a una consulta) o null. */
  const referenciaTJUE = (v) => {
    if (typeof v !== 'string' || !v.trim() || v.length > 100) return null;
    const celex = v.trim().toUpperCase();
    if (RE_CELEX_TJUE.test(celex)) return celex;
    const e = v.replace(/\s+/g, '').toUpperCase();
    const ecli = /^EU:/.test(e) ? `ECLI:${e}` : e;
    if (RE_ECLI_TJUE.test(ecli)) return ecli;
    const a = nucleo.parsearAsuntoTJUE(v);
    return a ? a.asunto : null;
  };
  const FORMATOS_REFERENCIA = M('tjue.formatos_referencia');
  const TIPO_NO_VALIDO_TJUE = M('tjue.tipo_no_valido');
  const tipoTJUE = (v) => (v === undefined || v === null || v === '' ? null : TIPOS_TJUE_APP.has(v) ? v : undefined);
  const atribucionDe = (celex) => (celex ? nucleo.atribucionTJUE(celex) : nucleo.ATRIBUCION_TJUE);
  const enlaceCuria = (asunto, lengua) => (asunto ? nucleo.urlCuriaTJUE(asunto, lengua) : null);
  const entero = (v) => (v === undefined || v === null || v === '' ? null : Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 100000 ? Number(v) : undefined);
  const MENSAJES_TJUE = {
    NO_RESUELTA: M('tjue.estado.NO_RESUELTA'),
    AMBIGUA: M('tjue.estado.AMBIGUA'),
    SIN_TEXTO: M('tjue.estado.SIN_TEXTO'),
    SIN_ESTRUCTURA: M('tjue.estado.SIN_ESTRUCTURA'),
  };
  const NOTA_TEXTO_APP = M('tjue.nota_texto');
  const resumenAlternativas = (alts) => (Array.isArray(alts) ? alts : []).filter((a) => a && RE_CELEX_TJUE.test(a.celex || '')).slice(0, 20).map((a) => ({
    celex: a.celex, tipo_documento: a.tipo_documento || null, ecli: a.ecli || null, fecha: a.fecha || null, atribucion: nucleo.atribucionTJUE(a.celex),
  }));
  const resolucionTJUE = (r, lengua) => ({
    celex: r.celex,
    ecli: r.ecli || null,
    asunto: r.asunto || null,
    tipo_documento: r.tipo_documento || null,
    tribunal: r.tribunal || null,
    fecha: r.fecha || null,
    titulo: r.titulo || null,
    url: r.url || null,
    url_curia: enlaceCuria(r.asunto, lengua),
    atribucion: atribucionDe(r.celex),
  });
  // Lo que falta cuando CELLAR tiene el asunto pero no lo pedido (sin tipo, el núcleo busca sentencia y, si no, auto).
  const FALTA_TIPO_TJUE = { sentencia: 'tjue.falta.sentencia', auto: 'tjue.falta.auto', conclusiones: 'tjue.falta.conclusiones' };
  /** Estados sin resolución (o con un estado que la app dice con sus palabras): nada del `detalle` del núcleo. */
  const estadoTJUE = (r, lengua, tipoPedido = null) => {
    const base = { estado: r.estado, idioma: lengua };
    // Revisión de riesgo (fase 5): el asunto existe, pero sin lo pedido (p. ej. solo conclusiones). Decir «no se ha localizado»
    // sería falso; se dice qué hay y se enseñan los documentos, sin abrir ninguno por su cuenta.
    const documentos = r.estado === 'NO_RESUELTA' ? resumenAlternativas(r.documentos) : [];
    if (documentos.length) {
      return respuestaTJUE({
        ...base,
        detalle: M('tjue.solo_documentos', { falta: M(FALTA_TIPO_TJUE[tipoPedido] || 'tjue.falta.ninguna') }),
        alternativas: documentos, atribucion: atribucionDe(null),
      });
    }
    if (r.estado === 'NO_RESUELTA' || r.estado === 'AMBIGUA') {
      return respuestaTJUE({ ...base, detalle: MENSAJES_TJUE[r.estado], ...(r.estado === 'AMBIGUA' ? { alternativas: resumenAlternativas(r.alternativas) } : {}), atribucion: atribucionDe(null) });
    }
    return null;
  };
  /**
   * Lo que copia «Copiar con atribución» (revisión de riesgo, fase 5): cabecera con asunto, ECLI y apartados, «Edición provisional»
   * si lo es, el texto (un apartado cortado lo dice) y la atribución con el CELEX. Se arma aquí para poder probarlo sin la pantalla.
   */
  // Lo que se copia o se guarda es un documento, no la pantalla: se escribe aquí, en el idioma de la interfaz (doc()).
  const copiaTJUE = (meta, provisional, que, lineas) => {
    const d = doc();
    return [
      d(M('tjue.copia.cabecera', { referencia: meta.asunto || meta.celex, tipo: meta.tipo_documento || M('tjue.copia.resolucion'),
        fecha: meta.fecha ? M('tjue.copia.de_fecha', { fecha: meta.fecha }) : '', ecli: meta.ecli ? ' · ' + meta.ecli : '', que })),
      ...(provisional ? [d(M('tjue.copia.provisional'))] : []),
      '', ...lineas.map(d), '', meta.atribucion,
    ].join('\n');
  };
  const lineaApartadoCopia = (a) => (a.truncado ? M('tjue.copia.apartado_cortado', { numero: a.numero, texto: a.texto }) : `${a.numero}. ${a.texto}`);
  /**
   * «Resolución nacional» llega de CELLAR con marcas de su base de datos: códigos entre asteriscos («*A9*», «*P1*») delante
   * de cada resolución y «**» alrededor de algunos títulos. Se quitan las marcas y cada resolución va separada por « · ».
   */
  const limpiarNacionalTJUE = (v) => {
    if (!v) return null;
    const t = String(v).replace(/\*[A-Z]\d{1,2}\*/g, '\n').replace(/\*{2,}/g, ' ').split('\n')
      .map((l) => l.replace(/\s+/g, ' ').replace(/^[\s·;,]+|[\s·;,]+$/g, '')).filter(Boolean).join(' · ');
    return t ? t.slice(0, 600) : null;
  };
  const conMeta = (r, lengua) => ({
    celex: r.celex, ecli: r.ecli || null, asunto: r.asunto || null, tipo_documento: r.tipo_documento || null, fecha: r.fecha || null,
    url: r.url || null, url_curia: enlaceCuria(r.asunto, lengua), atribucion: atribucionDe(r.celex),
  });

  // ---- Citas del TJUE en «Verificar escrito» y en la cita suelta: filas propias, nunca entre las de normas (regla 8) ----
  const ARTICULO_TIPO_TJUE = { sentencia: M('tjue.tipo.sentencia'), auto: M('tjue.tipo.auto'), conclusiones: M('tjue.tipo.conclusiones') };
  const NOMBRE_DATO_TJUE = { ecli: M('tjue.dato.ecli'), fecha: M('tjue.dato.fecha'), tipo: M('tjue.dato.tipo') };
  const enumerar = (l) => ({ lista: l });
  const fechaLegible = (iso) => (iso ? String(iso).split('-').reverse().join('/') : null);
  /**
   * `c`: la cita tal como la detectó el núcleo (extraerCitasTJUE); `d`: lo que respondió verificarEscrito para ella. Que es
   * del TJUE lo dice `c`, no la fuente de `d`: una consulta que falla vuelve como ERROR sin fuente. De `d` solo se toman
   * datos (nunca su `detalle`, que habla con Claude).
   */
  // «asunto C-999/99 del Tribunal de Justicia»: el Tribunal nombrado justo DETRÁS del número también dice de quién es.
  // Solo sirve para no avisar de un posible expediente propio; para comparar tipo o fecha sigue contando solo lo de delante.
  const RE_TRIBUNAL_DETRAS_TJUE = /^[\s,]*\(?\s*(?:(?:del|ante\s+el|en\s+el)\s+(?:Tribunal\s+de\s+Justicia|Tribunal\s+General)\b|(?:TJUE|TJCE|TGUE)\b)/;
  const tribunalDetrasTJUE = (texto, referencia) => {
    const a = /^([CT])-(\d+)\/(\d{2})/.exec(referencia || '');
    if (!a || typeof texto !== 'string') return false;
    const re = new RegExp(`\\b${a[1]}\\s*[-‑–—]\\s*0*${a[2]}\\s*\\/\\s*${a[3]}(?:\\s+(?:P|RENV|REV|INT|DEP|OP|AJ|R|PPU)\\b)?`, 'g');
    for (const m of texto.matchAll(re)) if (RE_TRIBUNAL_DETRAS_TJUE.test(texto.slice(m.index + m[0].length, m.index + m[0].length + 60))) return true;
    return false;
  };
  /** En la cita suelta, una línea que es solo el asunto («asunto C-29/25») es una cita del TJUE por voluntad de quien la escribe. */
  const RE_SOLO_ASUNTO_TJUE = /^(?:(?:el\s+)?asuntos?\s+)?[CT]\s*[-‑–—]\s*\d{1,4}\s*\/\s*\d{2}(?:\s+(?:P|RENV|REV|INT|DEP|OP|AJ|R|PPU))?\s*[.;]?$/i;

  const filaCitaTJUE = (c, d, { texto, sola } = {}) => {
    const porEcli = Boolean(c.ecli) && c.ecli === c.referencia;
    const citado = { tipo: c.tipo_resolucion || null, fecha: fechaLegible(c.fecha), ecli: porEcli ? null : c.ecli || null };
    const datos = [citado.tipo && ARTICULO_TIPO_TJUE[citado.tipo], citado.fecha && M('tjue.de_fecha', { fecha: citado.fecha }), citado.ecli].filter(Boolean);
    const fila = {
      cita: c.cita,
      referencia: c.referencia,
      citado,
      citado_texto: datos.length ? { partes: datos, sep: ', ' } : null,
      fuente: FUENTE_TJUE,
      fuente_clave: 'tjue',
      tipo: TIPO_TJUE,
      tipo_clave: TIPO_APP.tjue,
      resolucion: RE_CELEX_TJUE.test(d.celex || '') ? (({ titulo, ...r }) => r)(resolucionTJUE(d, 'es')) : null,
      alternativas: [],
      // «C-12/24» a secas puede ser un expediente propio: el núcleo no vio junto a él al Tribunal ni un ECLI.
      posible_expediente: !c.tipo_resolucion && !c.ecli && !sola && !tribunalDetrasTJUE(texto, c.referencia)
        ? M('tjue.posible_expediente', { referencia: c.referencia })
        : null,
    };
    const con = (estado, rotulo, detalle, extra = {}) => ({ ...fila, estado, rotulo, detalle, ...extra });

    if (d.estado === 'OK' && fila.resolucion) {
      const hecho = d.comprobado || {};
      // Localizada por el ECLI: que ese mismo ECLI «coincida» no comprueba nada.
      const coinciden = ['tipo', 'fecha', 'ecli'].filter((k) => hecho[k] === 'coincide' && !(k === 'ecli' && porEcli));
      const sinDato = (d.no_comprobado || []).filter((k) => NOMBRE_DATO_TJUE[k]);
      const frases = [];
      if (coinciden.length) frases.push(M('tjue.cita.coincide', { datos: enumerar(coinciden.map((k) => NOMBRE_DATO_TJUE[k])) }));
      if (sinDato.length) frases.push(M('tjue.cita.sin_dato', { datos: enumerar(sinDato.map((k) => NOMBRE_DATO_TJUE[k])) }));
      if (!coinciden.length && !sinDato.length) {
        frases.push(M(porEcli ? 'tjue.cita.por_ecli' : 'tjue.cita.nada_que_comparar'));
      }
      const docs = (d.documentos_del_asunto || []).length;
      if (!citado.tipo && !porEcli && docs > 1) frases.push(M('tjue.cita.varios_documentos', { n: docs, tipo: d.tipo_documento }));
      return coinciden.length && !sinDato.length
        ? con('COINCIDE', M('tjue.rotulo.COINCIDE'), { partes: frases })
        : con('EXISTE', M('tjue.rotulo.EXISTE'), { partes: frases });
    }
    if (d.estado === 'DISCREPANCIA' && NOMBRE_DATO_TJUE[d.campo]) {
      const valor = (v) => enumerar((Array.isArray(v) ? v : [v]).filter(Boolean).map((x) => (d.campo === 'tipo' ? ARTICULO_TIPO_TJUE[x] || String(x).toLowerCase() : String(x))));
      const nombre = NOMBRE_DATO_TJUE[d.campo];
      const otro = d.ecli_citado_corresponde_a;
      // El núcleo para en la primera discrepancia: lo que venía detrás no se ha comparado.
      const detras = { ecli: ['fecha'], fecha: [], tipo: fila.resolucion ? [] : ['fecha', 'ecli'] }[d.campo].filter((k) => citado[k]);
      return con('DISCREPANCIA', M('tjue.rotulo.DISCREPANCIA', { dato: nombre }), { partes: [
        M('tjue.cita.segun', { citado: valor(d.citado), en_cellar: valor(d.en_cellar) }),
        otro && RE_CELEX_TJUE.test(otro.celex || '') ? M('tjue.cita.ecli_de_otro', { tipo: otro.tipo_documento, celex: otro.celex }) : null,
        detras.length ? M('tjue.cita.no_comparado', { datos: enumerar(detras.map((k) => NOMBRE_DATO_TJUE[k])) }) : null,
        d.campo !== 'ecli' ? M('tjue.cita.leido_antes') : null,
        M('tjue.cita.revisa'),
      ].filter(Boolean) }, {
        discrepancia: { campo: d.campo, citado: valor(d.citado), en_cellar: valor(d.en_cellar) },
        alternativas: fila.resolucion ? [] : resumenAlternativas(d.documentos_del_asunto),
      });
    }
    if (d.estado === 'AMBIGUA') return con('AMBIGUA', M('tjue.rotulo.AMBIGUA'), M('tjue.cita.ambigua'), { alternativas: resumenAlternativas(d.alternativas) });
    if (d.estado === 'NO_RESUELTA') {
      const docs = resumenAlternativas(d.documentos);
      let detalle = { partes: [MENSAJES_TJUE.NO_RESUELTA, M('tjue.cita.no_resuelta_no_falsa')] };
      if (docs.length) detalle = M('tjue.cita.solo_documentos');
      // Sin fecha de consulta, el núcleo descartó la cita antes de preguntar a CELLAR.
      else if (!d.consultado) {
        detalle = M('tjue.cita.no_consultada', { motivo: citado.fecha && !fechaValida(c.fecha) ? M('tjue.cita.fecha_inexistente', { fecha: citado.fecha }) : M('tjue.cita.dato_no_valido') });
      }
      return con('NO_RESUELTA', M('tjue.rotulo.NO_RESUELTA'), detalle, { alternativas: docs });
    }
    return con('ERROR', M('tjue.rotulo.ERROR'), M('tjue.cita.error'), { resolucion: null });
  };

  /** Reparte lo que devuelve nucleo.verificarEscrito (una respuesta por cita detectada, en el mismo orden) entre normas y TJUE. */
  const repartirCitas = (detectadas, detalle, opciones) => {
    const normas = [];
    const tjue = [];
    detalle.forEach((d, i) => {
      const c = detectadas[i];
      if (c && c.tipo === 'jurisprudencia_tjue') tjue.push(filaCitaTJUE(c, d, opciones)); else normas.push(d);
    });
    return { normas, tjue };
  };
  /**
   * «art. 6 del Reglamento (UE) 2016/679» lo detecta el núcleo dos veces: el artículo y la norma. La fila de la norma sobra
   * (la del artículo ya comprueba la norma). Solo si la norma suelta empieza igual que la del artículo: con fecha u otro
   * dato que el artículo no lleva, se queda.
   */
  const normasRepetidas = (detectadas) => {
    const deArticulo = detectadas.filter((c) => c.tipo === 'articulo' && c.norma_texto).map((c) => c.norma_texto);
    return new Set(detectadas.filter((c) => c.tipo === 'norma' && deArticulo.some((n) => n.startsWith(c.cita))).map((c) => c.cita));
  };

  const resumenTJUE = (filas) => {
    const n = (e) => filas.filter((f) => f.estado === e).length;
    const r = {
      citas: filas.length, coinciden: n('COINCIDE'), existen: n('EXISTE'), no_coinciden: n('DISCREPANCIA'), ambiguas: n('AMBIGUA'),
      no_resueltas: n('NO_RESUELTA'), sin_consultar: n('ERROR'), posibles_expedientes: filas.filter((f) => f.posible_expediente).length,
    };
    r.texto = M('tjue.resumen', {
      ...r, expedientes: r.posibles_expedientes ? M('tjue.resumen_expedientes', { n: r.posibles_expedientes }) : '',
    });
    return r;
  };
  const NOTA_CITAS_TJUE = M('tjue.nota_citas');

  /** Más citas que el tope: cuántas quedan fuera y de qué clase. Las del TJUE van al final de la lista del núcleo: son las primeras en caer. */
  const avisoTope = (detectadas, maximo) => {
    if (detectadas.length <= maximo) return null;
    const fuera = detectadas.slice(maximo);
    const tjue = fuera.filter((c) => c.tipo === 'jurisprudencia_tjue').map((c) => c.referencia);
    const normas = fuera.length - tjue.length;
    const MAX_LISTA = 20;
    const partes = [];
    if (normas) partes.push(M('tope.normas', { n: normas }));
    if (tjue.length) {
      partes.push(M('tope.tjue', { n: tjue.length, lista: tjue.slice(0, MAX_LISTA).join('; '),
        mas: tjue.length > MAX_LISTA ? M('tope.tjue_mas', { n: tjue.length - MAX_LISTA }) : '' }));
    }
    return {
      detectadas: detectadas.length, verificadas: maximo, normas_fuera: normas, tjue_fuera: tjue.length,
      mensaje: M('tope.mensaje', { detectadas: detectadas.length, maximo, partes: { lista: partes } }),
    };
  };

  const nombreArchivoTJUE = (asunto) => {
    const limpio = String(asunto || '').replace(/\//g, '-').replace(/\s+/g, '-').replace(/[^A-Za-z0-9_-]/g, '').replace(/-{2,}/g, '-').slice(0, 60);
    return `TJUE_${limpio || 'resolucion'}.txt`;
  };

  const idValido = (id) => typeof id === 'string' && RE_ID_BOE.test(id);
  const idInvalido = () => ({ estado: 'NO_RESUELTA', detalle: M('boe.id_no_valido') });

  // Idioma de lo que se copia o se guarda (informe, resolución del TJUE): el de la interfaz.
  const idiomaActual = () => (preferencias ? preferencias.idioma(idiomasSistema ? idiomasSistema() : undefined) : 'es');
  const doc = () => I18N.crear(idiomaActual(), TABLAS).mensaje;

  return {
    /** Idioma de la interfaz. En la app el del sistema lo da Electron; en la portátil llega del navegador. */
    idiomaLeer(arg) {
      const sistema = idiomasSistema ? idiomasSistema() : arg && arg.sistema;
      return { estado: 'OK', idioma: preferencias ? preferencias.idioma(sistema) : 'es' };
    },

    /** Guarda el idioma elegido en el selector. ERROR si no es de la lista o no se ha podido escribir. */
    idiomaGuardar(arg) {
      const idioma = arg && arg.idioma;
      return preferencias && preferencias.guardarIdioma(idioma) ? { estado: 'OK', idioma } : { estado: 'ERROR' };
    },

    /** Lista de comunidades para el filtro: slug y su nombre como clave (`ccaa.<slug>`); sin clave conocida, el slug. */
    async comunidades() {
      return Object.keys(COMUNIDADES_AUTONOMAS).map((slug) => ({ slug, nombre: Object.hasOwn(TEXTOS_ES, `ccaa.${slug}`) ? M(`ccaa.${slug}`) : slug }));
    },

    /** Autocompletado a partir de la tabla ATAJOS (siglas y nombres). */
    async atajos({ consulta } = {}) {
      const q = norm(cadena(consulta, 80));
      if (q.length < 2) return { estado: 'OK', sugerencias: [] };
      const sugerencias = [];
      for (const a of ATAJOS) {
        const siglas = a.siglas.map((s) => s.toUpperCase());
        const porSigla = a.siglas.some((s) => s === q || s.startsWith(q));
        const porNombre = a.nombres.some((n) => n.includes(q));
        if (porSigla || porNombre) sugerencias.push({ id: a.id, siglas, nombre: a.nombres[0] });
      }
      return { estado: 'OK', sugerencias: sugerencias.slice(0, 8) };
    },

    /** Búsqueda en la colección consolidada. Lista blanca de parámetros. */
    async buscar(p = {}) {
      const texto = cadena(p.texto, 200);
      if (texto.length < 2) return { estado: 'ERROR', detalle: M('boe.dos_caracteres') };
      const params = { limite: Math.min(Math.max(parseInt(p.limite, 10) || 15, 1), 50) };
      const offset = parseInt(p.offset, 10);
      if (offset > 0) params.offset = offset;
      // "42/2015" es un número oficial, no un título.
      if (/^\d+\/\d{4}$/.test(texto)) params.numero_oficial = texto; else params.titulo = texto;
      if (p.solo_vigentes !== false) params.solo_vigentes = true;
      if (p.ambito === 'estatal') params.ambito_codigo = 1;
      else if (p.ambito === 'autonomico') params.ambito_codigo = 2;
      if (Array.isArray(p.comunidades)) {
        const validas = p.comunidades.filter((c) => typeof c === 'string' && Object.hasOwn(COMUNIDADES_AUTONOMAS, c));
        if (validas.length) params.comunidades = validas;
      }
      try {
        const normas = await nucleo.buscarNormas(params);
        if (!normas.length) {
          return {
            estado: 'SIN_RESULTADOS',
            fuente: FUENTE_BOE,
            fuente_clave: 'boe',
            consultado: hoyISO(),
            detalle: M('boe.sin_resultados'),
            aviso: AVISO_APP.boe,
          };
        }
        return {
          estado: 'OK',
          fuente: FUENTE_BOE,
          fuente_clave: 'boe',
          consultado: hoyISO(),
          normas: normas.map((n) => ({ ...n, procedencia: procedencia(n) })),
          hay_mas: normas.length === params.limite,
          siguiente_offset: (params.offset || 0) + normas.length,
          aviso: AVISO_APP.boe,
        };
      } catch (e) {
        return error(e);
      }
    },

    /** Ficha de la norma + análisis (qué la modifica / deroga). El análisis es opcional. */
    async ficha({ id } = {}) {
      if (!idValido(id)) return idInvalido();
      let f;
      try {
        f = await nucleo.fichaNorma(id);
      } catch (e) {
        return error(e);
      }
      let analisis = null;
      let analisis_error = null;
      try {
        analisis = await nucleo.analisisNorma(id);
      } catch (e) {
        analisis_error = mensajeFallo(e && e.message ? e.message : String(e));
      }
      return {
        estado: 'OK',
        fuente_clave: 'boe',
        ficha: { ...f, ...(typeof f.aviso_actualizacion === 'string' ? { aviso_actualizacion: deNucleo(f.aviso_actualizacion) } : {}) },
        estado_base: nucleo.estadoBaseNorma(f),
        analisis,
        analisis_error,
        procedencia: procedencia(f),
        aviso: AVISO_APP.boe,
      };
    },

    /** Índice de bloques (artículos, disposiciones…) con filtro local opcional. */
    async indice({ id, filtro } = {}) {
      if (!idValido(id)) return idInvalido();
      try {
        let bloques = await nucleo.indiceNorma(id);
        const total = bloques.length;
        // El BOE titula «Artículo 14» (con espacio duro) o, en el Código Civil, «Art 14»: las tres formas valen.
        const paraFiltrar = (x) => norm(x).replace(/\bart(iculo|\.)?(?= |$)/g, 'art');
        const f = paraFiltrar(cadena(filtro, 80));
        if (f) bloques = bloques.filter((b) => paraFiltrar(b.titulo).includes(f));
        const MAX = 400;
        return {
          estado: bloques.length ? 'OK' : 'SIN_RESULTADOS',
          fuente: FUENTE_BOE,
          fuente_clave: 'boe',
          norma_id: id,
          bloques_totales: total,
          truncado: bloques.length > MAX,
          bloques: bloques.slice(0, MAX),
          aviso: AVISO_APP.boe,
        };
      } catch (e) {
        return error(e);
      }
    },

    /** Texto vigente de un artículo. `bloque` (id exacto del índice) o `articulo` (texto libre). */
    async articulo({ id, bloque, articulo } = {}) {
      if (!idValido(id)) return idInvalido();
      const ref = cadena(articulo, 80);
      const idBloque = cadena(bloque, 60);
      if (!ref && !idBloque) return { estado: 'ERROR', detalle: M('boe.indica_articulo') };
      try {
        const idx = await nucleo.indiceNorma(id);
        const f = await nucleo.fichaNorma(id);
        // Lo escrito se lee como en la verificación («52 c)»: artículo y apartado o letra).
        const { loc, citado } = idBloque
          ? { loc: idx.find((b) => b.bloque === idBloque) && { ...idx.find((b) => b.bloque === idBloque), exacto: true }, citado: null }
          : nucleo.localizarArticulo(idx, ref, { aprueba: nucleo.apruebaTexto(f.titulo) });
        if (!loc) {
          return {
            estado: 'ARTICULO_NO_ENCONTRADO',
            detalle: M('boe.bloque_no_encontrado', { referencia: ref || idBloque, id }),
          };
        }
        const cuerpo = await nucleo.textoBloque(id, loc.bloque);
        if (!cuerpo) {
          return { estado: 'ARTICULO_NO_ENCONTRADO', detalle: M('boe.bloque_sin_texto', { titulo: loc.titulo }) };
        }
        return {
          estado: 'OK',
          fuente_clave: 'boe',
          norma: f.titulo,
          norma_id: f.id,
          estado_base: nucleo.estadoBaseNorma(f),
          bloque: loc.bloque,
          titulo: loc.titulo,
          coincidencia: loc.exacto ? 'exacta' : 'aproximada',
          version_desde: cuerpo.version_desde,
          aun_no_vigente: Boolean(cuerpo.aun_no_vigente),
          sin_contenido: cuerpo.sin_contenido || null,
          ...(loc.repetido ? { aviso_articulo: deNucleo(nucleo.avisoRepetido(loc)) } : {}),
          // Apartado o letra que no se localiza, o varios artículos pedidos: se dice, como al verificar.
          ...(citado ? enPalabras(nucleo.avisosDeArticulo({ titulo: loc.titulo, texto: cuerpo.texto, sinContenido: cuerpo.sin_contenido }, citado)) : {}),
          actualizacion_comprobada: cuerpo.actualizacion_comprobada !== false,
          ...(cuerpo.aviso_actualizacion ? { aviso_actualizacion: deNucleo(cuerpo.aviso_actualizacion) } : {}),
          texto: cuerpo.texto,
          procedencia: procedencia(f),
          aviso: AVISO_APP.boe,
        };
      } catch (e) {
        return error(e);
      }
    },

    /**
     * Verificar escrito: citas de normas (BOE y, si no resuelve, BOPV; UE en CELLAR) en `citas`; las del TJUE, comprobadas
     * en CELLAR, en `tjue` (no son normas: lista, recuento y aviso propios); y el resto de la jurisprudencia (CENDOJ, TEDH,
     * TC) en `jurisprudencia`, sin verificar ni describir (solo el texto citado).
     */
    async verificarEscrito({ texto } = {}) {
      if (typeof texto !== 'string' || !texto.trim()) return { estado: 'ERROR', detalle: M('escrito.pega_texto') };
      if (texto.length > MAX_ESCRITO) {
        return { estado: 'ERROR', detalle: M('escrito.demasiado_largo', { caracteres: { numero: texto.length }, maximo: { numero: MAX_ESCRITO } }) };
      }
      const detectadas = nucleo.extraerCitas(texto);
      const juris = nucleo.extraerCitasJurisprudencia(texto).map((j) => ({
        cita: j.cita,
        tribunal: j.tribunal,
        estado: j.tribunal === 'TC' ? 'TC_CONSULTABLE' : 'NO_VERIFICADA_CENDOJ',
        detalle: M(j.tribunal === 'TC' ? 'juris.TC_CONSULTABLE' : 'juris.NO_VERIFICADA_CENDOJ'),
        // Valores que se PROPONDRÍAN al CENDOJ (Nº Resolución + Tipo de órgano), sacados solo del texto citado.
        cendoj: j.tribunal === 'TC' ? null : propuestaDesdeCita(j.cita, j.tribunal),
      }));
      // TEDH: detección local (tedh.js); nada de esto se envía a ningún sitio.
      extraerCitasTedh(texto).forEach((j) => juris.push({
        cita: j.cita,
        tribunal: 'TEDH',
        estado: 'NO_VERIFICADA_HUDOC',
        detalle: M('juris.NO_VERIFICADA_HUDOC'),
        cendoj: null,
        tedh: { demandas: j.demandas, ecli: j.ecli },
      }));
      let r;
      const antes = fallosRed();
      try {
        r = await nucleo.verificarEscrito(texto, { maximo: MAX_CITAS });
      } catch (e) {
        return error(e);
      }
      const sinRed = fallosRed() > antes;
      const repetidas = normasRepetidas(detectadas);
      const { normas, tjue } = repartirCitas(detectadas, r.detalle, { texto });
      const citas = normas.filter((d) => !repetidas.has(d.cita)).map((d) => filaCita(noComprobada(d, sinRed)));
      const correctas = citas.filter((c) => c.correcta).length;
      // No poder consultar la fuente no es lo mismo que una cita con problemas.
      const sinComprobar = citas.filter((c) => c.estado === 'TEXTO_SIN_COMPROBAR' || c.estado === 'ERROR').length;
      const res = {
        estado: citas.length || tjue.length || juris.length ? 'OK' : 'SIN_RESULTADOS',
        consultado: hoyISO(),
        // `citas`, `correctas`…: solo normas. La jurisprudencia del TJUE tiene su recuento y nunca suma ahí.
        resumen: {
          citas: citas.length,
          correctas,
          sin_comprobar: sinComprobar,
          con_problemas: citas.length - correctas - sinComprobar,
          jurisprudencia: juris.length,
          tjue: resumenTJUE(tjue),
        },
        truncado: avisoTope(detectadas, MAX_CITAS),
        citas,
        tjue,
        jurisprudencia: juris,
        nota_tjue: tjue.length ? NOTA_CITAS_TJUE : null,
        nota: !citas.length ? null : M('escrito.nota_no_resuelta'),
        avisos: { boe: AVISO_APP.boe, euskadi: AVISO_APP.bopv, ue: AVISO_APP.ue, tjue: AVISO_APP.tjue },
      };
      if (res.estado === 'SIN_RESULTADOS') res.detalle = M('escrito.sin_citas');
      res.informe_texto = informeTexto(res, doc());
      return res;
    },

    /* ---------- Cita suelta (app 0.4.0) ---------- */

    /**
     * Comprobar UNA cita escrita en una línea: mismas filas que verificarEscrito, con el texto
     * literal si el núcleo lo devuelve (de una resolución del TJUE, solo sus datos). Detectar y resolver es cosa del núcleo.
     */
    async verificarCitaSuelta({ cita } = {}) {
      if (typeof cita !== 'string' || !cita.trim()) return { estado: 'ERROR', detalle: M('cita.escribe') };
      if (cita.length > MAX_CITA_SUELTA) {
        return { estado: 'ERROR', detalle: M('cita.demasiado_larga', { maximo: MAX_CITA_SUELTA }) };
      }
      const linea = cita.replace(/\s+/g, ' ').trim();
      const detectadas = nucleo.extraerCitas(linea);
      const hayJurisprudencia = nucleo.extraerCitasJurisprudencia(linea).length > 0 || extraerCitasTedh(linea).length > 0;
      // Un artículo sin norma («art. 34») no se puede comprobar contra nada.
      if (!detectadas.some((c) => c.tipo !== 'articulo' || c.norma_texto)) {
        let detalle = M('cita.no_reconocida');
        if (detectadas.length) detalle = M('cita.falta_norma');
        else if (hayJurisprudencia) detalle = M('cita.jurisprudencia');
        return { estado: 'SIN_CITA', detalle };
      }
      let r;
      const antes = fallosRed();
      try {
        r = await nucleo.verificarEscrito(linea, { maximo: MAX_CITAS_SUELTA, incluirTexto: true });
      } catch (e) {
        return error(e);
      }
      const sinRed = fallosRed() > antes;
      // «art. 1 Ley 39/2015» se detecta también como «Ley 39/2015»: esa segunda fila sobra.
      const repetidas = normasRepetidas(detectadas);
      const { normas, tjue } = repartirCitas(detectadas, r.detalle, { texto: linea, sola: RE_SOLO_ASUNTO_TJUE.test(linea) });
      const citas = normas.filter((d) => !repetidas.has(d.cita)).map((d) => filaCita(noComprobada(d, sinRed)));
      return {
        estado: 'OK',
        consultado: hoyISO(),
        citas,
        tjue,
        truncado: avisoTope(detectadas, MAX_CITAS_SUELTA),
        nota: citas.some((c) => c.estado === 'NO_RESUELTA') ? M('cita.nota_no_resuelta') : null,
        nota_tjue: tjue.length ? NOTA_CITAS_TJUE : null,
        nota_jurisprudencia: hayJurisprudencia ? M('cita.nota_jurisprudencia') : null,
        avisos: { boe: AVISO_APP.boe, euskadi: AVISO_APP.bopv, ue: AVISO_APP.ue, tjue: AVISO_APP.tjue },
      };
    },

    /** Sentencias del TC publicadas en el BOE entre dos fechas (máx. 31 días). */
    async tcBuscar({ fecha_desde, fecha_hasta, texto } = {}) {
      if (!fechaValida(fecha_desde)) return { estado: 'ERROR', detalle: M('fechas.inicial_no_valida') };
      const hasta = fecha_hasta == null || fecha_hasta === '' ? fecha_desde : fecha_hasta;
      if (!fechaValida(hasta)) return { estado: 'ERROR', detalle: M('fechas.final_no_valida') };
      const dias = Math.round((Date.parse(hasta) - Date.parse(fecha_desde)) / 86400000) + 1;
      if (dias < 1) return { estado: 'ERROR', detalle: M('fechas.final_anterior') };
      if (dias > 31) return { estado: 'ERROR', detalle: M('tc.rango_maximo', { dias }) };
      const filtro = cadena(texto, 100);
      try {
        const r = await nucleo.buscarSentenciasTC({ fecha_desde, fecha_hasta: hasta, texto: filtro || undefined, limite: 100 });
        return {
          estado: r.sentencias.length ? 'OK' : 'SIN_RESULTADOS',
          fuente: FUENTE_TC,
          fuente_clave: 'tc',
          tipo: 'sentencias, no legislación',
          tipo_clave: TIPO_APP.tc,
          consultado: hoyISO(),
          dias_revisados: r.diasRevisados,
          encontradas: r.encontradas,
          filtrado_local: r.filtradoLocalPorTexto,
          sentencias: r.sentencias,
          ...(r.sentencias.length ? {} : {
            detalle: M(filtro ? 'tc.sin_resultados_filtro' : 'tc.sin_resultados', { desde: fecha_desde, hasta, filtro }),
          }),
          aviso: AVISO_APP.tc,
        };
      } catch (e) {
        return error(e);
      }
    },

    /** Texto completo de una sentencia del TC. Solo si el documento es de verdad del TC. */
    async tcTexto({ id } = {}) {
      if (!idValido(id)) return idInvalido();
      try {
        const s = await nucleo.textoSentenciaTC(id);
        if (!/tribunal constitucional/i.test(s.organo || '')) {
          return { estado: 'NO_RESUELTA', detalle: M('tc.no_es_tc', { id, organo: s.organo || M('tc.organo_no_consta') }) };
        }
        if (!s.texto) return { estado: 'NO_RESUELTA', detalle: M('tc.sin_texto', { id }), url: s.url, url_pdf: s.url_pdf };
        return {
          estado: 'OK',
          fuente: FUENTE_TC,
          fuente_clave: 'tc',
          tipo: 'sentencia, no legislación',
          tipo_clave: TIPO_APP.tc_sentencia,
          consultado: hoyISO(),
          sentencia: s,
          aviso: AVISO_APP.tc,
        };
      } catch (e) {
        return error(e, M('tc.no_existe', { id }));
      }
    },

    /** BOPV por año (obligatorio) y mes (opcional). El texto es un filtro LOCAL sobre la página. */
    async euskadiBuscar({ anio, mes, texto, pagina } = {}) {
      const anioActual = Number(hoyISO().slice(0, 4));
      const a = Number(anio);
      if (!Number.isInteger(a) || a < 1978 || a > anioActual) return { estado: 'ERROR', detalle: M('bopv.anio_no_valido', { maximo: anioActual }) };
      let m = null;
      if (mes != null && mes !== '') {
        m = Number(mes);
        if (!Number.isInteger(m) || m < 1 || m > 12) return { estado: 'ERROR', detalle: M('bopv.mes_no_valido') };
      }
      const pag = pagina == null ? 1 : Number(pagina);
      if (!Number.isInteger(pag) || pag < 1 || pag > 10000) return { estado: 'ERROR', detalle: M('bopv.pagina_no_valida') };
      const filtro = cadena(texto, 100);
      try {
        const r = await nucleo.buscarNormativaEuskadi({ anio: a, mes: m || undefined, texto: filtro || undefined, pagina: pag, limite: 50 });
        return {
          estado: r.normas.length ? 'OK' : 'SIN_RESULTADOS',
          fuente: FUENTE_EUSKADI,
          fuente_clave: 'bopv',
          consultado: hoyISO(),
          total_periodo: r.totalItemsPeriodo,
          total_paginas: r.totalPaginas,
          pagina: r.pagina || pag,
          filtrado_local: r.filtradoLocalPorTexto,
          normas: r.normas,
          ...(r.normas.length ? {} : {
            detalle: filtro ? M('bopv.pagina_sin_filtro', { filtro }) : M('bopv.pagina_vacia'),
          }),
          aviso: AVISO_APP.bopv,
        };
      } catch (e) {
        return error(e, M('bopv.sin_datos_periodo'));
      }
    },

    /**
     * BOPV: un mes ENTERO (hasta 20 páginas de 50), con el texto como filtro local sobre título y materias.
     * Dice cuántas disposiciones revisó de las que tiene el mes; si falla una página, ERROR (nunca un mes a medias).
     */
    async euskadiBuscarMes({ anio, mes, texto } = {}) {
      const anioActual = Number(hoyISO().slice(0, 4));
      const a = Number(anio);
      if (!Number.isInteger(a) || a < 1978 || a > anioActual) return { estado: 'ERROR', detalle: M('bopv.anio_no_valido', { maximo: anioActual }) };
      const m = Number(mes);
      if (!Number.isInteger(m) || m < 1 || m > 12) return { estado: 'ERROR', detalle: M('bopv.elige_mes') };
      const filtro = cadena(texto, 100);
      const q = norm(filtro);
      try {
        const normas = [];
        let revisadas = 0;
        let total = 0;
        for (let pagina = 1; pagina <= MAX_PAGINAS_MES; pagina++) {
          const r = await nucleo.buscarNormativaEuskadi({ anio: a, mes: m, pagina, limite: 50 });
          total = Number(r.totalItemsPeriodo) || total;
          revisadas += r.normas.length;
          normas.push(...(q ? r.normas.filter((n) => [n.titulo, ...(n.materias || [])].some((t) => norm(t).includes(q))) : r.normas));
          if (!r.normas.length || pagina >= (Number(r.totalPaginas) || 0)) break;
        }
        total = Math.max(total, revisadas);
        // Mes y año como dato: el renderer lo escribe en el idioma de la interfaz.
        const periodo = { mes_anio: [a, m] };
        const completo = revisadas >= total;
        return {
          estado: normas.length ? 'OK' : 'SIN_RESULTADOS',
          fuente: FUENTE_EUSKADI,
          fuente_clave: 'bopv',
          consultado: hoyISO(),
          anio: a,
          mes: m,
          periodo,
          mes_completo: true,
          total_periodo: total,
          revisadas,
          completo,
          filtrado_local: Boolean(filtro),
          normas,
          ...(normas.length ? {} : {
            detalle: !total
              ? M('bopv.mes_vacio', { periodo })
              : M('bopv.mes_sin_filtro', { periodo, filtro, revisadas, total, incompleto: completo ? '' : M('bopv.mes_incompleto') }),
          }),
          aviso: AVISO_APP.bopv,
        };
      } catch (e) {
        return error(e, M('bopv.sin_datos_periodo'));
      }
    },

    /** Provincias del BORME (código INE + nombre) para el desplegable. */
    async bormeProvincias() {
      // Los nombres son datos del BORME, en castellano: se ordenan como en castellano sea cual sea el idioma de la interfaz.
      return Object.entries(nucleo.PROVINCIAS_BORME).map(([codigo, nombres]) => ({ codigo, nombre: nombres[0] }))
        .sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
    },

    /**
     * BORME: lo publicado sobre UNA empresa (por su denominación) en un rango de hasta 31 días.
     * Anuncios de toda España; actos inscritos de toda España (índice alfabético) o de la provincia elegida.
     * Los resultados llevan datos personales: no se guardan en disco (el núcleo solo cachea el sumario).
     */
    async bormeBuscar({ denominacion, provincia, fecha_desde, fecha_hasta } = {}) {
      const den = cadena(denominacion, 120);
      if (!nucleo.consultaDenominacion(den).length) return { estado: 'ERROR', detalle: M('borme.escribe_denominacion') };
      let prov = null;
      if (provincia != null && provincia !== '') {
        if (typeof provincia !== 'string' || !/^\d{2}$/.test(provincia) || !nucleo.provinciaBorme(provincia)) return { estado: 'ERROR', detalle: M('borme.provincia_no_valida') };
        prov = provincia;
      }
      if (!fechaValida(fecha_desde)) return { estado: 'ERROR', detalle: M('fechas.inicial_no_valida') };
      const hasta = fecha_hasta == null || fecha_hasta === '' ? fecha_desde : fecha_hasta;
      if (!fechaValida(hasta)) return { estado: 'ERROR', detalle: M('fechas.final_no_valida') };
      const dias = Math.round((Date.parse(hasta) - Date.parse(fecha_desde)) / 86400000) + 1;
      if (dias < 1) return { estado: 'ERROR', detalle: M('fechas.final_anterior') };
      if (dias > 31) return { estado: 'ERROR', detalle: M('borme.rango_maximo', { dias }) };
      if (fecha_desde < '2009-01-01') return { estado: 'ERROR', detalle: M('borme.desde_2009') };
      try {
        const r = await nucleo.buscarBorme({ denominacion: den, provincia: prov, fecha_desde, fecha_hasta: hasta, limite: 100 });
        const hay = r.actos.length + r.anuncios.length > 0;
        return {
          estado: hay ? 'OK' : 'SIN_RESULTADOS',
          fuente: nucleo.FUENTE_BORME,
          fuente_clave: 'borme',
          tipo: nucleo.TIPO_BORME,
          tipo_clave: TIPO_APP.borme,
          consultado: hoyISO(),
          ...enPalabras(r),
          ...(hay ? {} : {
            detalle: M(r.provincia ? 'borme.sin_resultados_provincia' : 'borme.sin_resultados',
              { desde: fecha_desde, hasta, denominacion: den, provincia: r.provincia ? r.provincia.nombre : '' }),
          }),
          aviso: AVISO_APP.borme,
        };
      } catch (e) {
        return error(e, M('borme.documento_no_devuelto'));
      }
    },

    /** Texto de un anuncio del BORME (Sección Segunda). Los actos de la Primera ya llegan en la búsqueda. */
    async bormeTexto({ id } = {}) {
      if (typeof id !== 'string' || !RE_ID_BORME_ANUNCIO.test(id)) return { estado: 'NO_RESUELTA', detalle: M('borme.id_no_valido') };
      try {
        const a = await nucleo.textoBorme(id);
        if (a.estado !== 'OK') return { estado: 'NO_RESUELTA', detalle: deNucleo(a.detalle), url: a.url, url_pdf: a.url_pdf };
        return { estado: 'OK', fuente: nucleo.FUENTE_BORME, fuente_clave: 'borme', tipo: nucleo.TIPO_BORME, tipo_clave: TIPO_APP.borme, consultado: hoyISO(), anuncio: a, aviso: AVISO_APP.borme };
      } catch (e) {
        return error(e, M('borme.no_existe', { id }));
      }
    },

    /** Unión Europea: actos por palabras del título, en castellano, en inglés o en los dos. */
    async ueBuscar({ texto_es, texto_en, tipo, anio_desde, anio_hasta, idioma, limite } = {}) {
      const lengua = idiomaPedido(idioma);
      if (!lengua) return falloUE(IDIOMA_NO_VALIDO);
      const es = cadena(texto_es, 200);
      const en = cadena(texto_en, 200);
      if (!es && !en) return falloUE(M('ue.escribe_palabras'));
      const tipoActo = tipo === undefined || tipo === null || tipo === '' ? null : tipo;
      if (tipoActo !== null && !TIPOS_UE_APP.has(tipoActo)) return falloUE(M('ue.tipo_no_valido'));
      const anioMax = Number(hoyISO().slice(0, 4)) + 1;
      const anio = (v) => (v === undefined || v === null || v === '' ? null : Number(v));
      const desde = anio(anio_desde);
      const hasta = anio(anio_hasta);
      const anioMalo = (a) => a !== null && !(Number.isInteger(a) && a >= 1952 && a <= anioMax);
      if (anioMalo(desde) || anioMalo(hasta)) return falloUE(M('anios.no_valido', { maximo: anioMax }));
      // El núcleo, con solo el año final, buscaría desde el principio; con solo el inicial, ese año y nada más.
      if (desde === null && hasta !== null) return falloUE(M('ue.anio_inicial'));
      if (desde !== null && hasta !== null && hasta < desde) return falloUE(M('anios.final_anterior'));
      try {
        const r = await nucleo.buscarNormasUE({
          texto_es: es, texto_en: en, tipo: tipoActo, anio_desde: desde, anio_hasta: hasta, idioma: lengua,
          limite: Math.min(Math.max(parseInt(limite, 10) || 20, 1), 50),
        });
        return respuestaUE({
          ...r,
          estado: r.normas.length ? 'OK' : 'SIN_RESULTADOS',
          normas: r.normas.map((n) => ({ ...enPalabras(n), procedencia: procedenciaUE(n) })),
          ...(r.normas.length ? {} : { detalle: M('ue.sin_resultados') }),
        });
      } catch (e) {
        return errorUE(e);
      }
    },

    /** Unión Europea: ficha de un acto (cita, siglas o CELEX). */
    async ueFicha({ norma, idioma } = {}) {
      const lengua = idiomaPedido(idioma);
      if (!lengua) return falloUE(IDIOMA_NO_VALIDO);
      const cita = referencia(norma, 200);
      if (!cita) return falloUE(M('ue.indica_acto'));
      try {
        const f = await nucleo.fichaNormaUE(cita, lengua);
        return respuestaUE({ ...f, procedencia: procedenciaUE(f) });
      } catch (e) {
        return errorUE(e);
      }
    },

    /** Unión Europea: texto de un artículo. IDIOMA_NO_DISPONIBLE se devuelve tal cual, sin probar el otro idioma. */
    async ueArticulo({ norma, articulo, idioma } = {}) {
      const lengua = idiomaPedido(idioma);
      if (!lengua) return falloUE(IDIOMA_NO_VALIDO);
      const cita = referencia(norma, 200);
      if (!cita) return falloUE(M('ue.indica_acto'));
      const art = referencia(articulo, 80);
      if (!art) return falloUE(M('ue.indica_articulo'));
      try {
        const t = await nucleo.textoArticuloUE(cita, art, lengua);
        return respuestaUE({ ...t, procedencia: procedenciaUE(t) });
      } catch (e) {
        return errorUE(e);
      }
    },

    /** Unión Europea: índice de artículos (sin texto) de la versión que rige hoy. */
    async ueIndice({ norma, idioma } = {}) {
      const lengua = idiomaPedido(idioma);
      if (!lengua) return falloUE(IDIOMA_NO_VALIDO);
      const cita = referencia(norma, 200);
      if (!cita) return falloUE(M('ue.indica_acto'));
      try {
        const r = await nucleo.indiceNormaUE(cita, lengua);
        return respuestaUE({ ...r, procedencia: procedenciaUE(r) });
      } catch (e) {
        return errorUE(e);
      }
    },

    /** TJUE: resoluciones por palabras del título (castellano, inglés o los dos). Nunca por nombre de persona (aviso en pantalla y en el aviso). */
    async tjueBuscar({ texto_es, texto_en, tipo, tribunal, anio_desde, anio_hasta, idioma, limite } = {}) {
      const lengua = idiomaPedido(idioma);
      if (!lengua) return datosTJUE(IDIOMA_NO_VALIDO_TJUE);
      const es = cadena(texto_es, 200);
      const en = cadena(texto_en, 200);
      if (!es && !en) return datosTJUE(M('tjue.escribe_palabras'));
      const tipoR = tipoTJUE(tipo);
      if (tipoR === undefined) return datosTJUE(TIPO_NO_VALIDO_TJUE);
      const tribunalR = tribunal === undefined || tribunal === null || tribunal === '' ? null : TRIBUNALES_TJUE_APP.has(tribunal) ? tribunal : undefined;
      if (tribunalR === undefined) return datosTJUE(M('tjue.tribunal_no_valido'));
      const anioMax = Number(hoyISO().slice(0, 4)) + 1;
      const anio = (v) => (v === undefined || v === null || v === '' ? null : Number(v));
      let desde = anio(anio_desde);
      let hasta = anio(anio_hasta);
      const anioMalo = (a) => a !== null && !(Number.isInteger(a) && a >= 1952 && a <= anioMax);
      if (anioMalo(desde) || anioMalo(hasta)) return datosTJUE(M('anios.no_valido', { maximo: anioMax }));
      // El núcleo, con solo el año inicial, busca ese año y nada más; aquí «desde» significa «de ese año en adelante».
      if (desde !== null && hasta === null) hasta = anioMax;
      if (desde === null && hasta !== null) desde = 1952;
      if (desde !== null && hasta !== null && hasta < desde) return datosTJUE(M('anios.final_anterior'));
      try {
        const r = await nucleo.buscarJurisprudenciaTJUE({
          texto_es: es, texto_en: en, tipo: tipoR, tribunal: tribunalR, anio_desde: desde, anio_hasta: hasta, idioma: lengua,
          limite: Math.min(Math.max(parseInt(limite, 10) || 10, 1), 25),
        });
        const resoluciones = r.resoluciones.map((x) => ({ ...resolucionTJUE(x, lengua), encontrada_por: x.encontrada_por, ...(x.titulo ? {} : { sin_titulo: true }) }));
        return respuestaTJUE({
          estado: resoluciones.length ? 'OK' : 'SIN_RESULTADOS',
          idioma: lengua,
          resultados: resoluciones.length,
          hay_mas: Boolean(r.hay_mas),
          resoluciones,
          // Una sola línea con todos los CELEX listados (atribución del listado).
          atribucion: resoluciones.length
            ? `Fuente: EUR-Lex, CELEX ${resoluciones.map((x) => x.celex).join(', ')}, © Unión Europea, https://eur-lex.europa.eu`
            : atribucionDe(null),
          ...(resoluciones.length ? {} : { detalle: M('tjue.sin_resultados') }),
        });
      } catch (e) {
        return errorTJUE(e);
      }
    },

    /** TJUE: ficha de una resolución (asunto, ECLI o CELEX) y documentos del mismo asunto. */
    async tjueFicha({ referencia: ref, idioma, tipo } = {}) {
      const lengua = idiomaPedido(idioma);
      if (!lengua) return datosTJUE(IDIOMA_NO_VALIDO_TJUE);
      const cita = referenciaTJUE(ref);
      if (!cita) return datosTJUE(FORMATOS_REFERENCIA);
      const tipoR = tipoTJUE(tipo);
      if (tipoR === undefined) return datosTJUE(TIPO_NO_VALIDO_TJUE);
      try {
        const f = await nucleo.fichaJurisprudenciaTJUE(cita, lengua, tipoR);
        const parcial = estadoTJUE(f, lengua, tipoR);
        if (parcial) return parcial;
        const eti = f.etiquetas_cellar || {};
        const dato = (campo) => eti[campo] || f[campo] || null;
        const materias = eti.materias ? Object.values(eti.materias) : (f.materias || []);
        return respuestaTJUE({
          estado: 'OK',
          idioma: lengua,
          ...resolucionTJUE(f, lengua),
          formacion: dato('formacion'),
          procedimiento: dato('procedimiento'),
          pais_origen: dato('pais_origen'),
          lengua_procedimiento: dato('lengua_procedimiento'),
          materias,
          resolucion_nacional: limpiarNacionalTJUE(f.resolucion_nacional),
          texto_disponible: { es: (f.texto_disponible && f.texto_disponible.es.length > 0) || false, en: (f.texto_disponible && f.texto_disponible.en.length > 0) || false },
          documentos_del_asunto: (f.documentos_del_asunto || []).filter((d) => RE_CELEX_TJUE.test(d.celex || '')).map((d) => ({
            celex: d.celex, tipo_documento: d.tipo_documento, ecli: d.ecli || null, fecha: d.fecha || null, atribucion: nucleo.atribucionTJUE(d.celex),
          })),
          ...(f.titulo ? {} : { detalle: M('tjue.sin_titulo', { idioma: M(`idioma_ue.${lengua}`) }) }),
        });
      } catch (e) {
        return errorTJUE(e);
      }
    },

    /**
     * TJUE: texto por tramos. Sin apartados ni fallo → solo el índice. Con apartados: hasta 10 y 12 000 caracteres (tope del núcleo)
     * y «siguiente». IDIOMA_NO_DISPONIBLE se devuelve tal cual: nunca se prueba el otro idioma por nadie.
     */
    async tjueTexto({ referencia: ref, idioma, tipo, apartado_desde, apartado_hasta, apartados, fallo } = {}) {
      const lengua = idiomaPedido(idioma);
      if (!lengua) return datosTJUE(IDIOMA_NO_VALIDO_TJUE);
      const cita = referenciaTJUE(ref);
      if (!cita) return datosTJUE(FORMATOS_REFERENCIA);
      const tipoR = tipoTJUE(tipo);
      if (tipoR === undefined) return datosTJUE(TIPO_NO_VALIDO_TJUE);
      const desde = entero(apartado_desde);
      const hasta = entero(apartado_hasta);
      if (desde === undefined || hasta === undefined) return datosTJUE(M('tjue.apartado_no_valido'));
      if (desde !== null && hasta !== null && hasta < desde) return datosTJUE(M('tjue.apartado_final_menor'));
      let lista = null;
      if (apartados !== undefined && apartados !== null) {
        if (!Array.isArray(apartados) || !apartados.length || apartados.length > 10) return datosTJUE(M('tjue.entre_1_y_10'));
        lista = apartados.map(entero);
        if (lista.some((n) => !n)) return datosTJUE(M('tjue.apartado_no_valido'));
        if (desde !== null || hasta !== null) return datosTJUE(M('tjue.sueltos_o_tramo'));
      }
      if (fallo !== undefined && fallo !== null && typeof fallo !== 'boolean') return datosTJUE(M('tjue.fallo_no_valido'));
      try {
        const t = await nucleo.textoJurisprudenciaTJUE(cita, {
          idioma: lengua, tipo: tipoR,
          ...(desde !== null ? { apartado_desde: desde } : {}), ...(hasta !== null ? { apartado_hasta: hasta } : {}),
          ...(lista ? { apartados: lista } : {}), ...(fallo === true ? { fallo: true } : {}),
        });
        const parcial = estadoTJUE(t, lengua, tipoR);
        if (parcial) return parcial;
        const meta = conMeta(t, lengua);
        if (t.estado === 'IDIOMA_NO_DISPONIBLE') {
          const otra = t.otra_lengua_disponible || null;
          const nombre = (l) => M(`idioma_ue.${l === 'en' ? 'en' : 'es'}`);
          return respuestaTJUE({
            estado: 'IDIOMA_NO_DISPONIBLE', idioma: lengua, ...meta, otra_lengua_disponible: otra,
            detalle: otra
              ? M('tjue.idioma_otra', { idioma: nombre(lengua), otra: nombre(otra) })
              : M('tjue.idioma_ninguna'),
          });
        }
        if (t.estado === 'APARTADO_NO_ENCONTRADO') {
          return respuestaTJUE({
            estado: 'APARTADO_NO_ENCONTRADO', idioma: lengua, ...meta, apartados_totales: t.apartados_totales,
            primer_apartado: t.primer_apartado, ultimo_apartado: t.ultimo_apartado,
            detalle: M('tjue.apartado_no_encontrado', { total: t.apartados_totales, primero: t.primer_apartado ?? '-', ultimo: t.ultimo_apartado ?? '-' }),
          });
        }
        if (t.estado === 'SIN_TEXTO' || t.estado === 'SIN_ESTRUCTURA') {
          return respuestaTJUE({ estado: t.estado, idioma: lengua, ...meta, detalle: MENSAJES_TJUE[t.estado] });
        }
        if (t.estado !== 'OK') return falloTJUE(M('tjue.respuesta_desconocida'));
        const salida = {
          estado: 'OK', idioma: lengua, ...meta,
          provisional: Boolean(t.provisional),
          apartados_totales: t.apartados_totales,
          nota: NOTA_TEXTO_APP,
        };
        if (t.modo === 'indice') {
          Object.assign(salida, {
            modo: 'indice',
            encabezado: t.encabezado || [],
            indice: (t.indice || []).map((i) => ({ nivel: i.nivel, titulo: i.titulo, apartados: i.apartados })),
            primer_apartado: t.primer_apartado, ultimo_apartado: t.ultimo_apartado,
            tiene_fallo: Boolean(t.tiene_fallo),
            caracteres_totales: t.caracteres_totales,
          });
        } else {
          salida.modo = 'texto';
          if (t.apartados) {
            salida.apartados = t.apartados.map((a) => ({ numero: a.numero, seccion: a.seccion || null, texto: a.texto, ...(a.truncado ? { truncado: true } : {}) }));
            salida.truncado = Boolean(t.truncado);
            if (t.siguiente) salida.siguiente = t.siguiente;
            if (t.apartados_no_encontrados) salida.apartados_no_encontrados = t.apartados_no_encontrados;
            if (salida.apartados.length) {
              const nums = salida.apartados.map((a) => a.numero);
              salida.copia = copiaTJUE(meta, salida.provisional,
                nums.length > 1 ? M('tjue.copia.apartados', { desde: nums[0], hasta: nums[nums.length - 1] }) : M('tjue.copia.apartado', { numero: nums[0] }),
                salida.apartados.map(lineaApartadoCopia));
            }
          }
          if (fallo === true) {
            salida.fallo = t.fallo || null;
            if (t.fallo) salida.copia_fallo = copiaTJUE(meta, salida.provisional, M('tjue.copia.fallo'), [t.fallo.introduccion, ...(t.fallo.puntos || [])].filter(Boolean));
            if (!t.fallo) salida.detalle_fallo = M('tjue.sin_fallo');
          }
        }
        return respuestaTJUE(salida);
      } catch (e) {
        return errorTJUE(e);
      }
    },

    /**
     * TJUE: contenido del archivo que el usuario puede guardar (A2): UNA resolución entera, a petición suya. Nunca se
     * escribe aquí nada: el diálogo del sistema y el archivo son del proceso principal. Nombre propuesto solo con el asunto.
     */
    async tjueArchivo({ referencia: ref, idioma, tipo } = {}) {
      const lengua = idiomaPedido(idioma);
      if (!lengua) return datosTJUE(IDIOMA_NO_VALIDO_TJUE);
      const cita = referenciaTJUE(ref);
      if (!cita) return datosTJUE(FORMATOS_REFERENCIA);
      const tipoR = tipoTJUE(tipo);
      if (tipoR === undefined) return datosTJUE(TIPO_NO_VALIDO_TJUE);
      try {
        const r = await nucleo.resolverReferenciaTJUE(cita, { tipo: tipoR });
        const parcial = estadoTJUE(r, lengua, tipoR);
        if (parcial) return parcial;
        const { obra } = r;
        const cx = nucleo.partesCelexTJUE(obra.celex);
        const titulo = obra.titulos[lengua] || obra.titulos.es || obra.titulos.en;
        const asunto = nucleo.asuntoDeTituloTJUE(titulo) || `${cx.tribunal}-${Number(cx.numero)}/${cx.anio.slice(2)}`; // sin asunto en el título: el del CELEX, como el núcleo
        const meta = {
          celex: obra.celex, ecli: obra.ecli || null, asunto, tipo_documento: cx.tipo_documento,
          fecha: obra.fecha ? nucleo.fmtFecha(String(obra.fecha).replace(/-/g, '')) : null,
          url: `https://eur-lex.europa.eu/legal-content/${lengua === 'en' ? 'EN' : 'ES'}/TXT/?uri=CELEX:${obra.celex}`,
          atribucion: nucleo.atribucionTJUE(obra.celex),
        };
        const documento = await nucleo.documentoTJUE(obra.celex, lengua);
        if (documento.estado === 'IDIOMA_NO_DISPONIBLE') {
          return respuestaTJUE({ estado: 'IDIOMA_NO_DISPONIBLE', idioma: lengua, ...meta, otra_lengua_disponible: documento.otra_lengua_disponible || null,
            detalle: M('tjue.archivo_idioma') });
        }
        if (documento.estado !== 'OK') return respuestaTJUE({ estado: 'SIN_TEXTO', idioma: lengua, ...meta, detalle: MENSAJES_TJUE.SIN_TEXTO });
        const est = nucleo.estructuraJurisprudenciaTJUE(documento.html);
        if (!est) return respuestaTJUE({ estado: 'SIN_ESTRUCTURA', idioma: lengua, ...meta, detalle: MENSAJES_TJUE.SIN_ESTRUCTURA });
        const d = doc();
        const l = [];
        l.push(d(M('tjue.archivo.titulo', { tipo: cx.tipo_documento.toUpperCase(), tribunal: (nucleo.TRIBUNALES_TJUE[cx.tribunal] || '').toUpperCase() })));
        l.push(d(M('tjue.archivo.asunto', { asunto })), d(M('tjue.archivo.ecli', { ecli: meta.ecli || M('tjue.archivo.sin_ecli') })), `CELEX: ${meta.celex}`,
          d(M('tjue.archivo.fecha', { fecha: meta.fecha || M('tjue.archivo.sin_fecha') })));
        l.push(d(M('tjue.archivo.idioma', { idioma: M(`idioma_ue.${lengua === 'en' ? 'en' : 'es'}`) })), d(M('tjue.archivo.consultado', { fecha: hoyISO() })),
          d(M('tjue.archivo.enlace', { url: meta.url })));
        l.push('', meta.atribucion);
        if (est.provisional) l.push('', d(M('tjue.archivo.provisional')));
        l.push('', d(M('tjue.archivo.no_autentico')), d(M('tjue.archivo.datos_personales')));
        if ((est.encabezado || []).length) l.push('', ...est.encabezado.slice(0, 6));
        let seccion = null;
        for (const a of est.apartados) {
          if (a.seccion && a.seccion !== seccion) { seccion = a.seccion; l.push('', `[${seccion}]`); }
          l.push('', `${a.numero}. ${a.texto}`);
        }
        if (est.fallo) {
          l.push('', d(M('tjue.archivo.fallo')));
          if (est.fallo.introduccion) l.push(est.fallo.introduccion);
          for (const p of est.fallo.puntos || []) l.push(p);
        }
        l.push('', '---', meta.atribucion, d(M('tjue.archivo.enlace', { url: meta.url })));
        return respuestaTJUE({ estado: 'OK', idioma: lengua, ...meta, provisional: Boolean(est.provisional), nombre_archivo: nombreArchivoTJUE(asunto), contenido: l.join('\n') + '\n' });
      } catch (e) {
        return errorTJUE(e);
      }
    },

    /** Texto de una disposición del BOPV ("AAAA/MM/N"). */
    async euskadiTexto({ id } = {}) {
      if (typeof id !== 'string' || !RE_ID_BOPV.test(id)) return { estado: 'NO_RESUELTA', detalle: M('bopv.id_no_valido') };
      try {
        const f = await nucleo.textoNormativaEuskadi(id);
        // `vigente`: lo que dice el BOPV («Vigente»), comparado aquí; la pantalla no compara el texto de la fuente.
        const vigente = f.vigencia ? norm(f.vigencia) === 'vigente' : null;
        return { estado: 'OK', fuente: FUENTE_EUSKADI, fuente_clave: 'bopv', consultado: hoyISO(), norma: f, vigente, aviso: AVISO_APP.bopv };
      } catch (e) {
        return error(e, M('bopv.no_existe', { id }));
      }
    },
  };
}

// Estados de una cita de norma, para el informe (claves 'estado_cita.<ESTADO>').
const ESTADOS_CITA = ['OK', 'NORMA_VIGENTE', 'NORMA_DEROGADA', 'NORMA_ANULADA', 'VIGENCIA_AGOTADA', 'AUN_NO_VIGENTE', 'TEXTO_SIN_COMPROBAR',
  'ARTICULO_NO_ENCONTRADO', 'ARTICULO_SIN_CONTENIDO', 'APARTADO_A_REVISAR', 'NORMA_NO_VIGENTE', 'IDIOMA_NO_DISPONIBLE', 'SIN_TEXTO', 'NO_RESUELTA', 'AMBIGUA', 'ESTADO_INCIERTO', 'ERROR'];
const ESTADO_CITA = new Set(ESTADOS_CITA);

/**
 * Informe en texto plano para copiar al portapapeles (solo datos devueltos por las fuentes). `d` convierte los mensajes
 * en texto (I18N.mensaje del idioma de la interfaz; sin él, castellano).
 */
function informeTexto(r, d = I18N.crear('es', TABLAS).mensaje) {
  const l = [];
  const avisoTexto = { boe: r.avisos.boe, bopv: r.avisos.euskadi, ue: r.avisos.ue };
  l.push(d(M('informe.titulo')), d(M('informe.consultado', { fecha: r.consultado })), '');
  const tjue = r.tjue || [];
  l.push(d(M('informe.resumen', { citas: r.resumen.citas, correctas: r.resumen.correctas, sin_comprobar: r.resumen.sin_comprobar, con_problemas: r.resumen.con_problemas })));
  if (tjue.length) l.push(d(r.resumen.tjue.texto));
  if (r.truncado) l.push(d(r.truncado.mensaje));
  l.push('');
  const linea = (clave, datos) => l.push(`   ${d(M(clave, datos))}`);
  r.citas.forEach((c, i) => {
    l.push(`${i + 1}. ${c.cita}`);
    linea('informe.estado', { estado: ESTADO_CITA.has(c.estado) ? M(`estado_cita.${c.estado}`) : c.estado });
    if (c.norma) linea('informe.norma', { norma: c.norma, id: c.norma_id ? ` (${c.norma_id})` : '' });
    if (c.articulo_titulo) {
      linea('informe.articulo', { articulo: c.articulo_titulo, aproximada: c.coincidencia === 'aproximada' ? M('informe.aproximada') : '',
        desde: c.version_desde ? M('informe.vigente_desde', { fecha: c.version_desde }) : '' });
    }
    if (c.version_texto) linea('informe.texto', { texto: c.version_texto });
    if (c.aviso_version) l.push(`   ${d(c.aviso_version)}`);
    if (c.aviso_idioma) l.push(`   ${d(c.aviso_idioma)}`);
    if (c.fecha_derogacion) linea('informe.fecha_derogacion', { fecha: c.fecha_derogacion });
    if (c.fin_de_vigencia) linea('informe.fin_de_vigencia', { fecha: c.fin_de_vigencia });
    if (c.vigencia) linea('informe.vigencia_bopv', { vigencia: c.vigencia });
    if (c.detalle) linea('informe.detalle', { detalle: c.detalle });
    for (const a of c.alternativas || []) linea('informe.alternativa', { titulo: a.titulo, id: a.id, url: a.url ? ` ${a.url}` : '' });
    if (c.aviso_vigencia) l.push(`   ${d(c.aviso_vigencia)}`);
    if (c.aviso_apartado) l.push(`   ${d(c.aviso_apartado)}`);
    if (c.aviso_articulo) l.push(`   ${d(c.aviso_articulo)}`);
    if (c.aviso_rango) l.push(`   ${d(c.aviso_rango)}`);
    if (c.aviso_actualizacion) l.push(`   ${d(c.aviso_actualizacion)}`);
    if (c.fuente) linea('informe.fuente', { fuente: c.fuente });
    if (c.url) l.push(`   URL: ${c.url}`);
    if (c.url_doue) l.push(`   DOUE: ${c.url_doue}`);
    if (c.eli) l.push(`   ELI: ${c.eli}`);
  });
  if (tjue.length) {
    l.push('', d(M('informe.tjue_titulo')));
    tjue.forEach((c, i) => {
      l.push(`${i + 1}. ${c.cita}`);
      linea('informe.estado', { estado: c.rotulo });
      if (c.citado_texto) linea('informe.segun_escrito', { datos: c.citado_texto });
      if (c.resolucion) linea('informe.segun_cellar', { datos: datosResolucionTJUE(c.resolucion, d) });
      linea('informe.detalle', { detalle: c.detalle });
      if (c.posible_expediente) linea('informe.atencion', { texto: c.posible_expediente });
      for (const a of c.alternativas) linea('informe.documento', { datos: datosResolucionTJUE(a, d), atribucion: a.atribucion });
      if (c.resolucion && c.resolucion.url) l.push(`   URL: ${c.resolucion.url}`);
      if (c.resolucion) l.push(`   ${c.resolucion.atribucion}`);
    });
    l.push('', d(r.nota_tjue));
  }
  if (r.jurisprudencia.length) {
    l.push('', d(M('informe.otra_jurisprudencia')));
    r.jurisprudencia.forEach((j) => l.push(`- ${j.cita}: ${d(j.detalle)}`));
  }
  if (r.nota) l.push('', d(r.nota));
  // El aviso de cada fuente presente, una vez (regla 7): se mira la clave de la fuente, nunca su texto.
  const claves = new Set(r.citas.map((c) => c.fuente_clave));
  if (claves.has('boe')) l.push('', `[${FUENTE_BOE}] ${d(avisoTexto.boe)}`);
  if (claves.has('bopv')) l.push('', `[${FUENTE_EUSKADI}] ${d(avisoTexto.bopv)}`);
  const citaUE = r.citas.find((c) => c.aviso && c.fuente_clave === 'ue');
  if (citaUE) l.push('', `[${citaUE.fuente}] ${d(avisoTexto.ue)}`);
  if (tjue.length) l.push('', `[${tjue[0].fuente}] ${d(r.avisos.tjue)}`);
  return l.join('\n');
}

/** Datos de una resolución del TJUE en una línea (nunca su título, que puede nombrar a las partes). */
function datosResolucionTJUE(r, d) {
  return [r.tipo_documento, r.tribunal, r.asunto && d(M('informe.asunto', { asunto: r.asunto })), r.fecha && d(M('tjue.de_fecha', { fecha: r.fecha })), r.ecli, `CELEX ${r.celex}`]
    .filter(Boolean).join(' · ');
}

/** Lo que se copia al portapapeles: solo texto, con tope de tamaño. */
function textoCopiable(t) {
  return typeof t === 'string' && t.length > 0 && t.length <= MAX_COPIA;
}

/** Solo se abren en el navegador enlaces https a hosts de la lista (nunca lo que mande el renderer sin filtrar). */
function urlPermitida(u) {
  try {
    const x = new URL(String(u));
    if (x.protocol !== 'https:' || !HOSTS_ENLACE.has(x.hostname)) return false;
    // InfoCuria (revisión de riesgo, fase 5): solo la lista de un asunto, que es el único enlace que da la app; nada más de ese sitio.
    if (x.hostname === 'curia.europa.eu') return x.pathname === '/juris/liste.jsf' && /^[CT]-\d{1,4}\/\d{2}$/.test(x.searchParams.get('num') || '');
    return true;
  } catch {
    return false;
  }
}

// Para las pruebas: la conversión de mensajes del núcleo, los estados del informe y las procedencias conocidas.
module.exports = { crearManejadores, urlPermitida, textoCopiable, informeTexto, _deNucleo: deNucleo, _ESTADOS_CITA: ESTADOS_CITA, _CLAVE_DE_FUENTE: CLAVE_DE_FUENTE };
