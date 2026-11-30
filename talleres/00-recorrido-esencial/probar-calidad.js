/**
 * probar-calidad.js · Parada 4 del recorrido esencial: la regla que decide qué lectura se guarda.
 * Llama a evaluarLectura (src/comun/validacion.js), la misma función que usan la ingesta MQTT y la
 * HTTP, con un catálogo mínimo escrito aquí. No toca la base ni el broker.
 * Uso: node talleres/00-recorrido-esencial/probar-calidad.js
 */
import { evaluarLectura } from '../../src/comun/validacion.js';

// CONCEPTO: función pura. Con las mismas entradas da siempre el mismo resultado: no lee el reloj
// ni la base. Por eso se prueba con datos inventados, sin levantar nada.
// El rango de temp_refrigerante es el de la tabla variables (-40 a 150 °C); los id son de ejemplo.
const catalogo = {
  motor: (codigo) => ({ 'MTR-01': { id: 1, sitio_id: 1 }, 'MTR-03': { id: 3, sitio_id: 2 } })[codigo],
  variable: (codigo) => ({ temp_refrigerante: { id: 2, minimo: -40, maximo: 150 } })[codigo],
};
const gwNorte = { rol: 'gateway', sitio: 1 };   // quién envía: el gateway del sitio norte (id 1)
const ahora = new Date('2026-12-01T12:00:00Z'); // hora fija: el resultado no depende de cuándo corras esto

// Cada caso: [nombre, lectura]. Una lectura es un valor de una variable de un motor en un instante.
const casos = [
  ['normal', { motor: 'MTR-01', variable: 'temp_refrigerante', ts: '2026-12-01T11:59:55Z', valor: 85.2 }],
  ['fuera de rango', { motor: 'MTR-01', variable: 'temp_refrigerante', ts: '2026-12-01T11:59:55Z', valor: 152 }],
  ['motor de otro sitio', { motor: 'MTR-03', variable: 'temp_refrigerante', ts: '2026-12-01T11:59:55Z', valor: 85.2 }],
  ['hora en el futuro', { motor: 'MTR-01', variable: 'temp_refrigerante', ts: '2026-12-01T12:10:00Z', valor: 85.2 }],
  // TODO: agrega un caso con una lectura de hace 31 días. Antes de correrlo, predice qué responde.
];

for (const [nombre, lectura] of casos) {
  const r = evaluarLectura(lectura, catalogo, gwNorte, ahora);
  // r.fila es [motor_id, variable_id, ts, valor, calidad]; calidad 1 = fuera del rango del catálogo
  console.log(nombre.padEnd(20), r.ok ? `se guarda, con calidad ${r.fila[4]}` : `se rechaza: ${r.motivo}`);
}
