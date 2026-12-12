/**
 * boe-consolidada — NÚCLEO de negocio (sin transporte MCP, sin efectos al hacer require).
 *
 * Lo comparten la extensión MCP (server/index.js) y, más adelante, la app de
 * escritorio. Para legislación española consolidada.
 *
 * Fuente principal: https://www.boe.es/datosabiertos/api/legislacion-consolidada
 * (estatal y, en la medida en que el BOE la recoge, autonómica).
 *
 * Fuentes autonómicas propias, añadidas solo cuando la comunidad ofrece una
 * API real con licencia de reutilización explícita (mismo listón que el BOE):
 *   - País Vasco: https://api.euskadi.eus/bopv (Open Data Euskadi, CC BY 4.0).
 * El resto de comunidades no tienen API consultable, solo portal web — ver
 * docs/estudio-legislacion-autonomica.md. No añadir ninguna sin repetir esta
 * comprobación (API real + licencia), ni por scraping HTML.
 *
 * Solo estas URLs fijas. Ninguna se construye a partir de entrada del usuario.
 * Sin dependencias externas.
 *
 * Fase 1: buscar normas, ficha, índice, texto de artículo, análisis.
 * Fase 2: resolver referencias ("art. 56 ET") y verificar citas de un escrito.
 * Fase 3: normativa del País Vasco vía Open Data Euskadi.
 * Fase 4 (1.6.0): BORME (actos y anuncios del Registro Mercantil, mismo host www.boe.es).
 */

'use strict';

const https = require('node:https');
const tls = require('node:tls');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const BASE_HOST = 'www.boe.es';
const BASE_PATH = '/datosabiertos/api/legislacion-consolidada';
const EUSKADI_HOST = 'api.euskadi.eus';
// Oficina de Publicaciones de la UE (CELLAR, base de EUR-Lex), desde la 1.7.0.
const UE_HOST = 'publications.europa.eu';

/*
 * api.euskadi.eus presenta su cadena de certificados firmada por IZENPE S.A.
 * (la autoridad certificadora del Gobierno Vasco). La CA raíz de IZENPE es
 * válida y está en el llavero de macOS, pero Node.js no la incluye en su
 * lista de CAs de confianza integrada (curl/openssl del sistema sí la
 * validan; Node falla con "self signed certificate in certificate chain").
 * Comprobado en vivo el 14/08/2026 con `openssl s_client -showcerts`.
 * Se añaden aquí la intermedia y la raíz para que Node pueda verificar la
 * cadena completa, sin desactivar la verificación TLS (rejectUnauthorized
 * sigue en true; solo se amplía la lista de CAs de confianza para este host).
 */
const EUSKADI_CA_INTERMEDIA = `-----BEGIN CERTIFICATE-----
MIIHNzCCBSGgAwIBAgIQJMXIqlZvjuhMvqcFXOFkpDALBgkqhkiG9w0BAQswODEL
MAkGA1UEBhMCRVMxFDASBgNVBAoMC0laRU5QRSBTLkEuMRMwEQYDVQQDDApJemVu
cGUuY29tMB4XDTEwMTAyMDA4MjMzM1oXDTM3MTIxMjIzMDAwMFowgZ0xCzAJBgNV
BAYTAkVTMRQwEgYDVQQKDAtJWkVOUEUgUy5BLjE6MDgGA1UECwwxQVpaIFppdXJ0
YWdpcmkgcHVibGlrb2EgLSBDZXJ0aWZpY2FkbyBwdWJsaWNvIFNDQTE8MDoGA1UE
AwwzRUFFa28gSGVycmkgQWRtaW5pc3RyYXppb2VuIENBIC0gQ0EgQUFQUCBWYXNj
YXMgKDIpMIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAoIM7nEdI0N1h
rR5T4xuV/usKDoMIasaiKvfLhbwxaNtTt+a7W/6wV5bv3svQFIy3sUXjjdzV1nG2
To2wo/YSPQiOt8exWvOapvL21ogiof+kelWnXFjWaKJI/vThHYLgIYEMj/y4HdtU
ojI646rZwqsb4YGAopwgmkDfUh5jOhV2IcYE3TgJAYWVkj6jku9PLaIsHiarAHjD
PY8dig8a4SRv0gm5Yk7FXLmW1d14oxQBDeHZ7zOEXfpafxdEDO2SNaRJjpkh8XRr
PGqkg2y1Q3gT6b4537jz+StyDIJ3omylmlJsGCwqT7p8mEqjGJ5kC5I2VnjXKuNn
soShc72khWZVUJiJo5SGuAkNE2ZXqltBVm5Jv6QweQKsX6bkcMc4IZok4a+hx8FM
8IBpGf/I94pU6HzGXqCyc1d46drJgDY9mXa+6YDAJFl3xeXOOW2iGCfwXqhiCrKL
MYvyMZzqF3QH5q4nb3ZnehYvraeMFXJXDn+Utqp8vd2r7ShfQJz01KtM4hgKdgSg
jtW+shkVVN5ng/fPN85ovfAH2BHXFfHmQn4zKsYnLitpwYM/7S1HxlT61cdQ7Nnk
3LZTYEgAoOmEmdheklT40WAYakksXGM5VrzG7x9S7s1Tm+Vb5LSThdHC8bxxwyTb
KsDRDNJ84N9fPDO6qHnzaL2upQ43PycCAwEAAaOCAdkwggHVMIHHBgNVHREEgb8w
gbyGFWh0dHA6Ly93d3cuaXplbnBlLmNvbYEPaW5mb0BpemVucGUuY29tpIGRMIGO
MUcwRQYDVQQKDD5JWkVOUEUgUy5BLiAtIENJRiBBMDEzMzcyNjAtUk1lcmMuVml0
b3JpYS1HYXN0ZWl6IFQxMDU1IEY2MiBTODFDMEEGA1UECQw6QXZkYSBkZWwgTWVk
aXRlcnJhbmVvIEV0b3JiaWRlYSAxNCAtIDAxMDEwIFZpdG9yaWEtR2FzdGVpejAP
BgNVHRMBAf8EBTADAQH/MA4GA1UdDwEB/wQEAwIBBjAdBgNVHQ4EFgQUwKlK90cl
h/+8taaJzoLSRqiJ66MwHwYDVR0jBBgwFoAUHRxlDqjyJXu0kc/ksbHmvVV0bAUw
OgYDVR0gBDMwMTAvBgRVHSAAMCcwJQYIKwYBBQUHAgEWGWh0dHA6Ly93d3cuaXpl
bnBlLmNvbS9jcHMwNwYIKwYBBQUHAQEEKzApMCcGCCsGAQUFBzABhhtodHRwOi8v
b2NzcC5pemVucGUuY29tOjgwOTQwMwYDVR0fBCwwKjAooCagJIYiaHR0cDovL2Ny
bC5pemVucGUuY29tL2NnaS1iaW4vYXJsMjALBgkqhkiG9w0BAQsDggIBAMbjc3HM
3DG9ubWPkzsF0QsktukpujbTTcGk4h20G7SPRy1DiiTxrRzdAMWGjZioOP3/fKCS
M539qH0M+gsySNie+iKlbSZJUyE635T1tKw+G7bDUapjlH1xyv55NC5I6wCXGC6E
3TEP5B/E7dZD0s9E4lS511ubVZivFgOzMYo1DO96diny/N/V1enaTCpRl1qH1OyL
xUYTijV4ph2gL6exwuG7pxfRcVNHYlrRaXWfTz3F6NBKyULxrI3P/y6JAtN1GqT4
VF/+vMygx22n0DufGepBwTQz6/rr1ulSZ+eMnuJiTXgh/BzQnkUsXTb8mHII25iR
0oYF2qAsk6ecWbLiDpkHKIDHmML21MZE13MS8NSvTHoqJO4LyAmDe6SaeNHtrPlK
b6mzE1BN2ug+ZaX8wLA5IMPFaf0jKhb/Cxu8INsxjt00brsErCc9ip1VNaH0M4bi
1tGxfiew2436FaeyUxW7Pl6G5GgkNbuUc7QIoRy06DdU/U38BxW3uyJMY60zwHvS
FlKAn0OvYp4niKhAJwaBVN3kowmJuOU5Rid+TUnfyxbJ9cttSgzaF3hP/N4zgMEM
5tikXUskeckt8LUK96EH0QyssavAMECUEb/xrupyRdYWwjQGvNLq6T5+fViDGyOw
k+lzD44wofy8paAy9uC9Owae0zMEzhcsyRm7
-----END CERTIFICATE-----`;

const EUSKADI_CA_RAIZ = `-----BEGIN CERTIFICATE-----
MIIF8TCCA9mgAwIBAgIQALC3WhZIX7/hy/WL1xnmfTANBgkqhkiG9w0BAQsFADA4
MQswCQYDVQQGEwJFUzEUMBIGA1UECgwLSVpFTlBFIFMuQS4xEzARBgNVBAMMCkl6
ZW5wZS5jb20wHhcNMDcxMjEzMTMwODI4WhcNMzcxMjEzMDgyNzI1WjA4MQswCQYD
VQQGEwJFUzEUMBIGA1UECgwLSVpFTlBFIFMuQS4xEzARBgNVBAMMCkl6ZW5wZS5j
b20wggIiMA0GCSqGSIb3DQEBAQUAA4ICDwAwggIKAoICAQDJ03rKDx6sp4boFmVq
scIbRTJxldn+EFvMr+eleQGPicPK8lVx93e+d5TzcqQsRNiekpsUOqHnJJAKClaO
xdgmlOHZSOEtPtoKct2jmRXagaKH9HtuJneJWK3W6wyyQXpzbm3benhB6QiIEn6H
LmYRY2xU+zydcsC8Lv/Ct90NduM61/e0aL6i9eOBbsFGb12N4E3GVFWJGjMxCrFX
uaOKmMPsOzTFlUFpfnXCPCDFYbpRR6AgkJOhkEvzTnyFRVSa0QUmQbC1TR0zvsQD
yCV8wXDbO/QJLVQnSKwv4cSsPsjLkkxTOTcj7NMB+eAJRE1NZMDhDVqHIrytG6P+
JrUV86f8hBnp7KGItERphIPzidF0BqnMC9bC3ieFUCbKF7jJeodWLBoBHmy+E60Q
rLUk9TiRodZL2vG70t5HtfG8gfZZa88ZU+mNFctKy6lvROUbQc/hhqfK0GqfvEyN
BjNaooXlkDWgYlwWTvDjovoDGrQscbNYLN57C9saD+veIR8GdwYDsMnvmfzAuU8L
hij+0rnq49qlw0dpEuDb8PYZi+17cNcC1u2HGCgsBCRMd+RIihrGO5rUD8r6ddIB
QFqNeb+Lz0vPqhbBleStTIo+F5HUsWLlguWABKQDfo2/2n+iD5dPDNMN+9fR5XJ+
HMh3/1uaD7euBUbl8agW7EekFwIDAQABo4H2MIHzMIGwBgNVHREEgagwgaWBD2lu
Zm9AaXplbnBlLmNvbaSBkTCBjjFHMEUGA1UECgw+SVpFTlBFIFMuQS4gLSBDSUYg
QTAxMzM3MjYwLVJNZXJjLlZpdG9yaWEtR2FzdGVpeiBUMTA1NSBGNjIgUzgxQzBB
BgNVBAkMOkF2ZGEgZGVsIE1lZGl0ZXJyYW5lbyBFdG9yYmlkZWEgMTQgLSAwMTAx
MCBWaXRvcmlhLUdhc3RlaXowDwYDVR0TAQH/BAUwAwEB/zAOBgNVHQ8BAf8EBAMC
AQYwHQYDVR0OBBYEFB0cZQ6o8iV7tJHP5LGx5r1VdGwFMA0GCSqGSIb3DQEBCwUA
A4ICAQB4pgwWSp9MiDrAyw6lFn2fuUhfGI8NYjb2zRlrrKvV9pF9rnHzP7MOeIWb
laQnIUdCSnxIOvVFfLMMjlF4rJUT3sb9fbgakEyrkgPH7UIBzg/YsfqikuFgba56
awmqxinuaElnMIAkejEWOVt+8Rwu3WwJrfIxwYJOubv5vr8qhT/AQKM6WfxZSzwo
JNu0FXWuDYi6LnPAvViH5ULy617uHjAimcs30cQhbIHsvm0m5hzkQiCeR7Csg1lw
LDXWrzY0tM07+DKo7+N4ifuNRSzanLh+QBxh5z6ikixL8s36mLYp//Pye6kfLqCT
VyvehQP5aTfLnnhqBbTFMXiJ7HqnheG5ezzevh55hM6fcA5ZwjUukCox2eRFekGk
LhObNA5me0mrZJfQRsN5nXJQY6aYWwa9SG3YOYNw6DXwBdGqvOPbyALqfP2C2sJb
UjWumDqtujWTI6cfSN01RpiyEGjkpTHCClguGYEQyVB1/OpaFs4R1+7vUIgtYf8/
QnMFlEPVjjxOAToZpR9GTnfQXeWBIiGH/pR9hNiTrdZoQ0iy2+tzJOeRf1SktoA+
naM8THLCV8Sg1Mw4J87VBp6iSNnpn86CcDaTmjvfliHjWbcM2pE38P1ZWrOZyGls
QyYBNWNgVYkDOnXYukrZVP/u3oDYLdE41V4tC5h9Pmzb/CaIxw==
-----END CERTIFICATE-----`;

const EUSKADI_CA_LIST = [...tls.rootCertificates, EUSKADI_CA_INTERMEDIA, EUSKADI_CA_RAIZ];
const UA = 'boe-consolidada-mcp/1.0 (uso particular; API datos abiertos BOE)';

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

const log = (...a) => process.stderr.write(a.join(' ') + '\n');

/*
 * Caché de dos niveles:
 *  - memoria (Map): vive lo que dura el proceso, evita repetir una llamada
 *    dentro de la misma petición (p.ej. índice + bloque de la misma norma).
 *  - disco (~/.cache/boe-consolidada-mcp): sobrevive a que Claude Desktop
 *    reinicie el servidor MCP entre conversaciones. Es la que evita volver
 *    a bajar una norma ya consultada antes. Cada tipo de dato tiene su
 *    propio TTL (la búsqueda, 6 h; sumarios, 30 días...). Desde el 28/11/2026
 *    el texto y el análisis de una norma del BOE solo se reutilizan si los
 *    metadatos (pedidos como mucho cada 15 min) traen la misma
 *    `fecha_actualizacion` con que se guardaron: ver `metadatosNorma`. La
 *    ficha en disco (1 día) queda solo como reserva si no hay red.
 */
const cache = new Map();
const MEM_TTL_MS = 15 * 60 * 1000;
const FICHA_TTL_MS = 24 * 60 * 60 * 1000;
const ANALISIS_TTL_MS = 24 * 60 * 60 * 1000;
const BUSQUEDA_TTL_MS = 6 * 60 * 60 * 1000;
const TEXTO_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.t > MEM_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.v;
}

function cacheSet(key, v) {
  if (cache.size > 300) cache.clear();
  cache.set(key, { t: Date.now(), v });
}

const CACHE_DIR_POR_DEFECTO = path.join(os.homedir(), '.cache', 'boe-consolidada-mcp');
let CACHE_DIR = CACHE_DIR_POR_DEFECTO;
let discoDisponible = true;

function rutaDisco(key) {
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  return path.join(CACHE_DIR, `${hash}.json`);
}

/** Copia en disco con la hora en que se guardó: { v, t } o null si no hay o caducó. */
function cacheDiskLeer(key, ttlMs) {
  if (!discoDisponible) return null;
  try {
    const ruta = rutaDisco(key);
    const stat = fs.statSync(ruta);
    if (Date.now() - stat.mtimeMs > ttlMs) return null;
    return { v: JSON.parse(fs.readFileSync(ruta, 'utf8')), t: stat.mtimeMs };
  } catch (_) {
    return null;
  }
}

function cacheDiskGet(key, ttlMs) {
  const r = cacheDiskLeer(key, ttlMs);
  return r ? r.v : null;
}

function cacheDiskSet(key, v) {
  if (!discoDisponible) return;
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(rutaDisco(key), JSON.stringify(v));
  } catch (e) {
    discoDisponible = false;
    log(`[aviso] caché en disco no disponible, se sigue sin ella: ${e.message}`);
  }
}

/** Normaliza: minúsculas, sin acentos, espacios colapsados. */
function norm(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// B11: `.toISOString()` da SIEMPRE la fecha en UTC -- entre medianoche y la
// 1 (invierno, CET) o las 2 (verano, CEST) en España, UTC todavía va por el
// día ANTERIOR. Como "hoy" decide qué redacción de un artículo está vigente
// (`versionVigente`) y desde cuándo (`AUN_NO_VIGENTE`, B6), esa hora y media
// o dos podía hacer que una redacción que ya entró en vigor en España se
// tratase todavía como si no lo hubiese hecho, o al revés. Mismo patrón que
// `FMT_FECHA_MADRID`/`fechaEuskadiISO` (Intl con timeZone real), no un cálculo
// manual de offset (los offsets de España cambian dos veces al año).
const FMT_HOY_MADRID = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });

function hoyISO() {
  return FMT_HOY_MADRID.format(new Date());
}

function fmtFecha(f) {
  if (!f || !/^\d{8}$/.test(f)) return f || null;
  return `${f.slice(6, 8)}/${f.slice(4, 6)}/${f.slice(0, 4)}`;
}

/* ------------------------------------------------------------------ */
/* Cliente HTTP (solo boe.es, solo GET)                                */
/* ------------------------------------------------------------------ */

// Hallazgo de gravedad baja (revisión 21/09/2026): una redirección a OTRO
// dominio se seguía IGUAL, contra el dominio ORIXINAL (`host` nunca se
// actualizaba, solo se quedaba con el `pathname` nuevo) -- si
// boe.es/api.euskadi.eus alguna vez redirigiese fuera, esto reenviaba la
// petición al mismo host de siempre con una ruta ajena, en vez de seguir la
// redirección de verdad o, mejor aún dada la regla 2 (solo hosts fijos,
// nunca de fuera), rechazarla. Ahora se resuelve la URL completa y solo se
// sigue si el host coincide con el actual; a otro host, se rechaza con un
// error explícito.
function resolverRedireccion(location, host, path) {
  let destino;
  try {
    destino = new URL(location, `https://${host}${path}`);
  } catch (e) {
    throw new Error(`redirección con Location inválida: ${location}`);
  }
  if (destino.hostname !== host) {
    throw new Error(`redirección de ${host} a un host distinto (${destino.hostname}), rechazada -- solo se siguen redirecciones dentro del mismo host de confianza`);
  }
  return destino.pathname + (destino.search || '');
}

/*
 * Transporte HTTP inyectable. Recibe SIEMPRE un host de la lista fija
 * (BASE_HOST / EUSKADI_HOST / UE_HOST); nunca se construye desde la entrada del usuario.
 * Devuelve { status, headers, body }. Por defecto usa node:https; la app de
 * escritorio puede sustituirlo (p. ej. por el cliente `net` de Electron, que
 * respeta el proxy de Windows) con configurar({ transporte }).
 */
function transporteHttps({ host, path: ruta, accept, ca, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        host,
        path: ruta,
        method: 'GET',
        headers: { Accept: accept, 'User-Agent': UA },
        timeout: timeoutMs,
        // La verificación TLS sigue activa (rejectUnauthorized por defecto es
        // true); para Euskadi solo se amplía la lista de CAs de confianza con
        // la CA de IZENPE, que Node no trae integrada — ver nota junto a
        // EUSKADI_CA_LIST más arriba.
        ...(ca ? { ca } : {}),
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { body += c; });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      }
    );
    req.on('timeout', () => { req.destroy(new Error(`timeout tras ${Math.round(timeoutMs / 1000)} s`)); });
    req.on('error', reject);
    req.end();
  });
}

let transporteHttp = transporteHttps;

/**
 * Ajustes inyectables. Todos opcionales; sin llamar a esta función el núcleo
 * se comporta exactamente como la extensión MCP.
 *   cacheDir:   carpeta de la caché en disco (defecto ~/.cache/boe-consolidada-mcp)
 *   transporte: async ({host, path, accept, ca, timeoutMs}) => {status, headers, body}
 */
function configurar(opciones = {}) {
  if (opciones.cacheDir !== undefined) {
    CACHE_DIR = opciones.cacheDir || CACHE_DIR_POR_DEFECTO;
    discoDisponible = true;
  }
  if (opciones.transporte !== undefined) {
    transporteHttp = opciones.transporte || transporteHttps;
  }
  // Solo para pruebas y para la decisión 7 (caché del TJUE solo en memoria si lo aconseja op-copyright).
  if (opciones.tjueCacheDisco !== undefined) tjueCacheDisco = Boolean(opciones.tjueCacheDisco);
  if (opciones.vaciarCacheMemoria) cache.clear();
}

async function httpGet(path, accept, redirects = 0, host = BASE_HOST, timeoutMs = 30000) {
  if (host !== BASE_HOST && host !== EUSKADI_HOST && host !== UE_HOST) throw new Error(`host no permitido: ${host}`);
  const res = await transporteHttp({
    host,
    path,
    accept,
    ca: host === EUSKADI_HOST ? EUSKADI_CA_LIST : undefined,
    timeoutMs,
  });
  const location = res.headers && res.headers.location;
  // 303: CELLAR (UE) responde así a la negociación de contenido; todo es GET, así que se sigue igual.
  if ([301, 302, 303, 307, 308].includes(res.status) && location && redirects < 5) {
    return httpGet(resolverRedireccion(location, host, path), accept, redirects + 1, host, timeoutMs);
  }
  return { status: res.status, body: res.body };
}

/** Petición JSON sin caché (la usan apiJSON y metadatosNorma). */
async function pedirJSON(reqPath, host = BASE_HOST) {
  const { status, body } = await httpGet(reqPath, 'application/json', 0, host);
  if (status === 404) throw new ApiError(404, 'La norma o el bloque no existe en la colección consolidada.');
  if (status >= 400) throw new ApiError(status, `${host} respondió ${status}. ${body.slice(0, 300)}`);
  try {
    return JSON.parse(body);
  } catch (e) {
    throw new ApiError(502, `${host} no devolvió JSON válido.`);
  }
}

async function apiJSON(reqPath, ttlMsDisco = 0, host = BASE_HOST) {
  const key = 'J' + host + reqPath;
  const mem = cacheGet(key);
  if (mem) return mem;
  if (ttlMsDisco > 0) {
    const disco = cacheDiskGet(key, ttlMsDisco);
    if (disco) {
      cacheSet(key, disco);
      return disco;
    }
  }
  const data = await pedirJSON(reqPath, host);
  cacheSet(key, data);
  if (ttlMsDisco > 0) cacheDiskSet(key, data);
  return data;
}

async function apiXML(reqPath) {
  const key = 'X' + reqPath;
  const hit = cacheGet(key);
  if (hit) return hit;
  const { status, body } = await httpGet(reqPath, 'application/xml');
  if (status === 404) throw new ApiError(404, 'La norma o el bloque no existe en la colección consolidada.');
  if (status >= 400) throw new ApiError(status, `El BOE respondió ${status}.`);
  cacheSet(key, body);
  return body;
}

class ApiError extends Error {
  constructor(status, msg) {
    super(msg);
    this.status = status;
  }
}

/* ------------------------------------------------------------------ */
/* XML mínimo: solo lo necesario para /texto y /texto/bloque           */
/* ------------------------------------------------------------------ */

const ENTIDADES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
  ntilde: 'ñ', Ntilde: 'Ñ', uuml: 'ü', Uuml: 'Ü',
  laquo: '«', raquo: '»', ordm: 'º', ordf: 'ª', deg: '°',
  mdash: '—', ndash: '–', hellip: '…', euro: '€',
};

function decodeEntities(s) {
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, n) => (ENTIDADES[n] !== undefined ? ENTIDADES[n] : m));
}

/** Convierte un fragmento HTML/XML del BOE en texto plano legible. */
function xmlATexto(frag) {
  return decodeEntities(
    String(frag)
      .replace(/<img[^>]*>/gi, '[imagen]')
      .replace(/<\/(p|tr|div|blockquote|table)>/gi, '\n')
      .replace(/<\/t[dh]>/gi, '\t')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function atributos(tag) {
  const out = {};
  const re = /([\w:-]+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(tag))) out[m[1]] = decodeEntities(m[2]);
  return out;
}

/**
 * Extrae las <version> de un <bloque>. Devuelve [{atributos, texto}] en orden.
 */
function extraerVersiones(xml) {
  const versiones = [];
  const re = /<version\b([^>]*)>([\s\S]*?)<\/version>/gi;
  let m;
  while ((m = re.exec(xml))) {
    versiones.push({ meta: atributos(m[1]), texto: xmlATexto(m[2]) });
  }
  return versiones;
}

/**
 * Extrae los <bloque> de un documento /texto completo (norma entera, no un
 * único bloque). Devuelve [{id, titulo, versiones}], reutilizando
 * extraerVersiones sobre el contenido de cada bloque.
 */
function extraerBloques(xml) {
  const bloques = [];
  const re = /<bloque\s+([^>]*)>([\s\S]*?)<\/bloque>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const attrs = atributos(m[1]);
    bloques.push({ id: attrs.id, titulo: attrs.titulo || '', versiones: extraerVersiones(m[2]) });
  }
  return bloques;
}

/** Devuelve la versión vigente hoy (última con fecha_vigencia <= hoy), o la última. */
function versionVigente(versiones) {
  if (!versiones.length) return null;
  // B11: hora de Madrid, non UTC -- ver `hoyISO`.
  const hoy = FMT_HOY_MADRID.format(new Date()).replace(/-/g, '');
  const aplicables = versiones.filter((v) => !v.meta.fecha_vigencia || v.meta.fecha_vigencia <= hoy);
  if (aplicables.length) return aplicables[aplicables.length - 1];
  // B6: ningunha versión está aínda vixente (todas as `fecha_vigencia` son
  // futuras) -- devólvese a máis recente coma referencia (é o único texto
  // dispoñible), pero marcada con `_aunNoVigente` para que quen chame poida
  // avisar en vez de devolver "OK" coma se xa estivese en vigor hoxe (caso
  // real: unha redacción con `fecha_vigencia` 2027-01-02 dábase coma
  // vixente o 2026-09-22, cinco meses antes de entrar en vigor).
  const ultima = versiones[versiones.length - 1];
  return ultima ? { ...ultima, _aunNoVigente: true } : null;
}

/* ------------------------------------------------------------------ */
/* Atajos de normas frecuentes                                         */
/* ------------------------------------------------------------------ */
/*
 * IMPORTANTE: esto es solo un ATAJO. Todo identificador se comprueba contra
 * el BOE antes de usarse, y siempre se devuelve el título oficial recibido
 * para que se pueda ver si el atajo acertó. Si un id falla, se cae a búsqueda
 * por título. Use la herramienta boe_comprobar_atajos para auditar la tabla.
 */
const ATAJOS = [
  { id: 'BOE-A-1978-31229', siglas: ['ce'], nombres: ['constitucion espanola', 'constitucion'] },
  { id: 'BOE-A-1889-4763', siglas: ['cc'], nombres: ['codigo civil'] },
  { id: 'BOE-A-1995-25444', siglas: ['cp'], nombres: ['codigo penal'] },
  { id: 'BOE-A-1885-6627', siglas: ['ccom'], nombres: ['codigo de comercio'] },
  { id: 'BOE-A-2000-323', siglas: ['lec'], nombres: ['ley de enjuiciamiento civil'] },
  { id: 'BOE-A-1882-6036', siglas: ['lecrim'], nombres: ['ley de enjuiciamiento criminal'] },
  { id: 'BOE-A-1998-16718', siglas: ['ljca'], nombres: ['ley de la jurisdiccion contencioso-administrativa', 'jurisdiccion contenciosa'] },
  { id: 'BOE-A-2011-15936', siglas: ['ljs', 'lrjs'], nombres: ['ley reguladora de la jurisdiccion social'] },
  { id: 'BOE-A-2015-11430', siglas: ['et'], nombres: ['estatuto de los trabajadores'] },
  { id: 'BOE-A-2015-11724', siglas: ['lgss'], nombres: ['ley general de la seguridad social'] },
  { id: 'BOE-A-2015-10565', siglas: ['lpac', 'lpacap'], nombres: ['ley del procedimiento administrativo comun'] },
  { id: 'BOE-A-2015-10566', siglas: ['lrjsp'], nombres: ['ley de regimen juridico del sector publico'] },
  { id: 'BOE-A-1985-12666', siglas: ['lopj'], nombres: ['ley organica del poder judicial'] },
  { id: 'BOE-A-2003-23186', siglas: ['lgt'], nombres: ['ley general tributaria'] },
  { id: 'BOE-A-2006-20764', siglas: ['lirpf'], nombres: ['ley del irpf', 'impuesto sobre la renta de las personas fisicas'] },
  { id: 'BOE-A-1992-28740', siglas: ['liva'], nombres: ['ley del iva', 'impuesto sobre el valor anadido'] },
  { id: 'BOE-A-1994-26003', siglas: ['lau'], nombres: ['ley de arrendamientos urbanos'] },
  { id: 'BOE-A-1946-2453', siglas: ['lh'], nombres: ['ley hipotecaria'] },
  { id: 'BOE-A-2010-10544', siglas: ['lsc'], nombres: ['ley de sociedades de capital'] },
  { id: 'BOE-A-2020-4859', siglas: ['trlc'], nombres: ['texto refundido de la ley concursal', 'ley concursal'] },
  { id: 'BOE-A-2018-16673', siglas: ['lopdgdd'], nombres: ['proteccion de datos personales y garantia de los derechos digitales'] },
  { id: 'BOE-A-2007-20555', siglas: ['trlgdcu'], nombres: ['defensa de los consumidores y usuarios'] },
  { id: 'BOE-A-2015-11719', siglas: ['trebep', 'ebep'], nombres: ['estatuto basico del empleado publico'] },
  { id: 'BOE-A-2017-12902', siglas: ['lcsp'], nombres: ['ley de contratos del sector publico'] },
  { id: 'BOE-A-1980-22501', siglas: ['lcs'], nombres: ['ley de contrato de seguro'] },
  { id: 'BOE-A-2004-21760', siglas: [], nombres: ['proteccion integral contra la violencia de genero'] },
  { id: 'BOE-A-1979-23709', siglas: ['lotc'], nombres: ['ley organica del tribunal constitucional'] },
];

function buscarAtajo(hint) {
  const h = norm(hint);
  if (!h) return null;
  let mejor = null;
  for (const a of ATAJOS) {
    for (const n of a.nombres) {
      if (h.includes(n) && (!mejor || n.length > mejor.len)) mejor = { id: a.id, len: n.length, via: n };
    }
    for (const s of a.siglas) {
      const re = new RegExp(`(^|[^a-z0-9])${s}([^a-z0-9]|$)`, 'i');
      if (re.test(h) && (!mejor || s.length > mejor.len)) mejor = { id: a.id, len: s.length, via: s };
    }
  }
  return mejor;
}

/* ------------------------------------------------------------------ */
/* Envoltorio de la API del BOE                                        */
/* ------------------------------------------------------------------ */

