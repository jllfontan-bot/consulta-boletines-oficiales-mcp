# Consulta Boletines Oficiales - Legislación consolidada — conector para Claude

> **No es un servicio oficial.** No está vinculado a la Agencia Estatal BOE, al Gobierno
> Vasco ni a la Unión Europea: solo usa sus datos abiertos, con las condiciones de reutilización de cada uno.

Da a Claude acceso directo a la colección de legislación consolidada de la Agencia
Estatal BOE, a las sentencias del Tribunal Constitucional publicadas en el BOE, a la
normativa del BOPV (País Vasco) vía Open Data Euskadi y, desde la 1.7.0, a la
normativa de la Unión Europea (CELLAR, la base de EUR-Lex), en castellano o inglés, y,
desde la 1.8.0, a la jurisprudencia del Tribunal de Justicia de la UE, de la misma fuente.
Ninguna otra fuente.

- **Gratis**: ni la API del BOE, ni la de Open Data Euskadi, ni CELLAR piden clave, cuenta ni pago.
- **Sin límites de la fuente**: ninguna de las tres publica cuotas para su API.
- **Sin intermediarios**: se ejecuta en tu ordenador y habla directamente con `boe.es`,
  `api.euskadi.eus` y `publications.europa.eu`. No pasa por ningún servicio de terceros ni por ningún servidor
  mío.

---

## 1. Instalación

**Requisito**: la app de escritorio de Claude (macOS o Windows). Los servidores MCP locales solo funcionan ahí; no están disponibles en claude.ai ni en el móvil. La app es gratuita y funciona con cualquier plan.

0. **Si tienes la versión anterior, «BOE · Legislación consolidada» (1.6.0 o anterior), desinstálala antes**: Ajustes → Extensiones → la extensión → «…» → Desinstalar. Desde la 1.6.1 tiene otro nombre y otro autor, y Claude Desktop la trata como una extensión distinta: si no la desinstalas, quedan las dos, con las herramientas repetidas. Tu proyecto y tus conversaciones no se borran.
1. Abre Claude Desktop → **Ajustes → Extensiones**.
2. Pulsa **Ajustes avanzados** y busca la sección **Extension Developer**.
3. **Install Extension…** y selecciona `consulta-boletines-oficiales-v<versión>.mcpb` (p. ej. `consulta-boletines-oficiales-v1.8.0.mcpb`; hasta la 1.6.0 se llamaba `boe-consolidada-v<versión>.mcpb`).
4. Acepta y reinicia Claude.

Debería aparecer «Consulta Boletines Oficiales - Legislación consolidada v<versión>» con 30 herramientas. Comprueba que ya no aparece «BOE · Legislación consolidada» (paso 0).

### Alternativa sin .mcpb

Si prefieres el fichero de configuración, copia `server/index.js` donde quieras y añade a `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "boe-consolidada": {
      "command": "node",
      "args": ["/ruta/absoluta/a/server/index.js"]
    }
  }
}
```

Esta vía necesita Node.js ≥18 instalado en el sistema. La vía `.mcpb` no: Claude Desktop trae su propio Node.

---

## 2. Primera comprobación

Nada más instalarlo, pídele esto a Claude:

> Ejecuta `boe_comprobar_atajos` y dime si algún identificador falla.

El servidor lleva una tabla de atajos para 27 normas frecuentes (CC, CP, LEC, ET, LGT, LAU…) que traduce «ET» a `BOE-A-2015-11430`. Auditada contra el BOE real: los 27 identificadores responden y el título oficial corresponde a la sigla.

Si alguno falla no se rompe nada: el servidor cae automáticamente a buscar la norma por su título. Pero conviene corregirlo en la tabla `ATAJOS` de `server/index.js`.

---

## 3. Qué sabe hacer

**Consulta (fase 1)**

| Herramienta | Para qué |
|---|---|
| `boe_buscar_normas` | Buscar por texto, título, número oficial, rango, materia, fechas o comunidad autónoma |
| `boe_ficha_norma` | Título oficial, fechas, si está derogada o anulada, ELI |
| `boe_indice_norma` | Todos los artículos y disposiciones de una norma |
| `boe_texto_articulo` | El texto literal del precepto, en la versión vigente hoy |
| `boe_analisis_norma` | Qué normas la modifican o derogan, y sus materias |

**Verificación (fase 2)**

| Herramienta | Para qué |
|---|---|
| `boe_resolver_norma` | «ET», «Ley 40/2015» o «Código Penal» → identificador BOE verificado |
| `boe_verificar_cita` | Una cita suelta: ¿existe la norma? ¿sigue vigente? ¿existe el artículo? |
| `boe_verificar_escrito` | Pegas una demanda o un recurso y verifica todas sus citas de golpe |

