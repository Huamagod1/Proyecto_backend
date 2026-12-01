# Recorrido esencial: ¿cómo funciona todo el sistema, con las manos?

Un ejercicio guiado de unos 90 minutos para tener las nociones de todas las áreas del cargo antes de un primer día de trabajo. Sigues una lectura real desde el equipo hasta la pantalla y, en cada parada, lees la idea, escribes o ejecutas algo y miras qué pasa.

Es la ronda de un operador nuevo en la planta: recorre la línea de punta a punta, en cada equipo abre una tapa, mira un indicador y aprende su nombre. No desarma nada. Todo es de solo lectura, salvo los `TODO` de dos scripts.

**Si tienes 45 minutos,** haz las paradas 1, 3, 5 y 6: Docker, MQTT, MySQL y la API.

Es el taller 00: el índice de todos está en `talleres/README.md`, y su diseño, en `docs/disenos/2026-11-30-talleres.md`. A diferencia de los demás, es guiado de punta a punta: da las nociones, no evidencia de nivel. **Con el agente,** pega el prompt 16 de `PROMPTS.md` y te guía parada por parada.

```mermaid
flowchart LR
    plc["2 · Simulador<br/>el PLC"] -->|"Modbus"| gw["2 · Gateway<br/>y su buffer"]
    gw -->|"MQTT"| br["3 · Broker"]
    br -->|"entrega"| ing["4 · Ingesta<br/>y calidad"]
    ing -->|"guarda"| db[("5 · MySQL")]
    db -->|"sirve"| api["6 · API y seguridad"]
    ing -->|"después de guardar"| ws["7 · WebSocket"]
```

**Cómo leerlo.** Cada caja es una parada y su número; cada flecha, cómo pasa el dato a la siguiente. La lectura nace en el simulador y termina en la API y en el WebSocket. Tres paradas no están en el camino porque lo rodean: la 1 mira las cajas donde corre todo, la 8 cómo se vigila y el cierre cómo llega un cambio al código.

---

## Antes de empezar (5 min)

1. **Una terminal Bash en la carpeta del proyecto.** En Windows, Git Bash; desde una terminal de PowerShell se abre con `& "C:\Program Files\Git\bin\bash.exe"`. En Linux, cualquier terminal. Haz todo el recorrido en esa misma terminal, porque las variables viven en ella.
2. **El laboratorio arriba,** con los perfiles `completo` y `nodered`. Lo compruebas en la parada 1. Si nunca lo levantaste, sigue el README de la raíz: "Levantarlo todo en contenedores" y, para Node-RED, "Desarrollar pieza por pieza".
3. **Las claves cargadas, sin mostrarlas:**
   ```bash
   set -a; source .env; set +a   # set -a exporta cada variable que se define; set +a lo apaga
   ```
   SEGURIDAD: nunca hagas `echo` de una clave ni del token. El repositorio es público y la terminal se comparte.
4. **El repositorio limpio.** `git status` no debe mostrar cambios en esta carpeta. Así, al final, `git restore` deja los scripts como estaban, para repetir el recorrido.

---

## Parada 1 · El sistema en cajas: Docker (8 min)

**La idea.** Cada pieza corre en un contenedor: un programa con todo lo que necesita, aislado y igual en cualquier equipo. Docker Compose levanta las seis piezas juntas a partir de un archivo, `docker-compose.yml`. En la planta, cada contenedor es un equipo en su gabinete y Compose es el tablero que los energiza.

**Hazlo.**
```bash
docker compose ps --format 'table {{.Service}}\t{{.Image}}\t{{.Status}}'
curl -s localhost:3000/api/salud; echo   # ¿el proceso responde?
curl -s localhost:3000/api/listo; echo   # ¿puede trabajar? Ve la base y el broker
```

**Qué mirar.**
- `api`, `gateway` y `simulador` usan la misma imagen, `telemetria-app`: un solo Dockerfile para tres programas.
- `healthy` significa que Docker lo prueba cada cierto tiempo. `Up` a secas significa que no tiene prueba: el proceso vive, pero nadie comprueba que trabaje.
- `/api/salud` responde mientras el proceso viva. `/api/listo` responde 503 si falta la base o el broker.