function escLucene(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

// B8: un `articulo` con caracteres especiales de regex ("24.2", con un "(" o
// "["...) se metía tal cual dentro de un `new RegExp(...)` -- el punto de
// "24.2" es "cualquier carácter" en regex (a veces daba falso positivo, otras
// no encontraba nada si el texto real no tenía justo un carácter ahí), y un
// paréntesis sin cerrar directamente TIRABA la consulta con SyntaxError.
function escRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Código de departamento emisor por comunidad autónoma (datos-auxiliares/departamentos
// del BOE). Baleares y la Comunidad Valenciana tienen dos códigos porque cambiaron de
// denominación oficial; se incluyen ambos para que la comunidad se cubra entera.
const COMUNIDADES_AUTONOMAS = {
  andalucia: [8010],
  aragon: [8020],
  asturias: [8150],
  baleares: [8120, 8121],
  canarias: [8030],
  cantabria: [8040],
  castilla_la_mancha: [8060],
  castilla_y_leon: [9531],
  cataluna: [8070],
  comunidad_valenciana: [8161, 8162],
  extremadura: [8080],
  galicia: [8090],
  la_rioja: [8110],
  madrid: [8131],
  murcia: [8100],
  navarra: [8170],
  pais_vasco: [8140],
};

async function buscarNormas(p) {
  const cond = [];
  if (p.texto) cond.push(`texto:"${escLucene(p.texto)}"`);
  if (p.titulo) cond.push(`titulo:"${escLucene(p.titulo)}"`);
  if (p.numero_oficial) cond.push(`numero_oficial:"${escLucene(p.numero_oficial)}"`);
  if (p.rango_codigo) cond.push(`rango@codigo:${Number(p.rango_codigo)}`);
  if (p.materia_codigo) cond.push(`materia@codigo:${Number(p.materia_codigo)}`);
  if (p.ambito_codigo) cond.push(`ambito@codigo:${Number(p.ambito_codigo)}`);
  if (p.departamento_codigo) cond.push(`departamento@codigo:${Number(p.departamento_codigo)}`);
  if (Array.isArray(p.comunidades) && p.comunidades.length) {
    const codigos = [...new Set(p.comunidades.flatMap((c) => COMUNIDADES_AUTONOMAS[c] || []))];
    if (codigos.length) cond.push(`(${codigos.map((c) => `departamento@codigo:${c}`).join(' or ')})`);
  }
  if (p.solo_vigentes) cond.push('vigencia_agotada:N');

  const q = { query: {} };
  if (cond.length) q.query.query_string = { query: cond.join(' and ') };
  if (p.publicada_desde || p.publicada_hasta) {
    const r = {};
    if (p.publicada_desde) r.gte = String(p.publicada_desde).replace(/-/g, '');
    if (p.publicada_hasta) r.lte = String(p.publicada_hasta).replace(/-/g, '');
    q.query.range = { fecha_publicacion: r };
  }
  q.sort = [{ fecha_publicacion: 'desc' }];

  const limite = Math.min(Math.max(Number(p.limite) || 10, 1), 50);
  let path = `${BASE_PATH}?limit=${limite}`;
  if (p.offset) path += `&offset=${Number(p.offset)}`;
  if (Object.keys(q.query).length || p.publicada_desde) {
    path += `&query=${encodeURIComponent(JSON.stringify(q))}`;
  }

  const data = await apiJSON(path, BUSQUEDA_TTL_MS);
  const items = Array.isArray(data.data) ? data.data : [];
  return items.map((n) => ({
    id: n.identificador,
    titulo: n.titulo,
    rango: n.rango && n.rango.texto,
    numero_oficial: n.numero_oficial || null,
    fecha_publicacion: fmtFecha(n.fecha_publicacion),
    vigencia_agotada: n.vigencia_agotada === 'S',
    eli: n.url_eli || null,
    url: n.url_html_consolidada,
  }));
}

/*
 * Metadatos de una norma y comprobación de su actualización (corregido el 28/11/2026).
 *
 * Fallo real: el art. 34 del ET se dio como vigente «desde el 30/06/2023» el 28/11/2026
 * porque el texto salía de una copia en disco del 21/11 (TTL de 7 días) y la redacción
 * nueva entró el 26/11. Ahora los metadatos (1-2 KB) se piden a la red como mucho cada
 * MEM_TTL_MS (15 min) y su `fecha_actualizacion` decide si la copia guardada del texto
 * o del análisis sigue valiendo: solo si se guardó con esa misma `fecha_actualizacion`.
 * Las copias de antes de este arreglo (sin esa fecha) no se dan por buenas.
 *
 * Si los metadatos no se pueden pedir (sin red, 5xx...): se usa la copia guardada que haya
 * (ficha hasta FICHA_TTL_MS, texto hasta TEXTO_TTL_MS, análisis hasta ANALISIS_TTL_MS), pero
 * marcada `actualizacion_comprobada: false` con `aviso_actualizacion`, y `verificarCita` no
 * da `OK` sino `TEXTO_SIN_COMPROBAR`. Sin copia, el error de siempre. Un 404 nunca se tapa.
 */
const RE_FECHA_ACTUALIZACION = /^\d{8}T\d{6}Z$/;
const ESPERA_REINTENTO_METADATOS_MS = 60 * 1000;

function fmtFechaActualizacion(fa) {
  return fa && RE_FECHA_ACTUALIZACION.test(fa) ? fmtFecha(fa.slice(0, 8)) : null;
}

function fmtInstante(ms) {
  return ms ? FMT_HOY_MADRID.format(new Date(ms)).split('-').reverse().join('/') : null;
}

function avisoSinComprobar(copiaMs, motivo) {
  const desde = fmtInstante(copiaMs);
  return `No se ha podido comprobar en el BOE si esta norma ha cambiado${motivo ? ` (${String(motivo).slice(0, 120)})` : ''}. ` +
    `Se muestra la copia guardada${desde ? ` el ${desde}` : ''}, que puede no recoger modificaciones posteriores: ` +
    'no la des como la redacción vigente hoy sin volver a consultarla con conexión.';
}

async function metadatosNorma(id) {
  const reqPath = `${BASE_PATH}/id/${encodeURIComponent(id)}/metadatos`;
  const claveMem = 'M' + id;
  const claveDisco = 'J' + BASE_HOST + reqPath; // la misma de antes: las fichas ya guardadas sirven de reserva
  const mem = cacheGet(claveMem);
  if (mem && (mem.comprobada || Date.now() - mem.t < ESPERA_REINTENTO_METADATOS_MS)) return mem;
  const primero = (d) => (Array.isArray(d && d.data) ? d.data[0] : d && d.data) || {};
  try {
    const d = await pedirJSON(reqPath);
    const m = primero(d);
    const fa = RE_FECHA_ACTUALIZACION.test(m.fecha_actualizacion || '') ? m.fecha_actualizacion : null;
    const r = { m, fecha_actualizacion: fa, comprobada: true, t: Date.now() };
    cacheSet(claveMem, r);
    cacheDiskSet(claveDisco, d);
    return r;
  } catch (e) {
    if (e.status === 404) throw e;
    const guardada = cacheDiskLeer(claveDisco, FICHA_TTL_MS);
    if (!guardada) throw e;
    log(`[aviso] metadatos de ${id} sin comprobar (${e.message}); se usa la copia guardada`);
    const r = { m: primero(guardada.v), fecha_actualizacion: null, comprobada: false, copia: guardada.t, motivo: e.message, t: Date.now() };
    cacheSet(claveMem, r);
    return r;
  }
}

/**
 * Valor guardado (memoria y disco) que solo se da por bueno si se guardó con la misma
 * `fecha_actualizacion` que tiene hoy la norma en el BOE. Devuelve
 * { valor, comprobada, fecha_actualizacion, copia?, aviso_actualizacion? }.
 *   leerAntigua(): copia anterior a este formato ({ v, t } ya convertida), solo como reserva sin red.
 */
async function segunActualizacion({ clave, id, ttlDisco, descargar, leerAntigua }) {
  const meta = await metadatosNorma(id);
  const fa = meta.fecha_actualizacion;
  const mem = cacheGet(clave);
  // Sin fecha de actualización (no debería pasar) solo vale la memoria (15 min, como los metadatos).
  if (meta.comprobada && mem && mem.fecha_actualizacion === fa) return { valor: mem.valor, comprobada: true, fecha_actualizacion: fa };
  if (meta.comprobada && fa) {
    const d = cacheDiskGet(clave, ttlDisco);
    if (d && d.formato === 2 && d.fecha_actualizacion === fa) {
      cacheSet(clave, d);
      return { valor: d.valor, comprobada: true, fecha_actualizacion: fa };
    }
  }
  const bajar = async () => {
    const valor = await descargar();
    const entrada = { formato: 2, fecha_actualizacion: meta.comprobada ? fa : null, descargado: Date.now(), valor };
    cacheSet(clave, entrada);
    if (meta.comprobada && fa) cacheDiskSet(clave, entrada);
    return { valor, comprobada: true, fecha_actualizacion: entrada.fecha_actualizacion };
  };
  if (meta.comprobada) return bajar();

  // No se pudo comprobar la actualización: copia guardada, avisando; si no hay, se intenta bajar.
  let copia = mem ? { v: mem.valor, t: mem.descargado } : null;
  if (!copia) {
    const d = cacheDiskLeer(clave, ttlDisco);
    if (d && d.v && d.v.formato === 2) copia = { v: d.v.valor, t: d.v.descargado || d.t };
    else if (leerAntigua) copia = leerAntigua();
  }
  if (copia) {
    return { valor: copia.v, comprobada: false, fecha_actualizacion: null, copia: copia.t, aviso_actualizacion: avisoSinComprobar(copia.t, meta.motivo) };
  }
  return bajar(); // lo recién bajado es lo que sirve hoy el BOE
}

async function fichaNorma(id) {
  const meta = await metadatosNorma(id);
  const m = meta.m || {};
  return {
    id: m.identificador || id,
    titulo: m.titulo,
    rango: m.rango && m.rango.texto,
    departamento: m.departamento && m.departamento.texto,
    numero_oficial: m.numero_oficial || null,
    fecha_disposicion: fmtFecha(m.fecha_disposicion),
    fecha_publicacion: fmtFecha(m.fecha_publicacion),
    fecha_vigencia: fmtFecha(m.fecha_vigencia),
    derogada: m.estatus_derogacion === 'S',
    fecha_derogacion: fmtFecha(m.fecha_derogacion),
    anulada: m.estatus_anulacion === 'S',
    vigencia_agotada: m.vigencia_agotada === 'S',
    estado_consolidacion: m.estado_consolidacion && m.estado_consolidacion.texto,
    fecha_actualizacion: fmtFechaActualizacion(m.fecha_actualizacion),
    actualizacion_comprobada: meta.comprobada,
    ...(meta.comprobada ? {} : { aviso_actualizacion: avisoSinComprobar(meta.copia, meta.motivo) }),
    eli: m.url_eli || null,
    url: m.url_html_consolidada,
  };
}

/**
 * Descarga y parsea la norma COMPLETA (todos sus bloques) de una sola vez, en
 * vez de un índice + un bloque por cada artículo. La copia en disco (hasta
 * TEXTO_TTL_MS) se reutiliza solo mientras la `fecha_actualizacion` de la norma
 * en el BOE sea la misma con la que se guardó (ver `segunActualizacion`): sin
 * cambios en la norma no se vuelve a bajar; con cambios, sí. `indiceNorma` y
 * `textoBloque` comparten este resultado.
 */
async function textoCompletoNorma(id) {
  const reqPath = `${BASE_PATH}/id/${encodeURIComponent(id)}/texto`;
  // Clave nueva ('B2'): la carpeta de caché la comparten todas las versiones instaladas, y la
  // 1.7.2/1.7.3 leen 'B'+id esperando un array ("bloques.map is not a function" con el objeto
  // nuevo). La antigua solo se lee, como reserva sin red, y nunca se escribe.
  const clave = 'B2' + id;
  const claveAntigua = 'B' + id;
  const r = await segunActualizacion({
    clave,
    id,
    ttlDisco: TEXTO_TTL_MS,
    // Sin la caché de memoria de apiXML: tras un cambio no puede servir el XML de antes.
    descargar: async () => {
      const { status, body } = await httpGet(reqPath, 'application/xml');
      if (status === 404) throw new ApiError(404, 'La norma o el bloque no existe en la colección consolidada.');
      if (status >= 400) throw new ApiError(status, `El BOE respondió ${status}.`);
      return extraerBloques(body);
    },
    // Copias de antes del 28/11/2026: un array de bloques, sin fecha de actualización.
    leerAntigua: () => {
      const d = cacheDiskLeer(claveAntigua, TEXTO_TTL_MS);
      return d && Array.isArray(d.v) ? { v: d.v, t: d.t } : null;
    },
  });
  return { ...r, bloques: r.valor };
}

/** Índice con el estado de la comprobación de actualización. */
async function indiceNormaDetalle(id) {
  const t = await textoCompletoNorma(id);
  const bloques = t.bloques.map((b) => {
    const ultima = b.versiones[b.versiones.length - 1];
    return {
      bloque: b.id,
      titulo: b.titulo,
      actualizado: ultima ? fmtFecha(ultima.meta.fecha_publicacion) : null,
    };
  });
  return {
    bloques,
    actualizacion_comprobada: t.comprobada,
    ...(t.comprobada ? {} : { aviso_actualizacion: t.aviso_actualizacion }),
  };
}

async function indiceNorma(id) {
  return (await indiceNormaDetalle(id)).bloques;
}

async function textoBloque(id, bloque) {
  const t = await textoCompletoNorma(id);
  const b = t.bloques.find((x) => x.id === bloque);
  if (!b) return null;
  const v = versionVigente(b.versiones);
  if (!v) return null;
  return {
    texto: v.texto,
    version_desde: fmtFecha(v.meta.fecha_vigencia),
    introducida_por: v.meta.id_norma || null,
    versiones_totales: b.versiones.length,
    aun_no_vigente: v._aunNoVigente === true,
    actualizacion_comprobada: t.comprobada,
    ...(t.comprobada ? {} : { aviso_actualizacion: t.aviso_actualizacion }),
  };
}

async function analisisNorma(id) {
  const reqPath = `${BASE_PATH}/id/${encodeURIComponent(id)}/analisis`;
  // Mismo criterio que el texto: una modificación nueva añade una referencia posterior.
  // Clave nueva 'A'+id; la de antes ('J'+ruta, la que leen la 1.7.2/1.7.3) solo se lee, sin red.
  const r = await segunActualizacion({
    clave: 'A' + id,
    id,
    ttlDisco: ANALISIS_TTL_MS,
    descargar: () => pedirJSON(reqPath),
    leerAntigua: () => cacheDiskLeer('J' + BASE_HOST + reqPath, ANALISIS_TTL_MS),
  });
  const d = r.valor;
  const comprobacion = {
    actualizacion_comprobada: r.comprobada,
    ...(r.comprobada ? {} : { aviso_actualizacion: r.aviso_actualizacion }),
  };
  const raiz = (Array.isArray(d.data) ? d.data[0] : d.data) || {};
  const a = raiz.analisis || raiz;
  const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []);
  // referencias.{anteriores,posteriores} y materias vienen como array de contenedores
  // de un solo elemento (p.ej. [{ anterior: [...] }]), no como el objeto directo.
  const desanidar = (contenedor, clave) => arr(contenedor).flatMap((c) => arr(c && c[clave]));
  const post = desanidar(a.referencias && a.referencias.posteriores, 'posterior');
  const ant = desanidar(a.referencias && a.referencias.anteriores, 'anterior');
  const mat = arr(a.materias).map((m) => m && m.materia).filter(Boolean);
  return {
    materias: mat.map((m) => (typeof m === 'string' ? m : m.texto)).filter(Boolean),
    notas: arr(a.notas && a.notas.nota).map((n) => (typeof n === 'string' ? n : n.texto)).filter(Boolean),
    referencias_posteriores: post.slice(0, 60).map((r) => ({
      norma: r.id_norma,
      relacion: r.relacion && (r.relacion.texto || r.relacion),
      detalle: r.texto,
    })),
    referencias_anteriores: ant.slice(0, 30).map((r) => ({
      norma: r.id_norma,
      relacion: r.relacion && (r.relacion.texto || r.relacion),
      detalle: r.texto,
    })),
    ...comprobacion,
  };
}

/** Localiza el bloque de un artículo dentro del índice. */
function localizarBloque(indice, referencia) {
  const ref = norm(referencia);
  // el BOE titula los bloques como "Art 1902" o "Artículo 24"; ambos se aceptan.
  const prefijo = /^art(iculo)?s?\.?\s*/;
  const soloNum = ref.replace(prefijo, '').trim();
  // B1: "1.902" (punto de millares, habitual citando el Código Civil: art.
  // 1902, 1544...) y "1902" (como lo titula el propio índice del BOE, SIN
  // punto) son el MISMO artículo -- probarlo tiene que ir ANTES del recorte
  // por apartado de abajo, o "1.902" acababa casando por error con el
  // bloque "Art 1" (como si 902 fuese su apartado, que no existe).
  const sinPuntoDeMiles = soloNum.replace(/\./g, '');
  // el bloque es por artículo completo: un apartado citado (24.2) se busca
  // por su número base si no hay bloque para el apartado exacto. Un punto
  // de millares real dejar SIEMPRE exactamente 3 dígitos detrás (1.902,
  // 12.345); un apartado casi nunca llega a 3 dígitos (24.2, no 24.234) --
  // así que el recorte por apartado NO se aplica cuando parece de millares,
  // para no confundir los dos casos.
  const partes = soloNum.split(/[.,]/);
  const pareceMiles = partes.length === 2 && /^\d{3}$/.test(partes[1]);
  const numBase = pareceMiles ? null : partes[0].trim();

  const candidatos = [];
  for (const b of indice) {
    const t = norm(b.titulo);
    if (b.bloque === referencia || t === ref) return { ...b, exacto: true };
    const tNum = t.replace(prefijo, '').trim();
    if (tNum === soloNum || tNum === sinPuntoDeMiles) return { ...b, exacto: true };
    if (numBase && tNum === numBase) return { ...b, exacto: numBase === soloNum };
    if (tNum.startsWith(`${soloNum} `) || (numBase && tNum.startsWith(`${numBase} `))) candidatos.push(b);
    if (t.includes(ref) && ref.length > 4) candidatos.push(b);
  }
  return candidatos.length ? { ...candidatos[0], exacto: false } : null;
}

/** Resuelve un nombre libre de norma a un identificador BOE verificado. */
// B5: un nombre reducido al tipo de norma, sin ningún otro dato (ni número, ni
// materia, ni fecha), no identifica UNA norma concreta -- "Reglamento" o "Ley"
// solos podrían ser cualquiera de miles. Antes esto se resolvía igual que
// cualquier otro título, con "coincidencia: exacta" contra lo primero que
// devolviese la búsqueda (regla 4 del proyecto: nunca inventar/afirmar de más).
const _TIPOS_NORMA_GENERICOS = new Set([
  'ley', 'leyes', 'ley organica', 'ley ordinaria',
  'decreto', 'decretos', 'real decreto', 'real decreto legislativo', 'real decreto ley',
  'decreto legislativo', 'decreto ley', 'decreto foral', 'decreto foral legislativo',
  'orden', 'ordenes', 'circular', 'circulares', 'resolucion', 'resoluciones',
  'instruccion', 'instrucciones', 'reglamento', 'reglamentos',
  'codigo', 'codigos', 'estatuto', 'estatutos', 'convenio', 'convenios',
  'norma', 'normas', 'disposicion', 'disposiciones',
]);

// B10: el "hint" que queda tras un "artículo N de..." puede ser CUALQUIER
// texto cercano del propio escrito del usuario -- "artículo 3 del contrato
// firmado con Juan Pérez" deja el hint "contrato firmado con Juan Pérez", que
// sin este filtro se mandaba tal cual a boe.es/Euskadi como búsqueda por
// título. Eso es enviar un fragmento potencialmente sensible del escrito de
// un cliente a un servicio externo, sin que el usuario lo sepa. Ahora la
// búsqueda por título SOLO se intenta si el propio texto ya menciona algún
// tipo de norma reconocible -- si no, es más probable que sea prosa del
// escrito que una cita real, y no vale la pena el riesgo.
const _PISTA_TIPO_NORMA_RE = /\b(ley|decreto|reglamento|orden|circular|resoluci[oó]n|instrucci[oó]n|c[oó]digo|estatuto|convenio|constituci[oó]n|directiva|carta\s+magna)\b/i;

// "Real Decreto-ley", "Real Decreto ley": la misma cosa al comparar rangos.
const sinGuiones = (t) => norm(t).replace(/[-\s]+/g, ' ');

// Rangos que no se pueden sustituir por otro más corto: quien cita una "Ley
// Orgánica" no cita una "Ley" con el mismo número.
function rangoEspecificoCitado(texto, numero) {
  const r = new RegExp(`\\b(ley organica|real decreto ley|real decreto legislativo) (?:(?:n|num|numero)[.º°]* )?${numero}(?!\\d)`);
  const m = r.exec(sinGuiones(texto));
  return m ? m[1] : null;
}

// La fecha que va justo detrás del número ("Ley 1/2000, de 7 de enero") es parte
// de la cita: "7 de enero", o null. Se compara siempre en local.
function fechaTrasNumero(texto, numero) {
  const t = norm(texto);
  const i = t.search(new RegExp(`(?<!\\d)${numero}(?!\\d)`));
  if (i < 0) return null;
  // El segundo "de" es opcional: hay títulos del BOE sin él ("de 29 junio").
  const f = /^ ?,? ?de (\d{1,2})[.º°]* (?:de )?([a-z]+)/.exec(t.slice(i + numero.length));
  return f && MESES_ES[f[2]] ? `${Number(f[1])} de ${f[2] === 'setiembre' ? 'septiembre' : f[2]}` : null;
}

/**
 * Elige, entre las normas que comparten un número oficial ("3/2018"), la que
 * pide el texto del usuario. Función pura (sin red), probada en test/unit.js.
 *
 * B3: por defecto la búsqueda ordena por fecha de publicación descendente y
 * antes se cogía la primera -- la más reciente, sin mirar su RANGO ni su título.
 * B12 (19/11/2026): el filtro por rango usaba "el nombre CONTIENE el rango", y
 * "Ley" está contenido en "Ley Orgánica 3/2018": pasaban las dos y ganaba la
 * ley autonómica más reciente. Ahora, entre las que encajan por rango, se queda
 * el rango MÁS ESPECÍFICO (el más largo), y después se desempata por el
 * solapamiento de palabras entre el nombre pedido y el título ("Ley 9/2007 de
 * subvenciones de Galicia" -> la que dice "subvenciones de Galicia").
 *
 * Con fecha tras el número (27/11/2026), después del rango solo quedan las que la
 * llevan tras ese número en su título; si no queda ninguna, no se elige.
 *
 * @param {string} nombre texto del usuario
 * @param {Array<{id:string,titulo:string,rango:string}>} candidatos orden por fecha desc
 * @returns {{elegido: object|null, alternativas: object[], fecha: string|null}} alternativas = empatadas
 *   con el elegido; sin elegido (la fecha citada no cuadra), todas las candidatas
 */
function elegirPorNumeroOficial(nombre, candidatos) {
  const nombreNorm = sinGuiones(nombre);
  let pool = candidatos;
  const porRango = candidatos.filter((x) => x.rango && nombreNorm.includes(sinGuiones(x.rango)));
  if (porRango.length) {
    const maxLen = Math.max(...porRango.map((x) => sinGuiones(x.rango).length));
    pool = porRango.filter((x) => sinGuiones(x.rango).length === maxLen);
  }
  const numero = /\d+\/\d{4}/.exec(nombre);
  const fecha = numero ? fechaTrasNumero(nombre, numero[0]) : null;
  if (fecha) {
    const conFecha = (x) => fechaTrasNumero(x.titulo || '', numero[0]) === fecha;
    const coinciden = pool.filter(conFecha);
    // Las de esa fecha con otro rango van delante: quizá el rango citado es el erróneo.
    if (!coinciden.length) {
      return { elegido: null, alternativas: [...candidatos.filter(conFecha), ...candidatos.filter((x) => !conFecha(x))], fecha };
    }
    pool = coinciden;
  }
  const puntos = pool.map((x) => solapamientoPalabras(nombre, x.titulo || ''));
  const mejor = Math.max(...puntos);
  const empatadas = pool.filter((_, i) => puntos[i] === mejor);
  return { elegido: empatadas[0], alternativas: empatadas.slice(1), fecha };
}

// Citas por fecha ("Orden de 4 de mayo de 2009"). Fuga corregida el 27/11/2026: lo
// que sigue a la fecha en un escrito (direcciones, nombres...) NUNCA va en una
// petición; solo se usa en local para elegir entre candidatas.
const CITA_POR_FECHA =
  '(?:Real\\s+)?(?:Orden(?:\\s+Foral)?|Resoluci[óo]n|Decreto(?:[-\\s]ley|\\s+(?:Foral(?:\\s+Legislativo)?|Legislativo))?|Ley(?:\\s+(?:Foral|Org[áa]nica))?)' +
  '\\s+de\\s+\\d{1,2}\\s+de\\s+[a-záéíóúñ]+\\s+del?\\s+\\d{4}';
const RE_CITA_POR_FECHA = new RegExp(`\\b${CITA_POR_FECHA}\\b`, 'i');
// Lo que puede preceder a la cita sin dejar de ser "una cita por fecha".
const RE_PREAMBULO_CITA = /^(?:(?:el|la)\s+)?(?:(?:citad|referid|mencionad|indicad|expresad|antedich)[oa]\s+)?$/i;
// Una cita que nombra un órgano autonómico no se resuelve con una norma que no lo nombre.
const _RE_ORGANO_AUTONOMICO = /\b(?:consejer[oa]s?|consejer[ií]a|conseller[ao]?|conseller[ií]a|conselleir[oa]|lehendakari|gobierno vasco|bopv)(?![a-záéíóúñ])/i;

// Palabras que no identifican una norma: no sirven para elegir entre candidatas.
const _PALABRAS_SIN_PESO_RE = /\b(?:orden|resoluci[oó]n|decreto|ley|sobre|aprueban?|regulan?|establecen?|modifican?|disponen?|dicta|publica|relativ[oa]|mediante|seg[uú]n|conforme|dich[oa]|citad[oa]|referid[oa]|mencionad[oa]|indicad[oa]|expresad[oa]|antedich[oa])(?![a-záéíóúñ])/gi;

/**
 * La única candidata de la que no hay duda, o null. `resto` es lo citado además
 * de la fecha: sin nada con que comparar, vale solo si hay una candidata; si
 * hay algo, tiene que compartir con el título más palabras que ninguna otra.
 */
function elegirSinDuda(resto, candidatas, titulo) {
  const util = (t) => String(t || '').replace(_PALABRAS_SIN_PESO_RE, ' ');
  const pedido = util(resto);
  if (!solapamientoPalabras(resto, resto)) return candidatas.length === 1 ? candidatas[0] : null;
  const puntos = candidatas.map((x) => solapamientoPalabras(pedido, util(titulo(x))));
  const mejor = Math.max(0, ...puntos);
  const empatadas = candidatas.filter((_, i) => puntos[i] === mejor);
  return mejor > 0 && empatadas.length === 1 ? empatadas[0] : null;
}

/**
 * Busca en el BOE solo `consulta` (como mucho, hasta la fecha) y elige en local
 * con `resto` (lo que seguía a la fecha). Solo resuelve si no hay duda: una
 * única candidata sin más datos, o una única con más palabras compartidas.
 * La búsqueda por título del BOE encuentra la frase en cualquier parte, así que
 * con `anclada` el título tiene que empezar por la cita (caso real: "Ley de 8 de
 * junio de 1957" devolvía primero una Instrucción de 2025 que la menciona).
 */
async function resolverNormaPorFecha(consulta, resto, anclada) {
  const q = norm(consulta);
  const empieza = (titulo) => {
    const t = norm(titulo).replace(/^real (?=decreto)/, '');
    const inicio = q.replace(/^real (?=decreto)/, '');
    return t.startsWith(inicio) && !/^\d/.test(t.slice(inicio.length));
  };
  const conOrgano = _RE_ORGANO_AUTONOMICO.test(resto);
  const candidatas = (await buscarNormas({ titulo: consulta, limite: 50 })).filter(
    (x) => (!anclada || empieza(x.titulo || '')) && (!conOrgano || _RE_ORGANO_AUTONOMICO.test(x.titulo || ''))
  );
  return elegirSinDuda(resto, candidatas, (x) => String(x.titulo || '').replace(RE_CITA_POR_FECHA, ' '));
}

// Cuántas candidatas se piden por título y cuántas se enseñan cuando hay duda.
const LIMITE_TITULO = 50;
const MAX_ALTERNATIVAS = 10;
const _IDENTIFICACION_TITULO_RE =
  /^(real decreto legislativo|real decreto-ley|real decreto|decreto foral legislativo|decreto legislativo|decreto foral|decreto-ley|decreto|ley organica|ley foral|ley|orden|resolucion|instruccion|circular)(?: [a-z0-9/-]*\d+\/\d{4})?,? de \d{1,2} de [a-z]+(?:,? (?:de )?\d{4})?,? (.*)$/;

/**
 * ¿El título dice que la norma ES la pedida (así se llama, o es la que la
 * aprueba)? Mencionarla, modificarla, desarrollarla o llamarse parecido ("...de
 * Montes de Aragón", "el anexo cuarto del Reglamento Notarial") no cuenta.
 */
function seLlama(titulo, pedido) {
  const t = norm(titulo).replace(/\.$/, '');
  if (t === pedido) return true;
  // "Ley del Notariado de 28 de mayo de 1862", "Orden ABC/1/2015, de 2 de enero, ..."
  if (t.startsWith(pedido) && /^,? de \d{1,2} de [a-z]+/.test(t.slice(pedido.length))) return true;
  const m = _IDENTIFICACION_TITULO_RE.exec(t);
  if (!m) return false;
  const [, rango, resto] = m;
  const nombres = [];
  if (/^del? /.test(resto)) {
    nombres.push(`${rango} ${resto}`); // "Ley 29/1985, de 2 de agosto, de Aguas"
    const suelto = resto.replace(/^(?:del|de la|de) /, ''); // "..., del Estatuto del trabajo autónomo"
    if (/^(?:estatuto|reglamento|codigo|texto refundido) /.test(suelto)) nombres.push(suelto);
  }
  const aprueba = /^por (?:el|la) que se (?:aprueba|publica)(?:,? con caracter definitivo,?)?(?: el| la)? (.+)$/.exec(resto);
  if (aprueba) nombres.push(aprueba[1], aprueba[1].replace(/^texto (?:refundido|articulado) (?:de la|del|de) /, ''));
  return nombres.includes(pedido);
}

/**
 * Elige entre los resultados de una búsqueda por título. Función pura, probada
 * en test/unit.js. Antes se cogía el primero (el más reciente): "Ley de Aguas"
 * daba una ley sobre la sequía y "Ley de Montes" una norma de Aragón (27/11/2026).
 * Solo elige si una única candidata se llama así; si esa tiene la vigencia
 * agotada y hay otras, o la lista viene cortada, tampoco.
 * @returns {{elegido: object|null, alternativas: object[]}} sin elegido, alternativas = las que hay que mirar
 */
function elegirPorTitulo(nombre, candidatos) {
  const pedido = norm(nombre).replace(/^(?:el|la) /, '').replace(/[\s.,:;]+$/, '');
  const exactas = candidatos.filter((x) => seLlama(x.titulo || '', pedido));
  const unica = exactas.length === 1 && candidatos.length < LIMITE_TITULO && !(exactas[0].vigencia_agotada && candidatos.length > 1);
  if (unica) return { elegido: exactas[0], alternativas: [] };
  // Un nombre con número que ningún título lleva como propio solo está mencionado.
  if (!exactas.length && /\d+\/\d{4}/.test(pedido)) return { elegido: null, alternativas: [] };
  return { elegido: null, alternativas: [...exactas, ...candidatos.filter((x) => !exactas.includes(x))] };
}

const resumenCandidata = (x) => ({
  id: x.id, titulo: x.titulo, rango: x.rango, fecha_publicacion: x.fecha_publicacion,
  vigencia_agotada: x.vigencia_agotada, url: x.url, eli: x.eli,
});

/** Resultado de resolverNorma cuando hay candidatas pero ninguna se puede dar por la citada: sin `id`. */
function sinElegir(origen, candidatas, motivo) {
  const total = candidatas.length;
  return {
    ambigua: true,
    origen,
    total_coincidencias: total,
    alternativas: candidatas.slice(0, MAX_ALTERNATIVAS).map(resumenCandidata),
    aviso_ambiguedad:
      `${motivo} No elijo ninguna: indica el rango, el número y año, la fecha o el identificador BOE.` +
      (total > MAX_ALTERNATIVAS ? ` Se listan ${MAX_ALTERNATIVAS} de ${total}${total >= LIMITE_TITULO ? ' (puede haber más)' : ''}.` : ''),
  };
}

/**
 * Con duda no hay `id`: el resultado lleva `ambigua: true` y `alternativas`.
 * (Por número oficial, un empate sí devuelve ficha -la más reciente- además de
 * `ambigua`; verificarCita tampoco la da por buena.)
 * @param {string} nombre lo citado: lo único que puede ir en la búsqueda por título
 * @param {string} [contexto] texto del escrito alrededor de la cita: se mira en
 *   local (número oficial, atajo, desempate); nunca se envía como texto.
 */
async function resolverNorma(nombre, contexto) {
  // B2: si el propio nombre ya trae un número oficial explícito ("Ley 42/2015,
  // de reforma de la Ley de Enjuiciamiento Civil"), esa es la referencia
  // INEQUÍVOCA a la norma citada -- tiene que ganar a un atajo por alias
  // ("Ley de Enjuiciamiento Civil" -> LEC) que solo aparece ahí de forma
  // descriptiva, de paso. Antes el atajo se probaba primero y "ganaba" siempre
  // que hiciese match, aunque el número presente en el mismo texto apuntase a
  // otra norma distinta (la que reforma, no la reformada).
  // Con una cita por fecha, lo que sigue puede nombrar OTRA norma: no se mira.
  const local = contexto && !RE_CITA_POR_FECHA.test(nombre) ? contexto : nombre;
  const numero = String(local).match(/(\d+\/\d{4})/);
  if (numero) {
    // B12 (19/11/2026): el límite era 5 y dejaba fuera la norma buscada cuando
    // el mismo número lo comparten varias (la Ley Orgánica 1/1996 era la 8.ª de
    // 9 resultados). Se pide el máximo que admite la API (50).
    const r = await buscarNormas({ numero_oficial: numero[1], limite: 50 });
    if (r.length) {
      const rango = rangoEspecificoCitado(local, numero[1]);
      if (rango && !r.some((x) => sinGuiones(x.rango) === rango)) {
        return sinElegir(`búsqueda por número oficial ${numero[1]}`, r,
          `Hay normas con el número oficial ${numero[1]}, pero ninguna de las halladas tiene el rango citado («${rango}»).`);
      }
      const { elegido, alternativas, fecha } = elegirPorNumeroOficial(local, r);
      const origen = `búsqueda por número oficial ${numero[1]}${fecha ? ` y fecha (${fecha})` : ''}`;
      if (!elegido) {
        return sinElegir(origen, alternativas,
          `Hay normas con el número oficial ${numero[1]}, pero ninguna del rango citado figura con la fecha «${fecha}» en su título: comprueba la cita.`);
      }
      const ficha = await fichaNorma(elegido.id);
      const res = { ...ficha, origen };
      // Regla 4: si tras rango y título siguen empatadas varias normas, no se
      // finge certeza -- se dice y se listan las demás.
      if (alternativas.length) {
        res.ambigua = true;
        res.total_coincidencias = alternativas.length + 1;
        res.alternativas = alternativas.map(resumenCandidata);
        res.aviso_ambiguedad =
          `Hay ${alternativas.length + 1} normas con el número oficial ${numero[1]} que encajan igual con lo pedido; se devuelve la más reciente. ` +
          'Añade el rango completo, el título o la comunidad autónoma para fijar cuál es.';
      }
      return res;
    }
  }
  const atajo = buscarAtajo(local);
  if (atajo) {
    try {
      const ficha = await fichaNorma(atajo.id);
      return { ...ficha, origen: `atajo (${atajo.via})` };
    } catch (e) {
      log(`[aviso] atajo caducado para "${atajo.via}" -> ${atajo.id}: ${e.message}`);
    }
  }
  const limpio = String(nombre).replace(/^(de\s+l[ao]s?\s+|del\s+|de\s+)/i, '').trim();
  if (limpio.length > 3 && !_TIPOS_NORMA_GENERICOS.has(norm(limpio)) && _PISTA_TIPO_NORMA_RE.test(limpio)) {
    const fecha = RE_CITA_POR_FECHA.exec(limpio);
    const anclada = Boolean(fecha) && RE_PREAMBULO_CITA.test(limpio.slice(0, fecha.index));
    const resto = fecha ? limpio.slice(fecha.index + fecha[0].length) : '';
    let elegida = null;
    if (fecha && (anclada || resto.trim())) {
      const consulta = limpio.slice(anclada ? fecha.index : 0, fecha.index + fecha[0].length).replace(/\bdel(?=\s+\d{4}$)/i, 'de');
      const enContexto = contexto ? RE_CITA_POR_FECHA.exec(contexto) : null;
      const local = enContexto ? contexto.slice(enContexto.index + enContexto[0].length) : resto;
      elegida = await resolverNormaPorFecha(consulta, local, anclada);
    } else {
      const r = elegirPorTitulo(limpio, await buscarNormas({ titulo: limpio, limite: LIMITE_TITULO }));
      if (!r.elegido && r.alternativas.length) {
        return sinElegir('búsqueda por título', r.alternativas,
          `La búsqueda por título «${limpio}» devuelve ${r.alternativas.length} norma(s) y no se puede saber sin duda cuál es la citada.`);
      }
      elegida = r.elegido;
    }
    if (elegida) return { ...(await fichaNorma(elegida.id)), origen: 'búsqueda por título' };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Fuentes autonómicas — País Vasco (Open Data Euskadi / BOPV)         */
/* ------------------------------------------------------------------ */

// Aviso del BOE consolidado (compartido por la extensión MCP y la app de escritorio).
const AVISO =
  'Texto consolidado del BOE, sin valor oficial: solo lo tiene el texto publicado en el diario oficial (art. 3.1 RD 181/2008). Para efectos jurídicos debe consultarse la publicación oficial.';

const AVISO_EUSKADI =
  'Datos de Open Data Euskadi (Gobierno Vasco), licencia CC BY 4.0 — fuente distinta del BOE. Para efectos jurídicos, usa el PDF/EPUB oficial enlazado en "descargas", no este texto reconstruido de la API.';

// Las fechas de la API llegan en UTC pero representan medianoche LOCAL de Madrid
// (p.ej. "2024-06-30T22:00:00Z" = 1 de julio en Madrid). Cortar el ISO a lo bruto
// se queda un día antes en CEST (y a veces también en CET); hay que convertir de
// verdad a la fecha del calendario de Madrid, no fiarse del literal UTC.
const FMT_FECHA_MADRID = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });
function fechaEuskadiISO(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return isNaN(d) ? null : FMT_FECHA_MADRID.format(d);
}

function euskadiATexto(act) {
  const ficha = {
    id: act.id,
    titulo: act.name,
    rango: act.normativeRange,
    vigencia: act.state,
    ambito_territorial: act.territorialScope,
    fecha_publicacion: fechaEuskadiISO(act.publishDate),
    fecha_disposicion: fechaEuskadiISO(act.disposalDate),
    organo: act.issuingBody,
    departamento: act.department,
    seccion: act.section,
    materias: (act.themes || []).map((t) => t.name).filter(Boolean),
    url: (act._links && act._links.self && act._links.self.href) || act.mainEntityOfPage || null,
    descargas: (act.downloadable || []).map((d) => ({ formato: d.format, url: d.url })),
  };
  return ficha;
}

/**
 * Busca actos administrativos del BOPV por año (obligatorio) y, opcionalmente,
 * mes. La API no ofrece búsqueda por texto ni por título en servidor — a
 * diferencia de boe_buscar_normas — así que si se pide `texto`, el filtrado
 * es local sobre la página descargada (no exhaustivo: solo lo que entra en
 * `limite`/`offset`). Hay que decírselo siempre a quien use la herramienta.
 */
async function buscarNormativaEuskadi(p) {
  const anio = Number(p.anio) || new Date().getFullYear();
  const limite = Math.min(Math.max(Number(p.limite) || 10, 1), 50);
  const pagina = Math.max(Number(p.pagina) || 1, 1);
  let reqPath = `/bopv/administrative-acts/${anio}`;
  if (p.mes) reqPath += `/${Number(p.mes)}`;
  reqPath += `?currentPage=${pagina}&itemsOfPage=${limite}&lang=SPANISH`;

  const data = await apiJSON(reqPath, BUSQUEDA_TTL_MS, EUSKADI_HOST);
  let items = Array.isArray(data.items) ? data.items : [];
  let filtradoLocal = false;
  if (p.texto) {
    const q = norm(p.texto);
    items = items.filter(
      (a) => norm(a.name).includes(q) || (a.themes || []).some((t) => norm(t.name).includes(q))
    );
    filtradoLocal = true;
  }
  return {
    totalItemsPeriodo: data.totalItems,
    totalPaginas: data.totalPages,
    pagina: data.currentPage,
    filtradoLocalPorTexto: filtradoLocal,
    normas: items.map(euskadiATexto),
  };
}

/** Ficha + texto completo de un acto del BOPV, a partir de su id "AAAA/MM/N". */
async function textoNormativaEuskadi(id) {
  const partes = String(id || '').split('/');
  if (partes.length !== 3) throw new Error('id debe tener el formato "AAAA/MM/N" (año/mes/número de orden), tal como lo devuelve euskadi_buscar_normativa.');
  const [anio, mes, numOrden] = partes;
  const reqPath = `/bopv/administrative-acts/${Number(anio)}/${Number(mes)}/${numOrden}?lang=SPANISH`;
  const act = await apiJSON(reqPath, FICHA_TTL_MS, EUSKADI_HOST);
  const ficha = euskadiATexto(act);
  ficha.texto = act.text ? xmlATexto(act.text.content) : null;
  const enlaces = (act._links) || {};
  ficha.referencias_anteriores = (enlaces.previousReferences || []).map((r) => ({ tipo: r.type, titulo: r.name, url: r.href }));
  ficha.referencias_posteriores = (enlaces.followingReferences || []).map((r) => ({ tipo: r.type, titulo: r.name, url: r.href }));
  return ficha;
}

/* ------------------------------------------------------------------ */
/* Fuentes propias del BOE — Tribunal Constitucional (vía Sumario)     */
/*                                                                      */
/* Las sentencias del TC se publican en el BOE por mandato de su Ley   */
/* Orgánica, pero NO están en "legislación consolidada" (no son normas */
/* que se consoliden: son documentos de una sola vez). Se descubren    */
/* día a día con la API del Sumario del BOE y se leen con el mismo     */
/* endpoint /diario_boe/xml.php que ya usa este servidor para el texto */
/* de las leyes — mismo host, mismas condiciones de reutilización del  */
/* BOE, sin depender del CENDOJ ni de su Reglamento 3/2010 (que rige   */
/* la base de datos general de jurisprudencia, una fuente distinta y   */
/* deliberadamente excluida de este conector — ver CLAUDE.md).         */
/* ------------------------------------------------------------------ */

const SUMARIO_PATH = '/datosabiertos/api/boe/sumario';
const SUMARIO_TTL_MS = 30 * 24 * 60 * 60 * 1000; // un sumario ya publicado no cambia nunca
const TC_SECCION_CODIGO = 'T';
const AVISO_TC = 'Texto del BOE tal como se publicó (diario oficial), reconstruido desde su versión HTML/XML — no es la edición en PDF, que es la única con valor oficial y auténtico. Para efectos jurídicos, usa el PDF enlazado en "url_pdf".';

function fechaAAAAMMDD(f) {
  return String(f || '').replace(/-/g, '');
}

// Hallazgo de gravedad baja (revisión 21/09/2026): una fecha con formato
// correcto pero IMPOSIBLE ("20240230", 30 de febrero) pasaba la comprobación
// `/^\d{8}$/` sin problema, y `new Date(...)` la normaliza en silencio (la
// "redondea" al 1 de marzo) en vez de fallar -- la búsqueda seguía adelante
// con una fecha DISTINTA a la pedida, sin avisar de nada, en vez de dar un
// error claro. Se valida por ida y vuelta: si el día/mes/año que devuelve el
// propio `Date` no coincide con lo que se le pidió, es que no era una fecha
// real.
function fechaCalendarioValida(f) {
  if (!/^\d{8}$/.test(f)) return false;
  const anio = Number(f.slice(0, 4));
  const mes = Number(f.slice(4, 6));
  const dia = Number(f.slice(6, 8));
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

/** Recoge recursivamente los <item> de un nodo del sumario, estén bajo <epigrafe> o directos. */
function itemsDelNodo(nodo, out) {
  if (!nodo) return;
  if (nodo.item) {
    const items = Array.isArray(nodo.item) ? nodo.item : [nodo.item];
    out.push(...items);
  }
  if (nodo.epigrafe) {
    const epigrafes = Array.isArray(nodo.epigrafe) ? nodo.epigrafe : [nodo.epigrafe];
    for (const ep of epigrafes) itemsDelNodo(ep, out);
  }
}

/** Extrae las sentencias/autos del Tribunal Constitucional del sumario de un día. */
function itemsTCDelSumario(sumario) {
  const out = [];
  if (!sumario) return out;
  const diarios = Array.isArray(sumario.diario) ? sumario.diario : [sumario.diario].filter(Boolean);
  for (const diario of diarios) {
    if (!diario) continue;
    const secciones = Array.isArray(diario.seccion) ? diario.seccion : [diario.seccion].filter(Boolean);
    const tc = secciones.find((s) => s && s.codigo === TC_SECCION_CODIGO);
    if (!tc || !tc.departamento) continue;
    const departamentos = Array.isArray(tc.departamento) ? tc.departamento : [tc.departamento];
    for (const dep of departamentos) {
      const items = [];
      itemsDelNodo(dep.texto, items);
      for (const it of items) {
        out.push({ id: it.identificador, titulo: it.titulo, url: it.url_html || null });
      }
    }
  }
  return out;
}

/**
 * Busca sentencias del TC publicadas entre dos fechas (máx. 31 días: el
 * Sumario del BOE no admite búsqueda por texto, solo navegación día a día,
 * igual que la limitación ya conocida del BOPV). `texto`, si se da, filtra
 * localmente sobre los títulos ya recogidos — no es una búsqueda exhaustiva.
 */
async function buscarSentenciasTC(p) {
  const desde = fechaAAAAMMDD(p.fecha_desde);
  const hasta = fechaAAAAMMDD(p.fecha_hasta) || desde;
  if (!/^\d{8}$/.test(desde) || !/^\d{8}$/.test(hasta)) {
    throw new Error('fecha_desde (y fecha_hasta, si se da) deben tener formato AAAAMMDD o AAAA-MM-DD.');
  }
  if (!fechaCalendarioValida(desde)) throw new Error(`fecha_desde no es una fecha real: ${p.fecha_desde}`);
  if (!fechaCalendarioValida(hasta)) throw new Error(`fecha_hasta no es una fecha real: ${p.fecha_hasta}`);
  const iso = (f) => `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}`;
  const d0 = new Date(iso(desde));
  const d1 = new Date(iso(hasta));
  const dias = Math.round((d1 - d0) / 86400000) + 1;
  if (!(dias > 0)) throw new Error('fecha_hasta debe ser igual o posterior a fecha_desde.');
  if (dias > 31) throw new Error('El rango entre fecha_desde y fecha_hasta no puede superar 31 días (navegación día a día, sin búsqueda por texto en el servidor).');

  const resultados = [];
  for (let i = 0; i < dias; i++) {
    const f = new Date(d0.getTime() + i * 86400000);
    const fStr = f.toISOString().slice(0, 10).replace(/-/g, '');
    let data;
    try {
      data = await apiJSON(`${SUMARIO_PATH}/${fStr}`, SUMARIO_TTL_MS, BASE_HOST);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) continue; // sin BOE ese día (domingo, festivo...)
      throw e;
    }
    const sumario = data && data.data && data.data.sumario;
    itemsTCDelSumario(sumario).forEach((it) => resultados.push({ ...it, fecha_publicacion: iso(fStr) }));
  }

  let filtradoLocal = false;
  let items = resultados;
  if (p.texto) {
    const q = norm(p.texto);
    items = items.filter((it) => norm(it.titulo).includes(q));
    filtradoLocal = true;
  }
  const limite = Math.min(Math.max(Number(p.limite) || 20, 1), 100);
  return { diasRevisados: dias, encontradas: items.length, filtradoLocalPorTexto: filtradoLocal, sentencias: items.slice(0, limite) };
}

function tagSimple(xml, nombre) {
  const m = new RegExp(`<${nombre}(?:\\s[^>]*)?>([\\s\\S]*?)</${nombre}>`, 'i').exec(xml);
  return m ? decodeEntities(m[1]).trim() || null : null;
}

/** Ficha, análisis y texto completo de una sentencia del TC a partir de su BOE-A-AAAA-N. */
async function textoSentenciaTC(id) {
  const xml = await apiXML(`/diario_boe/xml.php?id=${encodeURIComponent(id)}`);

  const materias = [];
  const reMateria = /<materia\b[^>]*>([\s\S]*?)<\/materia>/gi;
  let m;
  while ((m = reMateria.exec(xml))) materias.push(decodeEntities(m[1]).trim());

  const referencias = [];
  const reAnterior = /<anterior\s+([^>]*)>([\s\S]*?)<\/anterior>/gi;
  while ((m = reAnterior.exec(xml))) {
    const attrs = atributos(m[1]);
    referencias.push({
      norma: attrs.referencia,
      relacion: tagSimple(m[2], 'palabra'),
      detalle: tagSimple(m[2], 'texto'),
    });
  }

  // Los <texto> del cuerpo (antecedentes, fundamentos, fallo, votos particulares)
  // van FUERA de <analisis>, a continuación. Dentro de <analisis><referencias> hay
  // también etiquetas <texto> (el detalle de cada referencia) que no son el cuerpo:
  // hay que buscar solo después de que cierre </analisis>, o se mezclan las dos cosas.
  const cuerpo = xml.split('</analisis>').pop();
  const textos = [];
  const reTexto = /<texto>([\s\S]*?)<\/texto>/gi;
  while ((m = reTexto.exec(cuerpo))) textos.push(xmlATexto(m[1]));

  return {
    id: tagSimple(xml, 'identificador') || id,
    titulo: tagSimple(xml, 'titulo'),
    rango: tagSimple(xml, 'rango'),
    organo: tagSimple(xml, 'departamento'),
    numero_oficial: tagSimple(xml, 'numero_oficial'),
    fecha_disposicion: fmtFecha(tagSimple(xml, 'fecha_disposicion')),
    fecha_publicacion: fmtFecha(tagSimple(xml, 'fecha_publicacion')),
    url: `https://www.boe.es/diario_boe/txt.php?id=${encodeURIComponent(id)}`,
    url_pdf: tagSimple(xml, 'url_pdf'),
    materias,
    referencias_a_normas_anteriores: referencias,
    texto: textos.join('\n\n').trim() || null,
  };
}

/* ------------------------------------------------------------------ */
/* BOE — BORME (Boletín Oficial del Registro Mercantil)                */
/*                                                                      */
/* Mismo host (www.boe.es) y mismas condiciones de reutilización que el */
/* BOE (licencia tipo de 27/06/2024, que cita el BORME expresamente).   */
/* Comprobado en vivo el 18/10/2026 (docs/estudio-borme-boletines-      */
/* provinciales.md): API del sumario diario (desde 2009) y el mismo     */
/* /diario_borme/xml.php por documento. Sin búsqueda por texto en el    */
/* servidor: se recorre día a día, como con el TC.                      */
/*                                                                      */
/* NO es legislación: son actos inscritos y anuncios de empresas, con   */
/* DATOS PERSONALES (administradores, apoderados, socios únicos...)     */
/* publicados por mandato legal. Minimización, decidida por José Luis   */
/* el 18/10/2026 (índice alfabético aprobado el mismo día):             */
/*  - solo búsqueda por DENOMINACIÓN de la empresa, que se compara con  */
/*    la cabecera de cada acto o con el título del anuncio, nunca con   */
/*    el cuerpo (donde van los nombres de personas);                    */
/*  - rango de 31 días como máximo; la Sección Primera (un documento    */
/*    por provincia) en toda España a través del índice alfabético de   */
/*    sociedades del día, o solo en la provincia indicada;              */
/*  - se devuelven solo los actos de la empresa buscada, nunca el       */
/*    documento entero de una provincia;                                */
/*  - el sumario y el índice (sin nombres de personas) van a la caché  */
/*    de disco; los actos y anuncios, solo a la de memoria (apiXML).    */
/* ------------------------------------------------------------------ */

const BORME_SUMARIO_PATH = '/datosabiertos/api/borme/sumario';
const BORME_XML_PATH = '/diario_borme/xml.php';
const BORME_PRIMER_DIA = '20090101'; // sumarios disponibles desde enero de 2009 (FAQ de la API)
const FUENTE_BORME = 'BOE · BORME (Boletín Oficial del Registro Mercantil)';
const TIPO_BORME = 'actos y anuncios del Registro Mercantil, no legislación';
const CITA_BORME = 'Basado en datos de la Agencia Estatal Boletín Oficial del Estado (https://www.boe.es)';
const AVISO_BORME =
  'Texto del BORME reconstruido desde su versión XML, sin valor oficial: solo la edición en PDF firmada electrónicamente tiene carácter oficial y auténtico (RD 1979/2008); para efectos jurídicos, usa el PDF enlazado en "url_pdf". ' +
  'Contiene datos personales publicados por mandato legal para la publicidad mercantil: úsalos solo para esa finalidad, con pleno respeto al RGPD y a la LOPDGDD, y nunca para perfilar a personas. ' +
  CITA_BORME + '.';
const RE_ID_BORME = /^BORME-([ABC])-(\d{4})-(\d{1,6})(?:-(\d{2}))?$/;

// Códigos de provincia del INE: son el sufijo de los documentos de la Sección
// Primera (BORME-A-2026-200-28 = Madrid). Comprobado contra los sumarios reales
// de junio-octubre de 2026; el 99 es el índice alfabético del día, no una provincia.
const PROVINCIAS_BORME = {
  '01': ['Araba/Álava', 'alava', 'araba'], '02': ['Albacete'], '03': ['Alicante/Alacant', 'alicante', 'alacant'],
  '04': ['Almería'], '05': ['Ávila'], '06': ['Badajoz'], '07': ['Illes Balears', 'baleares', 'islas baleares', 'balears'],
  '08': ['Barcelona'], '09': ['Burgos'], '10': ['Cáceres'], '11': ['Cádiz'], '12': ['Castellón/Castelló', 'castellon', 'castello'],
  '13': ['Ciudad Real'], '14': ['Córdoba'], '15': ['A Coruña', 'la coruna', 'coruna'], '16': ['Cuenca'],
  '17': ['Girona', 'gerona'], '18': ['Granada'], '19': ['Guadalajara'], '20': ['Gipuzkoa', 'guipuzcoa'], '21': ['Huelva'],
  '22': ['Huesca'], '23': ['Jaén'], '24': ['León'], '25': ['Lleida', 'lerida'], '26': ['La Rioja', 'rioja'], '27': ['Lugo'],
  '28': ['Madrid'], '29': ['Málaga'], '30': ['Murcia'], '31': ['Navarra'], '32': ['Ourense', 'orense'], '33': ['Asturias'],
  '34': ['Palencia'], '35': ['Las Palmas'], '36': ['Pontevedra'], '37': ['Salamanca'], '38': ['Santa Cruz de Tenerife', 'tenerife'],
  '39': ['Cantabria'], '40': ['Segovia'], '41': ['Sevilla'], '42': ['Soria'], '43': ['Tarragona'], '44': ['Teruel'],
  '45': ['Toledo'], '46': ['Valencia/València', 'valencia'], '47': ['Valladolid'], '48': ['Bizkaia', 'vizcaya'],
  '49': ['Zamora'], '50': ['Zaragoza'], '51': ['Ceuta'], '52': ['Melilla'],
};

/** Provincia por código INE ("28", 28) o por nombre ("Vizcaya", "A Coruña"). null si no la reconoce. */
function provinciaBorme(v) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim();
  if (/^\d{1,2}$/.test(s)) {
    const cod = s.padStart(2, '0');
    return PROVINCIAS_BORME[cod] ? { codigo: cod, nombre: PROVINCIAS_BORME[cod][0] } : null;
  }
  const q = norm(s);
  for (const [cod, nombres] of Object.entries(PROVINCIAS_BORME)) {
    if (nombres.some((n) => norm(n) === q)) return { codigo: cod, nombre: nombres[0] };
  }
  return null;
}