**País Vasco (Open Data Euskadi / BOPV)**

El BOE no cataloga Órdenes ni la mayoría de Resoluciones autonómicas (convocatorias,
exenciones...) de ninguna comunidad. Para el País Vasco, estas dos herramientas
consultan la fuente propia del Gobierno Vasco y sí las tienen:

| Herramienta | Para qué |
|---|---|
| `euskadi_buscar_normativa` | Disposiciones del BOPV por año/mes, incluidas Órdenes y Resoluciones |
| `euskadi_texto_norma` | Texto completo, vigencia y referencias cruzadas de una disposición concreta |
| `euskadi_verificar_cita` | Verifica directamente una cita del BOPV citada por su fecha de disposición |

La API del BOPV solo permite navegar por año/mes, no busca por texto en servidor: el
filtro de texto de `euskadi_buscar_normativa` es local, sobre lo ya descargado, no
exhaustivo.

**`boe_verificar_cita` y `boe_verificar_escrito` ya prueban el BOPV automáticamente.**
Si una cita no se resuelve en el BOE y trae la fecha de disposición ("Orden de 4 de
mayo de 2009, del Consejero de..." — así es como se citan estas normas en la
práctica), lo intentan también contra Open Data Euskadi antes de darla por
`NO_RESUELTA`. El resultado de cada cita indica qué fuente la resolvió.

**Tribunal Constitucional (jurisprudencia)**

Las sentencias del TC se publican en el BOE por mandato legal — el conector las lee
de ahí, no del CENDOJ (cuyas condiciones de reutilización exigen autorización previa
del CGPJ, ver `docs/estudio-jurisprudencia.md`). **Es jurisprudencia, no
legislación** — cada respuesta lo deja explícito. Con la del TJUE (más abajo), es la única
jurisprudencia a la que este conector da acceso: nada del Supremo, Audiencias o Juzgados.

| Herramienta | Para qué |
|---|---|
| `boe_tc_buscar_sentencias` | Sentencias del TC publicadas en el BOE entre dos fechas (máx. 31 días) |
| `boe_tc_texto_sentencia` | Texto completo, materias y referencias a las normas afectadas de una sentencia concreta |

Igual que con el BOPV, solo se puede navegar por fecha de publicación, no buscar por
texto en servidor. Cada sentencia trae su `url` (HTML) y su `url_pdf` — el PDF es la
única versión con valor oficial y auténtico, ni siquiera el HTML/XML lo tiene.

**BORME (Registro Mercantil) — desde la 1.6.0**

Actos inscritos y anuncios de empresas publicados en el Boletín Oficial del Registro
Mercantil, que también publica la Agencia Estatal BOE (mismo host, mismas condiciones
de reutilización). **No es legislación** — cada respuesta lo deja explícito con su
propia `fuente` y `tipo`. Solo por **denominación de la empresa**: la búsqueda nunca
mira el cuerpo de los actos, donde van los nombres de administradores y apoderados
(datos personales publicados para la publicidad mercantil), y los documentos con esos
nombres solo se cachean en memoria, nunca en disco.

| Herramienta | Para qué |
|---|---|
| `boe_borme_buscar` | Lo publicado sobre una empresa entre dos fechas (máx. 31 días): anuncios y actos inscritos, de toda España (vía el índice alfabético de sociedades de cada día) o de una provincia |
| `boe_borme_texto` | Texto de un anuncio; de un documento de provincia, solo los actos de la empresa indicada |

Cada resultado trae `url`, `url_pdf` (única versión oficial, RD 1979/2008) y la fecha
de actualización del documento.

**Unión Europea (CELLAR / EUR-Lex) — desde la 1.7.0**

Reglamentos, directivas y decisiones de la UE desde CELLAR, el repositorio de la
Oficina de Publicaciones de la UE en el que se basa EUR-Lex (host
`publications.europa.eu`, solo GET, sin registro). Fuente distinta del BOE: su propia
`fuente` y su propio `aviso` (© Unión Europea, reutilización según la Decisión
2011/833/UE, texto consolidado bajo CC BY 4.0). Todas aceptan `idioma`: `es`
(castellano, por defecto) o `en` (inglés); si un texto no existe en ese idioma, la
respuesta lo dice (`IDIOMA_NO_DISPONIBLE`) y nunca sirve otro en su lugar.