**Lo vas a oír como:** imagen (la plantilla) · contenedor (una copia corriendo) · volumen (los datos que sobreviven al contenedor) · healthcheck (la prueba de vida).

**Pregunta 1.** Si borras el contenedor de MySQL y lo vuelves a crear, ¿se pierden las lecturas?

---

## Parada 2 · El equipo y el gateway: Modbus y SQLite (12 min)

**La idea.** El controlador del grupo guarda cada medición en registros de 16 bits. El gateway le pregunta cada 5 segundos por Modbus TCP, convierte los números crudos a unidades y guarda cada mensaje en un archivo SQLite antes de enviarlo. Si se corta el enlace, los mensajes esperan en ese archivo. Esto ya lo conoces del PLC; aquí lo ves desde el software.

**Hazlo.**
```bash
node talleres/00-recorrido-esencial/leer-modbus.js 1
```
Abre `leer-modbus.js`, resuelve los dos `TODO` y vuelve a correrlo. Después, prueba con la unidad 2. Luego mira el gateway:
```bash
docker compose logs gateway --tail 3 --no-log-prefix
docker compose exec -T gateway node --input-type=module -e "
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(process.env.GATEWAY_BUFFER, { readOnly: true });
console.log(db.prepare('SELECT COUNT(*) AS en_buffer FROM pendientes').get());
"
```

**Qué mirar.**
- Los registros crudos (por ejemplo, `780`) y el valor con unidad que calculas tú (78,0 °C).
- `en_buffer: 0`: el broker ya confirmó todo lo que se envió.
- El log del gateway anota eventos, como un cambio de alarmas, y no cada envío. Un log quieto no significa un gateway detenido.

**Lo vas a oír como:** holding register · función 03 · Unit ID · escala · float32 y orden de palabras (CDAB) · polling · store-and-forward.

**Pregunta 2.** Si se corta el enlace del sitio por 10 minutos, ¿qué le pasa a `en_buffer`, y qué pasa cuando vuelve?

---

## Parada 3 · El transporte: MQTT (10 min)

**La idea.** MQTT es un servicio de mensajería. El gateway publica en un tópico, una dirección como `motores/norte/MTR-01/telemetria`, y el broker (Mosquitto) entrega cada mensaje a quien esté suscrito. Nadie se conoce: el gateway no sabe que existe la API. En la planta, es una radio troncal con canales.

**Hazlo.**
```bash
docker compose exec -T mosquitto mosquitto_sub -u api -P "$MQTT_CLAVE" -t 'motores/#' -v -C 4 -W 15
docker compose exec -T mosquitto mosquitto_pub -V mqttv5 -u gw-norte -P "$GATEWAY_MQTT_CLAVE" \
  -q 1 -t motores/sur/MTR-03/telemetria -m '{}'
```

**Qué mirar.**
- Primero llega lo **retenido**: el estado del gateway (`online`) y el resumen de alertas. El broker guarda el último mensaje retenido de cada tópico y se lo da a quien recién se suscribe.
- Después llega la telemetría: un JSON con el motor, el gateway, la hora (`ts`, en UTC: la `Z` final) y las lecturas.
- `Not authorized`: el gateway de norte no puede publicar en sur. Es la ACL del broker, la lista de quién puede hacer qué.
- `#` es el comodín de "todo lo que sigue"; `+` reemplaza un solo nivel.

**Lo vas a oír como:** broker · tópico · QoS 1 (al menos una vez, con acuse PUBACK) · retained · Last Will (el `offline` que publica el broker si el gateway muere) · sesión persistente · ACL.

**Pregunta 3.** ¿Por qué es el gateway el que se conecta al broker, y no el broker al gateway?

---

## Parada 4 · La ingesta y la calidad (8 min)

**La idea.** La API revisa cada mensaje en dos niveles. Primero la forma: si trae los campos y los tipos correctos (lo hace zod). Después el contenido: si existe el motor, si es del sitio de quien envía y si la hora es creíble. Lo fuera de rango no se borra: se guarda con calidad 1, porque un 160 °C puede ser una falla real.

**Hazlo.**
```bash
node talleres/00-recorrido-esencial/probar-calidad.js
```
Agrega el caso del `TODO`, predice el resultado y córrelo de nuevo.