// Formas sociales que no distinguen a una empresa de otra: se quitan de la
// consulta ("Talgo, S.A." busca "Talgo"), nunca de la denominación publicada.
const FORMAS_SOCIALES = new Set(['s', 'a', 'l', 'u', 'p', 'sa', 'sl', 'slu', 'sau', 'slp', 'sll', 'sal', 'scp', 'sociedad', 'limitada', 'anonima', 'unipersonal', 'profesional', 'laboral']);

function palabrasDenominacion(s) {
  return norm(s).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
}

/** Palabras de la consulta sin la forma social. Vacío si no queda nada útil. */
function consultaDenominacion(q) {
  const p = palabrasDenominacion(q);
  let fin = p.length;
  while (fin > 0 && FORMAS_SOCIALES.has(p[fin - 1])) fin--;
  const out = p.slice(0, fin);
  return out.join('').length >= 3 ? out : [];
}

/** ¿Aparecen las palabras de la consulta, seguidas y en orden, en la denominación? */
function coincideDenominacion(denominacion, consulta) {
  const d = palabrasDenominacion(denominacion);
  if (!consulta.length || consulta.length > d.length) return false;
  for (let i = 0; i + consulta.length <= d.length; i++) {
    if (consulta.every((w, j) => d[i + j] === w)) return true;
  }
  return false;
}

/** Valida un rango de fechas del BORME y devuelve los días (AAAAMMDD), como en el TC. */
function diasRangoBorme(fechaDesde, fechaHasta) {
  const desde = fechaAAAAMMDD(fechaDesde);
  const hasta = fechaAAAAMMDD(fechaHasta) || desde;
  if (!/^\d{8}$/.test(desde) || !/^\d{8}$/.test(hasta)) {
    throw new Error('fecha_desde (y fecha_hasta, si se da) deben tener formato AAAAMMDD o AAAA-MM-DD.');
  }
  if (!fechaCalendarioValida(desde)) throw new Error(`fecha_desde no es una fecha real: ${fechaDesde}`);
  if (!fechaCalendarioValida(hasta)) throw new Error(`fecha_hasta no es una fecha real: ${fechaHasta}`);
  if (desde < BORME_PRIMER_DIA) throw new Error('La API del BORME solo tiene sumarios desde el 1 de enero de 2009.');
  const iso = (f) => `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}`;
  const d0 = new Date(iso(desde));
  const total = Math.round((new Date(iso(hasta)) - d0) / 86400000) + 1;
  if (!(total > 0)) throw new Error('fecha_hasta debe ser igual o posterior a fecha_desde.');
  if (total > 31) throw new Error('El rango entre fecha_desde y fecha_hasta no puede superar 31 días (el BORME se recorre día a día, sin búsqueda por texto en el servidor).');
  const dias = [];
  for (let i = 0; i < total; i++) dias.push(new Date(d0.getTime() + i * 86400000).toISOString().slice(0, 10).replace(/-/g, ''));
  return dias;
}

const comoLista = (v) => (Array.isArray(v) ? v : v ? [v] : []);

/**
 * Documentos de un sumario del BORME: [{seccion, seccion_nombre, apartado, id, titulo,
 * url, url_xml, url_pdf, pagina_inicial, pagina_final}]. Sección A y B: uno por
 * provincia (más el índice alfabético, -99); sección C: uno por anuncio.
 */
function documentosSumarioBorme(sumario) {
  const out = [];
  if (!sumario) return out;
  for (const diario of comoLista(sumario.diario)) {
    for (const sec of comoLista(diario && diario.seccion)) {
      if (!sec) continue;
      const nodos = sec.apartado ? comoLista(sec.apartado) : [sec];
      for (const nodo of nodos) {
        for (const it of comoLista(nodo.item)) {
          const pdf = it.url_pdf || {};
          out.push({
            seccion: sec.codigo,
            seccion_nombre: sec.nombre || null,
            apartado: sec.apartado ? nodo.nombre || null : null,
            id: it.identificador,
            titulo: it.titulo || null,
            url: it.url_html || null,
            url_xml: it.url_xml || null,
            url_pdf: typeof pdf === 'string' ? pdf : pdf.texto || null,
            pagina_inicial: pdf.pagina_inicial || null,
            pagina_final: pdf.pagina_final || null,
          });
        }
      }
    }
  }
  return out;
}

function fechaActualizacionBorme(xml) {
  const m = /<documento\b[^>]*\bfecha_actualizacion="(\d{8})T(\d{2})(\d{2})(\d{2})Z"/.exec(xml);
  return m ? `${m[1].slice(0, 4)}-${m[1].slice(4, 6)}-${m[1].slice(6, 8)}T${m[2]}:${m[3]}:${m[4]}Z` : null;
}

/** Metadatos de un documento XML del BORME (cualquier sección). */
function metadatosBorme(xml) {
  const sec = /<seccion\s+codigo="([^"]*)"\s*>([\s\S]*?)<\/seccion>/i.exec(xml);
  return {
    id: tagSimple(xml, 'identificador'),
    titulo: tagSimple(xml, 'titulo'),
    seccion: sec ? sec[1] : null,
    seccion_nombre: sec ? decodeEntities(sec[2]).trim() : null,
    apartado: tagSimple(xml, 'departamento'),
    id_anuncio: tagSimple(xml, 'id_anuncio'),
    diario_numero: tagSimple(xml, 'diario_numero'),
    fecha_publicacion: fmtFecha(tagSimple(xml, 'fecha_publicacion')),
    pagina_inicial: tagSimple(xml, 'pagina_inicial'),
    pagina_final: tagSimple(xml, 'pagina_final'),
    url_pdf: tagSimple(xml, 'url_pdf'),
    fecha_actualizacion: fechaActualizacionBorme(xml),
  };
}

/**
 * Actos de un documento de la Sección Primera (A o B). Cada acto empieza con
 * `<p class="articulo">NÚMERO - DENOMINACIÓN.</p>` y sigue con sus párrafos;
 * en la B, un `<p class="centro_redonda">` encabeza cada tipo de acto.
 */
function actosDocumentoBorme(xml) {
  const cuerpo = (/<texto>([\s\S]*?)<\/texto>/i.exec(xml) || [])[1] || '';
  const actos = [];
  let epigrafe = null;
  let actual = null;
  const reP = /<p\s+class="([^"]*)"\s*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = reP.exec(cuerpo))) {
    const clase = m[1];
    const texto = xmlATexto(m[2]).replace(/\s+/g, ' ').trim();
    if (clase === 'centro_redonda') {
      epigrafe = texto;
      actual = null;
    } else if (clase === 'articulo') {
      const c = /^(\d+)\s*-\s*([\s\S]+)$/.exec(texto);
      let denominacion = c ? c[2] : texto;
      const fechaActo = / \((\d{2}\/\d{2}\/\d{4})\)$/.exec(denominacion);
      if (fechaActo) denominacion = denominacion.slice(0, fechaActo.index);
      actual = {
        numero: c ? c[1] : null,
        denominacion: denominacion.trim(),
        tipo: epigrafe,
        fecha_indicada: fechaActo ? fechaActo[1] : null,
        texto: '',
      };
      actos.push(actual);
    } else if (actual) {
      actual.texto = actual.texto ? `${actual.texto}\n${texto}` : texto;
    }
  }
  for (const a of actos) a.texto = a.texto || null;
  return actos;
}

// Un id que no existe NO da 404: xml.php responde 200 con
// `<error><descripcion>Documento con referencia desconocida.</descripcion></error>`
// (comprobado el 18/10/2026). Se trata igual que un 404.
async function xmlBorme(id) {
  let xml;
  try {
    xml = await apiXML(`${BORME_XML_PATH}?id=${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) throw new ApiError(404, `${id} no existe en el BORME.`);
    throw e;
  }
  if (!/<documento\b/.test(xml) || tagSimple(xml, 'identificador') !== id) {
    const desc = tagSimple(xml, 'descripcion');
    throw new ApiError(404, `${id} no existe en el BORME${desc ? ` (${desc.replace(/\.$/, '')})` : ''}.`);
  }
  return xml;
}

/** Actos de la empresa buscada en un documento A/B, con su procedencia. Nunca el resto. */
function actosDeEmpresa(xml, doc, consulta) {
  const meta = metadatosBorme(xml);
  return actosDocumentoBorme(xml)
    .filter((a) => coincideDenominacion(a.denominacion, consulta))
    .map((a) => ({
      seccion: meta.seccion || doc.seccion,
      seccion_nombre: meta.seccion_nombre || doc.seccion_nombre,
      documento_id: meta.id || doc.id,
      provincia: meta.titulo || doc.titulo,
      fecha_publicacion: meta.fecha_publicacion,
      numero_acto: a.numero,
      denominacion: a.denominacion,
      tipo: a.tipo,
      fecha_indicada: a.fecha_indicada,
      texto: a.texto,
      url: `https://www.boe.es/diario_borme/txt.php?id=${encodeURIComponent(meta.id || doc.id)}`,
      url_pdf: meta.url_pdf || doc.url_pdf,
      paginas: meta.pagina_inicial ? `${meta.pagina_inicial}-${meta.pagina_final}` : null,
      fecha_actualizacion: meta.fecha_actualizacion,
    }));
}

// Cada sumario trae en la Sección A un «Índice alfabético de sociedades»
// (BORME-A-AAAA-NNN-99, desde 2009, ~600 KB): una fila por acto inscrito con
// `<td>DENOMINACIÓN.</td><td>…BORME-A-AAAA-NNN-PP…</td><td>(NÚMERO)</td>`, sin
// nombres de personas. Permite buscar los actos de una empresa en toda España
// bajando solo el índice y, si aparece, el documento de su provincia. Como no
// trae nombres de personas y lo ya publicado no cambia, va a la caché de disco
// (ya analizado), como el sumario. Comprobado el 18/10/2026. No cubre la Sección B.
const BORME_INDICE_SUFIJO = '99';

/** Entradas del índice alfabético: [{denominacion, documento_id, numero_acto}]. */
function entradasIndiceBorme(xml) {
  const out = [];
  const reFila = /<tr>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = reFila.exec(xml))) {
    const celdas = [];
    const reCelda = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
    let c;
    while ((c = reCelda.exec(m[1]))) celdas.push(xmlATexto(c[1]).replace(/\s+/g, ' ').trim());
    if (celdas.length !== 3) continue; // las filas de una sola celda son la letra del abecedario
    const doc = /BORME-[AB]-\d{4}-\d{1,6}-\d{2}/.exec(celdas[1]);
    if (!doc) continue;
    const num = /\((\d+)\)/.exec(celdas[2]);
    out.push({ denominacion: celdas[0], documento_id: doc[0], numero_acto: num ? num[1] : null });
  }
  return out;
}

async function indiceBorme(id) {
  const clave = 'BORME-INDICE ' + id;
  const enMemoria = cacheGet(clave);
  if (enMemoria) return enMemoria;
  const enDisco = cacheDiskGet(clave, SUMARIO_TTL_MS);
  if (enDisco) {
    cacheSet(clave, enDisco);
    return enDisco;
  }
  const entradas = entradasIndiceBorme(await xmlBorme(id));
  cacheSet(clave, entradas);
  cacheDiskSet(clave, entradas);
  return entradas;
}

/**
 * Busca en el BORME, día a día (máx. 31 días), lo publicado sobre una empresa:
 *  - anuncios de la Sección Segunda (C) de toda España, por su título;
 *  - actos de la Sección Primera: con `provincia`, en los documentos (A y B) de
 *    esa provincia; sin ella, en toda España: la A a través del índice alfabético
 *    del día (solo se descargan los documentos donde aparece la empresa) y la B
 *    (pocos documentos pequeños al día, sin índice) entera.
 * `denominacion` es obligatoria y nunca se compara con el cuerpo de los actos.
 */
async function buscarBorme(p = {}) {
  const consulta = consultaDenominacion(p.denominacion);
  if (!consulta.length) throw new Error('Indica la denominación de la empresa (al menos 3 letras o cifras, sin contar la forma social).');
  let provincia = null;
  if (p.provincia !== undefined && p.provincia !== null && p.provincia !== '') {
    provincia = provinciaBorme(p.provincia);
    if (!provincia) throw new Error(`Provincia no reconocida: "${p.provincia}". Usa su nombre (p. ej. "Madrid", "Bizkaia") o su código INE de dos cifras.`);
  }
  const dias = diasRangoBorme(p.fecha_desde, p.fecha_hasta);
  const limite = Math.min(Math.max(Number(p.limite) || 20, 1), 100);

  const anuncios = [];
  const actos = [];
  const diasSinIndice = [];
  let diasConBorme = 0;
  for (const dia of dias) {
    let data;
    try {
      data = await apiJSON(`${BORME_SUMARIO_PATH}/${dia}`, SUMARIO_TTL_MS, BASE_HOST);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) continue; // sin BORME ese día (sábado, domingo, festivo en Madrid)
      throw e;
    }
    diasConBorme++;
    const fecha = `${dia.slice(0, 4)}-${dia.slice(4, 6)}-${dia.slice(6, 8)}`;
    const docs = documentosSumarioBorme(data && data.data && data.data.sumario);
    for (const d of docs) {
      if (d.seccion === 'C' && coincideDenominacion(d.titulo, consulta)) {
        anuncios.push({
          id: d.id, denominacion: d.titulo, apartado: d.apartado, seccion: d.seccion, seccion_nombre: d.seccion_nombre,
          fecha_publicacion: fmtFecha(dia), url: d.url, url_pdf: d.url_pdf,
          paginas: d.pagina_inicial ? `${d.pagina_inicial}-${d.pagina_final}` : null,
        });
      }
    }
    const sufijo = (d) => (RE_ID_BORME.exec(d.id || '') || [])[4];
    const primera = docs.filter((d) => (d.seccion === 'A' || d.seccion === 'B') && sufijo(d));
    let aDescargar;
    if (provincia) {
      aDescargar = primera.filter((d) => sufijo(d) === provincia.codigo);
    } else {
      const indice = primera.find((d) => d.seccion === 'A' && sufijo(d) === BORME_INDICE_SUFIJO);
      const conActos = new Set();
      if (indice) {
        for (const e of await indiceBorme(indice.id)) {
          if (coincideDenominacion(e.denominacion, consulta)) conActos.add(e.documento_id);
        }
      } else if (primera.some((d) => d.seccion === 'A')) {
        diasSinIndice.push(fecha);
      }
      aDescargar = primera.filter((d) => (d.seccion === 'A' && conActos.has(d.id)) || (d.seccion === 'B' && sufijo(d) !== BORME_INDICE_SUFIJO));
    }
    for (const d of aDescargar) {
      if (sufijo(d) === BORME_INDICE_SUFIJO) continue;
      actos.push(...actosDeEmpresa(await xmlBorme(d.id), d, consulta));
    }
  }

  return {
    denominacion_buscada: String(p.denominacion).trim(),
    provincia,
    ambito_seccion_primera: provincia ? `solo ${provincia.nombre}` : 'toda España (Sección A por el índice alfabético de sociedades de cada día)',
    secciones_revisadas: ['A (actos inscritos)', 'B (otros actos publicados)', 'C (anuncios y avisos legales)'],
    dias_revisados: dias.length,
    dias_con_borme: diasConBorme,
    ...(diasSinIndice.length ? {
      dias_sin_indice: diasSinIndice,
      nota_indice: 'Esos días el BORME no trae índice alfabético: sus actos inscritos no se han revisado. Indica la provincia para buscarlos.',
    } : {}),
    encontrados: { actos: actos.length, anuncios: anuncios.length },
    actos: actos.slice(0, limite),
    anuncios: anuncios.slice(0, limite),
    truncado: actos.length > limite || anuncios.length > limite,
  };
}

/**
 * Texto de un documento del BORME. Sección C (un anuncio): el anuncio entero.
 * Secciones A y B (una provincia entera, con actos de muchas empresas): exige
 * `denominacion` y devuelve solo los actos de esa empresa (estado explícito si no hay).
 */
async function textoBorme(id, denominacion) {
  const mId = RE_ID_BORME.exec(String(id || '').trim());
  if (!mId || (mId[1] === 'C') === Boolean(mId[4])) {
    throw new Error('Identificador del BORME no válido. Formatos: BORME-C-AAAA-N (anuncio) o BORME-A-AAAA-NNN-PP / BORME-B-AAAA-NNN-PP (actos de una provincia).');
  }
  const idLimpio = mId[0];
  if (mId[1] !== 'C') {
    const consulta = consultaDenominacion(denominacion);
    if (!consulta.length) {
      throw new Error('Este documento reúne los actos de todas las empresas de una provincia en un día: indica la denominación de la empresa para obtener solo sus actos.');
    }
    const xml = await xmlBorme(idLimpio);
    const meta = metadatosBorme(xml);
    const actos = actosDeEmpresa(xml, { id: idLimpio }, consulta);
    return {
      estado: actos.length ? 'OK' : 'ACTO_NO_ENCONTRADO',
      ...(actos.length ? {} : { detalle: `En ${idLimpio} (${meta.titulo || 'sin título'}, ${meta.fecha_publicacion || 'sin fecha'}) no hay ningún acto cuya denominación contenga "${String(denominacion).trim()}".` }),
      id: idLimpio,
      provincia: meta.titulo,
      fecha_publicacion: meta.fecha_publicacion,
      url: `https://www.boe.es/diario_borme/txt.php?id=${encodeURIComponent(idLimpio)}`,
      url_pdf: meta.url_pdf,
      fecha_actualizacion: meta.fecha_actualizacion,
      actos,
    };
  }
  const xml = await xmlBorme(idLimpio);
  const meta = metadatosBorme(xml);
  const cuerpo = (/<texto>([\s\S]*?)<\/texto>/i.exec(xml) || [])[1] || '';
  const texto = xmlATexto(cuerpo) || null;
  return {
    estado: texto ? 'OK' : 'SIN_TEXTO',
    ...(texto ? {} : { detalle: `El BOE no devuelve texto para ${idLimpio}. Consulta el PDF oficial.` }),
    ...meta,
    denominacion: meta.titulo,
    url: `https://www.boe.es/diario_borme/txt.php?id=${encodeURIComponent(idLimpio)}`,
    texto,
  };
}