| Herramienta | Para qué |
|---|---|
| `ue_ficha_norma` | Ficha de un acto por su cita («Reglamento (UE) 2016/679», «Directiva 95/46/CE»), siglas (RGPD, DSA, Bruselas I bis…) o CELEX: título, vigor, versiones consolidadas y actos que lo modifican |
| `ue_texto_articulo` | Texto de un artículo en la versión consolidada que rige hoy (o el original si no hay consolidada) |
| `ue_verificar_cita` | Verifica una cita europea (también lo hacen `boe_verificar_cita` y `boe_verificar_escrito`, en castellano) |
| `ue_buscar_normas` | Búsqueda por palabras del título en castellano (`texto_es`), en inglés (`texto_en`) o en los dos a la vez, en todos los años salvo que se acote; tipo de acto opcional |

Cada resultado trae `url` (EUR-Lex) y `url_doue` (ELI del Diario Oficial de la UE, lo
único auténtico, Reglamento (UE) n.º 216/2013). No cubre los Tratados ni la Carta de
Derechos Fundamentales. La web de EUR-Lex no se consulta nunca (tiene cortafuegos
anti-bots): solo se da como enlace. Detalle en `docs/estudio-normativa-europea.md`.

**Tribunal de Justicia de la UE (jurisprudencia) — desde la 1.8.0**

Sentencias, autos y conclusiones de los Abogados Generales del Tribunal de Justicia y
del Tribunal General, desde el mismo CELLAR (mismo host, solo GET). **Es
jurisprudencia, no legislación**: su propia `fuente`, `tipo` y `aviso`, distintos de
los de la normativa de la UE. El texto es documental (extraído por apartados, sin notas
al pie): lo auténtico es la Recopilación de la Jurisprudencia, y las ediciones
provisionales se señalan con `provisional: true`. Mismas lenguas que la normativa
(`es`/`en`), y nunca cambia de lengua sin decirlo (`IDIOMA_NO_DISPONIBLE`).

| Herramienta | Para qué |
|---|---|
| `ue_buscar_jurisprudencia` | Búsqueda por palabras del título en castellano y en inglés, con tipo (sentencia, auto, conclusiones), tribunal y años opcionales |
| `ue_ficha_jurisprudencia` | Ficha por asunto («C-29/25»), ECLI o CELEX: fecha, formación, procedimiento, materias, órgano remitente y documentos del asunto, con enlaces a EUR-Lex y CURIA |
| `ue_texto_jurisprudencia` | Índice de la resolución y, después, apartados concretos o el fallo: como máximo 10 apartados y 12 000 caracteres por llamada, con `siguiente` para seguir leyendo por tramos |
| `ue_verificar_jurisprudencia` | Verifica una cita: que la resolución existe y que el ECLI, la fecha, el tipo y el apartado citados son los suyos |

Busca por materia o por asunto, nunca por el nombre de personas físicas. Cada
resultado trae `celex`, `ecli`, `asunto` y `url` (EUR-Lex); CURIA y EUR-Lex solo se
enlazan, nunca se consultan. Cada resolución lleva su `atribucion`, con la forma que
recomienda la Oficina de Publicaciones de la UE (ref. 2026-COP-330, 11/12/2026): «Fuente:
EUR-Lex, CELEX …, © Unión Europea, https://eur-lex.europa.eu». Fuera: el Tribunal de la
Función Pública, los dictámenes y el TEDH. Detalle en `docs/diseno-herramientas-tjue.md`.

### Cómo pedirlo

> ¿Qué dice hoy el artículo 56 del Estatuto de los Trabajadores?

> Localiza las normas consolidadas sobre arrendamientos urbanos publicadas después de 2019.

> Revisa las citas legales de este recurso: [pegas el texto]

> ¿El artículo 348 bis LSC sigue vigente y ha sido modificado?

> Busca sentencias del Tribunal Constitucional publicadas la última semana de junio de 2024.

> Comprueba que el apartado 45 de la sentencia del asunto C-29/25 dice lo que cita este escrito.

Cada respuesta trae el identificador BOE, el enlace ELI y la fecha desde la que rige esa versión del precepto.

---

## 4. Lo que hay que saber

**«Sin límites» tiene un matiz.** El BOE no impone cuotas, pero tu plan de Claude sí limita los mensajes. El conector no consume nada aparte de eso.

**Guarda lo consultado en dos sitios, siempre en tu ordenador.** En memoria, mientras el proceso está vivo (se pierde al reiniciar Claude Desktop), y en disco en `~/.cache/boe-consolidada-mcp/` (sobrevive a reinicios — ahí sigue disponible aunque cierres y abras Claude Desktop otro día). Nunca en un servidor externo. Cada tipo de dato caduca a un ritmo distinto, según cuánto puede cambiar y cuánto cuesta volver a pedirlo:

| Qué se guarda | Cuánto dura | Por qué |
|---|---|---|
| Memoria (cualquier respuesta) | 15 minutos | Solo evita repetir la misma llamada dentro de la conversación activa (p. ej. pedir el índice y luego un artículo de la misma norma). |
| Ficha de una norma (vigencia, derogación, fecha de actualización) | Se vuelve a pedir al BOE como mucho cada 15 minutos (es pequeña: 1-2 KB); la copia en disco (24 horas) solo se usa si el BOE no responde | Aquí importa "hoy", y además su fecha de actualización decide si el texto y el análisis guardados siguen valiendo. |
| Texto completo de una norma (BOE) | Hasta 7 días, **pero solo mientras la norma no haya cambiado en el BOE**: si su fecha de actualización es distinta de la que tenía al guardarla, se vuelve a bajar | Es lo más caro de pedir (varios MB en un código grande como el Civil). Así no se baja de nuevo si nada ha cambiado, y nunca se da como vigente una redacción ya sustituida (fallo real corregido el 28/11/2026: el art. 34 del Estatuto de los Trabajadores salía con la redacción de 2023 cuando ya regía la del 26/11/2026). |
| Análisis (qué la modifica o deroga) | Hasta 24 horas, con la misma condición que el texto | Gana una entrada nueva cuando se publica una norma que modifica la consultada. |
| Resultados de búsqueda | 6 horas | La más corta: el BOE publica normas nuevas todos los días, así que una caché de 24 horas podría esconder algo publicado esa misma mañana. |
| Datos del BOPV (Open Data Euskadi) | Igual que el BOE, según el tipo de llamada | Misma lógica de caché, fuente distinta. |
| Apartados extraídos de una resolución del TJUE | 24 horas si es edición provisional; 7 días si no | Se guarda la estructura ya extraída (apartados y fallo), no el documento original; una edición provisional puede cambiar. |

En resumen: cuanto más caro de pedir y más estable es el dato, más dura la caché; cuanto más puede cambiar de un día para otro, más corta. Repreguntar sobre la misma norma —esta conversación, la siguiente, o después de reiniciar Claude Desktop— no vuelve a bajar el texto mientras la caché correspondiente siga viva y la norma no haya cambiado (al BOE solo se le piden los metadatos, como mucho cada 15 minutos). Nada de esto afecta a la vigencia real de una norma, solo a cuándo vuelve a comprobarla este conector contra la fuente. Si el disco no se puede escribir, sigue funcionando solo con la caché de memoria, sin romperse. **Sin conexión con el BOE** (o si el BOE da error), usa la copia guardada que tenga, pero lo dice: `actualizacion_comprobada: false` y un `aviso_actualizacion` con la fecha de la copia, y `boe_verificar_cita`/`boe_verificar_escrito` responden `TEXTO_SIN_COMPROBAR` en vez de `OK`. Sin copia guardada, da el error.

**El texto consolidado no es oficial.** Lo dice el propio BOE: la consolidación integra las modificaciones en un solo texto para facilitar la consulta, pero para efectos jurídicos hay que ir a la publicación oficial. Lo mismo vale para el texto que reconstruye `euskadi_texto_norma` a partir de la API de Open Data Euskadi: para efectos jurídicos, el PDF/EPUB enlazado. Y para el texto consolidado de la UE: es un instrumento de documentación sin efecto jurídico; lo auténtico es el Diario Oficial de la UE (`url_doue`); y, para la jurisprudencia del TJUE, la Recopilación de la Jurisprudencia. Todas las respuestas incluyen su propio aviso.

**No cubre todo el derecho español.** Solo hay legislación consolidada estatal y autonómica *seleccionada* del BOE, más el BOPV del País Vasco. Fuera quedan reglamentos menores, la normativa de las otras 16 comunidades que no está en el BOE (sobre todo Órdenes y Resoluciones — ver más abajo), la normativa local y, del derecho de la UE, los Tratados y la Carta de Derechos Fundamentales. Cuando `boe_verificar_escrito` marca una cita como `NO_RESUELTA` **no significa que sea falsa**: significa que no está en esta colección. Hay que mirarla a mano.

**Las Órdenes y la mayoría de Resoluciones autonómicas no están en el BOE, de ninguna comunidad — comprobado, no es una suposición.** El BOE cataloga la normativa autonómica "más relevante" (leyes, decretos), no las convocatorias anuales, exenciones o resoluciones de trámite. Para el País Vasco, `euskadi_buscar_normativa`/`euskadi_texto_norma` sí las tienen. Para el resto de comunidades, ese tipo de normativa hay que buscarlo en su boletín oficial o en la web de la consejería — no está aquí y no debería inventarse.