**Qué mirar.**
- La única lectura "mala" que se guarda es la fuera de rango, con calidad 1.
- Las otras se rechazan con un motivo. Ese motivo es el que cuentan las métricas de la parada 8.
- La función no lee el reloj: recibe la hora. Por eso se prueba sin levantar nada.

**Lo vas a oír como:** validación · función pura · bandera de calidad · UTC · idempotencia (en la parada 5).

**Pregunta 4.** ¿Por qué una lectura de 152 °C se guarda y una de MTR-03 enviada por `gw-norte` se rechaza?

---

## Parada 5 · La base: MySQL (12 min)

**La idea.** La tabla `lecturas` guarda la historia: una fila por motor, variable e instante. Su llave primaria son esas tres columnas, y por eso un mensaje repetido no se duplica: el `INSERT` usa `ON DUPLICATE KEY UPDATE`, y repetirlo deja todo igual (idempotencia). `estado_actual` guarda solo el último valor, para que las pantallas respondan rápido. Todo va en UTC. Es el archivo del historiador, como en PI.

**Hazlo.** Pega el bloque completo:
```bash
docker compose exec -T mysql sh -c 'mysql -t -u telemetria_app -p"$DB_CLAVE" telemetria' <<'SQL'
-- 1. La llave primaria de lecturas
SELECT SEQ_IN_INDEX AS orden, COLUMN_NAME AS columna FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = 'telemetria' AND TABLE_NAME = 'lecturas' AND INDEX_NAME = 'PRIMARY'
ORDER BY SEQ_IN_INDEX;
-- 2. Cuánto llegó en el último minuto
SELECT m.codigo AS motor, COUNT(DISTINCT l.ts) AS mensajes, COUNT(*) AS filas
FROM lecturas l JOIN motores m ON m.id = l.motor_id
WHERE l.ts >= UTC_TIMESTAMP(3) - INTERVAL 1 MINUTE
GROUP BY m.codigo;
-- 3. El último valor de cada variable de MTR-01
SELECT v.codigo AS variable, e.valor, v.unidad, e.calidad, e.ts
FROM estado_actual e JOIN variables v ON v.id = e.variable_id
WHERE e.motor_id = 1 ORDER BY v.id;
-- 4. Cómo busca MySQL 10 minutos de temperatura de MTR-01
EXPLAIN SELECT ts, valor FROM lecturas
WHERE motor_id = 1 AND variable_id = 2 AND ts >= UTC_TIMESTAMP(3) - INTERVAL 10 MINUTE;
SQL
```
El `$DB_CLAVE` va entre comillas simples para que se expanda dentro del contenedor y no en tu terminal. El aviso `Using a password on the command line` es normal aquí. Después, cambia la consulta 4 para pedir las rpm de MTR-02 (`motor_id = 2`, `variable_id = 1`) y córrela otra vez.

**Qué mirar.**
- La llave primaria es `motor_id`, `variable_id` y `ts`, en ese orden.
- En un minuto llegan 12 mensajes de MTR-01, uno cada 5 s, y 30 de MTR-02, uno cada 2 s por Node-RED. Cada mensaje son 7 filas, una por variable.
- En el `EXPLAIN`, `type: range` y `key: PRIMARY`: MySQL salta directo al tramo pedido, unas 120 filas, sin recorrer millones. Lo malo sería `ALL`, que recorre la tabla entera. La columna `partitions` muestra los meses que toca: la tabla está partida por mes.

**Lo vas a oír como:** llave primaria · índice · `EXPLAIN` (`range` contra `ALL`) · partición · upsert · idempotencia.

**Pregunta 5.** ¿Por qué `lecturas` no tiene una columna `id` autoincremental como llave?

---

## Parada 6 · La API y la seguridad: Express, JWT y roles (12 min)

**La idea.** La API, escrita con Node.js y Express, es la única puerta a los datos. Cada petición pasa por una cadena de middlewares: registrar el acceso, leer el JSON, comprobar el token y revisar el rol. Recién entonces llega a la ruta. El token es un JWT: un pase firmado que dura 15 minutos y dice quién eres, tu rol y tu sitio.

