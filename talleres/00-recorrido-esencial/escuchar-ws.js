/**
 * escuchar-ws.js · Parada 7 del recorrido esencial: recibir datos en vivo, como el dashboard.
 * Abre un WebSocket contra la API (/ws) con tu token y muestra lo que empuja, hasta recibir
 * [cantidad] mensajes de telemetría. Necesita la variable TOKEN de la parada 6, en la misma
 * terminal (dura 15 minutos). SEGURIDAD: el token se usa pero nunca se imprime.
 * Uso: node talleres/00-recorrido-esencial/escuchar-ws.js [cantidad]
 */
import WebSocket from 'ws'; // la misma librería que usa el servidor (src/api/tiempo-real.js)

const cantidad = Number(process.argv[2] ?? 2);
const token = process.env.TOKEN;
if (!token || token === 'undefined') {
  console.error('Falta TOKEN: repite el login de la parada 6 en esta misma terminal.');
  process.exit(1);
}

// CONCEPTO: upgrade. Una petición HTTP normal pide "cambiemos a WebSocket"; si la API acepta,
// la conexión queda abierta y el servidor empuja cada dato nuevo sin que lo pidas.
// OJO: el navegador no permite encabezados propios en un WebSocket; por eso el token va en la URL.
const ws = new WebSocket(`ws://localhost:3000/ws?token=${encodeURIComponent(token)}`);
let lecturas = 0;

ws.on('open', () => console.log('Conectado. Esperando datos en vivo...'));
ws.on('message', (datos) => {
  // OJO: cerrar no es instantáneo; lo que ya venía en camino igual llega, y aquí se ignora.
  if (lecturas >= cantidad) return;
  const mensaje = JSON.parse(datos.toString());
  // Tipos: bienvenida (tiempo-real.js), gateway (server.js), alerta (silencio.js) y lecturas.
  console.log(`[${mensaje.tipo}]`, datos.toString().slice(0, 140));
  if (mensaje.tipo === 'lecturas') {
    lecturas += 1;
    if (lecturas === cantidad) ws.close(1000, 'listo'); // 1000: cierre normal
  }
});
// 4001 es "token vencido" (lo define tiempo-real.js). Un token rechazado llega como 'error' con 401.
ws.on('close', (codigo) => console.log(`Cerrado con código ${codigo}`));
ws.on('error', (err) => console.error('Error:', err.message));