/* ------------------------------------------------------------------ */
/* Unión Europea — CELLAR (Oficina de Publicaciones, base de EUR-Lex)  */
/*                                                                      */
/* Estudio y comprobación en vivo en docs/estudio-normativa-europea.md  */
/* (03/11/2026). Host fijo `publications.europa.eu`, solo GET:          */
/*  - SPARQL (/webapi/rdf/sparql): ficha, versiones consolidadas,       */
/*    actos que modifican y el documento XHTML de cada idioma.          */
/*  - /resource/cellar/{uuid}.{expr}.{manif}/DOC_n: el XHTML en sí.     */
/* El idioma se elige en la consulta SPARQL (expresión SPA o ENG), no   */
/* con Accept-Language: así el documento es el del idioma pedido por    */
/* construcción y nunca se cambia de idioma en silencio.                */
/* El CELEX solo entra en la consulta si pasa RE_CELEX_UE (sin          */
/* inyección posible); de las palabras de búsqueda solo pasan letras y */
/* números (buscarNormasUE).                                            */
/* La web de EUR-Lex (eur-lex.europa.eu) NO se consulta nunca: tiene    */
/* cortafuegos anti-bots; solo se da como enlace.                       */
/* ------------------------------------------------------------------ */

const UE_SPARQL_PATH = '/webapi/rdf/sparql';
const FUENTE_UE = 'Oficina de Publicaciones de la UE · CELLAR (EUR-Lex)';
const AVISO_UE =
  '© Unión Europea, https://eur-lex.europa.eu — fuente distinta del BOE. Reutilización autorizada (Decisión 2011/833/UE); el texto consolidado se ofrece bajo licencia CC BY 4.0 y aquí se ha extraído y limpiado de su XHTML (sin notas ni marcas de modificación ►M). El texto consolidado es un instrumento de documentación sin efecto jurídico: solo es auténtico lo publicado en el Diario Oficial de la Unión Europea (Reglamento (UE) n.º 216/2013). Para efectos jurídicos, usa el enlace "url_doue".';

const IDIOMAS_UE = {
  es: { codigo: 'SPA', eurlex: 'ES', eli: 'spa', nombre: 'castellano', articulo: 'Artículo' },
  en: { codigo: 'ENG', eurlex: 'EN', eli: 'eng', nombre: 'inglés', articulo: 'Article' },
};
const LENGUA_UE = 'http://publications.europa.eu/resource/authority/language/';
const XSD_STRING = '^^<http://www.w3.org/2001/XMLSchema#string>';
const TIPOS_UE = { R: 'reg', L: 'dir', D: 'dec' };
const NOMBRE_TIPO_UE = { R: 'Reglamento', L: 'Directiva', D: 'Decisión' };
// Sector 3 (legislación) y versiones consolidadas (sector 0 + fecha de la versión).
const RE_CELEX_UE = /^([03])(\d{4})([RLD])(\d{4})(?:-(\d{8}))?$/;
const UE_TEXTO_TTL_MS = TEXTO_TTL_MS;

/** 'es' | 'en' a partir de lo que escriba el usuario o el modelo; por defecto castellano. */
function idiomaUE(v) {
  if (v === undefined || v === null || v === '') return 'es';
  const n = norm(v);
  if (['es', 'spa', 'castellano', 'espanol', 'spanish'].includes(n)) return 'es';
  if (['en', 'eng', 'ingles', 'english'].includes(n)) return 'en';
  throw new Error(`idioma no admitido: "${v}". Solo castellano ("es") o inglés ("en").`);
}

function partesCelex(celex) {
  const m = RE_CELEX_UE.exec(String(celex || '').trim().toUpperCase());
  if (!m) return null;
  return { celex: m[0], sector: m[1], anio: m[2], tipo: m[3], numero: String(Number(m[4])), version: m[5] || null, base: `3${m[2]}${m[3]}${m[4]}` };
}

/** Enlaces de procedencia: EUR-Lex (consulta) y ELI del DOUE (la publicación auténtica). */
function enlacesUE(celex, idioma) {
  const p = partesCelex(celex);
  const L = IDIOMAS_UE[idioma];
  const eli = `https://data.europa.eu/eli/${TIPOS_UE[p.tipo]}/${p.anio}/${p.numero}/oj`;
  return {
    url: `https://eur-lex.europa.eu/legal-content/${L.eurlex}/TXT/?uri=CELEX:${p.celex}`,
    url_doue: `${eli}/${L.eli}`,
    eli,
  };
}

function valoresSparql(data) {
  const filas = (data && data.results && data.results.bindings) || [];
  return filas.map((f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v && v.value])));
}

// Búsqueda por texto: CELLAR tarda a veces 30 s en la primera ejecución de una consulta y
// 0,1 s al repetirla (medido el 03/11/2026). Primer intento corto y un reintento.
const UE_BUSQUEDA_TIMEOUT_MS = 15000;