**Hazlo.** Las paradas 6 y 7 van seguidas, porque el token vence a los 15 minutos.
```bash
curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/api/motores   # sin token
export TOKEN=$(curl -s -X POST localhost:3000/api/auth/login -H 'Content-Type: application/json' \
  -d "{\"usuario\":\"ing-norte\",\"clave\":\"$CLAVE_ING_NORTE\"}" \
  | node -pe 'JSON.parse(require("fs").readFileSync(0, "utf8")).token')
curl -s -H "Authorization: Bearer $TOKEN" localhost:3000/api/motores; echo
node -e 'console.log(JSON.parse(Buffer.from(process.argv[1].split(".")[1], "base64url")))' "$TOKEN"
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer ${TOKEN}x" localhost:3000/api/motores
curl -s -w ' -> %{http_code}\n' -H "Authorization: Bearer $TOKEN" localhost:3000/api/motores/MTR-03
curl -s -w ' -> %{http_code}\n' -H "Authorization: Bearer $TOKEN" localhost:3000/api/metricas
```
Si `$TOKEN` queda en `undefined`, el login falló: revisa que cargaste el `.env`. OJO: después de 5 intentos fallidos en 15 minutos, el login responde 429 hasta que se cumple ese plazo.

**Qué mirar.**
- Sin token, 401. Con el token de `ing-norte`, solo los motores de norte.
- Lo que lleva el token por dentro: `usuario`, `rol`, `sitio`, `iat` (cuándo se emitió) y `exp` (cuándo vence), 900 segundos después. Cualquiera puede leerlo, pero nadie puede cambiarlo sin la clave de la firma.
- Con el token alterado, 401: la firma ya no calza.
- MTR-03 responde 404, "No existe el motor MTR-03". No dice "no tienes permiso": ni siquiera revela que existe.
- Las métricas responden 403: estás identificado, pero tu rol no alcanza.

**Lo vas a oír como:** endpoint · middleware · JWT (encabezado.contenido.firma) · 401 contra 403 · rol · BOLA (pedir un objeto ajeno cambiando el id) · bcrypt (las claves se guardan con hash).

**Pregunta 6.** ¿Qué diferencia hay entre 401 y 403? ¿Y por qué MTR-03 responde 404 y no 403?

---

## Parada 7 · En vivo: WebSocket y Node-RED (10 min)

**La idea.** Para mostrar datos en vivo, el dashboard no pregunta cada segundo. Abre un WebSocket, una conexión que queda abierta, y la API le empuja cada lectura apenas la guarda. Node-RED es otra forma de armar un gateway: con bloques conectados, como un diagrama FBD. Aquí lee MTR-02.

**Hazlo.**
```bash
node talleres/00-recorrido-esencial/escuchar-ws.js
docker compose exec -T mosquitto mosquitto_sub -u api -P "$MQTT_CLAVE" \
  -t 'motores/norte/MTR-02/telemetria' -C 1 -W 15 -v
```
Después abre http://127.0.0.1:1880 en tu navegador. Ahí está el flujo de MTR-02: inject → lectura Modbus → function → mqtt out. Haz doble clic en el nodo function para ver la decodificación, escrita en JavaScript. OJO: mira, pero no presiones Deploy, porque ese flujo escribe en la base de verdad.

