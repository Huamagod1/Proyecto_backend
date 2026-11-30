# Runbook · qué hacer cuando algo falla

Procedimientos cortos para operar la plataforma. Los comandos asumen el despliegue con Docker
(`docker compose --profile completo`); con systemd (Fase 13), cambia `docker compose logs api` por
`journalctl -u telemetria-api` y `restart api` por `systemctl restart telemetria-api`.
Los logs son JSON: `docker compose logs api --no-log-prefix | jq 'select(.nivel != "info")'`.

## 1. Un sitio dejó de enviar datos (alerta `motor_en_silencio`) · probado el 2026-11-16

1. **Confirma el alcance:** `GET /api/metricas` (admin) → `motoresSinDatos`. ¿Un motor o todo el sitio?
2. **¿Llega algo al broker?** `docker compose exec mosquitto mosquitto_sub -u api -P "$MQTT_CLAVE" -t 'motores/norte/#' -v -W 15`.
3. **Estado del gateway:** el retenido `motores/norte/gateways/gw-norte/estado`. `offline` = el gateway se cayó o perdió el enlace (Last Will).
4. **Si el gateway está vivo:** `docker compose logs gateway --since 10m`. `modbus_sin_conexion` o `equipo_sin_respuesta` = el problema está entre el gateway y los equipos (red de la faena, controlador apagado). `mqtt_sin_enlace` = el problema es el enlace hacia el broker: el buffer está guardando y drenará al volver. OJO: si después aparece un `Not authorized` y el log calla, no volverá solo: ve al procedimiento 5.
5. **Si el problema es del gateway:** `docker compose restart gateway`. El buffer SQLite está en un volumen: no se pierde nada.
6. **Si llegan mensajes al broker pero no a MySQL:** revisa `mqtt.rechazos` en `/api/metricas` (por ejemplo, `motor_desconocido`) y los logs de la API.
7. **Cierre:** espera el evento `motor_recuperado` y confirma en el dashboard que el motor ya no está en rojo. Anota la causa.

## 2. La API no responde

1. `curl -s localhost:3000/api/salud` → si no responde, el proceso está caído o colgado.
2. `docker compose ps api` (o `systemctl status telemetria-api`): ¿reiniciando en bucle?
3. `docker compose logs api --since 10m | jq 'select(.nivel=="error")'`: busca `api_puerto_ocupado` o un error al arrancar (por ejemplo, `Configuración inválida` = falta una variable en `.env`).
4. Si `/api/salud` responde pero `/api/listo` da 503, mira el campo que falla: `db` (paso 5) o `mqtt` (paso 6).
5. **Base:** `docker compose ps mysql` y `docker compose logs mysql --since 10m`.
6. **Broker:** `docker compose ps mosquitto`; un `Not authorized` en los logs de la API = la clave de `.env` no calza con `mosquitto/passwd` (corre `bash src/scripts/claves-mqtt.sh`). Después, reinicia la API (paso 7): tras un rechazo no reintenta sola (procedimiento 5).
7. Reinicia solo lo que falló: `docker compose restart api`. La sesión MQTT persistente evita perder mensajes.

## 3. La base está lenta

1. **Mide antes de tocar:** `docker compose exec mysql sh -c 'tail -n 40 /var/lib/mysql/*-slow.log'`: qué consulta, cuánto (`Query_time`) y cuántas filas examinó.
2. `SHOW PROCESSLIST;` como root: ¿consultas largas en curso o bloqueadas (`Waiting for ... lock`)?
3. `EXPLAIN ANALYZE <la consulta>`: busca `Table scan` o muchas `rows` examinadas.
4. ¿Falta un índice que calce con el `WHERE` y el `ORDER BY`? Créalo y vuelve a medir (ver `docs/rendimiento.md`).
5. ¿Es un dashboard que agrega días de datos crudos? Debe leer `lecturas_hora`. ¿Corre el evento? `SHOW EVENTS;`.
6. ¿La partición actual existe? `SELECT PARTITION_NAME, TABLE_ROWS FROM information_schema.PARTITIONS WHERE TABLE_NAME='lecturas';`. Sin la del mes, todo cae en `p_futuro`.
7. Anota la consulta, el antes y el después.