async function sparqlUE(consulta, ttlMsDisco, { timeoutMs = 30000, reintentarTimeout = false } = {}) {
  const reqPath = `${UE_SPARQL_PATH}?query=${encodeURIComponent(consulta)}`;
  const key = 'Q' + UE_HOST + reqPath;
  const mem = cacheGet(key);
  if (mem) return mem;
  const disco = ttlMsDisco > 0 ? cacheDiskGet(key, ttlMsDisco) : null;
  if (disco) { cacheSet(key, disco); return disco; }
  let res;
  for (let intento = 1; ; intento++) {
    try {
      res = await httpGet(reqPath, 'application/sparql-results+json', 0, UE_HOST, timeoutMs);
      // 503 «Web Site Under Maintenance» pasajero (visto el 03/11/2026): un reintento.
      if ([502, 503, 504].includes(res.status) && intento < 2) { await new Promise((r) => setTimeout(r, 1000)); continue; }
      break;
    } catch (e) {
      if (/timeout tras/.test(e.message)) {
        if (reintentarTimeout && intento < 2) continue;
        throw new ApiError(504, `La Oficina de Publicaciones de la UE no respondió${reintentarTimeout ? ' tras dos intentos' : ''}. Si era una búsqueda, prueba de nuevo dentro de un momento, con palabras más concretas o acotando el tipo de acto.`);
      }
      // CELLAR corta a veces la conexión (ETIMEDOUT/ECONNRESET, visto el 03/11/2026): un reintento.
      if (intento >= 2 || !/ETIMEDOUT|ECONNRESET|socket hang up|EPIPE/i.test(e.message)) throw e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  if (res.status >= 400) throw new ApiError(res.status, `${UE_HOST} respondió ${res.status}. ${String(res.body).slice(0, 200)}`);
  let filas;
  try {
    filas = valoresSparql(JSON.parse(res.body));
  } catch (e) {
    throw new ApiError(502, `${UE_HOST} no devolvió JSON válido.`);
  }
  cacheSet(key, filas);
  if (ttlMsDisco > 0) cacheDiskSet(key, filas);
  return filas;
}

const PREFIJO_CDM = 'PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>\n';

// Atajos de actos frecuentes (siglas o nombres usuales en castellano e inglés).
// Auditados contra CELLAR en test/vivo.js: cada CELEX tiene que dar el título esperado.
const ATAJOS_UE = [
  { celex: '32016R0679', siglas: ['RGPD', 'GDPR', 'Reglamento general de protección de datos', 'General Data Protection Regulation'], clave: /protecci[oó]n de las personas f[ií]sicas|protection of natural persons/i },
  { celex: '32024R1689', siglas: ['Reglamento de Inteligencia Artificial', 'Reglamento de IA', 'Ley de IA', 'AI Act', 'Artificial Intelligence Act'], clave: /inteligencia artificial|artificial intelligence/i },
  { celex: '32022R2065', siglas: ['Reglamento de Servicios Digitales', 'DSA', 'Digital Services Act'], clave: /servicios digitales|digital services/i },
  { celex: '32022R1925', siglas: ['Reglamento de Mercados Digitales', 'DMA', 'Digital Markets Act'], clave: /mercados disputables|contestable and fair markets/i },
  { celex: '32012R1215', siglas: ['Bruselas I bis', 'Brussels I bis', 'Brussels I recast'], clave: /competencia judicial|jurisdiction/i },
  { celex: '32008R0593', siglas: ['Roma I', 'Rome I'], clave: /obligaciones contractuales|contractual obligations/i },
  { celex: '32007R0864', siglas: ['Roma II', 'Rome II'], clave: /obligaciones extracontractuales|non-contractual obligations/i },
  { celex: '32010R1259', siglas: ['Roma III', 'Rome III'], clave: /divorcio|divorce/i },
  { celex: '32012R0650', siglas: ['Reglamento de sucesiones', 'Reglamento europeo de sucesiones', 'Succession Regulation'], clave: /sucesiones|succession/i },
  { celex: '32019R1111', siglas: ['Bruselas II ter', 'Brussels II ter', 'Brussels IIb'], clave: /responsabilidad parental|parental responsibility/i },
  // Derogado (lo sustituyó el 2019/1111), pero se sigue citando: la ficha lo dice (NORMA_NO_VIGENTE y fin_de_vigencia).
  { celex: '32003R2201', siglas: ['Bruselas II bis', 'Brussels II bis', 'Brussels IIa'], clave: /materia matrimonial|matrimonial matters/i, vigente: false },
  { celex: '32015R0848', siglas: ['Reglamento de insolvencia', 'Insolvency Regulation'], clave: /insolvencia|insolvency/i },
];

/**
 * Nombres usuales de un acto según la tabla de atajos (comprobada en vivo), para que Claude no
 * ponga apodos de memoria (prueba real del 03/11/2026: «Roma III», «Bruselas II ter»). null si no está.
 */
function conocidoComoUE(celex) {
  const p = partesCelex(celex);
  const a = p && ATAJOS_UE.find((x) => x.celex === p.base);
  return a ? a.siglas : null;
}

function buscarAtajoUE(texto) {
  const n = norm(texto).replace(/^(el|la|del|de la|de)\s+/, '').trim();
  if (!n) return null;
  return ATAJOS_UE.find((a) => a.siglas.some((s) => norm(s) === n)) || null;
}

/**
 * Candidatos de CELEX a partir de una cita ("Reglamento (UE) 2016/679",
 * "Directiva 95/46/CE", "Reglamento (CE) n.º 44/2001"). Desde 2015 todos los
 * actos se numeran AAAA/N; antes, los reglamentos se citaban N/AAAA y las
 * directivas y decisiones AA/N o AAAA/N. Se devuelve el orden más probable
 * primero; quien llama comprueba en CELLAR cuál existe (regla 4).
 */
function celexDeCita(texto) {
  const t = String(texto || '');
  const directo = partesCelex(t.replace(/^\s*CELEX\s*:?\s*/i, ''));
  if (directo) return [directo.base];
  const atajo = buscarAtajoUE(t);
  if (atajo) return [atajo.celex];
  let tipo = null;
  if (/\b(?:reglamento|regulation)\b/i.test(t)) tipo = 'R';
  else if (/\b(?:directiva|directive)\b/i.test(t)) tipo = 'L';
  else if (/\b(?:decisi[oó]n|decision)\b/i.test(t)) tipo = 'D';
  const m = /\b(\d{1,4})\/(\d{1,4})\b/.exec(t);
  if (!tipo || !m) return [];
  const anioDe = (s) => {
    const n = Number(s);
    if (s.length === 4) return n >= 1952 && n <= new Date().getFullYear() + 1 ? n : null;
    if (s.length === 2) return n >= 52 ? 1900 + n : null; // antes de 2000 se citaba con dos cifras
    return null;
  };
  const cel = (anio, num) => (anio && Number(num) > 0 && Number(num) < 10000 ? `3${anio}${tipo}${String(Number(num)).padStart(4, '0')}` : null);
  const anioNumero = cel(anioDe(m[1]), m[2]);
  const numeroAnio = cel(anioDe(m[2]), m[1]);
  let orden;
  if (Number(m[1]) >= 2015 && m[1].length === 4) orden = [anioNumero, numeroAnio];
  else if (tipo === 'R' && anioDe(m[2])) orden = [numeroAnio, anioNumero];
  else orden = [anioNumero, numeroAnio];
  return [...new Set(orden.filter(Boolean))];
}

/** ¿La referencia es a un acto de la UE? (para no mandarla al BOE). */
function esCitaUE(texto) {
  const t = String(texto || '').trim();
  if (!t) return false;
  if (buscarAtajoUE(t) || /^\s*CELEX\s*:?\s*[03]\d{4}[RLD]\d{4}/i.test(t)) return true;
  return /^\s*(?:(?:el|la|del|de\s+la)\s+)?(?:reglamento|directiva|decisi[oó]n|regulation|directive|decision)\b(?:\s+(?:delegad[oa]|de\s+ejecuci[oó]n|delegated|implementing))?\s*\(?\s*(?:UE|CE|CEE|EU|EC|EEC|Euratom)\b/i.test(t) ||
    /^\s*(?:(?:la)\s+)?(?:directiva|directive)\s+\d{2,4}\/\d{1,4}\/(?:UE|CE|CEE|EU|EC|EEC)\b/i.test(t);
}

/** Fecha de fin de vigencia de CELLAR en dd/mm/aaaa; null si no consta o es la fecha «abierta» 9999-12-31. */
function finDeVigenciaUE(fin) {
  return fin && !/^9999/.test(fin) ? fmtFecha(fin.slice(0, 10).replace(/-/g, '')) : null;
}

/** Ficha de un acto (por CELEX ya validado): títulos en castellano e inglés, fecha, vigor, versiones y modificaciones. */
async function fichaActoUE(celexBase) {
  const p = partesCelex(celexBase);
  if (!p || p.sector !== '3') throw new Error(`CELEX no válido para un acto legislativo de la UE: "${celexBase}" (formato 3AAAATNNNN, p. ej. 32016R0679).`);
  const lit = `"${p.base}"${XSD_STRING}`;
  const filas = await sparqlUE(
    PREFIJO_CDM +
      `SELECT ?lang ?titulo ?fecha ?vigor ?fin WHERE { ?w cdm:resource_legal_id_celex ${lit} .
  OPTIONAL { ?w cdm:work_date_document ?fecha } OPTIONAL { ?w cdm:resource_legal_in-force ?vigor }
  OPTIONAL { ?w cdm:resource_legal_date_end-of-validity ?fin }
  OPTIONAL { ?e cdm:expression_belongs_to_work ?w ; cdm:expression_uses_language ?lang ; cdm:expression_title ?titulo .
    FILTER(?lang IN (<${LENGUA_UE}SPA>, <${LENGUA_UE}ENG>)) } }`,
    FICHA_TTL_MS
  );
  if (!filas.length) return null;
  const titulos = {};
  for (const f of filas) {
    if (f.lang && f.titulo) titulos[f.lang.endsWith('SPA') ? 'es' : 'en'] = f.titulo;
  }
  const versiones = await sparqlUE(
    PREFIJO_CDM +
      `SELECT DISTINCT ?celex WHERE { ?w cdm:resource_legal_id_celex ${lit} . ?c cdm:act_consolidated_based_on_resource_legal ?w ; cdm:resource_legal_id_celex ?celex . }`,
    FICHA_TTL_MS
  );
  const modificaciones = await sparqlUE(
    PREFIJO_CDM +
      `SELECT DISTINCT ?celex WHERE { ?w cdm:resource_legal_id_celex ${lit} . ?m cdm:resource_legal_amends_resource_legal ?w ; cdm:resource_legal_id_celex ?celex . }`,
    FICHA_TTL_MS
  );
  const f0 = filas[0];
  const hoy = hoyISO().replace(/-/g, '');
  const consolidadas = versiones
    .map((v) => partesCelex(v.celex))
    .filter((v) => v && v.sector === '0' && v.version)
    .sort((a, b) => a.version.localeCompare(b.version));
  const vigor = f0.vigor === undefined ? null : f0.vigor === '1' || f0.vigor === 'true';
  return {
    celex: p.base,
    tipo: NOMBRE_TIPO_UE[p.tipo],
    titulos,
    fecha_documento: f0.fecha ? fmtFecha(f0.fecha.replace(/-/g, '')) : null,
    en_vigor: vigor,
    fin_de_vigencia: finDeVigenciaUE(f0.fin),
    versiones_consolidadas: consolidadas.map((v) => ({ celex: v.celex, desde: fmtFecha(v.version), futura: v.version > hoy })),
    modificada_por: modificaciones.map((m) => m.celex).filter((c) => RE_CELEX_UE.test(c)).sort(),
  };
}

/**
 * Resuelve una cita, unas siglas o un CELEX a la ficha del acto, comprobada
 * en CELLAR. null si ningún candidato existe (NO_RESUELTA, nunca una suposición).
 */
async function resolverNormaUE(texto) {
  const candidatos = celexDeCita(texto);
  for (const c of candidatos) {
    const ficha = await fichaActoUE(c);
    if (ficha) {
      const atajo = buscarAtajoUE(texto);
      return { ...ficha, resuelta_por: atajo ? 'atajo' : candidatos.length > 1 && c !== candidatos[0] ? 'número (orden alternativo año/número)' : 'número' };
    }
  }
  return null;
}

/**
 * Expresión (versión lingüística) de un CELEX en un idioma, con el formato que
 * hay que pedirle, o null si no existe en ese idioma. Se pide la expresión y no
 * un DOC_n concreto: una manifestación puede tener varios (imágenes incluidas) y
 * CELLAR redirige (303) al documento principal del formato pedido.
 */
async function documentoUE(celex, idioma) {
  const L = IDIOMAS_UE[idioma];
  const filas = await sparqlUE(
    PREFIJO_CDM +
      `SELECT DISTINCT ?e ?tipo WHERE { ?w cdm:resource_legal_id_celex "${celex}"${XSD_STRING} .
  ?e cdm:expression_belongs_to_work ?w ; cdm:expression_uses_language <${LENGUA_UE}${L.codigo}> .
  ?m cdm:manifestation_manifests_expression ?e ; cdm:manifestation_type ?tipo . FILTER(STR(?tipo) IN ("xhtml", "html")) }`,
    UE_TEXTO_TTL_MS
  );
  const validas = filas.filter((f) => f.e && /^https?:\/\/publications\.europa\.eu\/resource\/cellar\/[0-9a-f-]+\.\d+$/i.test(f.e));
  const elegida = validas.find((f) => f.tipo === 'xhtml') || validas[0];
  if (!elegida) return null;
  return { ruta: new URL(elegida.e).pathname, accept: elegida.tipo === 'xhtml' ? 'application/xhtml+xml' : 'text/html' };
}

// Fin del cuerpo de un artículo: siguiente artículo o el siguiente elemento de estructura
// (capítulo, sección, anexo, fórmula final, notas al pie).
const RE_CABECERA_ART_UE = /<p\b[^>]*class="(?:oj-ti-art|title-article-norm)"[^>]*>([\s\S]*?)<\/p>/g;
const RE_FIN_ART_UE = /class="(?:oj-ti-section-\d|oj-final|oj-note|oj-doc-end|title-division-\d|separator-annex|title-annex-\d|final|footnote)"|<hr\b/;
const RE_SUBTITULO_ART_UE = /^\s*(?:<\/?div[^>]*>\s*)*<p\b[^>]*class="(?:oj-sti-art|stitle-article-norm)"[^>]*>([\s\S]*?)<\/p>/;

function limpiarTextoUE(html) {
  return xmlATexto(
    String(html)
      .replace(/<p\b[^>]*class="modref"[^>]*>[\s\S]*?<\/p>/g, '')
      .replace(/<span\b[^>]*class="arrow"[^>]*>[\s\S]*?<\/span>/g, '')
  )
    .replace(/[►▼◄]\s*(?:[MABCR]\d*\b)?/g, '')
    .replace(/[ \t ]{2,}/g, ' ')
    .replace(/\n[ \t ]+/g, '\n')
    // El número de apartado o la letra van en su propia celda: "1.\n\nEl interesado..." -> "1. El interesado..."
    .replace(/^((?:\d+\.|\(?[a-z]{1,3}\)|\(?\d+\)))[ \t ]*\n+/gm, '$1 ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Artículos de un XHTML de CELLAR (original "oj-*" o consolidado "*-norm"): [{ numero, titulo, texto }]. */
function articulosXhtmlUE(html) {
  const cuerpo = String(html);
  const cabeceras = [];
  let m;
  RE_CABECERA_ART_UE.lastIndex = 0;
  while ((m = RE_CABECERA_ART_UE.exec(cuerpo))) cabeceras.push({ ini: m.index, fin: RE_CABECERA_ART_UE.lastIndex, rotulo: limpiarTextoUE(m[1]) });
  if (!cabeceras.length) return articulosHtmlAntiguoUE(cuerpo);
  const out = [];
  cabeceras.forEach((c, i) => {
    const num = /^(?:art[íi]culo|article)\s+(.+)$/i.exec(c.rotulo.replace(/\s+/g, ' '));
    if (!num) return;
    let resto = cuerpo.slice(c.fin, i + 1 < cabeceras.length ? cabeceras[i + 1].ini : cuerpo.length);
    let titulo = null;
    const st = RE_SUBTITULO_ART_UE.exec(resto);
    if (st) {
      titulo = limpiarTextoUE(st[1]) || null;
      resto = resto.slice(st[0].length);
    }
    const corte = resto.search(RE_FIN_ART_UE);
    if (corte >= 0) resto = resto.slice(0, corte);
    out.push({ numero: num[1].trim(), titulo, texto: limpiarTextoUE(resto) });
  });
  return out;
}

// HTML antiguo de EUR-Lex (actos anteriores a ~2010, p. ej. la Directiva 95/46/CE):
// sin clases, cada artículo es un párrafo "<p>Artículo 2 </p>" y, si tiene título,
// el párrafo siguiente ("<p>Definiciones</p>").
const RE_CABECERA_ART_UE_ANTIGUA = /<p\b[^>]*>\s*((?:Art[íi]culo|Article)\s+\d+(?:\s*(?:bis|ter|quater|[a-z]))?)\s*<\/p>/gi;
const RE_FIN_ART_UE_ANTIGUO = /<p\b[^>]*>\s*(?:Hecho en|Done at)\b|<hr\b|<p\b[^>]*>\s*(?:ANEXO|ANNEX)\b/i;

function articulosHtmlAntiguoUE(cuerpo) {
  const cabeceras = [];
  let m;
  RE_CABECERA_ART_UE_ANTIGUA.lastIndex = 0;
  while ((m = RE_CABECERA_ART_UE_ANTIGUA.exec(cuerpo))) cabeceras.push({ ini: m.index, fin: RE_CABECERA_ART_UE_ANTIGUA.lastIndex, rotulo: m[1] });
  return cabeceras.map((c, i) => {
    let resto = cuerpo.slice(c.fin, i + 1 < cabeceras.length ? cabeceras[i + 1].ini : cuerpo.length);
    const corte = resto.search(RE_FIN_ART_UE_ANTIGUO);
    if (corte >= 0) resto = resto.slice(0, corte);
    let titulo = null;
    const st = /^\s*<p\b[^>]*>([^<]{1,150})<\/p>/.exec(resto);
    if (st && !/^\s*(?:\d|\(|[a-z]\))/.test(st[1]) && !/[.:;]\s*$/.test(st[1])) {
      titulo = limpiarTextoUE(st[1]) || null;
      resto = resto.slice(st[0].length);
    }
    return { numero: c.rotulo.replace(/^\S+\s+/, '').trim(), titulo, texto: limpiarTextoUE(resto) };
  });
}

/** "Artículo 17", "art. 17.1", "4 bis" -> "17" / "4 bis" (normalizado para comparar). */
function claveArticuloUE(s) {
  const t = norm(String(s || '').replace(/^\s*(?:art[íi]culos?|articles?|arts?\.?)\s*/i, ''));
  const m = /^(\d+)(?:\s*(bis|ter|quater|quinquies|sexies|septies|octies|[a-z]\b))?/.exec(t);
  return m ? (m[2] ? `${m[1]} ${m[2]}` : m[1]) : t;
}

async function articulosDocumentoUE(celex, idioma) {
  const key = `UEART|${celex}|${idioma}`;
  const mem = cacheGet(key);
  if (mem) return mem;
  const disco = cacheDiskGet(key, UE_TEXTO_TTL_MS);
  if (disco) { cacheSet(key, disco); return disco; }
  const doc = await documentoUE(celex, idioma);
  if (!doc) return null;
  const { status, body } = await httpGet(doc.ruta, doc.accept, 0, UE_HOST);
  if (status >= 400) throw new ApiError(status, `${UE_HOST} respondió ${status} al pedir el texto de ${celex}.`);
  const r = { celex, articulos: articulosXhtmlUE(body) };
  cacheSet(key, r);
  cacheDiskSet(key, r);
  return r;
}

/** Versión que rige hoy: la última consolidada con fecha ya pasada (puede haber futuras); si no hay, el original. */
function versionVigenteUE(ficha) {
  const pasadas = ficha.versiones_consolidadas.filter((v) => !v.futura);
  return pasadas.length ? pasadas[pasadas.length - 1] : null;
}

function cabeceraUE(ficha, idioma) {
  return {
    celex: ficha.celex,
    tipo: ficha.tipo,
    ...(conocidoComoUE(ficha.celex) ? { conocido_como: conocidoComoUE(ficha.celex) } : {}),
    titulo: ficha.titulos[idioma] || null,
    ...(idioma !== 'es' && ficha.titulos.es ? { titulo_es: ficha.titulos.es } : {}),
    fecha_documento: ficha.fecha_documento,
    en_vigor: ficha.en_vigor,
    fin_de_vigencia: ficha.fin_de_vigencia,
    ...enlacesUE(ficha.celex, idioma),
  };
}

/** Ficha para la herramienta ue_ficha_norma. */
async function fichaNormaUE(norma, idiomaPedido) {
  const idioma = idiomaUE(idiomaPedido);
  const ficha = await resolverNormaUE(norma);
  if (!ficha) return { estado: 'NO_RESUELTA', idioma, detalle: noResueltaUE(norma) };
  const vigente = versionVigenteUE(ficha);
  return {
    estado: ficha.en_vigor === false ? 'NORMA_NO_VIGENTE' : 'OK',
    idioma,
    resuelta_por: ficha.resuelta_por,
    ...cabeceraUE(ficha, idioma),
    ...(ficha.titulos[idioma] ? {} : { aviso_idioma: `CELLAR no tiene título en ${IDIOMAS_UE[idioma].nombre} para este acto.` }),
    version_consolidada_vigente: vigente ? { ...vigente, ...enlacesUE(vigente.celex, idioma), url_doue: undefined, eli: undefined } : null,
    versiones_consolidadas: ficha.versiones_consolidadas,
    modificada_por: ficha.modificada_por,
  };
}

function noResueltaUE(norma) {
  return `No he localizado en CELLAR (EUR-Lex) ningún acto que corresponda a "${norma}". Cita el tipo y el número tal como aparecen en el DOUE (p. ej. "Reglamento (UE) 2016/679", "Directiva 95/46/CE", "Reglamento (CE) n.º 44/2001") o el número CELEX. Los Tratados y la Carta de Derechos Fundamentales no están cubiertos.`;
}

/**
 * Articulado que rige hoy en un idioma: la última versión consolidada con texto o,
 * si no hay ninguna, el original. Si el documento no existe en ese idioma se dice,
 * nunca se sirve otro idioma en su lugar. Devuelve { ficha, base, doc, version,
 * consolidada } o { ficha, fallo } con el estado que hay que devolver.
 */
async function articuladoVigenteUE(norma, idioma) {
  const ficha = await resolverNormaUE(norma);
  if (!ficha) return { ficha, fallo: { estado: 'NO_RESUELTA', idioma, detalle: noResueltaUE(norma) } };
  const base = { idioma, resuelta_por: ficha.resuelta_por, ...cabeceraUE(ficha, idioma) };
  // Un acto derogado tiene como última versión consolidada una hoja sin articulado
  // (comprobado con la Directiva 95/46/CE, 01995L0046-20180525): se retrocede a la
  // versión anterior con texto y, si no hay ninguna, al original. Se dice siempre cuál.
  const pasadas = ficha.versiones_consolidadas.filter((v) => !v.futura).reverse();
  const candidatas = [...pasadas, null];
  let doc = null;
  let vigente = null;
  let sinArticulado = null;
  for (const v of candidatas) {
    const d = await articulosDocumentoUE(v ? v.celex : ficha.celex, idioma);
    if (!d) {
      if (v === pasadas[0] || (!pasadas.length && v === null)) {
        return {
          ficha,
          fallo: {
            ...base,
            estado: 'IDIOMA_NO_DISPONIBLE',
            detalle: `CELLAR no tiene el texto ${v ? 'consolidado ' : ''}de ${v ? v.celex : ficha.celex} en ${IDIOMAS_UE[idioma].nombre}. Puedes pedirlo en ${idioma === 'es' ? 'inglés ("en")' : 'castellano ("es")'}.`,
          },
        };
      }
      continue;
    }
    if (d.articulos.length) { doc = d; vigente = v; break; }
    if (!sinArticulado) sinArticulado = v ? v.celex : ficha.celex;
  }
  if (!doc) {
    return { ficha, fallo: { ...base, estado: 'SIN_TEXTO', detalle: `CELLAR no devuelve articulado para ${ficha.celex} en ${IDIOMAS_UE[idioma].nombre}. Consulta el DOUE ("url_doue").` } };
  }
  const version = vigente
    ? { version: 'texto consolidado', version_celex: vigente.celex, version_desde: vigente.desde, url_version: enlacesUE(vigente.celex, idioma).url }
    : { version: 'texto original publicado en el DOUE (sin versión consolidada)', version_celex: ficha.celex, version_desde: null };
  if (sinArticulado) version.aviso_version = `La versión ${sinArticulado} no tiene articulado (lo habitual cuando el acto ya está derogado): se muestra la última versión con texto.`;
  return { ficha, base, doc, version, consolidada: Boolean(vigente) };
}

/** Estado, versión y notas comunes a la respuesta de un artículo y a la del índice. */
function respuestaArticuladoUE({ ficha, base, version, consolidada }) {
  const futuras = ficha.versiones_consolidadas.filter((v) => v.futura);
  return {
    ...base,
    estado: ficha.en_vigor === false ? 'NORMA_NO_VIGENTE' : 'OK',
    ...version,
    nota_version: consolidada
      ? 'version_desde es la fecha de la versión consolidada que rige hoy, no necesariamente la fecha en que cambió este artículo.'
      : 'No hay versión consolidada: es el texto tal como se publicó, sin las modificaciones posteriores que pueda haber (ver "modificada_por" en ue_ficha_norma).',
    ...(futuras.length ? { versiones_futuras: futuras.map((v) => v.desde) } : {}),
  };
}

/** Texto de un artículo de la versión que rige hoy, en castellano o en inglés (ver articuladoVigenteUE). */
async function textoArticuloUE(norma, articulo, idiomaPedido) {
  const idioma = idiomaUE(idiomaPedido);
  const a = await articuladoVigenteUE(norma, idioma);
  if (a.fallo) return a.fallo;
  const clave = claveArticuloUE(articulo);
  const art = a.doc.articulos.find((x) => claveArticuloUE(x.numero) === clave);
  if (!art) {
    return {
      ...a.base,
      ...a.version,
      estado: 'ARTICULO_NO_ENCONTRADO',
      detalle: `El acto existe, pero su texto ${a.consolidada ? 'consolidado' : 'original'} no tiene ningún artículo "${articulo}" (tiene ${a.doc.articulos.length} artículos).`,
    };
  }
  return {
    ...respuestaArticuladoUE(a),
    articulo: `${IDIOMAS_UE[idioma].articulo} ${art.numero}`,
    articulo_titulo: art.titulo,
    texto: art.texto,
  };
}

/**
 * Índice de artículos (número y rótulo, sin texto) de la misma versión que daría
 * textoArticuloUE. Lo usa la app de escritorio; la extensión no tiene herramienta de índice.
 */
async function indiceNormaUE(norma, idiomaPedido) {
  const idioma = idiomaUE(idiomaPedido);
  const a = await articuladoVigenteUE(norma, idioma);
  if (a.fallo) return a.fallo;
  return {
    ...respuestaArticuladoUE(a),
    articulos: a.doc.articulos.map((x) => ({ numero: x.numero, rotulo: `${IDIOMAS_UE[idioma].articulo} ${x.numero}`, titulo: x.titulo })),
  };
}

/** Verificación de una cita (para ue_verificar_cita y para boe_verificar_cita/escrito). */
async function verificarCitaUE(norma, articulo, idiomaPedido) {
  if (!articulo) {
    const f = await fichaNormaUE(norma, idiomaPedido);
    if (f.estado === 'OK') f.estado = 'NORMA_VIGENTE';
    return { fuente: FUENTE_UE, ...f };
  }
  return { fuente: FUENTE_UE, ...(await textoArticuloUE(norma, articulo, idiomaPedido)) };
}

// Palabras vacías: el índice de texto de CELLAR se hunde con ellas (comprobado: "las" tardó 41 s).
const PALABRAS_VACIAS_UE = new Set([
  'de', 'del', 'la', 'las', 'los', 'el', 'en', 'por', 'para', 'con', 'que', 'una', 'uno', 'unos', 'unas', 'sobre', 'al', 'se',
  'sus', 'como', 'entre', 'sin', 'este', 'esta', 'estos', 'estas', 'relativo', 'relativa', 'the', 'of', 'and', 'for', 'on', 'in',
  'to', 'with', 'by', 'from', 'an', 'or', 'its', 'which', 'that', 'laying', 'down', 'concerning', 'regard',
]);

/** Palabras de búsqueda para bif:contains: solo letras y números, sin palabras vacías; "*" final = prefijo. */
function palabrasBusquedaUE(texto) {
  return [...new Set(
    String(texto || '')
      .toLowerCase()
      .split(/\s+/)
      .map((w) => {
        const prefijo = /\*$/.test(w);
        const limpia = w.replace(/[^\p{L}\p{N}]/gu, '');
        return prefijo && limpia.length >= 4 ? limpia + '*' : limpia;
      })
      .filter((w) => w.replace('*', '').length >= 3 && !PALABRAS_VACIAS_UE.has(w))
  )].slice(0, 6);
}

/**
 * Búsqueda por palabras del título con el índice de texto de CELLAR
 * (`bif:contains` de Virtuoso), en castellano, en inglés o en los dos a la vez
 * (unión), devolviendo títulos y enlaces en `idioma`. Medido el 03/11/2026: todo
 * el periodo (1952-hoy) en 0,1-0,5 s casi siempre, frente a 20-25 s con
 * FILTER(CONTAINS(...)), que obligaba a trocear en tramos de 5 años; por eso tipo y
 * años son opcionales. Buscar en los dos idiomas da más que cualquiera solo:
 * "crédito consumo" + "consum* credit" encuentra seis directivas; solo en inglés,
 * "consumer credit" se dejaba la 2008/48 y la 2023/2225 ("credit agreements for
 * consumers"). El índice distingue tildes y no admite comillas: de cada palabra
 * solo pasan letras y números (sin inyección posible).
 */
async function buscarNormasUE(p = {}) {
  const idioma = idiomaUE(p.idioma);
  const tipos = { reglamento: 'R', directiva: 'L', decision: 'D', regulation: 'R', directive: 'L' };
  let tipo = null;
  if (p.tipo !== undefined && p.tipo !== null && p.tipo !== '') {
    tipo = tipos[norm(p.tipo)];
    if (!tipo) throw new Error('tipo no válido: "reglamento", "directiva" o "decision" (o déjalo vacío para los tres).');
  }
  const vacio = (v) => v === undefined || v === null || v === '';
  const anioMax = new Date().getFullYear() + 1;
  const desde = vacio(p.anio_desde) ? null : Number(p.anio_desde);
  const hasta = vacio(p.anio_hasta) ? desde : Number(p.anio_hasta);
  if ((desde !== null && (!Number.isInteger(desde) || desde < 1952 || desde > anioMax)) ||
      (hasta !== null && (!Number.isInteger(hasta) || hasta < 1952 || hasta > anioMax)) ||
      (desde !== null && hasta !== null && hasta < desde)) {
    throw new Error('anio_desde y anio_hasta, si se dan, deben ser años válidos, con anio_hasta >= anio_desde.');
  }
  // "texto" se admite como sinónimo de "texto_es".
  const palabras = { es: palabrasBusquedaUE(vacio(p.texto_es) ? p.texto : p.texto_es), en: palabrasBusquedaUE(p.texto_en) };
  const ramas = Object.entries(palabras).filter(([, ws]) => ws.length);
  if (!ramas.length) throw new Error('Hacen falta palabras del título: "texto_es" (en castellano), "texto_en" (en inglés) o las dos, con al menos una palabra significativa de 3 letras o más.');
  const limite = Math.min(Math.max(Number(p.limite) || 20, 1), 50);
  const filtroFechas = [
    desde !== null ? `?fecha >= "${desde}-01-01"^^<http://www.w3.org/2001/XMLSchema#date>` : null,
    hasta !== null ? `?fecha <= "${hasta}-12-31"^^<http://www.w3.org/2001/XMLSchema#date>` : null,
  ].filter(Boolean);
  const rama = ([lengua, ws]) =>
    `{ ?eb cdm:expression_title ?tb . ?tb bif:contains '${ws.map((w) => `"${w}"`).join(' AND ')}' .
    ?eb cdm:expression_uses_language <${LENGUA_UE}${IDIOMAS_UE[lengua].codigo}> ; cdm:expression_belongs_to_work ?w . BIND("${lengua}" AS ?por) }`;
  const filas = await sparqlUE(
    PREFIJO_CDM +
      `SELECT DISTINCT ?celex ?por ?titulo ?fecha ?vigor ?fin WHERE {
  ${ramas.map(rama).join('\n  UNION\n  ')}
  ?w cdm:resource_legal_id_celex ?celex ; cdm:work_date_document ?fecha .
  FILTER(STRLEN(STR(?celex)) = 10 && STRSTARTS(STR(?celex), "3")${tipo ? ` && SUBSTR(STR(?celex), 6, 1) = "${tipo}"` : ''})
  ${filtroFechas.length ? `FILTER(${filtroFechas.join(' && ')})` : ''}
  OPTIONAL { ?w cdm:resource_legal_in-force ?vigor }
  OPTIONAL { ?w cdm:resource_legal_date_end-of-validity ?fin }
  OPTIONAL { ?e cdm:expression_belongs_to_work ?w ; cdm:expression_uses_language <${LENGUA_UE}${IDIOMAS_UE[idioma].codigo}> ; cdm:expression_title ?titulo . }
} ORDER BY DESC(?fecha) LIMIT ${(limite + 1) * ramas.length}`,
    BUSQUEDA_TTL_MS,
    { timeoutMs: UE_BUSQUEDA_TIMEOUT_MS, reintentarTimeout: true }
  );
  // Una fila por acto e idioma en que coincidió: se agrupan conservando el orden (más recientes primero).
  const porCelex = new Map();
  for (const f of filas) {
    if (!RE_CELEX_UE.test(f.celex || '')) continue;
    const previa = porCelex.get(f.celex);
    if (previa) { if (!previa.por.includes(f.por)) previa.por.push(f.por); continue; }
    porCelex.set(f.celex, { ...f, por: [f.por] });
  }
  const todas = [...porCelex.values()];
  const normas = todas.slice(0, limite).map((f) => ({
    celex: f.celex,
    tipo: NOMBRE_TIPO_UE[partesCelex(f.celex).tipo],
    ...(conocidoComoUE(f.celex) ? { conocido_como: conocidoComoUE(f.celex) } : {}),
    titulo: f.titulo || null,
    ...(f.titulo ? {} : { aviso_idioma: `CELLAR no tiene título en ${IDIOMAS_UE[idioma].nombre} para este acto.` }),
    fecha_documento: f.fecha ? fmtFecha(f.fecha.replace(/-/g, '')) : null,
    en_vigor: f.vigor === undefined ? null : f.vigor === '1' || f.vigor === 'true',
    // Sin esto, ante un acto "no vigente" Claude ponía la fecha de memoria (prueba real del 03/11/2026, Bruselas II bis).
    fin_de_vigencia: finDeVigenciaUE(f.fin),
    encontrada_por: f.por.map((l) => IDIOMAS_UE[l].nombre),
    ...enlacesUE(f.celex, idioma),
  }));
  return {
    idioma,
    tipo: tipo ? NOMBRE_TIPO_UE[tipo] : 'reglamentos, directivas y decisiones',
    anios: desde === null && hasta === null ? 'todos' : `${desde ?? 'inicio'}-${hasta ?? 'hoy'}`,
    palabras: Object.fromEntries(ramas),
    resultados: normas.length,
    hay_mas: todas.length > limite || filas.length >= (limite + 1) * ramas.length,
    normas,
  };
}

/* ------------------------------------------------------------------ */
/* Unión Europea — jurisprudencia del TJUE (CELLAR, sector 6)          */
/*                                                                      */
/* Diseño: docs/diseno-herramientas-tjue.md (21/11/2026). Mismo host    */
/* fijo (`UE_HOST`) y mismo `sparqlUE` que la normativa, pero fuente,   */
/* tipo y aviso propios: una sentencia no es una norma (reglas 7 y 8).  */
/* Fase A: referencias (CELEX, ECLI, asunto), ficha y búsqueda. El      */
/* texto de las resoluciones (fases B-C) no está aquí todavía.          */
/* Solo Tribunal de Justicia (C) y Tribunal General (T); solo           */
/* sentencias (CJ/TJ), autos (CO/TO) y conclusiones (CC/TC), con CELEX */
/* de 11 caracteres exactos: fuera _SUM, _INF y los avisos del DOUE.    */
/* Ningún valor del usuario entra en SPARQL sin pasar antes una regex   */
/* (RE_CELEX_TJUE, RE_ECLI_TJUE, RE_ASUNTO_TJUE) o palabrasBusquedaUE. */
/* ------------------------------------------------------------------ */

const FUENTE_TJUE = 'Oficina de Publicaciones de la UE · CELLAR (jurisprudencia del TJUE)';
const TIPO_TJUE = 'jurisprudencia del TJUE (sentencias, autos o conclusiones), no legislación';
// Atribución recomendada por la Oficina de Publicaciones (ref. 2026-COP-330, 11/12/2026): EUR-Lex como fuente, número CELEX y
// enlace a EUR-Lex. ATRIBUCION_TJUE es la fórmula general (aviso, estados sin resolución); `atribucionTJUE(celex)` la da con el
// CELEX de la resolución, solo si es uno de los que devuelve CELLAR (RE_CELEX_TJUE): nunca se compone un CELEX a mano.
const ATRIBUCION_TJUE = 'Fuente: EUR-Lex, © Unión Europea, https://eur-lex.europa.eu';
function atribucionTJUE(celex) {
  return RE_CELEX_TJUE.test(celex || '') ? `Fuente: EUR-Lex, CELEX ${celex}, © Unión Europea, https://eur-lex.europa.eu` : ATRIBUCION_TJUE;
}
const AVISO_TJUE =
  `${ATRIBUCION_TJUE} Fuente distinta del BOE. Jurisprudencia, no legislación: una resolución del TJUE no es una norma ` +
  'ni, por sí sola, «jurisprudencia reiterada». Texto documental extraído de CELLAR/CURIA y limpiado (sin notas al pie ni ' +
  'formato): solo son auténticas las versiones publicadas en la Recopilación de la Jurisprudencia. Si "provisional" es true, ' +
  'el documento dice «Edición provisional» y puede cambiar. Para citar en un escrito, contrasta con el enlace "url". ' +
  'AL PRESENTAR O LISTAR RESOLUCIONES: incluye siempre su atribución (campo "atribucion": «Fuente: EUR-Lex, CELEX …, © Unión Europea, ' +
  'https://eur-lex.europa.eu»); en un listado largo vale una sola línea final con todos los CELEX de lo listado, nunca uno inventado.';
const RE_CELEX_TJUE = /^6(\d{4})(CJ|CO|CC|TJ|TO|TC)(\d{4})$/;
const RE_ECLI_TJUE = /^ECLI:EU:([CT]):(\d{4}):(\d{1,5})$/;
const RE_ASUNTO_TJUE = /^(?:asuntos?\s+)?([CT])\s*[-‑–—]\s*(\d{1,4})\s*\/\s*(\d{2})(?:\s+(P|RENV|REV|INT|DEP|OP|AJ|R|PPU))?$/i;
const TIPOS_DOC_TJUE = { CJ: 'Sentencia', TJ: 'Sentencia', CO: 'Auto', TO: 'Auto', CC: 'Conclusiones del Abogado General', TC: 'Conclusiones del Abogado General' };
const TRIBUNALES_TJUE = { C: 'Tribunal de Justicia', T: 'Tribunal General' };
const TJUE_MAX_CARACTERES = 12000;
const TJUE_MAX_APARTADOS = 10;
const TJUE_MAX_CARACTERES_APARTADO = 6000;
const TJUE_TTL_PROVISIONAL_MS = 24 * 60 * 60 * 1000;
const TJUE_TTL_DEFINITIVO_MS = TEXTO_TTL_MS;
const TJUE_CACHE_DISCO = true;
const TJUE_TEXTO_ACTIVO = true;
const TJUE_LIMITE_BUSQUEDA = 10;
const TJUE_LIMITE_BUSQUEDA_MAX = 25;

const LETRA_TIPO_TJUE = { sentencia: 'J', auto: 'O', conclusiones: 'C' };
const AUTORIDAD_UE = 'http://publications.europa.eu/resource/authority/';
const RE_AUTORIDAD_TJUE = /^http:\/\/publications\.europa\.eu\/resource\/authority\/[a-z0-9_-]+\/[A-Za-z0-9_]+$/;
const MSG_REFERENCIA_TJUE =
  'Referencia no válida. Usa un asunto ("C-29/25", "asunto T-145/24", "C-572/24 P"), un ECLI ("ECLI:EU:C:2026:994", solo Tribunal de Justicia "C" o Tribunal General "T") o un CELEX de sentencia, auto o conclusiones ("62025CJ0029").';

/** Guiones y espacios raros (U+2010-2015, U+2212, no separables) → normales: el texto usa guion no separable en "C‑29/25". */
function normalizarGuionesTJUE(s) {
  return String(s ?? '').replace(/[‐-―−]/g, '-').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
}

function ultimoSegmentoUE(uri) {
  const s = String(uri || '');
  return s.slice(s.lastIndexOf('/') + 1) || null;
}

/** CELEX → { celex, tribunal: 'C'|'T', anio, numero, codigo: 'CJ', tipo: 'sentencia'|'auto'|'conclusiones', tipo_documento } o null. */
function partesCelexTJUE(celex) {
  const m = RE_CELEX_TJUE.exec(String(celex || '').trim().toUpperCase());
  if (!m) return null;
  const tipo = Object.keys(LETRA_TIPO_TJUE).find((k) => LETRA_TIPO_TJUE[k] === m[2][1]);
  return { celex: m[0], tribunal: m[2][0], anio: m[1], numero: m[3], codigo: m[2], tipo, tipo_documento: TIPOS_DOC_TJUE[m[2]] };
}

/** Los tres CELEX posibles (sentencia, auto, conclusiones) de un asunto, solo como hipótesis: se confirman en CELLAR. */
function celexAsuntoTJUE(tribunal, anio4, numero) {
  const n = String(numero).padStart(4, '0');
  return Object.fromEntries(Object.entries(LETRA_TIPO_TJUE).map(([tipo, letra]) => [tipo, `6${anio4}${tribunal}${letra}${n}`]));
}

/** Asunto escrito por una persona → { asunto, base, sufijo, tribunal, anio, numero, celex: {sentencia, auto, conclusiones} } o null. */
function parsearAsuntoTJUE(texto) {
  const m = RE_ASUNTO_TJUE.exec(normalizarGuionesTJUE(texto));
  if (!m) return null;
  const tribunal = m[1].toUpperCase();
  const yy = Number(m[3]);
  const anio = String(yy >= 54 ? 1900 + yy : 2000 + yy);
  const numero = String(Number(m[2]));
  const sufijo = m[4] ? m[4].toUpperCase() : null;
  const base = `${tribunal}-${numero}/${m[3]}`;
  return { asunto: sufijo ? `${base} ${sufijo}` : base, base, sufijo, tribunal, anio, numero, celex: celexAsuntoTJUE(tribunal, anio, numero) };
}

function asuntoDeCelexTJUE(celex) {
  const p = partesCelexTJUE(celex);
  return p ? `${p.tribunal}-${Number(p.numero)}/${p.anio.slice(2)}` : null;
}

/** El asunto va al final del título de CELLAR («#Asunto C-29/25.», «#Asuntos acumulados C-810/21 a C-813/21.»). */
function asuntoDeTituloTJUE(titulo) {
  const t = normalizarGuionesTJUE(titulo);
  const m = /Asuntos?\s+(?:acumulados\s+)?([CT]-\d+\/\d{2}[^#]*?)\.?$/i.exec(t) || /Cases?\s+([CT]-\d+\/\d{2}[^#]*?)\.?$/i.exec(t);
  return m ? m[1].trim() : null;
}

function tituloLegibleTJUE(titulo) {
  if (!titulo) return null;
  return String(titulo).split('#').map((s) => s.trim()).filter(Boolean).join(' · ');
}

function enlaceTJUE(celex, idioma) {
  return `https://eur-lex.europa.eu/legal-content/${IDIOMAS_UE[idioma].eurlex}/TXT/?uri=CELEX:${celex}`;
}

/**
 * Enlace a la ficha del asunto en CURIA (InfoCuria). Solo se da, nunca se consulta (regla 2). Comprobado a mano
 * el 21/11/2026 (fase C): curia.europa.eu/juris/liste.jsf?num=… responde 301 a infocuria.curia.europa.eu y muestra
 * el asunto (C-29/25, C-144/04, T-145/24), pero no el acumulado antiguo C-6/90: de ahí NOTA_URL_CURIA.
 * El número sale del asunto ya validado (primer «C-n/aa» o «T-n/aa»), nunca del texto del usuario sin pasar la regex.
 */
const NOTA_URL_CURIA = 'url_curia abre la ficha del asunto en CURIA (InfoCuria). En asuntos antiguos o acumulados puede no dar resultados; entonces usa "url" (EUR-Lex).';
function urlCuriaTJUE(asunto, idioma) {
  const m = /^([CT])-(\d{1,4})\/(\d{2})\b/.exec(normalizarGuionesTJUE(asunto));
  if (!m) return null;
  return `https://curia.europa.eu/juris/liste.jsf?num=${m[1]}-${m[2]}/${m[3]}&language=${idioma === 'en' ? 'en' : 'es'}`;
}

/** 'sentencia' | 'auto' | 'conclusiones' | null (sin filtro); error si no se reconoce. */
function tipoPedidoTJUE(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = norm(v);
  const tabla = { sentencia: 'sentencia', sentencias: 'sentencia', judgment: 'sentencia', judgement: 'sentencia', auto: 'auto', autos: 'auto', order: 'auto', conclusiones: 'conclusiones', conclusion: 'conclusiones', opinion: 'conclusiones' };
  if (!tabla[n]) throw new Error('tipo no válido: "sentencia", "auto" o "conclusiones" (o déjalo vacío para los tres).');
  return tabla[n];
}

/** 'C' | 'T' | null a partir de «TJ»/«TG» y nombres. */
function tribunalPedidoTJUE(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = norm(v);
  if (['tj', 'tjue', 'tribunal de justicia', 'c', 'cj', 'court of justice'].includes(n)) return 'C';
  if (['tg', 'tribunal general', 't', 'general court'].includes(n)) return 'T';
  throw new Error('tribunal no válido: "TJ" (Tribunal de Justicia) o "TG" (Tribunal General), o déjalo vacío para los dos.');
}

/**
 * Obras (una por CELEX) con ECLI, fecha y títulos en castellano e inglés. Sin las obras duplicadas
 * `do_not_index` que CELLAR tiene detrás de muchas resoluciones (comprobado el 21/11/2026).
 */
async function obrasTJUE(celexes) {
  const validos = [...new Set(celexes)].filter((c) => RE_CELEX_TJUE.test(c));
  if (!validos.length) return [];
  const filas = await sparqlTJUE(
    PREFIJO_CDM +
      `SELECT DISTINCT ?celex ?w ?ecli ?fecha ?dni ?lang ?titulo WHERE {
  VALUES ?celex { ${validos.map((c) => `"${c}"${XSD_STRING}`).join(' ')} }
  ?w cdm:resource_legal_id_celex ?celex .
  OPTIONAL { ?w cdm:case-law_ecli ?ecli } OPTIONAL { ?w cdm:work_date_document ?fecha }
  OPTIONAL { ?w cdm:do_not_index ?dni }
  OPTIONAL { ?e cdm:expression_belongs_to_work ?w ; cdm:expression_uses_language ?lang ; cdm:expression_title ?titulo .
             FILTER(?lang IN (<${LENGUA_UE}SPA>, <${LENGUA_UE}ENG>)) }
}`,
    FICHA_TTL_MS
  );
  return agruparObrasTJUE(filas);
}

function agruparObrasTJUE(filas) {
  const porCelex = new Map();
  for (const f of filas) {
    if (f.dni !== undefined && f.dni !== null) continue; // obra duplicada fuera del índice
    if (!RE_CELEX_TJUE.test(f.celex || '')) continue;
    const o = porCelex.get(f.celex) || { celex: f.celex, ecli: null, fecha: null, titulos: { es: null, en: null } };
    if (f.ecli && !o.ecli) o.ecli = f.ecli;
    if (f.fecha && !o.fecha) o.fecha = f.fecha;
    const lengua = f.lang && ultimoSegmentoUE(f.lang);
    if (f.titulo && lengua === 'SPA') o.titulos.es = o.titulos.es || f.titulo;
    if (f.titulo && lengua === 'ENG') o.titulos.en = o.titulos.en || f.titulo;
    porCelex.set(f.celex, o);
  }
  return [...porCelex.values()];
}

/** ¿Aparece el asunto citado en el título (en alguna lengua)? Con sufijo (P, RENV…) lo exige; sin él basta la base. */
function tituloContieneAsuntoTJUE(obra, p) {
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const re = new RegExp(`(?<![\\dA-Za-z])${esc(p.base)}${p.sufijo ? '\\s+' + esc(p.sufijo) : ''}(?![\\d/])`, 'i');
  return [obra.titulos.es, obra.titulos.en].some((t) => t && re.test(normalizarGuionesTJUE(t)));
}

/** Reserva: el asunto no es el CELEX propio (acumulados) → índice de texto sobre el título (diseño 2.2.4). */
async function obrasPorTituloAsuntoTJUE(p) {
  const filas = await sparqlTJUE(
    PREFIJO_CDM +
      `SELECT DISTINCT ?celex ?w ?ecli ?fecha ?lang ?titulo WHERE {
  ?eb cdm:expression_title ?titulo . ?titulo bif:contains '"${p.base}"' .
  ?eb cdm:expression_uses_language ?lang ; cdm:expression_belongs_to_work ?w .
  FILTER(?lang IN (<${LENGUA_UE}SPA>, <${LENGUA_UE}ENG>))
  ?w cdm:resource_legal_id_celex ?celex ; cdm:work_date_document ?fecha .
  FILTER(STRLEN(STR(?celex)) = 11 && STRSTARTS(STR(?celex), "6") && SUBSTR(STR(?celex), 6, 2) IN ("CJ", "CO", "CC", "TJ", "TO", "TC"))
  FILTER NOT EXISTS { ?w cdm:do_not_index ?x }
  OPTIONAL { ?w cdm:case-law_ecli ?ecli }
} ORDER BY DESC(?fecha) LIMIT 30`,
    BUSQUEDA_TTL_MS,
    { timeoutMs: UE_BUSQUEDA_TIMEOUT_MS, reintentarTimeout: true }
  );
  return agruparObrasTJUE(filas);
}

function documentosDelAsuntoTJUE(obras) {
  const orden = { sentencia: 0, auto: 1, conclusiones: 2 };
  return [...obras]
    .sort((a, b) => orden[partesCelexTJUE(a.celex).tipo] - orden[partesCelexTJUE(b.celex).tipo] || String(a.fecha).localeCompare(String(b.fecha)))
    .map((o) => ({ celex: o.celex, tipo_documento: partesCelexTJUE(o.celex).tipo_documento, ecli: o.ecli, fecha: o.fecha ? fmtFecha(o.fecha.replace(/-/g, '')) : null }));
}

/** Entre los documentos de un asunto: el tipo pedido; sin él, la sentencia, si no el auto; las conclusiones solo si se piden. */
function elegirDocumentoTJUE(obras, tipoPedido) {
  const deTipo = (t) => obras.filter((o) => partesCelexTJUE(o.celex).tipo === t);
  const orden = tipoPedido ? [tipoPedido] : ['sentencia', 'auto'];
  for (const t of orden) {
    const c = deTipo(t);
    if (c.length === 1) return { estado: 'OK', obra: c[0] };
    if (c.length > 1) return { estado: 'AMBIGUA', alternativas: documentosDelAsuntoTJUE(c), detalle: `Varias resoluciones del mismo tipo (${t}) para esa referencia: no elijo ninguna. Pide una por CELEX o ECLI.` };
  }
  if (tipoPedido) return { estado: 'NO_RESUELTA', detalle: `El asunto existe, pero CELLAR no tiene ninguna resolución de tipo "${tipoPedido}" para él (mira documentos_del_asunto). Que no aparezca no significa que no exista.` };
  return { estado: 'NO_RESUELTA', detalle: 'Para ese asunto CELLAR solo tiene conclusiones del Abogado General (mira documentos_del_asunto); pídelas expresamente con tipo "conclusiones". No hay sentencia ni auto en CELLAR (puede no haberse dictado aún o no estar publicado).' };
}

/**
 * Referencia (CELEX, ECLI o asunto) → resolución concreta, o NO_RESUELTA / AMBIGUA. Nunca adivina:
 * el asunto se deduce del CELEX solo como hipótesis y se contrasta con el título; si hay más de una
 * candidata, se devuelven todas (diseño 2.2).
 * @returns {{estado, resuelta_por?, obra?, documentos?, asunto?, alternativas?, detalle?}}
 */
async function resolverReferenciaTJUE(referencia, { tipo } = {}) {
  const tipoPedido = tipoPedidoTJUE(tipo);
  const ref = normalizarGuionesTJUE(referencia);
  if (!ref) throw new Error(MSG_REFERENCIA_TJUE);
  const noResuelta = (detalle, extra = {}) => ({ estado: 'NO_RESUELTA', detalle, ...extra });
  const NO_ENCONTRADA = 'No he localizado esa resolución en CELLAR (solo sentencias, autos y conclusiones del Tribunal de Justicia y del Tribunal General). No encontrarla no significa que no exista: CELLAR puede no tenerla todavía.';

  // 1) CELEX
  const celexRef = ref.toUpperCase();
  if (RE_CELEX_TJUE.test(celexRef)) {
    const p = partesCelexTJUE(celexRef);
    const obras = await obrasTJUE(Object.values(celexAsuntoTJUE(p.tribunal, p.anio, p.numero)).concat(celexRef));
    const obra = obras.find((o) => o.celex === celexRef);
    if (!obra) return noResuelta(NO_ENCONTRADA);
    return { estado: 'OK', resuelta_por: 'celex', obra, documentos: documentosDelAsuntoTJUE(obras) };
  }

  // 2) ECLI (con o sin "ECLI:")
  const ecliRef = celexRef.replace(/\s+/g, '');
  const ecli = /^EU:/.test(ecliRef) ? 'ECLI:' + ecliRef : ecliRef;
  if (RE_ECLI_TJUE.test(ecli)) {
    const filas = await sparqlTJUE(
      PREFIJO_CDM +
        `SELECT DISTINCT ?celex ?fecha WHERE {
  ?w cdm:case-law_ecli "${ecli}"${XSD_STRING} ; cdm:resource_legal_id_celex ?celex ; cdm:work_date_document ?fecha .
  FILTER NOT EXISTS { ?w cdm:do_not_index ?x } }`,
      FICHA_TTL_MS
    );
    const celexes = [...new Set(filas.map((f) => f.celex).filter((c) => RE_CELEX_TJUE.test(c || '')))];
    if (!celexes.length) return noResuelta(NO_ENCONTRADA);
    if (celexes.length > 1) {
      return { estado: 'AMBIGUA', alternativas: celexes.map((c) => ({ celex: c })), detalle: 'Ese ECLI corresponde a más de un documento en CELLAR: no elijo ninguno. Pide uno por su CELEX.' };
    }
    const p = partesCelexTJUE(celexes[0]);
    const obras = await obrasTJUE(Object.values(celexAsuntoTJUE(p.tribunal, p.anio, p.numero)).concat(celexes[0]));
    const obra = obras.find((o) => o.celex === celexes[0]);
    if (!obra) return noResuelta(NO_ENCONTRADA);
    return { estado: 'OK', resuelta_por: 'ecli', obra, documentos: documentosDelAsuntoTJUE(obras) };
  }

  // 3) Asunto
  const a = parsearAsuntoTJUE(ref);
  if (!a) throw new Error(MSG_REFERENCIA_TJUE);
  const candidatas = (await obrasTJUE(Object.values(a.celex))).filter((o) => tituloContieneAsuntoTJUE(o, a));
  let resueltaPor = 'asunto';
  let obras = candidatas;
  if (!obras.length) {
    // 4) Reserva: asunto acumulado (el CELEX lleva el número del primero) o año deducido mal.
    obras = (await obrasPorTituloAsuntoTJUE(a)).filter((o) => tituloContieneAsuntoTJUE(o, a));
    resueltaPor = 'asunto (título)';
  }
  if (!obras.length) {
    return noResuelta(
      `${NO_ENCONTRADA} Asunto buscado: ${a.asunto}. En asuntos acumulados "C-810/21 a C-813/21" CELLAR solo nombra en el título el primero y el último (los intermedios no se encuentran por número): prueba con el ECLI o con el CELEX.`
    );
  }
  const sel = elegirDocumentoTJUE(obras, tipoPedido);
  if (sel.estado !== 'OK') return { ...sel, asunto: a.asunto, documentos: documentosDelAsuntoTJUE(obras) };
  return { estado: 'OK', resuelta_por: resueltaPor, asunto: a.asunto, obra: sel.obra, documentos: documentosDelAsuntoTJUE(obras) };
}

/** Etiquetas (skos:prefLabel) de las URI de autoridad, en el idioma pedido. Si no se pueden obtener: {} (se quedan los códigos). */
async function etiquetasAutoridadTJUE(uris, idioma) {
  const validas = [...new Set(uris)].filter((u) => RE_AUTORIDAD_TJUE.test(u || ''));
  if (!validas.length) return {};
  try {
    const filas = await sparqlTJUE(
      `PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
SELECT ?c ?lab WHERE { VALUES ?c { ${validas.map((u) => `<${u}>`).join(' ')} } ?c skos:prefLabel ?lab . FILTER(LANG(?lab) = "${idioma}") }`,
      FICHA_TTL_MS
    );
    return Object.fromEntries(filas.filter((f) => f.c && f.lab).map((f) => [f.c, f.lab]));
  } catch (e) {
    return {};
  }
}

/**
 * Ficha de una resolución del TJUE por asunto, ECLI o CELEX: metadatos de CELLAR con los códigos de las
 * tablas de autoridad tal cual y, aparte, sus etiquetas oficiales (`etiquetas_cellar`) si CELLAR las da.
 * La provisionalidad NO se da aquí: los metadatos no la dicen (solo el texto; fase B).
 */
async function fichaJurisprudenciaTJUE(referencia, idioma, tipo) {
  const lengua = idiomaUE(idioma);
  const base = { fuente: FUENTE_TJUE, tipo: TIPO_TJUE, consultado: hoyISO(), idioma: lengua };
  const r = await resolverReferenciaTJUE(referencia, { tipo });
  if (r.estado !== 'OK') {
    const { obra, ...resto } = r;
    return { ...base, ...resto, aviso: AVISO_TJUE };
  }
  const { obra } = r;
  const cx = partesCelexTJUE(obra.celex);
  const filasMeta = await sparqlTJUE(
    PREFIJO_CDM +
      `SELECT ?ecli ?fecha ?formacion ?procjur ?tproc ?pais ?lenguaProc ?nacional ?erecueil (GROUP_CONCAT(DISTINCT ?materia; separator=" ") AS ?materias) WHERE {
  ?w cdm:resource_legal_id_celex "${obra.celex}"${XSD_STRING} . FILTER NOT EXISTS { ?w cdm:do_not_index ?x }
  OPTIONAL { ?w cdm:case-law_ecli ?ecli } OPTIONAL { ?w cdm:work_date_document ?fecha }
  OPTIONAL { ?w cdm:case-law_delivered_by_court-formation ?formacion } OPTIONAL { ?w cdm:case-law_has_procjur ?procjur }
  OPTIONAL { ?w cdm:case-law_has_type_procedure_concept_type_procedure ?tproc }
  OPTIONAL { ?w cdm:case-law_originates_in_country ?pais } OPTIONAL { ?w cdm:case-law_uses_procedure_language ?lenguaProc }
  OPTIONAL { ?w cdm:case-law_national-judgement ?nacional } OPTIONAL { ?w cdm:case-law_published_in_erecueil ?erecueil }
  OPTIONAL { ?w cdm:case-law_is-about_case-law-subject-matter ?materia } }
GROUP BY ?ecli ?fecha ?formacion ?procjur ?tproc ?pais ?lenguaProc ?nacional ?erecueil`,
    FICHA_TTL_MS
  );
  const meta = filasMeta[0] || {};
  const filasFormatos = await sparqlTJUE(
    PREFIJO_CDM +
      `SELECT DISTINCT ?lang ?tipo WHERE { ?w cdm:resource_legal_id_celex "${obra.celex}"${XSD_STRING} . FILTER NOT EXISTS { ?w cdm:do_not_index ?x }
  ?e cdm:expression_belongs_to_work ?w ; cdm:expression_uses_language ?lang . FILTER(?lang IN (<${LENGUA_UE}SPA>, <${LENGUA_UE}ENG>))
  ?m cdm:manifestation_manifests_expression ?e ; cdm:manifestation_type ?tipo . FILTER(STR(?tipo) IN ("xhtml", "html")) }`,
    FICHA_TTL_MS
  );
  const disponible = { es: [], en: [] };
  for (const f of filasFormatos) {
    const l = ultimoSegmentoUE(f.lang) === 'SPA' ? 'es' : ultimoSegmentoUE(f.lang) === 'ENG' ? 'en' : null;
    if (l && !disponible[l].includes(f.tipo)) disponible[l].push(f.tipo);
  }
  for (const l of Object.keys(disponible)) disponible[l].sort((x, y) => (x === 'html' ? -1 : y === 'html' ? 1 : 0)); // html antes que xhtml (diseño 2.4)

  const materiasUri = (meta.materias || '').split(/\s+/).filter(Boolean);
  const etiquetas = await etiquetasAutoridadTJUE(
    [meta.formacion, meta.procjur, meta.tproc, meta.pais, meta.lenguaProc, ...materiasUri],
    lengua
  );
  const eti = (uri) => (uri && etiquetas[uri]) || undefined;
  const codigo = (uri) => (uri ? ultimoSegmentoUE(uri) : null);
  const etiquetasCellar = {
    ...(eti(meta.formacion) ? { formacion: eti(meta.formacion) } : {}),
    ...(eti(meta.procjur) ? { procedimiento: eti(meta.procjur) } : {}),
    ...(eti(meta.tproc) ? { tipo_procedimiento: eti(meta.tproc) } : {}),
    ...(eti(meta.pais) ? { pais_origen: eti(meta.pais) } : {}),
    ...(eti(meta.lenguaProc) ? { lengua_procedimiento: eti(meta.lenguaProc) } : {}),
    ...(materiasUri.some(eti) ? { materias: Object.fromEntries(materiasUri.filter(eti).map((u) => [codigo(u), eti(u)])) } : {}),
  };
  const titulo = obra.titulos[lengua];
  const asuntoTitulo = asuntoDeTituloTJUE(titulo || obra.titulos.es || obra.titulos.en);
  const fecha = meta.fecha || obra.fecha;
  const urlCuria = urlCuriaTJUE(asuntoTitulo || asuntoDeCelexTJUE(obra.celex), lengua);
  return {
    ...base,
    estado: 'OK',
    resuelta_por: r.resuelta_por,
    celex: obra.celex,
    ecli: meta.ecli || obra.ecli || null,
    asunto: asuntoTitulo || asuntoDeCelexTJUE(obra.celex),
    ...(asuntoTitulo ? {} : { asunto_deducido_del_celex: true }),
    tipo_documento: cx.tipo_documento,
    tribunal: TRIBUNALES_TJUE[cx.tribunal],
    fecha: fecha ? fmtFecha(fecha.replace(/-/g, '')) : null,
    titulo: tituloLegibleTJUE(titulo),
    ...(titulo ? {} : { aviso_idioma: `CELLAR no tiene título en ${IDIOMAS_UE[lengua].nombre} para esta resolución.` }),
    ...(lengua === 'en' && obra.titulos.es ? { titulo_es: tituloLegibleTJUE(obra.titulos.es) } : {}),
    formacion: codigo(meta.formacion),
    procedimiento: codigo(meta.procjur),
    tipo_procedimiento: codigo(meta.tproc),
    materias: materiasUri.map(codigo),
    pais_origen: codigo(meta.pais),
    lengua_procedimiento: codigo(meta.lenguaProc),
    ...(Object.keys(etiquetasCellar).length ? { etiquetas_cellar: etiquetasCellar } : {}),
    resolucion_nacional: meta.nacional ? xmlATexto(meta.nacional) : null,
    publicada_en_recopilacion_electronica: meta.erecueil === '1' || meta.erecueil === 'true',
    texto_disponible: disponible,
    documentos_del_asunto: r.documentos,
    url: enlaceTJUE(obra.celex, lengua),
    atribucion: atribucionTJUE(obra.celex),
    ...(urlCuria ? { url_curia: urlCuria, nota_url_curia: NOTA_URL_CURIA } : {}),
    aviso: AVISO_TJUE,
  };
}

/**
 * Búsqueda por palabras del título (índice de texto de CELLAR, `bif:contains`) en castellano, inglés o
 * ambos (UNION; comprobada con el filtro de sector 6 el 21/11/2026: 0,3 s). Sin búsqueda por nombre de
 * personas físicas (lo ordena la descripción de la herramienta, decisión 8). Mismas barreras que
 * buscarNormasUE: solo letras y números de cada palabra; tipo y tribunal solo reducen la lista fija del IN.
 */
async function buscarJurisprudenciaTJUE(p = {}) {
  const idioma = idiomaUE(p.idioma);
  const tipo = tipoPedidoTJUE(p.tipo);
  const tribunal = tribunalPedidoTJUE(p.tribunal);
  const vacio = (v) => v === undefined || v === null || v === '';
  const anioMax = new Date().getFullYear() + 1;
  const desde = vacio(p.anio_desde) ? null : Number(p.anio_desde);
  const hasta = vacio(p.anio_hasta) ? desde : Number(p.anio_hasta);
  if ((desde !== null && (!Number.isInteger(desde) || desde < 1952 || desde > anioMax)) ||
      (hasta !== null && (!Number.isInteger(hasta) || hasta < 1952 || hasta > anioMax)) ||
      (desde !== null && hasta !== null && hasta < desde)) {
    throw new Error('anio_desde y anio_hasta, si se dan, deben ser años válidos, con anio_hasta >= anio_desde.');
  }
  const palabras = { es: palabrasBusquedaUE(vacio(p.texto_es) ? p.texto : p.texto_es), en: palabrasBusquedaUE(p.texto_en) };
  const ramas = Object.entries(palabras).filter(([, ws]) => ws.length);
  if (!ramas.length) throw new Error('Hacen falta palabras del título: "texto_es" (en castellano), "texto_en" (en inglés) o las dos, con al menos una palabra significativa de 3 letras o más.');
  const limite = Math.min(Math.max(Number(p.limite) || TJUE_LIMITE_BUSQUEDA, 1), TJUE_LIMITE_BUSQUEDA_MAX);
  const tipos = tipo ? [tipo] : Object.keys(LETRA_TIPO_TJUE);
  const tribunales = tribunal ? [tribunal] : ['C', 'T'];
  const codigos = tribunales.flatMap((t) => tipos.map((k) => `${t}${LETRA_TIPO_TJUE[k]}`)); // valores fijos del código
  const filtroFechas = [
    desde !== null ? `?fecha >= "${desde}-01-01"^^<http://www.w3.org/2001/XMLSchema#date>` : null,
    hasta !== null ? `?fecha <= "${hasta}-12-31"^^<http://www.w3.org/2001/XMLSchema#date>` : null,
  ].filter(Boolean);
  const rama = ([lengua, ws]) =>
    `{ ?eb cdm:expression_title ?tb . ?tb bif:contains '${ws.map((w) => `"${w}"`).join(' AND ')}' .
    ?eb cdm:expression_uses_language <${LENGUA_UE}${IDIOMAS_UE[lengua].codigo}> ; cdm:expression_belongs_to_work ?w . BIND("${lengua}" AS ?por) }`;
  const filas = await sparqlTJUE(
    PREFIJO_CDM +
      `SELECT DISTINCT ?celex ?ecli ?fecha ?por ?titulo WHERE {
  ${ramas.map(rama).join('\n  UNION\n  ')}
  ?w cdm:resource_legal_id_celex ?celex ; cdm:work_date_document ?fecha .
  FILTER(STRLEN(STR(?celex)) = 11 && STRSTARTS(STR(?celex), "6") && SUBSTR(STR(?celex), 6, 2) IN (${codigos.map((c) => `"${c}"`).join(', ')}))
  FILTER NOT EXISTS { ?w cdm:do_not_index ?x }
  ${filtroFechas.length ? `FILTER(${filtroFechas.join(' && ')})` : ''}
  OPTIONAL { ?w cdm:case-law_ecli ?ecli }
  OPTIONAL { ?e cdm:expression_belongs_to_work ?w ; cdm:expression_uses_language <${LENGUA_UE}${IDIOMAS_UE[idioma].codigo}> ; cdm:expression_title ?titulo . }
} ORDER BY DESC(?fecha) LIMIT ${(limite + 1) * ramas.length}`,
    BUSQUEDA_TTL_MS,
    { timeoutMs: UE_BUSQUEDA_TIMEOUT_MS, reintentarTimeout: true }
  );
  const porCelex = new Map();
  for (const f of filas) {
    if (!RE_CELEX_TJUE.test(f.celex || '')) continue; // segunda barrera
    const previa = porCelex.get(f.celex);
    if (previa) { if (!previa.por.includes(f.por)) previa.por.push(f.por); if (!previa.titulo && f.titulo) previa.titulo = f.titulo; continue; }
    porCelex.set(f.celex, { ...f, por: [f.por] });
  }
  const todas = [...porCelex.values()];
  const resoluciones = todas.slice(0, limite).map((f) => {
    const cx = partesCelexTJUE(f.celex);
    const asuntoTitulo = asuntoDeTituloTJUE(f.titulo);
    return {
      celex: f.celex,
      ecli: f.ecli || null,
      asunto: asuntoTitulo || asuntoDeCelexTJUE(f.celex),
      ...(asuntoTitulo ? {} : { asunto_deducido_del_celex: true }),
      tipo_documento: cx.tipo_documento,
      tribunal: TRIBUNALES_TJUE[cx.tribunal],
      fecha: f.fecha ? fmtFecha(f.fecha.replace(/-/g, '')) : null,
      titulo: tituloLegibleTJUE(f.titulo),
      ...(f.titulo ? {} : { aviso_idioma: `CELLAR no tiene título en ${IDIOMAS_UE[idioma].nombre} para esta resolución.` }),
      encontrada_por: f.por.map((l) => IDIOMAS_UE[l].nombre),
      url: enlaceTJUE(f.celex, idioma),
      atribucion: atribucionTJUE(f.celex),
    };
  });
  return {
    fuente: FUENTE_TJUE,
    tipo: TIPO_TJUE,
    consultado: hoyISO(),
    idioma,
    palabras: Object.fromEntries(ramas),
    filtros: {
      tipo: tipo || 'todos',
      tribunal: tribunal ? TRIBUNALES_TJUE[tribunal] : 'ambos',
      anios: desde === null && hasta === null ? 'todos' : `${desde ?? 'inicio'}-${hasta ?? 'hoy'}`,
    },
    resultados: resoluciones.length,
    hay_mas: todas.length > limite || filas.length >= (limite + 1) * ramas.length,
    resoluciones,
    ...(resoluciones.length ? {} : { resultado: 'sin resultados', detalle: 'Ningún título en ese idioma contiene todas esas palabras (con el tipo, el tribunal y los años pedidos, si se acotaron). No significa que no exista la resolución: prueba con menos palabras, con tildes, con otra palabra del título o con un prefijo terminado en *.' }),
    aviso: AVISO_TJUE,
  };
}

/* --- Texto de las resoluciones (fase B): documento, extracción de apartados, límites y caché --- */

let tjueCacheDisco = TJUE_CACHE_DISCO;
/* Con tjueCacheDisco: false (la app de escritorio) tampoco van a disco las consultas SPARQL del TJUE: los títulos
   llevan el nombre de las partes. Toda consulta del TJUE pasa por aquí, nunca por sparqlUE directamente. */
const sparqlTJUE = (consulta, ttlMsDisco, opciones) => sparqlUE(consulta, tjueCacheDisco ? ttlMsDisco : 0, opciones);
const RE_EXPRESION_CELLAR = /^https?:\/\/publications\.europa\.eu\/resource\/cellar\/[0-9a-f-]+\.\d+$/i;
const NOTA_TEXTO_TJUE = 'Texto extraído y limpiado del documento de CELLAR (sin notas al pie ni formato). No es la versión auténtica.';

/** Expresiones html/xhtml de una resolución en UNA lengua (la lengua va en la consulta, nunca en Accept-Language). */
async function expresionesTJUE(celex, idioma) {
  const filas = await sparqlTJUE(
    PREFIJO_CDM +
      `SELECT DISTINCT ?e ?tipo WHERE { ?w cdm:resource_legal_id_celex "${celex}"${XSD_STRING} . FILTER NOT EXISTS { ?w cdm:do_not_index ?x }
  ?e cdm:expression_belongs_to_work ?w ; cdm:expression_uses_language <${LENGUA_UE}${IDIOMAS_UE[idioma].codigo}> .
  ?m cdm:manifestation_manifests_expression ?e ; cdm:manifestation_type ?tipo . FILTER(STR(?tipo) IN ("xhtml", "html")) }`,
    TJUE_TTL_PROVISIONAL_MS
  );
  const vistas = new Set();
  return filas
    .filter((f) => f.e && RE_EXPRESION_CELLAR.test(f.e) && (f.tipo === 'html' || f.tipo === 'xhtml'))
    .filter((f) => !vistas.has(f.e + f.tipo) && vistas.add(f.e + f.tipo))
    .sort((a, b) => (a.tipo === b.tipo ? 0 : a.tipo === 'html' ? -1 : 1)); // html antes que xhtml (diseño 2.4)
}

/**
 * Documento de una resolución: prueba las manifestaciones en orden (html primero); un 404 pasa a la
 * siguiente (caso real: el xhtml listado de 61990CJ0006 y 62004CJ0144 da 404). Devuelve
 * { estado: 'OK', html, tipo } | { estado: 'IDIOMA_NO_DISPONIBLE', otra_lengua_disponible } | { estado: 'SIN_TEXTO' }.
 */
async function documentoTJUE(celex, idioma) {
  if (!RE_CELEX_TJUE.test(celex)) throw new Error(MSG_REFERENCIA_TJUE);
  const lengua = idiomaUE(idioma);
  const expresiones = await expresionesTJUE(celex, lengua);
  if (!expresiones.length) {
    const otra = lengua === 'es' ? 'en' : 'es';
    const hayOtra = (await expresionesTJUE(celex, otra)).length > 0;
    return { estado: 'IDIOMA_NO_DISPONIBLE', otra_lengua_disponible: hayOtra ? otra : null };
  }
  for (const ex of expresiones) {
    const { status, body } = await httpGet(new URL(ex.e).pathname, ex.tipo === 'xhtml' ? 'application/xhtml+xml' : 'text/html', 0, UE_HOST);
    if (status === 404 || status === 406 || status === 410) continue;
    if (status >= 400) throw new ApiError(status, `${UE_HOST} respondió ${status} al pedir el texto de ${celex}.`);
    if (body && /<p\b/i.test(body)) return { estado: 'OK', html: body, tipo: ex.tipo };
  }
  return { estado: 'SIN_TEXTO' };
}

/** Fragmento HTML → texto: sin llamadas a notas, sin el ancla del número, espacios normalizados. */
function textoFragmentoTJUE(html) {
  const sinNotas = String(html)
    .replace(/\s+/g, ' ') // los saltos de línea del código fuente no son párrafos (HTML de 2005)
    .replace(/<span\b[^>]*class\s*=\s*["']?(?:coj-)?note\b[^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<a\b[^>]*(?:name|href)\s*=\s*["']?#?Foot(?:note|ref)[^>]*>[\s\S]*?<\/a>/gi, '')
    .replace(/<a\b[^>]*name\s*=\s*["']?point\d+["']?[^>]*>[\s\S]*?<\/a>/gi, '');
  return xmlATexto(sinNotas)
    .replace(/ /g, ' ')
    .replace(/\s*\(\s*\)/g, '')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

const claseTJUE = (attrs) => {
  const m = /class\s*=\s*["']?([^"'>]+)/i.exec(attrs || '');
  return m ? m[1].trim() : '';
};
const RE_PROVISIONAL_TJUE = /Edici[oó]n provisional|Provisional (?:text|edition)/i;
const esProvisionalTJUE = (cuerpo) => RE_PROVISIONAL_TJUE.test(textoFragmentoTJUE(String(cuerpo).slice(0, 4000)));
const cuerpoTJUE = (html) => {
  const i = String(html).search(/<body\b/i);
  return i >= 0 ? String(html).slice(i) : String(html);
};
const esFirmaOLenguaTJUE = (t) => /^(Firmas?|Signatures?|Firmado|Pronunciad[ao] en audiencia|Delivered in open court)\b/i.test(t) || /^\*?\s*(Lengua de procedimiento|Language of the case)\b/i.test(t);

const RE_PUNTO_FALLO_TJUE = /^\d{1,2}[).]\s/; // "1)" en castellano; "1." en el inglés antiguo (61990CJ0006)
/** Fallo a partir de sus párrafos: introducción (hasta el primer punto "1)") y puntos; un párrafo sin número sigue al punto anterior. */
function falloDeParrafosTJUE(parrafos) {
  const ps = parrafos.map((p) => p.trim()).filter((p) => p && !esFirmaOLenguaTJUE(p));
  if (!ps.length) return null;
  const unir = (a, b) => (/[.;:]$/.test(a) ? `${a}\n${b}` : `${a} ${b}`);
  const primero = ps.findIndex((p) => RE_PUNTO_FALLO_TJUE.test(p));
  let introduccion;
  let resto;
  if (primero > 0) { introduccion = ps.slice(0, primero).join(' '); resto = ps.slice(primero); }
  else if (primero === 0) { introduccion = null; resto = ps; }
  else { introduccion = ps[0]; resto = ps.slice(1).length ? [ps.slice(1).reduce(unir)] : []; }
  const puntos = [];
  for (const p of resto) {
    if (RE_PUNTO_FALLO_TJUE.test(p) || !puntos.length) puntos.push(p);
    else puntos[puntos.length - 1] = unir(puntos[puntos.length - 1], p);
  }
  return { introduccion, puntos };
}

/** Pila de títulos vigentes → `seccion` del apartado (el de nivel más bajo) e índice con primer_apartado. */
function crearTitulosTJUE() {
  const pila = [];
  const indice = [];
  return {
    indice,
    titulo(nivel, titulo) {
      if (!titulo) return;
      pila.length = Math.max(0, nivel - 1);
      pila[nivel - 1] = titulo;
      indice.push({ nivel, titulo, primer_apartado: null });
    },
    apartado(numero) {
      for (const e of indice) if (e.primer_apartado === null) e.primer_apartado = numero;
      for (let i = pila.length - 1; i >= 0; i--) if (pila[i]) return pila[i];
      return null;
    },
  };
}

const RE_APARTADO_CURIA_TJUE = /class\s*=\s*["']?C01Point(?:numerote)?AltN/i;

/** Formato A — HTML 4 de CURIA (clases C01…, C04-C06, C41/C30…, C77). Número del NAME="pointN" o, si no hay (2005), del texto.
    Las conclusiones recientes usan la misma plantilla con `C01PointAltN` y títulos `C21`-`C24Titrenumerote` (nivel 1-4);
    en ellas, un `C04`-`C06` es un subtítulo del último título numerado. */
function extraerCuriaHtml(html) {
  let cuerpo = cuerpoTJUE(html);
  const primerC01 = cuerpo.search(RE_APARTADO_CURIA_TJUE);
  const hr = primerC01 >= 0 ? cuerpo.slice(primerC01).search(/<hr\b/i) : -1;
  if (hr >= 0) cuerpo = cuerpo.slice(0, primerC01 + hr); // tras el <HR> solo hay notas al pie
  const t = crearTitulosTJUE();
  const encabezado = [];
  const apartados = [];
  let actual = null;
  let falloPs = null;
  let nivelNumerado = 0;
  const re = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(cuerpo))) {
    const cls = claseTJUE(m[1]);
    if (/^C77/i.test(cls)) break;
    if (/^C42|Footnote/i.test(cls)) continue;
    const titulo = /^C0([456])Titre/i.exec(cls);
    if (titulo) { t.titulo(nivelNumerado + Number(titulo[1]) - 3, textoFragmentoTJUE(m[2])); actual = null; continue; }
    const numerado = /^C2[1-4]Titrenumerote([1-4])/i.exec(cls);
    if (numerado) { nivelNumerado = Number(numerado[1]); t.titulo(nivelNumerado, textoFragmentoTJUE(m[2])); actual = null; continue; }
    if (/^C01Point/i.test(cls)) {
      const ancla = /name\s*=\s*["']?point(\d+)/i.exec(m[2]);
      let texto = textoFragmentoTJUE(m[2]);
      let numero = ancla ? Number(ancla[1]) : null;
      const lider = /^(\d{1,4})\.?\s+/.exec(texto);
      if (lider && (numero === null || Number(lider[1]) === numero)) { numero = Number(lider[1]); texto = texto.slice(lider[0].length); }
      if (numero === null) { if (actual) actual.partes.push(texto); continue; }
      actual = { numero, seccion: t.apartado(numero), partes: [texto] };
      apartados.push(actual);
      falloPs = null;
      continue;
    }
    if (/^C41Dispositif/i.test(cls)) { falloPs = [textoFragmentoTJUE(m[2])]; actual = null; continue; }
    const texto = textoFragmentoTJUE(m[2]);
    if (!texto) continue;
    if (falloPs) { falloPs.push(texto); continue; }
    if (actual) { actual.partes.push(texto); continue; }
    if (!apartados.length && /^C(19|36|38|71)/i.test(cls)) encabezado.push(texto);
  }
  return {
    formato: 'curia-html',
    provisional: esProvisionalTJUE(cuerpo),
    encabezado,
    indice: t.indice,
    apartados: apartados.map((a) => ({ numero: a.numero, seccion: a.seccion, texto: a.partes.filter(Boolean).join('\n') })),
    fallo: falloPs ? falloDeParrafosTJUE(falloPs) : null,
  };
}

/** Formato B — HTML 4 antiguo de EUR-Lex sin clases: secciones por <h2>; apartados "N texto" solo en Motivación y Costas. */
function extraerEurlexAntiguo(html) {
  const cuerpo = cuerpoTJUE(html);
  const partes = cuerpo.split(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i);
  const secciones = [];
  for (let i = 1; i < partes.length; i += 2) secciones.push({ nombre: textoFragmentoTJUE(partes[i]), html: partes[i + 1] || '' });
  const parrafos = (h) => String(h).split(/<p\b[^>]*>|<\/p>/i).map(textoFragmentoTJUE).flatMap((x) => x.split('\n')).map((x) => x.trim()).filter(Boolean);
  const t = crearTitulosTJUE();
  const apartados = [];
  let ultimo = 0;
  for (const s of secciones.filter((x) => /^(Motivaci[oó]n|Grounds|Decisi[oó]n sobre las costas|Decision on costs)/i.test(x.nombre))) {
    for (const p of parrafos(s.html)) {
      const n = /^(\d{1,4})\s+(\S[\s\S]*)$/.exec(p);
      if (n && Number(n[1]) === ultimo + 1) {
        ultimo = Number(n[1]);
        t.apartado(ultimo); // primer_apartado del índice (sin `seccion`: diseño, formato B)
        apartados.push({ numero: ultimo, seccion: null, partes: [n[2]] });
      } else if (apartados.length && (p.length > 120 || /[.;:,»”)\]]$/.test(p))) {
        apartados[apartados.length - 1].partes.push(p);
      } else if (p.length <= 120) {
        t.titulo(1, p);
      }
    }
  }
  const fallo = secciones.find((x) => /^(Parte dispositiva|Operative part)/i.test(x.nombre));
  const trasH1 = cuerpo.slice(Math.max(0, cuerpo.search(/<\/h1>/i)));
  const strong = /<strong\b[^>]*>([\s\S]*?)<\/strong>/i.exec(trasH1);
  return {
    formato: 'eurlex-antiguo',
    provisional: esProvisionalTJUE(cuerpo),
    encabezado: strong ? [textoFragmentoTJUE(strong[1])] : [],
    indice: t.indice,
    apartados: apartados.map((a) => ({ numero: a.numero, seccion: null, texto: a.partes.join('\n') })),
    fallo: fallo ? falloDeParrafosTJUE(parrafos(fallo.html)) : null,
  };
}

/**
 * Formato C — XHTML de la Recopilación electrónica: `coj-count` (o `count`, sin prefijo, visto en una sentencia
 * de 2015) con id="pointN" en una celda y el texto en la(s) celda(s) siguiente(s). El apartado acaba al cerrarse su
 * tabla. Títulos: `title-grseq-N` (2015) o párrafo de nivel superior solo en negrita (conclusiones, con índice coj-NTOCn).
 */
function extraerRecopilacionXhtml(html) {
  const cuerpo = cuerpoTJUE(html)
    .replace(/<p\b[^>]*class\s*=\s*["'](?:coj-)?note\b[^"']*["'][^>]*>[\s\S]*?<\/p>/gi, '')
    .replace(/<hr\b[^>]*>/gi, '');
  const toc = new Map();
  for (const x of cuerpo.matchAll(/<p\b[^>]*class\s*=\s*["']coj-NTOC(\d)["'][^>]*>([\s\S]*?)<\/p>/gi)) toc.set(norm(textoFragmentoTJUE(x[2])), Math.max(1, Number(x[1]) - 1));
  const nivelTitulo = (texto) => {
    if (toc.has(norm(texto))) return toc.get(norm(texto));
    if (/^[IVXLC]+\.\s/.test(texto)) return 1;
    if (/^[A-Z]\.\s/.test(texto)) return 2;
    if (/^\d+\)\s|^\d+\.\s/.test(texto)) return 3;
    return 4;
  };
  const t = crearTitulosTJUE();
  const encabezado = [];
  const apartados = [];
  const resto = [];
  let actual = null;
  let marca = null;
  let profundidad = 0;
  const re = /<(\/?)table\b[^>]*>|<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(cuerpo))) {
    if (m[2] === undefined) { // <table> o </table>
      if (m[1] === '/') {
        profundidad = Math.max(0, profundidad - 1);
        if (actual && profundidad < actual.profundidad) actual = null;
      } else profundidad++;
      continue;
    }
    const attrs = m[2] || '';
    const cls = claseTJUE(attrs);
    if (/coj-NTOC/i.test(cls)) continue;
    const punto = /\bid\s*=\s*["']point(\d+)["']/i.exec(attrs);
    if (/^(?:coj-)?count\b/i.test(cls) && punto) {
      const numero = Number(punto[1]);
      actual = { numero, seccion: t.apartado(numero), profundidad, partes: [] };
      apartados.push(actual);
      marca = null;
      continue;
    }
    const texto = textoFragmentoTJUE(m[3]);
    if (!texto) continue;
    const grseq = /^(?:coj-)?title-grseq-(\d)/i.exec(cls);
    const soloNegrita = /^(?:coj-)?normal$/i.test(cls) && !m[3].replace(/<span\b[^>]*class\s*=\s*["'](?:coj-)?bold["'][^>]*>[\s\S]*?<\/span>/gi, '').replace(/<[^>]+>/g, '').trim();
    if (profundidad === 0 && !actual && (grseq || (soloNegrita && (toc.has(norm(texto)) || /^([IVXLC]+|[A-Z]|\d+)[.)]\s/.test(texto))))) {
      t.titulo(grseq ? Math.max(1, Number(grseq[1]) - 1) : nivelTitulo(texto), texto);
      continue;
    }
    if (/^(?:coj-)?count\b/i.test(cls)) { marca = texto; continue; } // "–", "a)", "1)": se antepone al párrafo siguiente
    const conMarca = marca ? `${marca} ${texto}` : texto;
    marca = null;
    if (actual) actual.partes.push(conMarca);
    else if (apartados.length) resto.push(conMarca);
    else if (/^(?:coj-)?(sum-title-1|index)$/i.test(cls)) encabezado.push(texto);
  }
  const posibleFallo = resto.filter((p) => !esFirmaOLenguaTJUE(p));
  const esFallo = posibleFallo.length && (/:$/.test(posibleFallo[0]) || /\b(declara|decide|resuelve|dispone|ordena|declares|rules|orders|hereby)\b/i.test(posibleFallo[0]));
  return {
    formato: 'recopilacion-xhtml',
    provisional: esProvisionalTJUE(cuerpo),
    encabezado: encabezado.filter((x) => !/^(Índice|Sentencia|Auto|Contents|Judgment|Order)$/i.test(x)),
    indice: t.indice,
    apartados: apartados.map((a) => ({ numero: a.numero, seccion: a.seccion, texto: a.partes.join('\n') })),
    fallo: esFallo ? falloDeParrafosTJUE(posibleFallo) : null,
  };
}

/** Elige el extractor por detección (no por fecha). Sin apartados reconocibles → null (SIN_ESTRUCTURA). */
function estructuraJurisprudenciaTJUE(html) {
  const h = String(html || '');
  let est = null;
  if (RE_APARTADO_CURIA_TJUE.test(h)) est = extraerCuriaHtml(h);
  else if (/class\s*=\s*["'](?:coj-)?count["'][^>]*\bid\s*=\s*["']point\d+/i.test(h)) est = extraerRecopilacionXhtml(h);
  else if (/<h2\b[^>]*>\s*(?:Motivaci[oó]n|Grounds)\b/i.test(h)) est = extraerEurlexAntiguo(h);
  return est && est.apartados.length ? est : null;
}

/** Un apartado de más de TJUE_MAX_CARACTERES_APARTADO se corta en un límite de frase; nunca se resume ni se rellena. */
function cortarTextoTJUE(texto, max = TJUE_MAX_CARACTERES_APARTADO) {
  if (texto.length <= max) return { texto, truncado: false };
  const trozo = texto.slice(0, max);
  let corte = Math.max(trozo.lastIndexOf('. '), trozo.lastIndexOf('.\n'), trozo.lastIndexOf('; '), trozo.lastIndexOf(';\n'));
  corte = corte >= max / 2 ? corte + 1 : trozo.lastIndexOf(' ') > max / 2 ? trozo.lastIndexOf(' ') : max;
  const cortado = texto.slice(0, corte).trimEnd();
  return { texto: cortado, truncado: true, caracteres_omitidos: texto.length - cortado.length };
}

/** Estructura ya extraída (no el HTML) en caché: memoria 15 min y disco (si tjueCacheDisco), 24 h si provisional, 7 días si no. */
async function estructuraDocumentoTJUE(celex, idioma) {
  const key = `TJUEDOC|${celex}|${idioma}`;
  const mem = cacheGet(key);
  if (mem) return mem;
  if (tjueCacheDisco) {
    const disco = cacheDiskGet(key, TJUE_TTL_DEFINITIVO_MS);
    if (disco && disco.estado === 'OK' && !(disco.provisional && Date.now() - (disco.guardado || 0) > TJUE_TTL_PROVISIONAL_MS)) {
      cacheSet(key, disco);
      return disco;
    }
  }
  const doc = await documentoTJUE(celex, idioma);
  if (doc.estado !== 'OK') return doc;
  const est = estructuraJurisprudenciaTJUE(doc.html);
  if (!est) return { estado: 'SIN_ESTRUCTURA', manifestacion: doc.tipo };
  const r = { estado: 'OK', manifestacion: doc.tipo, guardado: Date.now(), ...est };
  cacheSet(key, r);
  if (tjueCacheDisco) cacheDiskSet(key, r);
  return r;
}

const ttlEstructuraTJUE = (est) => (est && est.provisional ? TJUE_TTL_PROVISIONAL_MS : TJUE_TTL_DEFINITIVO_MS);

function enteroPositivoTJUE(v, nombre) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new Error(`${nombre} debe ser un número entero positivo.`);
  return n;
}

/** Índice con rango de apartados por título ("3-12"): hasta el siguiente título de nivel igual o superior. */
function indiceConRangosTJUE(est) {
  const ultimo = est.apartados.length ? est.apartados[est.apartados.length - 1].numero : null;
  return est.indice.map((e, i) => {
    if (e.primer_apartado === null) return { nivel: e.nivel, titulo: e.titulo, apartados: null };
    const sig = est.indice.slice(i + 1).find((x) => x.nivel <= e.nivel && x.primer_apartado !== null && x.primer_apartado > e.primer_apartado);
    const fin = sig ? sig.primer_apartado - 1 : ultimo;
    return { nivel: e.nivel, titulo: e.titulo, apartados: fin > e.primer_apartado ? `${e.primer_apartado}-${fin}` : String(e.primer_apartado) };
  });
}

/**
 * Texto de una resolución del TJUE: sin apartados ni fallo → solo el índice; con apartados → como máximo
 * TJUE_MAX_APARTADOS y TJUE_MAX_CARACTERES, cortando por apartado entero, con `siguiente`; `fallo: true` → el fallo.
 */
async function textoJurisprudenciaTJUE(referencia, opciones = {}) {
  const lengua = idiomaUE(opciones.idioma);
  const vacio = (v) => v === undefined || v === null || v === '';
  // Parámetros: se validan antes de tocar la red.
  let lista = null;
  if (!vacio(opciones.apartados)) {
    const arr = Array.isArray(opciones.apartados) ? opciones.apartados : [opciones.apartados];
    if (!arr.length) throw new Error('"apartados" no puede ser una lista vacía.');
    if (arr.length > TJUE_MAX_APARTADOS) throw new Error(`Como máximo ${TJUE_MAX_APARTADOS} apartados por llamada en "apartados"; pide el resto en otra llamada.`);
    lista = [...new Set(arr.map((v) => enteroPositivoTJUE(v, 'Cada apartado')))];
  }
  const desde = vacio(opciones.apartado_desde) ? null : enteroPositivoTJUE(opciones.apartado_desde, 'apartado_desde');
  const hasta = vacio(opciones.apartado_hasta) ? null : enteroPositivoTJUE(opciones.apartado_hasta, 'apartado_hasta');
  if (lista && (desde !== null || hasta !== null)) throw new Error('Usa "apartados" o "apartado_desde"/"apartado_hasta", no los dos.');
  if (desde !== null && hasta !== null && hasta < desde) throw new Error('apartado_hasta no puede ser menor que apartado_desde.');
  const quiereFallo = opciones.fallo === true;
  const modoApartados = Boolean(lista) || desde !== null || hasta !== null;

  const base = { fuente: FUENTE_TJUE, tipo: TIPO_TJUE, consultado: hoyISO(), idioma: lengua };
  const r = await resolverReferenciaTJUE(referencia, { tipo: opciones.tipo });
  if (r.estado !== 'OK') {
    const { obra, ...resto } = r;
    return { ...base, ...resto, aviso: AVISO_TJUE };
  }
  const { obra } = r;
  const cx = partesCelexTJUE(obra.celex);
  const titulo = obra.titulos[lengua] || obra.titulos.es || obra.titulos.en;
  const meta = {
    celex: obra.celex,
    ecli: obra.ecli || null,
    asunto: asuntoDeTituloTJUE(titulo) || asuntoDeCelexTJUE(obra.celex),
    tipo_documento: cx.tipo_documento,
    fecha: obra.fecha ? fmtFecha(String(obra.fecha).replace(/-/g, '')) : null,
  };
  const url = enlaceTJUE(obra.celex, lengua);
  const pie = { url, atribucion: atribucionTJUE(obra.celex), aviso: AVISO_TJUE };
  if (!TJUE_TEXTO_ACTIVO) {
    return { ...base, estado: 'TEXTO_NO_DISPONIBLE_POR_LICENCIA', ...meta, detalle: 'Por ahora solo se ofrecen los metadatos de las resoluciones; el texto, en el enlace "url".', ...pie };
  }
  const est = await estructuraDocumentoTJUE(obra.celex, lengua);
  if (est.estado === 'IDIOMA_NO_DISPONIBLE') {
    const otra = est.otra_lengua_disponible;
    return {
      ...base, estado: 'IDIOMA_NO_DISPONIBLE', ...meta, otra_lengua_disponible: otra,
      detalle: otra
        ? `CELLAR no tiene esta resolución en ${IDIOMAS_UE[lengua].nombre}, sí en ${IDIOMAS_UE[otra].nombre}. No cambio de idioma por mi cuenta: pídela con idioma "${otra}" si el usuario lo acepta.`
        : `CELLAR no tiene el texto de esta resolución ni en castellano ni en inglés (muchos autos solo existen en la lengua de procedimiento y en francés). Consulta el enlace "url".`,
      ...pie,
    };
  }
  if (est.estado === 'SIN_TEXTO') {
    return { ...base, estado: 'SIN_TEXTO', ...meta, detalle: 'CELLAR lista la resolución pero no sirve ningún documento html/xhtml utilizable. Consulta el enlace "url".', ...pie };
  }
  if (est.estado === 'SIN_ESTRUCTURA') {
    return { ...base, estado: 'SIN_ESTRUCTURA', ...meta, detalle: 'El documento existe pero no localizo en él apartados numerados; no devuelvo texto sin estructura. Consulta el enlace "url".', ...pie };
  }

  const total = est.apartados.length;
  const ultimo = total ? est.apartados[total - 1].numero : 0;
  const comun = {
    ...base, estado: 'OK', ...meta,
    provisional: est.provisional,
    formato_origen: est.formato,
    apartados_totales: total,
  };
  if (!modoApartados && !quiereFallo) {
    return {
      ...comun,
      modo: 'indice',
      encabezado: est.encabezado.slice(0, 6),
      indice: indiceConRangosTJUE(est),
      primer_apartado: total ? est.apartados[0].numero : null,
      ultimo_apartado: ultimo || null,
      tiene_fallo: Boolean(est.fallo),
      caracteres_totales: est.apartados.reduce((s, a) => s + a.texto.length, 0),
      detalle: `Solo el índice. Pide los apartados que necesites ("apartados" o "apartado_desde"/"apartado_hasta", como máximo ${TJUE_MAX_APARTADOS} y ${TJUE_MAX_CARACTERES} caracteres por llamada) o "fallo": true.`,
      ...pie, nota: NOTA_TEXTO_TJUE,
    };
  }

  const salida = { ...comun };
  if (modoApartados) {
    const porNumero = new Map(est.apartados.map((a) => [a.numero, a]));
    let pedidos;
    if (lista) pedidos = lista;
    else {
      const d = desde ?? (est.apartados[0] ? est.apartados[0].numero : 1);
      const h = Math.min(hasta ?? ultimo, ultimo);
      pedidos = est.apartados.filter((a) => a.numero >= d && a.numero <= h).map((a) => a.numero);
    }
    const encontrados = pedidos.filter((n) => porNumero.has(n));
    const noEncontrados = lista ? lista.filter((n) => !porNumero.has(n)) : [];
    if (!encontrados.length) {
      return {
        ...base, estado: 'APARTADO_NO_ENCONTRADO', ...meta, apartados_totales: total,
        primer_apartado: total ? est.apartados[0].numero : null, ultimo_apartado: ultimo || null,
        detalle: `La resolución no tiene ese apartado (tiene ${total}, del ${total ? est.apartados[0].numero : '-'} al ${ultimo || '-'}).`,
        ...pie,
      };
    }
    const devueltos = [];
    let caracteres = 0;
    let truncado = false;
    for (const n of encontrados) {
      if (devueltos.length >= TJUE_MAX_APARTADOS) break;
      const a = porNumero.get(n);
      const c = cortarTextoTJUE(a.texto);
      if (devueltos.length && caracteres + c.texto.length > TJUE_MAX_CARACTERES) break;
      caracteres += c.texto.length;
      if (c.truncado) truncado = true;
      devueltos.push({ numero: a.numero, seccion: a.seccion, texto: c.texto, ...(c.truncado ? { truncado: true, caracteres_omitidos: c.caracteres_omitidos } : {}) });
    }
    const pendientes = encontrados.slice(devueltos.length);
    salida.apartados = devueltos;
    salida.truncado = truncado;
    if (pendientes.length) salida.siguiente = lista ? { apartados: pendientes } : { apartado_desde: pendientes[0], ...(hasta !== null ? { apartado_hasta: hasta } : {}) };
    if (noEncontrados.length) salida.apartados_no_encontrados = noEncontrados;
  }
  if (quiereFallo) {
    if (est.fallo) {
      const intro = est.fallo.introduccion ? cortarTextoTJUE(est.fallo.introduccion) : null;
      const puntos = est.fallo.puntos.map((p) => cortarTextoTJUE(p));
      salida.fallo = { introduccion: intro ? intro.texto : null, puntos: puntos.map((p) => p.texto) };
      if (puntos.some((p) => p.truncado) || (intro && intro.truncado)) salida.fallo.truncado = true;
    } else {
      salida.fallo = null;
      salida.detalle_fallo = cx.tipo === 'conclusiones'
        ? 'Las conclusiones del Abogado General no tienen fallo: proponen una respuesta al Tribunal (suele estar en los últimos apartados).'
        : 'No localizo el fallo en el documento. Consulta el enlace "url".';
    }
  }
  return { ...salida, ...pie, nota: NOTA_TEXTO_TJUE };
}

/** Fecha citada («19/11/2026», «1-2-2026», «2026-11-19») → «AAAA-MM-DD»; error si no es una fecha real. */
function fechaCitadaTJUE(v) {
  const s = String(v ?? '').trim();
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  let a, mes, d;
  if (m) [, d, mes, a] = m;
  else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [, a, mes, d] = m;
  else throw new Error('fecha no válida: usa DD/MM/AAAA o AAAA-MM-DD.');
  const iso = `${a}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const f = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(f.getTime()) || f.toISOString().slice(0, 10) !== iso) throw new Error('fecha no válida: usa DD/MM/AAAA o AAAA-MM-DD.');
  return iso;
}

/** ECLI citado (con o sin «ECLI:», minúsculas, espacios) → forma canónica; error si no es del TJ ni del TG. */
function ecliCitadoTJUE(v) {
  const s = String(v ?? '').replace(/\s+/g, '').toUpperCase();
  const e = /^EU:/.test(s) ? 'ECLI:' + s : s;
  if (!RE_ECLI_TJUE.test(e)) throw new Error('ecli no válido: forma "ECLI:EU:C:2026:994" (C = Tribunal de Justicia, T = Tribunal General).');
  return e;
}

const fechaLegibleTJUE = (iso) => (iso ? fmtFecha(String(iso).replace(/-/g, '')) : null);

/**
 * Verifica una cita de jurisprudencia del TJUE contra CELLAR. Orden (diseño 1.5), parando en la primera
 * discrepancia: existe → ECLI → fecha → tipo → apartado (y entonces su texto, con los límites de
 * textoJurisprudenciaTJUE). Comprueba los DATOS de la cita, no lo que el escrito atribuye a la resolución:
 * eso solo se comprueba leyendo el apartado. Nunca corrige la cita por su cuenta (regla 4).
 */
async function verificarJurisprudenciaTJUE(p = {}) {
  const lengua = idiomaUE(p.idioma);
  const vacio = (v) => v === undefined || v === null || v === '';
  // Parámetros: se validan todos antes de tocar la red.
  const tipoCitado = tipoPedidoTJUE(p.tipo);
  const ecliCitado = vacio(p.ecli) ? null : ecliCitadoTJUE(p.ecli);
  const fechaCitada = vacio(p.fecha) ? null : fechaCitadaTJUE(p.fecha);
  const apartado = vacio(p.apartado) ? null : enteroPositivoTJUE(p.apartado, 'apartado');
  const base = { fuente: FUENTE_TJUE, tipo: TIPO_TJUE, consultado: hoyISO(), idioma: lengua };
  const pie = { aviso: AVISO_TJUE };

  // 1) ¿Existe? Con el tipo citado si lo hay: «la sentencia C-…» busca la sentencia del asunto.
  let r = await resolverReferenciaTJUE(p.referencia, { tipo: tipoCitado });
  if (r.estado === 'NO_RESUELTA' && tipoCitado && r.documentos && r.documentos.length) {
    // El asunto existe pero no hay resolución del tipo citado: discrepancia de tipo, no «no existe».
    return {
      ...base, estado: 'DISCREPANCIA', campo: 'tipo', citado: tipoCitado,
      en_cellar: [...new Set(r.documentos.map((d) => d.tipo_documento))],
      asunto: r.asunto || null, documentos_del_asunto: r.documentos,
      detalle: `CELLAR no tiene ninguna resolución de tipo "${tipoCitado}" en ese asunto; sí las de documentos_del_asunto. No corrijas la cita sin decírselo al usuario.`,
      ...pie,
    };
  }
  if (r.estado !== 'OK') {
    const { obra, ...resto } = r;
    return { ...base, ...resto, ...pie };
  }
  const { obra } = r;
  const cx = partesCelexTJUE(obra.celex);
  const titulo = obra.titulos[lengua] || obra.titulos.es || obra.titulos.en;
  const asunto = asuntoDeTituloTJUE(titulo) || asuntoDeCelexTJUE(obra.celex);
  const ident = {
    resuelta_por: r.resuelta_por,
    celex: obra.celex,
    ecli: obra.ecli || null,
    asunto,
    tipo_documento: cx.tipo_documento,
    tribunal: TRIBUNALES_TJUE[cx.tribunal],
    fecha: fechaLegibleTJUE(obra.fecha),
  };
  const enlaces = { url: enlaceTJUE(obra.celex, lengua), atribucion: atribucionTJUE(obra.celex) };
  const urlCuria = urlCuriaTJUE(asunto, lengua);
  if (urlCuria) Object.assign(enlaces, { url_curia: urlCuria, nota_url_curia: NOTA_URL_CURIA });
  const discrepancia = (campo, citado, enCellar, detalle, extra = {}) => ({
    ...base, estado: 'DISCREPANCIA', campo, citado, en_cellar: enCellar, ...ident, ...extra,
    detalle: `${detalle} No corrijas la cita sin decírselo al usuario.`, ...enlaces, ...pie,
  });
  const comprobado = { existe: 'sí' };
  const noComprobado = [];

  // 2) ECLI
  if (ecliCitado) {
    if (!obra.ecli) {
      noComprobado.push('ecli');
      comprobado.ecli = 'no comprobable: CELLAR no da ECLI para esta resolución';
    } else if (obra.ecli !== ecliCitado) {
      const otro = (r.documentos || []).find((d) => d.ecli === ecliCitado);
      return discrepancia('ecli', ecliCitado, obra.ecli,
        otro
          ? `El ECLI citado es el de otro documento del mismo asunto (${otro.tipo_documento}, ${otro.celex}), no el de esta resolución.`
          : 'El ECLI citado no es el de esa resolución según CELLAR.',
        otro ? { ecli_citado_corresponde_a: otro } : {});
    } else comprobado.ecli = 'coincide';
  }

  // 3) Fecha
  if (fechaCitada) {
    if (!obra.fecha) {
      noComprobado.push('fecha');
      comprobado.fecha = 'no comprobable: CELLAR no da fecha para esta resolución';
    } else if (String(obra.fecha).slice(0, 10) !== fechaCitada) {
      return discrepancia('fecha', fechaLegibleTJUE(fechaCitada), ident.fecha, 'La fecha citada no es la de esa resolución según CELLAR.');
    } else comprobado.fecha = 'coincide';
  }

  // 4) Tipo (con referencia por CELEX o ECLI el tipo lo fija el documento, no la búsqueda)
  if (tipoCitado) {
    if (cx.tipo !== tipoCitado) {
      return discrepancia('tipo', tipoCitado, cx.tipo_documento, `Se cita como "${tipoCitado}", pero ese documento es: ${cx.tipo_documento}.`, { documentos_del_asunto: r.documentos });
    }
    comprobado.tipo = 'coincide';
  }

  const nota = 'Comprueba los datos de la cita (existencia, ECLI, fecha, tipo y apartado), no lo que el escrito atribuye a la resolución: eso solo se comprueba leyendo el apartado.';
  // 5) Apartado: su texto, con los mismos límites y estados que ue_texto_jurisprudencia.
  if (apartado !== null) {
    const t = await textoJurisprudenciaTJUE(obra.celex, { apartados: [apartado], idioma: lengua });
    const { fuente, tipo, consultado, idioma, estado, celex, ecli, asunto: _a, tipo_documento, fecha, url, atribucion: _at, aviso, ...resto } = t;
    if (estado !== 'OK') {
      return {
        ...base, estado, ...ident, comprobado, ...(noComprobado.length ? { no_comprobado: noComprobado } : {}),
        ...resto,
        ...(estado === 'APARTADO_NO_ENCONTRADO' ? { detalle: `${resto.detalle} La cita señala el apartado ${apartado}: no corrijas la cita sin decírselo al usuario.` } : {}),
        ...enlaces, ...pie,
      };
    }
    comprobado.apartado = 'existe';
    return {
      ...base, estado: 'OK', ...ident, comprobado, ...(noComprobado.length ? { no_comprobado: noComprobado } : {}),
      ...resto, detalle: nota, ...enlaces, ...pie,
    };
  }
  return {
    ...base, estado: 'OK', ...ident, comprobado, ...(noComprobado.length ? { no_comprobado: noComprobado } : {}),
    documentos_del_asunto: r.documentos, detalle: nota, ...enlaces, ...pie,
  };
}

/* ------------------------------------------------------------------ */
/* Fase 2: extracción y verificación de citas                          */
/* ------------------------------------------------------------------ */

const ORDINAL = '(?:\\s*(?:bis|ter|qu[aá]ter|quinquies|sexies|septies|octies))?';

// El "hint" (nombre de la norma) se captura en LOOKAHEAD: así no consume texto
// y no se pierde la cita que venga justo detrás.
// Tras el número, el espacio no cruza "\\n" ([^\\S\\n] = espacio salvo salto):
// extraerCitas ya une los saltos de línea simples, así que cualquier "\\n" que
// quede es un cambio de párrafo, y lo que venga después no es la norma citada.
const RE_ARTICULO = new RegExp(
  `\\b(?:art[íi]culos?|arts?\\.)\\s*(\\d+${ORDINAL}(?:\\.\\d+)*${ORDINAL})[^\\S\\n]*(?:[ºo°][^\\S\\n]*)?` +
    `(?:,?[^\\S\\n]*(?:de[^\\S\\n]+l[ao]s?|del|de)[^\\S\\n]+)?(?=([^;.()\\n]{0,80}))`,
  'gi'
);

// Enumeraciones encadenadas: "arts. 9, 10 y 11 del ET"
// "y el 3 del…", "y al 3": el determinante solo vale ante un número que no sea una cantidad ("el 10 %", "el 5 de enero").
const RE_ENUM = new RegExp(
  `^\\s*(?:,|;)?\\s*(?:(?:y|e)\\s+(?:(?:el|al)\\s+(?!\\d+(?:[.,]\\d+)?\\s*(?:%|por\\s+ciento|euros?|d[ií]as?|meses|a[ñn]os|horas|de\\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre)\\b)))?|(?:y|e)?\\s*)(\\d+${ORDINAL}(?:\\.\\d+)*)\\s*`,
  'i'
);
// "el artículo 1 y al artículo 3 del Reglamento…": el 1 comparte la norma del siguiente artículo, que es el que la nombra.
const RE_ENLACE_OTRO_ARTICULO = /^\s*(?:,\s*)?(?:y|e)\s+(?:(?:a|de)\s+)?(?:el|al|del|la|los|las)?\s*(?:art[íi]culos?|arts?\b)/i;

const RE_NORMA_SUELTA =
  /\b(Ley\s+Org[áa]nica|Real\s+Decreto[-\s]?ley|Real\s+Decreto\s+Legislativo|Real\s+Decreto|Ley)\s+(\d+\/\d{4})/gi;

// Lo único que se añade a una cita suelta: la fecha pegada a su número. Nada de
// lo que el escrito diga después.
const RE_FECHA_DE_CITA =
  /^[^\S\n]*,?[^\S\n]*de[^\S\n]+\d{1,2}[^\S\n]+de[^\S\n]+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre)(?![a-záéíóúñ])(?:[^\S\n]+del?[^\S\n]+\d{4}(?!\d))?/i;

// Órdenes, Resoluciones y Decretos autonómicos se citan por fecha, no por número
// oficial ("Orden de 4 de mayo de 2009..."): sin esto, una cita así no se detecta
// nunca, porque no encaja en RE_ARTICULO (no lleva "art. N" delante) ni en
// RE_NORMA_SUELTA (no lleva "N/AAAA"). Es el único patrón que hace resoluble una
// norma vía verificarCitaEuskadi. El contexto tras la fecha (lookahead, como en
// RE_ARTICULO) se guarda aparte (`contexto`) para desambiguar cuando varios
// departamentos publican una norma del mismo tipo el mismo día — la cita que se
// muestra y la que se busca se quedan solo con la fecha: el contexto es texto del
// escrito y no sale nunca en una petición ni en la salida.
const RE_NORMA_POR_FECHA = new RegExp(
  '\\b((?:Orden|Resoluci[óo]n|Decreto(?:\\s+Legislativo)?|Ley(?:\\s+Foral)?)\\s+de\\s+\\d{1,2}\\s+de\\s+[a-záéíóúñ]+\\s+de\\s+\\d{4})\\b' +
    '(?=([^;.()\\n]{0,100}))',
  'gi'
);

// Actos de la UE (1.7.0). "Reglamento (UE) n.º 1215/2012" no cabe en el contexto de
// RE_ARTICULO, que se corta en "(" y en "." para no saltar a otra frase; antes de
// buscar citas se reescribe como "Reglamento UE 1215/2012" (sin paréntesis ni "n.º").
const RE_ACTO_UE_NORMALIZAR =
  /\b(Reglamento|Directiva|Decisi[óo]n)((?:\s+(?:Delegad[oa]|de\s+Ejecuci[óo]n))?)\s*\(\s*(UE|CE|CEE|Euratom)(\s*,\s*Euratom)?\s*\)\s*(?:(?:n\.?\s*[ºo°]|núm)\.?\s*)?/gi;
const RE_NORMA_UE =
  /\b(?:Reglamento|Directiva|Decisi[óo]n)(?:\s+(?:Delegad[oa]|de\s+Ejecuci[óo]n))?\s+(?:UE|CE|CEE|Euratom)(?:\s+Euratom)?\s+\d{1,4}\/\d{1,4}\b|\bDirectiva\s+\d{2,4}\/\d{1,4}\/(?:UE|CE|CEE)\b/gi;

/** Limpia el fragmento que sigue a un artículo hasta dejar el nombre de la norma. */
function limpiarHint(s) {
  let h = String(s || '').replace(/\s+/g, ' ');
  const cortes = [
    /\b(?:art[íi]culos?|arts?\.)/i,
    // Hallazgo de gravedad baja (revisión 21/09/2026): "y al"/"y del" (formas
    // contraídas de "y a el"/"y de el") no se reconocían como conector hacia
    // OTRA cita -- caso real: "art. 1.902 CC y al artículo 1.544..." dejaba
    // la etiqueta con basura pegada al final ("art. 1.902 CC y al") en vez
    // de cortar en "CC", porque el corte de "artículo" ya había pasado y
    // solo quedaba "y al" suelto sin más regla que lo recortase.
    // Excepción: "...de Régimen Jurídico de las Administraciones Públicas y
    // del Procedimiento Administrativo Común" (Ley 30/1992) es título oficial.
    /\s+(?:y|e)\s+(?:el|la|los|las|al|del)\s+(?!Procedimiento\s+Administrativo\b)/i,
    /\s+as[íi]\s+como\s+/i,
    /\s+en\s+relaci[óo]n\s+/i,
    // Conectores que abren OTRA referencia sin pasar por "y el"/"y al":
    // "...ET y con el art. 5...", "...ET conforme a la Ley 30/1992".
    /\s+(?:y|e)\s+(?:con|en|seg[uú]n|conforme|a\s+(?:el|la|los|las))\s+/i,
    // "...art. 34 del ET y por la Ley 30/1992" (14/10/2026): "y por" no
    // encajaba en ninguna regla y la etiqueta arrastraba la otra ley, cuyo
    // número ganaba en resolverNorma (B2). Se respeta "y por el/la que...",
    // que sí es título oficial ("Real Decreto ..., por el que se aprueba ...
    // y por el que se regula ...").
    /\s+(?:y|e)\s+por\s+(?:el|la|los|las|lo)\s+(?!(?:que|cual(?:es)?)\b)/i,
    /\s+(?:conforme\s+a|seg[uú]n|de\s+acuerdo\s+con|de\s+conformidad\s+con|en\s+virtud\s+de)\s+/i,
    // Coma: antes solo se cortaba en " ," (espacio ANTES de la coma, que casi
    // nadie escribe), así que "art. 9999 del Estatuto de los Trabajadores,
    // conforme a la Ley 30/1992" dejaba como norma "Estatuto de los
    // Trabajadores, conforme a la Ley 30/1992" -- y en resolverNorma el
    // número oficial gana (B2), con lo que la cita se verificaba contra la
    // Ley 30/1992 en vez de contra el ET. Ahora se corta en cualquier coma
    // SALVO que lo que sigue sea continuación del título oficial de la
    // propia norma (", de 1 de octubre", ", de reforma de...", ", del
    // Procedimiento...", ", por el que se aprueba...", ", sobre...",
    // ", reguladora de..."): ahí el número que aparezca sí es el de la norma
    // citada y debe seguir ganando. ", de acuerdo con"/", de conformidad
    // con"... empiezan por "de" pero no son título, y sí se cortan.
    new RegExp(
      '\\s*,(?!\\s*(?:' +
        'del(?!\\s+mismo\\b)|sobre|reguladora?|regulador|relativ[ao]|general|org[áa]nica|' +
        'para(?!\\s+(?:ello|eso|esto)\\b)|por\\s+(?:el|la|los|las)\\s+que|' +
        'de(?!\\s+(?:acuerdo|conformidad|modo|forma|manera|lo|nuevo|hecho|igual|otr[ao]s?|ah[ií]|ser|haber)\\b)' +
        ')\\b)',
      'i'
    ),
  ];
  for (const c of cortes) {
    const i = h.search(c);
    if (i > 0) h = h.slice(0, i);
  }
  if (/^(?:y|e)\b/i.test(h.trim())) return ''; // un conector hacia otra referencia no es nombre de norma
  return h
    .replace(/^\s*(?:de\s+l[ao]s?|del|de|,)\s+/i, '')
    .replace(/\s+\b(?:arts?|y|e|o)\s*$/i, '')
    .trim()
    .slice(0, 70);
}

// Fuga corregida el 27/11/2026: tras «art. N de» va el nombre de la norma... y lo
// que el escrito diga después. Solo el nombre puede salir en una petición o en la
// salida; sin un delimitador fiable, se avanza mientras las palabras parezcan parte
// de un título y se para en la primera de prosa.
const _TIPO_EN_NOMBRE = new Set(['ley', 'leyes', 'decreto', 'real', 'reglamento', 'orden', 'circular', 'resolucion', 'instruccion', 'codigo', 'estatuto', 'convenio', 'constitucion', 'directiva', 'decision', 'carta', 'texto', 'regulation', 'directive']);
const _PREAMBULO_NOMBRE = new Set(['el', 'la', 'citado', 'citada', 'referido', 'referida', 'mencionado', 'mencionada', 'indicado', 'indicada', 'expresado', 'expresada', 'antedicho', 'antedicha', 'mismo', 'misma', 'propio', 'propia', 'vigente', 'actual', 'nuevo', 'nueva', 'anterior', 'derogado', 'derogada']);
const _ENLACE_NOMBRE = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'sobre']);
const _CALIFICATIVO_NOMBRE = new Set(['ley', 'decreto', 'decreto-ley', 'real', 'organica', 'foral', 'legislativo', 'legislativa', 'general', 'texto', 'refundido', 'delegado', 'delegada', 'ejecucion', 'magna', 'autonomia']);
const _TRATAMIENTO = new Set(['don', 'dona', 'd', 'dª', 'sr', 'sra']);

/** Parte inicial de `hint` que parece el nombre de la norma. */
function nombreDeNorma(hint) {
  const palabras = String(hint || '').split(' ').filter(Boolean);
  const nucleo = palabras.map((w) => w.replace(/^[«"“'‘[]+|[»"”'’\],:]+$/g, ''));
  const n = nucleo.map(norm);
  // Nombres usuales de la tabla de atajos, que pueden ir en minúsculas ("Código civil").
  const usuales = [...ATAJOS.flatMap((a) => a.nombres), ...ATAJOS_UE.flatMap((a) => a.siglas)].map((x) => norm(x).split(' '));
  const largoUsual = (i) => Math.max(0, ...usuales.filter((u) => u.every((w, j) => n[i + j] === w)).map((u) => u.length));
  let i = 0;
  while (i < n.length - 1 && _PREAMBULO_NOMBRE.has(n[i])) i++;
  let fin = i + Math.max(1, largoUsual(i)); // la primera palabra siempre
  const cabeza = n[i] || '';
  const seguir = _TIPO_EN_NOMBRE.has(cabeza) || /^\p{Lu}/u.test(nucleo[i] || '') || largoUsual(i) > 0;
  while (seguir && fin < n.length) {
    const w = n[fin];
    const usual = largoUsual(fin);
    if (_TRATAMIENTO.has(w)) break;
    if (usual) fin += usual;
    else if (/^\p{Lu}/u.test(nucleo[fin]) || /^\d+\/\d+(?:\/\p{L}+)?$/u.test(w) || _ENLACE_NOMBRE.has(w) || _CALIFICATIVO_NOMBRE.has(w)) fin++;
    else if (/^\d{4}$/.test(w) && /^del?$/.test(n[fin - 1])) fin++; // "... de 1881"
    else if (/^\d{1,4}$/.test(w) && fin === i + 1) fin++; // "Convenio 158"
    else if (/^\d{1,2}$/.test(w) && n[fin + 1] === 'de' && MESES_ES[n[fin + 2]]) fin += 3; // "de 1 de octubre"
    else break;
  }
  while (fin > i + 1 && _ENLACE_NOMBRE.has(n[fin - 1])) fin--;
  // "ley gallega 9/2007": el número, si va pegado al tipo, es parte del nombre.
  const numero = n.findIndex((w, k) => k > i && k <= i + 3 && /^\d+\/\d{4}$/.test(w));
  if (seguir && numero >= fin) fin = numero + 1;
  return palabras.slice(0, fin).join(' ').replace(/[,:]+$/, '');
}

const RE_HINT_POR_FECHA = new RegExp(
  `^(?:(?:citad|referid|mencionad|indicad|expresad|antedich)[oa]\\s+)?(${CITA_POR_FECHA})\\b`,
  'i'
);

function extraerCitas(texto) {
  // Un salto de línea SIMPLE (ajuste de línea de un escrito pegado) no separa
  // citas: "arts. 1902 y 1903⏎    del Código Civil" es una sola. Como los
  // patrones de contexto no cruzan "\n" (para no saltar a otro párrafo),
  // antes esa cita se quedaba sin norma y salía NO_RESUELTA. Se une la línea
  // con un espacio (absorbiendo la sangría, que si no se comería la ventana
  // de contexto); una línea en blanco sigue siendo un corte de párrafo.
  texto = String(texto || '')
    .replace(/[ \t]*\r?\n(?![ \t]*\r?\n)[ \t]*/g, ' ')
    .replace(RE_ACTO_UE_NORMALIZAR, (_, tipo, sub, org, euratom) => `${tipo}${sub} ${org}${euratom ? ' Euratom' : ''} `);
  const citas = [];
  const vistos = new Set();
  let m;

  RE_ARTICULO.lastIndex = 0;
  const grupos = [];
  while ((m = RE_ARTICULO.exec(texto))) {
    const numeros = [m[1].replace(/\s+/g, ' ').trim()];
    let resto = m[2] || '';

    // Absorbe "…, 10 y 11" antes de quedarse con el nombre de la norma.
    let mm;
    while ((mm = RE_ENUM.exec(resto)) && numeros.length < 12) {
      numeros.push(mm[1].replace(/\s+/g, ' ').trim());
      resto = resto.slice(mm[0].length);
    }
    // Si lo siguiente es "y (al) artículo N", este grupo no nombra norma: usa la del siguiente.
    const hereda = RE_ENLACE_OTRO_ARTICULO.test(resto);
    // La norma es solo su nombre (si se cita por fecha, hasta la fecha); el resto
    // queda como contexto local.
    const completo = hereda ? '' : limpiarHint(resto);
    const porFecha = RE_HINT_POR_FECHA.exec(completo);
    const hint = porFecha ? porFecha[1] : nombreDeNorma(completo);
    const contexto = hint === completo ? undefined : completo;
    grupos.push({ numeros, hereda, hint, contexto, porFecha });
  }
  // De derecha a izquierda, para encadenar "art. 1 y al art. 2 y al art. 3 del X".
  for (let k = grupos.length - 2; k >= 0; k--) {
    if (grupos[k].hereda && grupos[k + 1].hint) {
      Object.assign(grupos[k], { hint: grupos[k + 1].hint, contexto: grupos[k + 1].contexto, porFecha: grupos[k + 1].porFecha });
    }
  }
  for (const { numeros, hint, contexto, porFecha } of grupos) {
    for (const articulo of numeros) {
      // Si lo recortado lleva fecha o número, puede ser otra norma: no se agrupa.
      const clave = `A|${norm(articulo)}|${norm(contexto && (porFecha || /\d/.test(contexto)) ? contexto : hint)}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      citas.push({
        tipo: 'articulo',
        cita: `art. ${articulo}${hint ? ' ' + hint : ''}`,
        articulo,
        norma_texto: hint,
        ...(contexto ? { contexto } : {}),
      });
    }
  }

  // El rango es parte de la cita: "Ley 1/1996" y "Ley Orgánica 1/1996" son dos normas.
  // La repetida sin fecha se funde con la fechada; dos fechas distintas son dos citas.
  const sueltas = new Map();
  RE_NORMA_SUELTA.lastIndex = 0;
  while ((m = RE_NORMA_SUELTA.exec(texto))) {
    const fin = RE_NORMA_SUELTA.lastIndex;
    const cola = RE_FECHA_DE_CITA.exec(texto.slice(fin, fin + 60));
    const etiqueta = (m[0] + (cola ? cola[0] : '')).replace(/\s+/g, ' ').trim();
    const clave = sinGuiones(m[0]);
    if (!sueltas.has(clave)) sueltas.set(clave, new Map());
    const porFechaCitada = sueltas.get(clave);
    const fecha = fechaTrasNumero(etiqueta, m[2]) || '';
    if (!porFechaCitada.has(fecha)) porFechaCitada.set(fecha, { tipo: 'norma', cita: etiqueta, numero_oficial: m[2], norma_texto: etiqueta });
  }
  for (const porFechaCitada of sueltas.values()) {
    if (porFechaCitada.size > 1) porFechaCitada.delete('');
    citas.push(...porFechaCitada.values());
  }

  RE_NORMA_UE.lastIndex = 0;
  while ((m = RE_NORMA_UE.exec(texto))) {
    const etiqueta = m[0].replace(/\s+/g, ' ').trim();
    const clave = `U|${celexDeCita(etiqueta)[0] || norm(etiqueta)}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    citas.push({ tipo: 'norma', cita: etiqueta, numero_oficial: etiqueta });
  }

  RE_NORMA_POR_FECHA.lastIndex = 0;
  while ((m = RE_NORMA_POR_FECHA.exec(texto))) {
    const etiqueta = m[1].trim();
    const clave = `F|${norm(etiqueta)}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    const contexto = (etiqueta + ' ' + (m[2] || '')).slice(0, 160).trim();
    citas.push({ tipo: 'norma', cita: etiqueta, numero_oficial: etiqueta, contexto });
  }
  citas.push(...extraerCitasTJUE(texto));
  return sinNormaDeArticulo(citas);
}

/* «art. 6 del Reglamento (UE) 2016/679» lo detectaban dos patrones: el del artículo y el de la norma suelta (o
   europea), y salían dos filas de la misma norma (decisión de José Luis, 12/12/2026: una sola). La fila del artículo
   ya resuelve la norma y da su vigencia (derogada, anulada, agotada), así que la de la norma sobra. Solo se quita si la
   norma citada es el principio del nombre que lleva el artículo: con una fecha u otro dato que el artículo no tiene,
   o con otro rango («Ley 3/2018» frente a «Ley Orgánica 3/2018»), se queda. Las citas por fecha no se tocan. */
function sinNormaDeArticulo(citas) {
  const deArticulo = citas.filter((c) => c.tipo === 'articulo' && c.norma_texto).map((c) => sinGuiones(c.norma_texto));
  if (!deArticulo.length) return citas;
  return citas.filter((c) => !(c.tipo === 'norma' && !c.contexto && deArticulo.some((n) => n.startsWith(sinGuiones(c.cita)))));
}

/* Citas del TJUE (fase E): asunto «C-29/25» / «T-145/24» (con o sin «asunto», con sufijo P, RENV…) y ECLI:EU:C|T:…
   Solo se detectan; la verificación va a CELLAR (verificarJurisprudenciaTJUE). A la red solo van asunto, ECLI, tipo y
   fecha, nunca la prosa. Ante la duda no se toma ningún dato: mejor «existe» sin comparar que un «coincide» o un
   «no coincide» falso.
   - Tipo y fecha salen de una cabecera («sentencia…», «STJUE de…», «auto…», «conclusiones…») escrita ANTES del número
     y unida a él: entre ambos solo caben «asunto», «dictada en…» y el nombre de las partes. Nunca de otra resolución.
   - Un ECLI solo se une al asunto al que acompaña; si va suelto, es otra cita.
   - Las menciones repetidas de un asunto se funden si no chocan; si no, son citas distintas. */
const RE_ASUNTO_EN_TEXTO = /(?<![A-Za-z0-9])([CT])\s*[-‐-―−]\s*(\d{1,4})\s*\/\s*(\d{2})(?:\s+(P|RENV|REV|INT|DEP|OP|AJ|R|PPU))?(?![\d/])/g;
const RE_ECLI_EN_TEXTO = /(?<![A-Za-z0-9])ECLI\s*:\s*EU\s*:\s*([CT])\s*:\s*(\d{4})\s*:\s*(\d{1,5})(?![\d])/gi;
const RE_ECLI_SUELTO_TJUE = /(?:ECLI\s*:\s*)?EU\s*:\s*[CT]\s*:\s*\d{4}\s*:\s*\d{1,5}/gi;
const RE_CABECERA_TJUE = /(?<![\p{L}\d])(sentencias?|autos?|conclusiones|S{1,2}TJ(?:UE|CE)|A{1,2}TJ(?:UE|CE)|S{1,2}TGUE|A{1,2}TGUE)(?![\p{L}\d])/giu;
// Fin de frase: punto seguido de mayúscula (no tras «núm.», «S.A.»…) o línea en blanco.
const RE_FIN_FRASE_TJUE = /(?<!\b(?:núm|num|as|n|art|Sr|Sra|S\.A|S\.L))\.\s+(?=[\p{Lu}¿«"(])|\n\s*\n/gu;
const FECHA_TJUE = '(\\d{1,2})\\s+de\\s+([a-záéíóúñ]+)\\s+de\\s+(\\d{4})';
const TRIBUNAL_TJUE = '(?:TJUE|TJCE|TGUE|TG|Tribunal\\s+de\\s+Justicia(?:\\s+de\\s+(?:la\\s+Uni[óo]n\\s+Europea|las\\s+Comunidades\\s+Europeas|la\\s+UE))?|Tribunal\\s+General(?:\\s+de\\s+(?:la\\s+Uni[óo]n\\s+Europea|la\\s+UE))?)';
const SALA_TJUE = '(?:Gran\\s+Sala|Sala\\s+\\p{L}+|Pleno)';
// Lo que puede seguir a la palabra que encabeza: tribunal, Abogado General, sala y fecha (grupos: tribunal, d, mes, año, tribunal).
const RE_COLA_CABECERA_TJUE = new RegExp(
  '^\\.?' +
    `(?:\\s+de\\s+(?:la\\s+)?${SALA_TJUE})?` +
    `(\\s+(?:del\\s+|de\\s+el\\s+)?${TRIBUNAL_TJUE})?` +
    '(?:\\s+del?\\s+(?:el\\s+|la\\s+)?Abogad[oa]\\s+General(?:\\s+(?:Sra?\\.\\s+)?(?:(?!presentad)[^,;.()\\d\\s]+\\s*){1,6})?)?' +
    `(?:\\s*\\((?:${SALA_TJUE})\\)|,?\\s+(?:de\\s+)?${SALA_TJUE})?` +
    '(?:\\s+«?\\p{Lu}[^,;.()\\d]{0,40}»?,)?' +
    `(?:,?\\s*(?:(?:presentadas|dictad[oa]s?)\\s+(?:el|con\\s+fecha)|de\\s+fecha|de|del)?\\s*${FECHA_TJUE}(\\s+del\\s+${TRIBUNAL_TJUE})?)?`,
  'u'
);
// La cabecera es de otro órgano o de otra resolución («del Juzgado», «de la Audiencia», «recurrida»): no vale.
const RE_OTRO_ORGANO_TJUE = new RegExp(
  `^(?:\\s+de\\s+la\\s+${SALA_TJUE})?\\s+(?:del|de\\s+la|de\\s+los|de\\s+el)\\s+(?!TJ|TG|Tribunal\\s+(?:de\\s+Justicia|General)\\b|Abogad|Gran\\s+Sala)\\p{Lu}|^\\s+(?:recurrid|apelad|impugnad|de\\s+instancia)`,
  'u'
);
const PALABRA_NOMBRE_TJUE = '\\p{Lu}[\\p{L}\\d.&\'’/-]*»?';
const NOMBRE_PARTES_TJUE = `(?:«?${PALABRA_NOMBRE_TJUE}(?:[\\s,]+(?:«?${PALABRA_NOMBRE_TJUE}|y|e|de|del|la|las|los|el|contra|frente|a|v|c\\.|otros)){0,18}\\s*[,(]?\\s*\\(?\\s*)?`;
const ASUNTO_DELANTE_TJUE = '(?:[Aa]suntos?\\s+(?:acumulados\\s+)?(?:(?:núm\\.|n\\.º|número)\\s*)?)?';
// Lo único que puede ir entre la cabecera y el número de asunto.
const RE_HUECO_TJUE = new RegExp(
  `^[\\s,:(\\[–—-]*(?:(?:dictad|recaíd)[ao]s?\\s+)?(?:en\\s+(?:el\\s+|los\\s+)?)?${ASUNTO_DELANTE_TJUE}${NOMBRE_PARTES_TJUE}${ASUNTO_DELANTE_TJUE}$`,
  'u'
);
// «…sentencias de D, C-1/49, y de D2, C-2/49»: la segunda hereda el tipo, con su propia fecha.
const RE_CONTINUACION_TJUE = new RegExp(`^[\\s,)\\]]*(?:(?:y|e)\\s+)?(?:(la|las|el|los)\\s+)?de\\s+(?:fecha\\s+)?${FECHA_TJUE}`, 'u');
const ARTICULOS_TIPO_TJUE = { sentencia: ['la', 'las'], auto: ['el', 'los'], conclusiones: ['las'] };
const RE_ECLI_DETRAS_TJUE = new RegExp(`^\\s*(?:[,(\\[–—-]\\s*(?:${NOMBRE_PARTES_TJUE})?)?[,(\\[]?\\s*$`, 'u');
const RE_ECLI_DELANTE_TJUE = /^\s*[,(\[–—-]?\s*(?:(?:en\s+el\s+)?asunto\s+)?$/;
const RE_NOMBRA_TRIBUNAL_TJUE = /Tribunal\s+(?:de\s+Justicia|General)|\bTJUE\b|\bTG\b|Uni[óo]n\s+Europea|Abogad[oa]\s+General|\b(?:SS?TJ(?:UE|CE)|AA?TJ(?:UE|CE)|SS?TGUE|AA?TGUE)\b/;

function fechaTJUE(dia, mes, anio) {
  const n = dia && MESES_ES[norm(mes)];
  return n ? `${anio}-${String(n).padStart(2, '0')}-${String(dia).padStart(2, '0')}` : null;
}

const trasUltimaFrase = (t) => t.split(RE_FIN_FRASE_TJUE).pop();

/** Cabecera (tipo y fecha) unida al número: se busca en el texto que lo precede desde la mención anterior. */
function cabeceraTJUE(tramo, anterior) {
  const zona = trasUltimaFrase(tramo);
  const trozo = zona.slice(zona.lastIndexOf(';') + 1).replace(RE_ECLI_SUELTO_TJUE, '');

  // Continuación de una enumeración.
  const c = anterior && anterior.tipo && RE_CONTINUACION_TJUE.exec(trozo);
  if (c && (c[1] ? ARTICULOS_TIPO_TJUE[anterior.tipo].includes(c[1]) : anterior.plural) && RE_HUECO_TJUE.test(trozo.slice(c[0].length))) {
    return { tipo: anterior.tipo, fecha: fechaTJUE(c[2], c[3], c[4]), plural: anterior.plural };
  }

  const palabras = [...trozo.matchAll(RE_CABECERA_TJUE)];
  if (!palabras.length) return null;
  const leidas = palabras.map((p) => {
    const despues = trozo.slice(p.index + p[0].length);
    const cola = RE_COLA_CABECERA_TJUE.exec(despues);
    return { p, despues, cola, fecha: cola && fechaTJUE(cola[2], cola[3], cola[4]) };
  });
  // Dos resoluciones fechadas delante del mismo número: no se sabe de cuál es.
  if (leidas.filter((x) => x.fecha).length > 1) return null;
  const { p, despues, cola, fecha } = leidas[leidas.length - 1];
  if (RE_OTRO_ORGANO_TJUE.test(despues)) return null;
  if (!RE_HUECO_TJUE.test(despues.slice(cola ? cola[0].length : 0))) return null;
  const w = norm(p[1]);
  const sigla = /tj(?:ue|ce)$|tgue$/.test(w);
  const tipo = w.startsWith('conclusion') ? 'conclusiones' : /^(sentencia|s{1,2}t)/.test(w) ? 'sentencia' : 'auto';
  const plural = w === 'conclusiones' ? false : /^(sentencias|autos|sst|aat)/.test(w);
  const tribunal = Boolean(cola && (cola[1] || cola[5]));
  // «los autos» a secas son las actuaciones, no una resolución.
  if ((w === 'autos' || w === 'sentencias') && !tribunal && !fecha) return null;
  // Sin el Tribunal de Justicia o el General nombrado en la frase, puede ser de cualquier órgano.
  if (!sigla && !tribunal && !RE_NOMBRA_TRIBUNAL_TJUE.test(zona.slice(zona.lastIndexOf(';') + 1))) return null;
  // «C-1/49, sentencia de…, C-2/49»: la cabecera pegada a una mención sin fecha puede ser de esta.
  if (anterior && !anterior.fecha && /^[\s,)\]]*[(–—-]?\s*$/.test(trozo.slice(0, p.index)) && zona === tramo && !zona.includes(';')) return null;
  return { tipo, fecha, plural };
}

/** ¿Los datos de dos menciones del mismo asunto se pueden juntar sin riesgo de inventar una discrepancia? */
function fundiblesTJUE(a, b) {
  const vacia = (x) => !x.tipo_resolucion && !x.ecli;
  if (vacia(a) || vacia(b)) return true;
  if (['tipo_resolucion', 'fecha', 'ecli'].some((k) => a[k] && b[k] && a[k] !== b[k])) return false;
  return (a.tipo_resolucion && a.tipo_resolucion === b.tipo_resolucion) || (a.ecli && a.ecli === b.ecli);
}

function extraerCitasTJUE(texto) {
  const t = String(texto || '');
  const eclis = [...t.matchAll(RE_ECLI_EN_TEXTO)].map((m) => (
    { ini: m.index, fin: m.index + m[0].length, ecli: `ECLI:EU:${m[1].toUpperCase()}:${m[2]}:${m[3]}`, usado: false }));
  const menciones = [...t.matchAll(RE_ASUNTO_EN_TEXTO)].map((m) => (
    { ini: m.index, fin: m.index + m[0].length, asunto: `${m[1]}-${Number(m[2])}/${m[3]}${m[4] ? ' ' + m[4].toUpperCase() : ''}` }));

  // ECLI: primero el que va detrás de un asunto; después, el que va delante de uno que no tiene.
  const unir = (mencion, ecli) => { if (ecli) { ecli.usado = true; mencion.ecli = ecli; } };
  for (const a of menciones) {
    unir(a, eclis.find((e) => !e.usado && e.ini >= a.fin && e.ini - a.fin <= 80 && RE_ECLI_DETRAS_TJUE.test(t.slice(a.fin, e.ini))));
  }
  for (const a of menciones) {
    if (!a.ecli) unir(a, eclis.find((e) => !e.usado && e.fin <= a.ini && a.ini - e.fin <= 30 && RE_ECLI_DELANTE_TJUE.test(t.slice(e.fin, a.ini))));
  }

  const citas = [];
  let anterior = null;
  let desde = 0;
  for (const a of menciones) {
    const cab = cabeceraTJUE(t.slice(Math.max(desde, a.ini - 300), a.ini), anterior);
    anterior = { tipo: cab && cab.tipo, fecha: cab && cab.fecha, plural: cab && cab.plural };
    desde = a.ecli && a.ecli.ini >= a.fin ? a.ecli.fin : a.fin;
    const dato = { asunto: a.asunto };
    if (cab) dato.tipo_resolucion = cab.tipo;
    if (cab && cab.fecha) dato.fecha = cab.fecha;
    if (a.ecli) dato.ecli = a.ecli.ecli;
    const igual = citas.find((c) => c.asunto === dato.asunto && fundiblesTJUE(c, dato));
    if (igual) Object.assign(igual, { ...dato, ...igual });
    else citas.push(dato);
  }

  const etiquetas = new Set();
  const out = citas.map(({ asunto, ...datos }) => {
    let cita = datos.ecli ? `${asunto} (${datos.ecli})` : asunto;
    // Dos citas distintas del mismo asunto se distinguen por sus datos.
    if (etiquetas.has(cita)) cita += ` [${[datos.tipo_resolucion, datos.fecha && datos.fecha.split('-').reverse().join('/')].filter(Boolean).join(' de ')}]`;
    etiquetas.add(cita);
    return { tipo: 'jurisprudencia_tjue', cita, referencia: asunto, ...datos };
  });
  const vistos = new Set(out.map((c) => c.ecli).filter(Boolean));
  for (const e of eclis) {
    if (e.usado || vistos.has(e.ecli)) continue;
    vistos.add(e.ecli);
    out.push({ tipo: 'jurisprudencia_tjue', cita: e.ecli, referencia: e.ecli, ecli: e.ecli });
  }
  return out;
}

/** ¿La referencia es un asunto del TJUE o un ECLI europeo (y no una norma)? */
function esCitaTJUE(texto) {
  const r = normalizarGuionesTJUE(texto);
  if (!r) return false;
  return RE_ASUNTO_TJUE.test(r) || RE_ECLI_TJUE.test(r.replace(/\s+/g, '').toUpperCase());
}

// B7: `fichaNorma` ya traía `anulada` y `vigencia_agotada`, pero `estado` solo
// miraba `derogada` -- una norma ANULADA (nula desde el origen, p. ej. por el
// Tribunal Constitucional -- distinto de "derogada", que es sustituida por una
// norma posterior) o con la VIGENCIA AGOTADA (una medida temporal cuyo plazo ya
// pasó) se daba igual como "OK"/"NORMA_VIGENTE", con el dato solo disponible
// como un booleano suelto que era fácil pasar por alto. Prioridad: anulada (más
// grave: nunca debió aplicarse) > derogada > vigencia agotada > vigente.
function estadoBaseNorma(ficha) {
  if (ficha.anulada) return 'NORMA_ANULADA';
  if (ficha.derogada) return 'NORMA_DEROGADA';
  if (ficha.vigencia_agotada) return 'VIGENCIA_AGOTADA';
  return null;
}

async function verificarCita(nombreNorma, articulo, contexto) {
  const ficha = await resolverNorma(nombreNorma, contexto);
  if (!ficha) {
    return {
      estado: 'NO_RESUELTA',
      detalle: `No he localizado ninguna norma consolidada que corresponda a "${nombreNorma}". Puede que no esté consolidada en el BOE (p. ej. normativa autonómica no incluida) o que la referencia sea incorrecta.`,
    };
  }

  // Con duda no se da veredicto de vigencia ni texto de ninguna (regla 4).
  if (ficha.ambigua) {
    const todas = ficha.id ? [resumenCandidata(ficha), ...ficha.alternativas] : ficha.alternativas;
    return {
      estado: 'AMBIGUA',
      ambigua: true,
      resuelta_por: ficha.origen,
      total_coincidencias: ficha.total_coincidencias,
      alternativas: todas.slice(0, MAX_ALTERNATIVAS),
      detalle: ficha.id
        ? `Hay ${ficha.total_coincidencias} normas que encajan igual con "${nombreNorma}" y no elijo ninguna: añade el rango completo, el título o la comunidad autónoma (ver "alternativas").`
        : `${ficha.aviso_ambiguedad} Ver "alternativas".`,
    };
  }

  const base = {
    norma: ficha.titulo,
    norma_id: ficha.id,
    resuelta_por: ficha.origen,
    derogada: ficha.derogada,
    fecha_derogacion: ficha.fecha_derogacion,
    anulada: ficha.anulada,
    vigencia_agotada: ficha.vigencia_agotada,
    eli: ficha.eli,
    url: ficha.url,
  };

  if (!articulo) {
    return {
      ...base,
      estado: estadoBaseNorma(ficha) || 'NORMA_VIGENTE',
      ...(ficha.actualizacion_comprobada === false ? { actualizacion_comprobada: false, aviso_actualizacion: ficha.aviso_actualizacion } : {}),
    };
  }

  const indice = await indiceNorma(ficha.id);
  const loc = localizarBloque(indice, articulo);
  if (!loc) {
    return {
      ...base,
      estado: 'ARTICULO_NO_ENCONTRADO',
      detalle: `La norma existe, pero no contiene ningún bloque que corresponda a "${articulo}". Revise la numeración.`,
    };
  }

  const cuerpo = await textoBloque(ficha.id, loc.bloque);
  // B6: si a única redacción dispoñible aínda non entrou en vigor (a súa
  // `fecha_vigencia` é futura), NON se pode dar coma "OK" -- avísase con
  // `AUN_NO_VIGENTE` en vez de afirmar que xa se aplica hoxe.
  let estado = estadoBaseNorma(ficha) || 'OK';
  if (estado === 'OK' && cuerpo && cuerpo.aun_no_vigente) estado = 'AUN_NO_VIGENTE';
  // 28/11/2026: sin poder comprobar en el BOE si la norma cambió, la copia guardada no se da como vigente.
  const sinComprobar = Boolean(cuerpo && cuerpo.actualizacion_comprobada === false);
  if (sinComprobar && (estado === 'OK' || estado === 'AUN_NO_VIGENTE')) estado = 'TEXTO_SIN_COMPROBAR';
  return {
    ...base,
    estado,
    articulo_titulo: loc.titulo,
    coincidencia: loc.exacto ? 'exacta' : 'aproximada',
    version_desde: cuerpo && cuerpo.version_desde,
    texto: cuerpo && cuerpo.texto,
    ...(estado === 'AUN_NO_VIGENTE' || (estado === 'TEXTO_SIN_COMPROBAR' && cuerpo.aun_no_vigente)
      ? { aviso_vigencia: `Esta redacción entra en vigor el ${cuerpo.version_desde}, aún no vigente hoy (${fmtFecha(hoyISO().replace(/-/g, ''))}).` }
      : {}),
    ...(sinComprobar || ficha.actualizacion_comprobada === false
      ? { actualizacion_comprobada: false, aviso_actualizacion: (cuerpo && cuerpo.aviso_actualizacion) || ficha.aviso_actualizacion }
      : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Fase 2b: verificación de citas contra el BOPV (Open Data Euskadi)   */
/*                                                                      */
/* La API del BOPV no busca por título, así que aquí no hay equivalente */
/* a resolverNorma(): la única vía es que la propia cita traiga la      */
/* fecha de la disposición ("Orden de 4 de mayo de 2009, del..."), que  */
/* es justo como se citan estas normas en la práctica. Sin fecha, no    */
/* hay forma de resolverla — se devuelve NO_RESUELTA, no un error.      */
/* ------------------------------------------------------------------ */

const MESES_ES = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7,
  agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};
const RE_FECHA_LARGA = /\b(\d{1,2})\s+de\s+([a-záéíóúñ]+)\s+de\s+(\d{4})\b/i;

function extraerFechaLarga(texto) {
  const m = RE_FECHA_LARGA.exec(String(texto || ''));
  if (!m) return null;
  const mes = MESES_ES[norm(m[2])];
  if (!mes) return null;
  return { dia: Number(m[1]), mes, anio: Number(m[3]) };
}

function fechaISO(dia, mes, anio) {
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/**
 * Busca, en el mes de la disposición y, si allí no hay ninguno, en el siguiente
 * (por si la publicación en el BOPV se retrasó), el acto cuya
 * `fecha_disposicion` coincide exactamente con la fecha citada. Si hay varias
 * el mismo día, afina por tipo de norma (Orden/Resolución/Decreto/Ley) si la
 * cita lo menciona.
 */
const STOPWORDS_ES = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'en', 'y', 'a', 'al', 'por', 'que',
  'se', 'con', 'para', 'su', 'sus', 'un', 'una', 'e', 'o', 'u',
]);

/** Nº de palabras significativas compartidas entre dos textos (heurística de desempate). */
function solapamientoPalabras(a, b) {
  const palabras = (s) => new Set(norm(s).split(/\W+/).filter((w) => w.length > 2 && !STOPWORDS_ES.has(w)));
  const setA = palabras(a);
  const setB = palabras(b);
  let comunes = 0;
  for (const w of setA) if (setB.has(w)) comunes++;
  return comunes;
}

// B4: Open Data Euskadi solo tiene disposiciones del Gobierno Vasco -- una
// cita que ya menciona explícitamente un MINISTERIO (Gobierno de España) no
// puede ser suya nunca, aunque coincida la fecha exacta. Caso real: "Orden
// de 4 de mayo de 2009, del Ministerio de Trabajo e Inmigración" acababa
// resolviéndose como una orden distinta del mismo día, del Consejero vasco
// de Vivienda -- la única señal que se comprobaba era la fecha (y, si había
// varios candidatos ese día, el tipo de norma), nunca el órgano que la dicta.
const _RE_ORGANO_ESTATAL = /\bministerio\b/i;

async function resolverNormaEuskadi(nombreNorma) {
  if (_RE_ORGANO_ESTATAL.test(nombreNorma)) return null;
  const fecha = extraerFechaLarga(nombreNorma);
  if (!fecha) return null;
  const objetivo = fechaISO(fecha.dia, fecha.mes, fecha.anio);
  // Lo citado además de la fecha: se compara con los títulos en local.
  const sinFecha = (t) => {
    const s = String(t || '');
    return s.replace(RE_CITA_POR_FECHA.test(s) ? RE_CITA_POR_FECHA : RE_FECHA_LARGA, ' ');
  };
  const tipoMatch = /\b(orden|resoluci[óo]n|decreto\s+legislativo|decreto|ley)\b/i.exec(nombreNorma);

  for (let i = 0; i < 2; i++) {
    const total = (fecha.anio * 12 + (fecha.mes - 1)) + i;
    const anio = Math.floor(total / 12);
    const mes = (total % 12) + 1;
    const candidatos = [];
    let pagina = 1;
    let totalPaginas = 1;
    do {
      const r = await buscarNormativaEuskadi({ anio, mes, limite: 50, pagina });
      candidatos.push(...r.normas);
      totalPaginas = r.totalPaginas || 1;
      pagina++;
    } while (pagina <= totalPaginas && pagina <= 20);

    let coincidencias = candidatos.filter((c) => c.fecha_disposicion === objetivo);
    if (coincidencias.length > 1 && tipoMatch) {
      const tipoNorm = norm(tipoMatch[1]).split(' ')[0];
      const fino = coincidencias.filter((c) => norm(c.rango).includes(tipoNorm));
      if (fino.length) coincidencias = fino;
    }
    // Coincidir en la fecha no basta (frecuente: varios departamentos publican el
    // mismo día): si la cita dice algo más, el título tiene que compartirlo; nunca
    // se devuelve la primera que llegue. Y si en este mes las hay y no se distingue
    // cuál, no se busca otra en el siguiente.
    if (coincidencias.length) return elegirSinDuda(sinFecha(nombreNorma), coincidencias, (c) => sinFecha(c.titulo));
  }
  return null;
}

async function verificarCitaEuskadi(nombreNorma, articulo, contexto) {
  // El BOPV solo se pide por año y mes: el contexto se compara aquí, en local.
  const acto = await resolverNormaEuskadi(contexto || nombreNorma);
  if (!acto) {
    return {
      fuente: 'Open Data Euskadi · BOPV (Gobierno Vasco)',
      estado: 'NO_RESUELTA',
      detalle: `No he localizado sin duda ninguna disposición del BOPV que corresponda a "${nombreNorma}". O no es del País Vasco, o la fecha citada no coincide, o se publicó más de un mes después de firmarse, o hay disposiciones de esa fecha pero no se puede saber cuál es: indica el órgano y la materia.`,
    };
  }
  const ficha = await textoNormativaEuskadi(acto.id);
  // B8: el BOPV puede traer estados distintos de "Vigente" que NO son
  // "Derogada" (p. ej. la propia API solo se vio devolver "Vigente" en el
  // muestreo hecho, pero el campo es texto libre del organismo vasco, no un
  // enum cerrado) -- afirmar "DEROGADA" para cualquier cosa que no sea
  // literalmente "Vigente" sería inventar (regla 4). Solo se marca DEROGADA
  // si el propio texto lo dice con claridad; cualquier otro valor se deja
  // explícito, sin traducirlo a un estado que no se ha podido confirmar.
  const vigenciaNorm = norm(ficha.vigencia);
  const vigente = vigenciaNorm === 'vigente';
  const derogada = /derogad|anulad|sin efecto|no vigente|caducad/.test(vigenciaNorm);
  const base = {
    fuente: 'Open Data Euskadi · BOPV (Gobierno Vasco)',
    norma: ficha.titulo,
    norma_id: ficha.id,
    vigencia: ficha.vigencia,
    url: ficha.url,
  };
  const estadoPorVigencia = (siOk) => {
    if (vigente) return siOk;
    if (derogada) return 'NORMA_DEROGADA';
    return 'ESTADO_INCIERTO';
  };
  const detalleIncierto = vigente || derogada
    ? undefined
    : `El BOPV da como estado "${ficha.vigencia}", que no se reconoce como "vigente" ni como derogada/anulada -- revísalo a mano en la URL antes de dar la norma por aplicable.`;

  if (!articulo) {
    return { ...base, estado: estadoPorVigencia('NORMA_VIGENTE'), ...(detalleIncierto ? { detalle: detalleIncierto } : {}) };
  }

  const re = new RegExp(`\\bArt[íi]culo\\s+${escRegExp(articulo)}\\b`, 'i');
  const idx = (ficha.texto || '').search(re);
  if (idx < 0) {
    return {
      ...base,
      estado: 'ARTICULO_NO_ENCONTRADO',
      detalle: `La disposición existe, pero no se ha localizado un "Artículo ${articulo}" en su texto. Muchas disposiciones del BOPV no se numeran en artículos (van por apartados "Primero/Segundo..."); revísalo a mano en la URL.`,
    };
  }
  return {
    ...base,
    estado: estadoPorVigencia('OK'),
    ...(detalleIncierto ? { detalle: detalleIncierto } : {}),
    texto: ficha.texto.slice(idx, idx + 2500).trim(),
  };
}

// Sin la consulta del TJUE (app de escritorio hasta que haya licencia, regla 16): estado explícito, sin red.
function tjueNoDisponible(referencia) {
  return { fuente: FUENTE_TJUE, tipo: TIPO_TJUE, estado: 'NO_RESUELTA', detalle: `"${referencia}" es una resolución del TJUE y la consulta de jurisprudencia europea no está disponible aquí.`, aviso: AVISO_TJUE };
}

async function verificarCitaTJUEMultifuente(p) {
  try {
    return await verificarJurisprudenciaTJUE(p);
  } catch (e) {
    // Parámetros citados que no pasan la validación (p. ej. fecha imposible): estado explícito, nada inventado.
    if (!/host no permitido/.test(e.message) && !/no válid/.test(e.message)) throw e;
    if (/host no permitido/.test(e.message)) return tjueNoDisponible(p.referencia);
    return { fuente: FUENTE_TJUE, tipo: TIPO_TJUE, estado: 'NO_RESUELTA', detalle: `No se ha podido comprobar la cita "${p.referencia}": ${e.message}`, aviso: AVISO_TJUE };
  }
}

/**
 * Verifica una cita contra el BOE primero; si no se resuelve, lo intenta
 * contra el BOPV (solo posible si la cita trae fecha de disposición). Cada
 * resultado lleva su propio `fuente` — nunca se etiqueta como BOE lo que
 * vino de Euskadi, ni al revés (regla 7 de CLAUDE.md).
 */
async function verificarCitaMultifuente(nombreNorma, articulo, contexto) {
  // Una resolución del TJUE (asunto «C-…/…» o ECLI europeo) no es una norma: CELLAR, con la procedencia del TJUE.
  if (!articulo && esCitaTJUE(nombreNorma)) return verificarCitaTJUEMultifuente({ referencia: nombreNorma });
  // Un acto de la UE no está en el BOE consolidado ni en el BOPV: va directo a CELLAR.
  if (esCitaUE(nombreNorma)) {
    try {
      return await verificarCitaUE(nombreNorma, articulo, 'es');
    } catch (e) {
      // Un transporte inyectado repite la lista de hosts como segunda barrera (app de escritorio);
      // si no incluye la UE, la cita europea se queda sin resolver, con un estado explícito.
      if (!/host no permitido/.test(e.message)) throw e;
      return { fuente: FUENTE_UE, estado: 'NO_RESUELTA', detalle: `"${nombreNorma}" es un acto de la Unión Europea y la consulta de normativa europea no está disponible aquí.` };
    }
  }
  const rBoe = await verificarCita(nombreNorma, articulo, contexto);
  // Con duda en el BOE solo se prueba el BOPV si la cita es por fecha y sin número.
  const dudaConFecha = rBoe.estado === 'AMBIGUA' && !/\d+\/\d{4}/.test(nombreNorma) && Boolean(extraerFechaLarga(nombreNorma));
  if (rBoe.estado !== 'NO_RESUELTA' && !dudaConFecha) return { fuente: 'BOE · legislación consolidada', ...rBoe };

  const rEuskadi = await verificarCitaEuskadi(nombreNorma, articulo, contexto);
  if (rEuskadi.estado !== 'NO_RESUELTA') return rEuskadi;
  if (rBoe.estado === 'AMBIGUA') return { fuente: 'BOE · legislación consolidada', ...rBoe };

  return {
    fuente: 'BOE · legislación consolidada + Open Data Euskadi · BOPV',
    estado: 'NO_RESUELTA',
    detalle: `No he localizado ninguna norma que corresponda a "${nombreNorma}" ni en el BOE ni en el BOPV (Open Data Euskadi). Puede ser de otra comunidad autónoma no integrada en este conector, o la referencia puede ser incorrecta.`,
  };
}

/**
 * Verifica todas las citas de normas de un escrito (bucle compartido por la
 * herramienta MCP boe_verificar_escrito y la pantalla "Verificar escrito" de
 * la app). Cada resultado lleva su propio `fuente` (BOE, BOPV, UE o TJUE).
 * Con `jurisprudenciaTJUE: false` las citas del TJUE no se consultan.
 */
async function verificarEscrito(texto, { maximo = 25, incluirTexto = false, jurisprudenciaTJUE = true } = {}) {
  const max = Math.min(Math.max(Number(maximo) || 25, 1), 60);
  const citas = extraerCitas(String(texto || '')).slice(0, max);
  const resultados = [];
  for (const c of citas) {
    try {
      const r =
        c.tipo === 'jurisprudencia_tjue' && !jurisprudenciaTJUE
          ? tjueNoDisponible(c.referencia)
          : c.tipo === 'jurisprudencia_tjue'
          ? await verificarCitaTJUEMultifuente({ referencia: c.referencia, tipo: c.tipo_resolucion, fecha: c.fecha, ecli: c.ecli })
          : c.tipo === 'articulo'
          ? await verificarCitaMultifuente(c.norma_texto || '', c.articulo, c.contexto)
          : await verificarCitaMultifuente(c.norma_texto || c.numero_oficial, null, c.contexto);
      if (!incluirTexto) delete r.texto;
      resultados.push({ cita: c.cita, ...r });
    } catch (e) {
      resultados.push({ cita: c.cita, estado: 'ERROR', detalle: e.message });
    }
  }
  const cuenta = (s) => resultados.filter((r) => r.estado === s).length;
  return {
    citas_detectadas: citas.length,
    resumen: {
      correctas: cuenta('OK') + cuenta('NORMA_VIGENTE'),
      normas_derogadas: cuenta('NORMA_DEROGADA') + cuenta('NORMA_NO_VIGENTE'),
      articulos_inexistentes: cuenta('ARTICULO_NO_ENCONTRADO'),
      no_resueltas: cuenta('NO_RESUELTA') + cuenta('IDIOMA_NO_DISPONIBLE') + cuenta('AMBIGUA'),
      sin_comprobar: cuenta('TEXTO_SIN_COMPROBAR'),
      discrepancias: cuenta('DISCREPANCIA'),
      errores: cuenta('ERROR'),
    },
    detalle: resultados,
  };
}

/* ------------------------------------------------------------------ */
/* Citas de jurisprudencia: solo DETECTARLAS, nunca verificarlas       */
/*                                                                      */
/* Las sentencias del Supremo, la Audiencia Nacional, los TSJ y las    */
/* Audiencias Provinciales solo se comprueban en el CENDOJ (fuera de    */
/* este núcleo, regla 2). Esto se limita a localizar la referencia tal  */
/* como está escrita para listarla aparte como "no verificada"; no      */
/* devuelve nada sobre su contenido, fecha ni ponente. Las del TC se    */
/* marcan aparte porque sí son consultables (BOE, sumario diario).      */
/* No forma parte de extraerCitas: la salida de boe_verificar_escrito   */
/* no cambia.                                                           */
/* ------------------------------------------------------------------ */

const TRIBUNAL_POR_SIGLA = {
  STS: 'TS', ATS: 'TS', SAN: 'AN', AAN: 'AN', STSJ: 'TSJ', ATSJ: 'TSJ', SAP: 'AP', AAP: 'AP', STC: 'TC', ATC: 'TC', SSTC: 'TC', SSTS: 'TS',
};
const RE_FECHA_O_NUMERO = /\d{1,5}\/\d{4}|\bde\s+\d{1,2}\s+de\s+[a-záéíóúñ]+\s+de\s+\d{4}/i;
// Siglas en mayúsculas (case-sensitive: "san" o "sap" en minúsculas no son citas).
const RE_JURIS_SIGLA = /\b(SSTS|SSTC|STSJ|ATSJ|STS|ATS|SAN|AAN|SAP|AAP|STC|ATC)\b\.?(?=([^;\n]{0,70}))/g;
const RE_JURIS_LARGA = new RegExp(
  '\\b(?:sentencia|auto)\\s+(?:n[úu]m(?:ero|\\.)?\\s*\\d{1,5}\\/\\d{4},?\\s+)?(?:de\\s+la\\s+|del\\s+)' +
    '(Tribunal\\s+Supremo|Audiencia\\s+Nacional|Tribunal\\s+Superior\\s+de\\s+Justicia|Audiencia\\s+Provincial|Tribunal\\s+Constitucional)' +
    '(?=([^;\\n]{0,90}))',
  'gi'
);
const RE_ECLI = /\bECLI:ES:(TS|AN|TSJ[A-Z]*|AP[A-Z]*|TC):\d{4}:\d+[A-Z]?\b/g;

function extraerCitasJurisprudencia(texto) {
  const t = String(texto || '');
  const out = [];
  const vistos = new Set();
  const anadir = (tribunal, cita) => {
    const c = cita.replace(/\s+/g, ' ').trim().replace(/[,\s]+$/, '');
    const clave = norm(c);
    if (vistos.has(clave)) return;
    vistos.add(clave);
    out.push({ tipo: 'jurisprudencia', tribunal, cita: c });
  };
  // Etiqueta = desde el inicio hasta el primer número N/AAAA o fecha larga, si
  // aparece cerca; si no aparece ninguno, no se considera una cita.
  const etiqueta = (inicio, resto) => {
    // No saltar a la frase siguiente: "La STS citada. La Ley 3/2015…" no es una cita.
    const fin = resto.search(/\.\s+[A-ZÁÉÍÓÚÑ]/);
    if (fin >= 0) resto = resto.slice(0, fin);
    const m = RE_FECHA_O_NUMERO.exec(resto);
    return m ? inicio + resto.slice(0, m.index + m[0].length) : null;
  };
  let m;
  RE_JURIS_SIGLA.lastIndex = 0;
  while ((m = RE_JURIS_SIGLA.exec(t))) {
    const e = etiqueta(m[0], m[2] || '');
    if (e) anadir(TRIBUNAL_POR_SIGLA[m[1]], e);
  }
  RE_JURIS_LARGA.lastIndex = 0;
  while ((m = RE_JURIS_LARGA.exec(t))) {
    const e = etiqueta(m[0], m[2] || '');
    const n = norm(m[1]);
    const tribunal = n.includes('supremo') ? 'TS' : n.includes('nacional') ? 'AN' : n.includes('superior') ? 'TSJ' : n.includes('provincial') ? 'AP' : 'TC';
    if (e) anadir(tribunal, e);
  }
  RE_ECLI.lastIndex = 0;
  while ((m = RE_ECLI.exec(t))) {
    const s = m[1];
    anadir(s === 'TS' ? 'TS' : s === 'AN' ? 'AN' : s === 'TC' ? 'TC' : s.startsWith('TSJ') ? 'TSJ' : 'AP', m[0]);
  }
  return out;
}

module.exports = {
  configurar,
  // utilidades y parseo
  log, norm, hoyISO, fmtFecha, decodeEntities, xmlATexto, extraerVersiones, extraerBloques, versionVigente,
  resolverRedireccion, fechaCalendarioValida, transporteHttps,
  // atajos y BOE consolidada
  ATAJOS, COMUNIDADES_AUTONOMAS, buscarAtajo, buscarNormas, fichaNorma, metadatosNorma, indiceNorma, indiceNormaDetalle, textoBloque, analisisNorma, localizarBloque, resolverNorma, elegirPorNumeroOficial, elegirPorTitulo,
  // Euskadi
  AVISO, AVISO_EUSKADI, buscarNormativaEuskadi, textoNormativaEuskadi, resolverNormaEuskadi, verificarCitaEuskadi,
  // Tribunal Constitucional
  AVISO_TC, buscarSentenciasTC, textoSentenciaTC,
  // Unión Europea (CELLAR)
  AVISO_UE, FUENTE_UE, ATAJOS_UE, idiomaUE, celexDeCita, esCitaUE, articulosXhtmlUE, claveArticuloUE,
  fichaActoUE, resolverNormaUE, fichaNormaUE, textoArticuloUE, indiceNormaUE, verificarCitaUE, buscarNormasUE,
  // Unión Europea (jurisprudencia del TJUE, fase A)
  FUENTE_TJUE, TIPO_TJUE, ATRIBUCION_TJUE, atribucionTJUE, AVISO_TJUE, RE_CELEX_TJUE, RE_ECLI_TJUE, RE_ASUNTO_TJUE, TIPOS_DOC_TJUE, TRIBUNALES_TJUE,
  TJUE_MAX_CARACTERES, TJUE_MAX_APARTADOS, TJUE_MAX_CARACTERES_APARTADO, TJUE_TTL_PROVISIONAL_MS, TJUE_TTL_DEFINITIVO_MS, TJUE_CACHE_DISCO, TJUE_TEXTO_ACTIVO,
  parsearAsuntoTJUE, celexAsuntoTJUE, partesCelexTJUE, asuntoDeTituloTJUE, resolverReferenciaTJUE, fichaJurisprudenciaTJUE, buscarJurisprudenciaTJUE,
  // (fase B: texto)
  documentoTJUE, estructuraJurisprudenciaTJUE, extraerCuriaHtml, extraerEurlexAntiguo, extraerRecopilacionXhtml, cortarTextoTJUE,
  ttlEstructuraTJUE, textoJurisprudenciaTJUE, verificarJurisprudenciaTJUE, urlCuriaTJUE, NOTA_URL_CURIA,
  // BORME
  AVISO_BORME, FUENTE_BORME, TIPO_BORME, CITA_BORME, PROVINCIAS_BORME, provinciaBorme, consultaDenominacion, coincideDenominacion,
  documentosSumarioBorme, metadatosBorme, actosDocumentoBorme, entradasIndiceBorme, buscarBorme, textoBorme,
  // citas
  extraerCitas, extraerCitasTJUE, esCitaTJUE, limpiarHint, estadoBaseNorma, verificarCita, verificarCitaMultifuente, verificarEscrito,
  extraerCitasJurisprudencia,
  ApiError,
};