**Qué mirar.**
- Por el mismo canal llegan cuatro tipos de mensaje: `bienvenida`, `gateway`, `alerta` y `lecturas`. Solo te llegan los de norte.
- El mensaje de MTR-02 trae `"gateway":"node-red"`: el mismo trabajo del gateway, hecho con bloques.
- En el dashboard (http://localhost:3000), inicia sesión tú mismo y abre F12 → Network → WS → Messages: es el mismo flujo de mensajes.

**Lo vas a oír como:** WebSocket · upgrade (el paso de HTTP a WebSocket) · push · flujo, nodo y deploy (en Node-RED).

**Pregunta 7.** ¿Por qué la API avisa por WebSocket recién después de guardar en MySQL, y no apenas recibe el mensaje?

---

## Parada 8 · Operación: métricas, logs, alertas y Linux (10 min)

**La idea.** Operar es enterarse antes que el cliente. El sistema lo cuenta de tres formas: las métricas dicen cuánto (mensajes, rechazos, cola), los logs dicen qué pasó (en JSON, uno por línea) y las alertas dicen qué requiere atención (un motor en silencio). Y dentro de cada contenedor hay un Linux mínimo.

**Hazlo.**
```bash
TOKEN_ADMIN=$(curl -s -X POST localhost:3000/api/auth/login -H 'Content-Type: application/json' \
  -d "{\"usuario\":\"admin\",\"clave\":\"$CLAVE_ADMIN\"}" \
  | node -pe 'JSON.parse(require("fs").readFileSync(0, "utf8")).token')
curl -s -H "Authorization: Bearer $TOKEN_ADMIN" localhost:3000/api/metricas; echo
docker compose logs api --no-log-prefix | grep -E 'api_iniciada|mqtt_mensaje_fallido' | cut -c1-105 | tail -6
docker compose logs api --no-log-prefix | grep mqtt_mensaje_fallido | tail -1 | cut -c1-230
docker compose exec -T api sh -c 'id; head -1 /etc/os-release; tr "\0" " " < /proc/1/cmdline; echo'
```

**Qué mirar.**
- En las métricas, `loteador.pendientes: 0` significa que la base está al día. `rechazos` cuenta los motivos de la parada 4. `motoresSinDatos` lista los motores del catálogo que hoy nadie lee: son los del resumen de alertas de la parada 3 (MTR-03 solo llega cuando corres `npm run can`).
- En el log hay un error real que se repite. **Diagnostícalo:** ¿cuánto tiempo pasa entre `api_iniciada` y el error? ¿Qué dice el error completo? ¿Qué tienen en común esos momentos?
- Dentro del contenedor, el usuario es `node` (uid 1000) y no root; el sistema es Debian; y el proceso 1 es la API.

**Lo vas a oír como:** log estructurado · métrica · alerta · runbook (el procedimiento por falla, en `docs/RUNBOOK.md`) · systemd (en un servidor Linux, el que arranca y reinicia cada servicio; aquí lo hace Docker).

**Pregunta 8.** Si la API se cae, ¿quién avisa hoy?

---

## Cierre · Git: cómo llega un cambio (5 min)

**La idea.** Git guarda la historia del código. Se trabaja en una rama, con commits chicos y mensajes claros, y se pide revisión con un pull request (PR) antes de unir a `main`. Así trabajan casi todos los equipos.

**Hazlo.**
```bash
git status                                   # tus TODO resueltos aparecen como cambios
git diff talleres/00-recorrido-esencial/     # el detalle, línea por línea
git restore talleres/00-recorrido-esencial/  # deja los scripts como estaban, para repetirlo
git log --oneline --graph -5                 # la historia reciente
```

**Lo vas a oír como:** rama · commit · diff · pull request · merge · `revert` (deshace con un commit nuevo) contra `reset` (reescribe la historia).

**Pregunta 9.** ¿Por qué se trabaja en una rama con PR, en vez de commitear directo en `main`?

---

## Tarjeta para el primer día

**El sistema en una frase.** El gateway lee los equipos por Modbus cada 5 segundos, guarda cada mensaje en SQLite y lo publica por MQTT. La API lo valida, lo guarda en MySQL sin duplicados y lo empuja en vivo por WebSocket. Docker lo corre todo, y las métricas, los logs y las alertas cuentan qué pasa.

**Cinco preguntas que ordenan cualquier conversación** (los cinco mapas de `docs/COMO-ABORDAR.md`, sección 2):
1. ¿Por dónde pasa el dato, y con qué protocolo?
2. ¿Dónde espera un dato, y qué lo destruye?
3. ¿Qué usan otros, que no puedo romper?
4. ¿Qué pasa si cae cada pieza, y quién se entera?
5. ¿A quién llamo por cada pieza?

**Para preguntar en tu primer día** (la lista completa está en `docs/OT-TI.md`, sección 7):
- ¿Cómo llegan los datos de terreno: qué protocolos, qué gateways y qué broker?
- ¿Qué pasa con los datos si se corta el enlace de un sitio?
- ¿Cómo se despliega un cambio, quién lo aprueba y hay un entorno de pruebas?
- ¿Qué alertas existen, quién las recibe y quién responde fuera de horario?
- ¿Cuáles fueron los últimos tres incidentes y qué se aprendió?
- ¿Qué está permitido tocar en terreno y qué no?

**Lo que no se hace en las primeras semanas:** cambiar producción sin el procedimiento de la empresa, reiniciar un servicio sin saber qué tiene en memoria, conectar algo propio a la red de terreno y "limpiar" datos que parecen viejos.

**Tu meta del primer mes:** entender sin romper. El plan de 30, 60 y 90 días está en `docs/COMO-ABORDAR.md`, sección 7.

### Si algo falla

| Síntoma | Qué hacer |
|---|---|
| `Not authorized` en `mosquitto_sub`, o `$TOKEN` en `undefined` | Carga las claves en esta terminal: `set -a; source .env; set +a` |
| 401 en la parada 7, o después de un rato | El token venció a los 15 minutos: repite el login de la parada 6 |
| Un servicio caído en `docker compose ps` | `docker compose --profile completo --profile nodered up -d` y espera el `healthy` |
| `No pude conectar al simulador` | El simulador está en el perfil `completo`: revisa que esté arriba |
| MTR-02 no aparece en la parada 5, o no llega 30 veces por minuto | Revisa `GATEWAY_EQUIPOS` en tu `.env`. Con Node-RED arriba, `1:MTR-01`, y MTR-02 llega cada 2 s; sin Node-RED, `1:MTR-01,2:MTR-02`, y llega cada 5 s. Después de cambiarlo, `docker compose --profile completo up -d gateway` |

---

## Respuestas

1. **No.** Las lecturas viven en el volumen `datos-mysql`, no en el contenedor. Se pierden con `docker compose down -v`, que borra los volúmenes.
2. **Crece** con cada mensaje que el broker no confirma, uno cada 5 segundos por motor. Cuando vuelve el enlace, el gateway lo vacía en orden y no quedan huecos. El tope es de 200.000 mensajes: unos 5 días con dos motores.
3. **Por seguridad y por la red.** El sitio solo hace conexiones salientes y no expone puertos a internet. Además, el gateway puede estar detrás de un NAT o de un enlace celular, donde nadie puede llamarlo.
4. **Por quién y por qué falla cada una.** Fuera de rango es un dato real que puede ser una falla del motor: se guarda marcado. Un motor de otro sitio es un permiso que no corresponde: se rechaza, porque `gw-norte` solo habla por norte.
5. **Porque la identidad de una lectura ya son motor, variable e instante.** Con esa llave, un reenvío choca y no se duplica (idempotencia), y las búsquedas por motor, variable y rango de tiempo usan el índice directo. Un `id` agregaría 8 bytes por fila y no evitaría duplicados.
6. **401:** no sé quién eres (falta el token, está alterado o venció). **403:** sé quién eres, pero tu rol no alcanza. MTR-03 responde 404 para no revelar que existe un motor de otro sitio; ese control evita el ataque BOLA.
7. **Para no mostrar algo que no quedó guardado.** Si la base falla, la pantalla mostraría un valor que no existe en la historia. Primero se confirma el guardado (commit) y recién después se avisa.
8. **Nadie.** El detector de silencio vive dentro de la API: si ella cae, cae con él. Lo resuelve la Fase 23 con una alerta desde fuera (`ApiCaida`). Ver `docs/COMO-ABORDAR.md`, sección 2.4.
9. **Para que otra persona revise antes de que el cambio llegue a producción,** para que las pruebas corran sobre el cambio aislado y para poder deshacerlo sin afectar a nadie.

**El error de la parada 8.** Ocurre unos 30 milisegundos después de cada `api_iniciada`, y el error es `ECONNREFUSED` al puerto 3306: la API arrancó e intentó guardar un mensaje cuando MySQL todavía no aceptaba conexiones. Pasa cuando Docker Desktop levanta todos los contenedores a la vez, sin esperar a que MySQL esté sano. Es una condición de carrera al arrancar: el resultado depende de quién termina primero. El `depends_on` de `docker-compose.yml` hace esperar a la API, pero rige con `docker compose up`, no cuando Docker Desktop reinicia los contenedores al abrirse. Si ese mensaje se perdió o el broker lo volvió a entregar es justo la duda abierta de la Fase 6: confirmar el QoS 1 recién después de escribir en la base. La resuelve la Fase 26, con un diario local. Es un buen ejemplo de diagnóstico: primero el patrón (cuándo se repite), después la evidencia (el error exacto) y al final la pregunta por los datos.