## 4. Restaurar un respaldo · probado el 2026-11-16

1. Elige el respaldo: `ls -lt /var/backups/telemetria/` (en desarrollo, `datos/respaldos/`).
2. **Restaura primero en una base aparte**, nunca encima de la buena:
   `docker exec -i telemetria-mysql-1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "CREATE DATABASE telemetria_restore"'`
3. `gunzip -c <respaldo>.sql.gz | docker exec -i telemetria-mysql-1 sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" telemetria_restore'`
4. Compara conteos con la original (motores, usuarios, lecturas hasta la hora del respaldo, `lecturas_hora`) y revisa que esté el evento (`SHOW EVENTS FROM telemetria_restore`).
5. Si hay que reemplazar la base: detén la ingesta (`docker compose stop api gateway`) para no escribir durante el cambio.
6. Restaura sobre `telemetria` (o renombra las tablas) y levanta la ingesta: `docker compose start api gateway`. Los gateways drenan lo que guardaron mientras tanto.
7. Borra `telemetria_restore` y anota qué se perdió (desde la hora del respaldo hasta el corte).

Prueba real (2026-11-16): 8,7 MB comprimidos, restaurados en 27 s, 2.426.101 lecturas idénticas a las originales.

## 5. Un cliente MQTT fue rechazado y no vuelve a conectarse · probado el 2026-11-26 con el gateway

**Síntoma:** un motor en silencio, o `/api/listo` con `mqtt` en `error`, aunque el broker ya acepta la clave. En el log del cliente, lo último es un `mqtt_error` con `Connection refused: Not authorized` (código de razón 5), y después no hay más intentos. Un corte de red no deja ese rastro: el cliente reintenta cada 2 s (`reconnectPeriod`) y vuelve solo.

1. **Busca el rechazo:** `docker compose logs gateway --since 30m --no-log-prefix | grep mqtt_` (o `api`). Un `Not authorized` seguido de silencio es este caso.
2. **Mide el buffer del gateway.** Si crece unos 12 mensajes por minuto (MTR-01, cada 5 s), el gateway lee pero no publica:
   `docker compose exec -T gateway node -e "const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync('/app/datos/buffer.sqlite', { readOnly: true }); console.log(db.prepare('SELECT COUNT(*) AS n FROM pendientes').get().n)"`
3. **Arregla la clave primero.** `cut -d: -f1 mosquitto/passwd` lista los usuarios del broker. Si falta uno, o su clave no calza con `.env`, corre `bash src/scripts/claves-mqtt.sh`. En `docker compose logs mosquitto --since 5m` no debe quedar un `Unable to open pwfile`.
4. **Reinicia el cliente rechazado:** `docker compose restart gateway` (o `api`). Sin el reinicio no vuelve, aunque la clave ya esté bien. Tras un rechazo, mqtt.js deja de reintentar si el cliente no pasa `reconnectOnConnackError` (`node_modules/mqtt/build/lib/handlers/connack.js`), y ni `src/gateway/gateway.js` ni `src/api/ingesta-mqtt.js` la pasan.
5. **Verifica:** en el log del gateway aparece `mqtt_conectado` con su `enBuffer`; el buffer del paso 2 baja a 0, y las filas del motor vuelven a la base (`docs/simulacros/linea-base.md`, sección 4).
6. **¿Se perdieron datos?** Del gateway, no, mientras quepan en su buffer: el 26-11 guardó 43 mensajes en 3,5 minutos y los drenó al conectarse. Con la API no se probó: su sesión persistente deja los mensajes en el broker, hasta 100.000 (`max_queued_messages`, en `mosquitto/mosquitto.conf`), unas 39 horas a 42 mensajes por minuto.
7. **Cierre:** anota qué cambió la clave. En una instalación nueva pasa cuando `claves-mqtt.sh` corre con los clientes ya levantados: por eso `README.md` los reinicia después.
