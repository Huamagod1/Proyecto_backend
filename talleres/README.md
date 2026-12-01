# Talleres: ¿puedo hacerlo yo, con las manos?

Un taller es práctica sobre este mismo sistema: ejecutas comandos, escribes código y configuras, y miras qué pasa. `docs/GUIA.md` y las sesiones `estudia` del chat explican; aquí lo haces tú.

**Taller y laboratorio no son lo mismo.** El *laboratorio* es el sistema que corre en Docker: MySQL, Mosquitto, la API, el gateway, el simulador y Node-RED. Un *taller* es un ejercicio que se hace sobre él. Tampoco es `practica/`: esa carpeta guarda datos y consultas de apoyo (el lote de ejemplo, el log CAN y las consultas SQL), sin instrucciones.

## Qué hay

| Taller | Para qué sirve | Tiempo | Estado |
|---|---|---|---|
| [00 · Recorrido esencial](00-recorrido-esencial/README.md) | Las nociones de todas las áreas del cargo en una pasada guiada: sigues una lectura desde el equipo hasta la pantalla | 90 min; 45 en la versión corta | Listo. Probado el 2026-11-30 en el equipo A |
| 01 · MySQL y SQLite | El primer taller con etapas y verificador. Es el V0 del diseño: mide si una etapa cabe en tu tiempo | Dos sesiones | Diseñado, por construir |
| 02 a 12 | Uno por área del cargo, en el orden de la ruta de siete días | Dos sesiones cada uno | Descritos en una línea cada uno; se construyen de a uno, después del 01 |

El diseño de todos, con las alternativas que se descartaron y por qué, está en [docs/disenos/2026-11-30-talleres.md](../docs/disenos/2026-11-30-talleres.md).

## Por dónde empezar

1. Si nunca viste el proyecto, lee primero `docs/GUIA.md`, secciones 1 a 4 (30 min).
2. Haz el taller 00. **Con el agente:** pega el prompt 16 de [PROMPTS.md](../PROMPTS.md) y te guía parada por parada. **Solo:** sigue [su README](00-recorrido-esencial/README.md) en una terminal.

## Qué necesitas

- **Una terminal Bash en la carpeta del proyecto.** En Windows, Git Bash; desde PowerShell se abre con `& "C:\Program Files\Git\bin\bash.exe"`. En Linux, cualquier terminal.
- **El laboratorio arriba,** con los perfiles `completo` y `nodered`. La primera vez, sigue el README de la raíz: "Levantarlo todo en contenedores" y, para Node-RED, "Desarrollar pieza por pieza". Las veces siguientes basta con `docker compose --profile completo --profile nodered up -d`.
- **Las claves cargadas, sin mostrarlas:** `set -a; source .env; set +a`.
- **`git status` limpio,** para que `git restore` deshaga tus cambios al terminar.

## Reglas de todos los talleres

1. **Nunca se muestra una clave ni un token.** Se usan desde variables y, en MySQL, se expanden dentro del contenedor. El repositorio es público.
2. **En la base viva, `telemetria`, solo `SELECT`.** Nunca un `UPDATE` ni un `DELETE` sobre `lecturas`: son los datos crudos.
3. **El terreno solo se lee.** Los scripts de Modbus leen el simulador y no escriben registros.
4. **El laboratorio vivo no se reconfigura.** Lo que cambia configuración, como una ACL o un flujo de Node-RED, se practica en el broker de práctica. En el recorrido, Node-RED se mira sin presionar Deploy.
5. **Lo que escribes es desechable.** `git restore talleres/` lo deshace. Si quieres guardarlo, va en una rama `taller/...`, nunca en `main`.

## Cómo serán los siguientes

Desde el 01, cada taller tiene tres etapas, y la ayuda baja de una a otra:

| Etapa | Qué haces | Qué respalda en `docs/MAPA-DEL-CARGO.md` |
|---|---|---|
| 1 · Completar | Llenas los `TODO` de un código ya armado | Nada todavía: es el calentamiento |
| 2 · Construir | Escribes la pieza tú, y el verificador la prueba | El nivel 2 |
| 3 · Operar | Haces lo mismo sobre el laboratorio vivo | El nivel 3, si sale sin pistas |

- **El verificador** es una prueba de `node:test` (`verificar.test.js`) que corre con un solo comando. Solo él aprueba. El agente revisa con criterio de producción y da hasta tres pistas, sin la solución; con `me rindo` la muestra, y la etapa queda como rendida.
- **Las etapas 1 y 2 no tocan el laboratorio.** Las de SQL usan una base aparte, `telemetria_practica`, y las de MQTT, un broker de práctica en el puerto 1884. La etapa 3 sí lo usa, solo con lecturas, y empieza con el estado sano de `docs/simulacros/linea-base.md`.
- **En el chat** se pedirán con la palabra clave `taller <área>`, que se agrega a `AGENTS.md` junto con el taller 01.

## Resultados

La evidencia de cada etapa, para el nivel del mapa del cargo. El recorrido 00 no se anota aquí: es guiado de punta a punta, así que da nociones y no evidencia.

| Fecha | Taller y etapa | Resultado | Tiempo | Pistas | Equipo |
|---|---|---|---|---|---|

El resultado es uno de tres: aprobada sin pistas, aprobada con pistas o rendida. Una etapa rendida no cuenta para el nivel.

## Cómo se agrega un taller

- Una carpeta `talleres/NN-area/` con su `README.md` (el enunciado de cada etapa), los archivos de inicio con sus `TODO` y su `verificar.test.js`.
- Sin soluciones escritas en el repositorio: el verificador define qué es correcto.
- `npm test` no corre los talleres, porque solo busca en `test/`, y nada de `src/` importa de `talleres/`.
- Si una fase cambia algo que un taller usa (un comando, una ruta o el esquema), el taller se actualiza en el mismo cambio. Lo dice la tabla "Qué se actualiza cuándo" de `docs/README.md`.