**Jurisprudencia: solo el Tribunal Constitucional y el Tribunal de Justicia de la UE.** Este conector no toca el CENDOJ (sus condiciones de reutilización exigen autorización previa del CGPJ — ver `docs/estudio-jurisprudencia.md`). Las sentencias del TC sí están disponibles, porque se publican en el propio BOE, no en el CENDOJ; las del TJUE, porque las publica la Oficina de Publicaciones de la UE en CELLAR. Para cualquier otra sentencia (Supremo, Audiencias, Juzgados, Tribunal Europeo de Derechos Humanos), si Claude la cita la está sacando de su memoria y puede ser inventada — no debería hacerlo. El CENDOJ y HUDOC (TEDH) solo los consulta Claude con su navegador y con tu permiso explícito, cada uno con el suyo; el conector no accede a ellos.

**Ante una investigación abierta, Claude pregunta el ámbito antes de buscar.** No la restringe por defecto al BOE: te pregunta si quieres BOE, normativa de la Unión Europea, también jurisprudencia (TC, TJUE, CENDOJ, TEDH) y/o la normativa propia de alguna comunidad autónoma en concreto. Para lo que no tiene acceso automatizado (CENDOJ, HUDOC del TEDH, cualquier comunidad salvo el País Vasco) te da instrucciones de rellenado o el enlace directo al buscador oficial (Aragón y La Rioja admiten el enlace ya relleno con el texto buscado) — nunca como llamada automática del conector. Detalle completo en `docs/extension-busqueda-cendoj-ccaa.md`.

**El verificador detecta el patrón «art. N + norma».** Coge enumeraciones («arts. 9, 10 y 11 del ET»), apartados («art. 24.2 CE») y ordinales («art. 348 bis»). No detecta citas por nombre de precepto sin número ni referencias implícitas del tipo «el artículo anterior».

---

## 5. Comprobar que funciona sin Claude

```bash
printf '%s\n' \
 '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{}}}' \
 '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"boe_verificar_cita","arguments":{"norma":"Código Penal","articulo":"22"}}}' \
 | node server/index.js
```

Si devuelve el texto de las circunstancias agravantes, todo está en orden.

---

## 6. Uso responsable

Ambas APIs de datos abiertos existen precisamente para esto, y su uso implica aceptar
las condiciones de reutilización de cada una (BOE; Open Data Euskadi bajo CC BY 4.0).
Aun así: no lances descargas masivas de toda la colección, cita siempre la fuente
correcta (BOE u Open Data Euskadi, nunca las mezcles) y no presentes ningún texto
reconstruido por estas herramientas como si fuera el oficial.

---

## 7. Licencia

Copyright © 2026 José Luis López Fontán.
Licencia cedida con arreglo a la EUPL v1.2 o, a elección del licenciatario, a la GNU AGPL v3.

Este programa se ha desarrollado con la ayuda de **Claude**, el modelo de inteligencia artificial
de **Anthropic**, a través de Claude Code: el autor ha dirigido, revisado y probado el trabajo.
Claude y Anthropic son marcas de Anthropic, PBC; el programa no está afiliado a Anthropic ni
cuenta con su respaldo.

Este programa es software libre con **doble licencia**: puedes usarlo, redistribuirlo y/o
modificarlo, a tu elección, bajo los términos de la **Licencia Pública de la Unión Europea
(EUPL) v1.2** (ver [`LICENCIA-EUPL-1.2.txt`](LICENCIA-EUPL-1.2.txt), texto oficial en
castellano) o de la **GNU Affero General Public License** publicada por la Free Software
Foundation, versión 3 (ver [`LICENSE`](LICENSE)). Identificador SPDX:
`EUPL-1.2 OR AGPL-3.0-only`. Las versiones de la extensión hasta la 1.6.0 se distribuyeron con la licencia MIT.

La extensión no lleva componentes de terceros (solo módulos nativos de Node.js). La aplicación de
escritorio de `app-windows/` tiene su propia licencia (MIT), indicada en su `package.json`.

Se distribuye con la esperanza de que sea útil, pero **SIN NINGUNA GARANTÍA**, ni siquiera la
garantía implícita de COMERCIABILIDAD o ADECUACIÓN A UN FIN DETERMINADO. Los datos proceden de la
Agencia Estatal BOE y de Open Data Euskadi (CC BY 4.0), cada uno con sus condiciones de
reutilización.

---

## 8. Agradecimientos

A David Platero, por su colaboración en este proyecto.
