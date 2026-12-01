/**
 * leer-modbus.js · Parada 2 del recorrido esencial: leer un motor como lo hace el gateway.
 * Pregunta al simulador (el "PLC" de MTR-01 y MTR-02) por Modbus TCP y muestra sus 8 registros,
 * crudos y convertidos a unidades. Solo lee: es lo mismo que hace src/gateway/gateway.js cada 5 s.
 * Uso: node talleres/00-recorrido-esencial/leer-modbus.js [unidad]   (1 = MTR-01, 2 = MTR-02)
 */
import ModbusRTU from 'modbus-serial'; // la misma librería que usa el gateway

// Mapa de registros (src/comun/decodificacion.js), dirección 0 = "40001" del manual:
// 0 rpm · 1 temp ×0,1 °C · 2 presión kPa · 3 batería ×0,01 V · 4 carga % ·
// 5-6 horas (float32 en dos registros, orden CDAB) · 7 alarmas (un bit por alarma)

// CONCEPTO: Unit ID. A qué equipo le preguntas, como la dirección de un esclavo en un bus RS485.
const unidad = Number(process.argv[2] ?? 1);

const cliente = new ModbusRTU();
try {
  // 127.0.0.1:5020 es el puerto que el contenedor del simulador publica solo para tu equipo.
  await cliente.connectTCP('127.0.0.1', { port: 5020 });
} catch (err) {
  console.error(`No pude conectar al simulador (${err.message}). ¿Está arriba? docker compose ps`);
  process.exit(1);
}
cliente.setID(unidad);

// Función 03 (Read Holding Registers): 8 registros de 16 bits, desde la dirección 0.
const { data: r } = await cliente.readHoldingRegisters(0, 8);
cliente.close(() => {}); // close pide un callback; al cerrar no hay nada más que hacer

console.log(`Unidad ${unidad}, registros crudos:`, r);

// TODO 1: el registro 1 trae décimas de °C (852 → 85,2). Escribe la conversión en vez de null.
// TODO 2: el registro 3 trae centésimas de V (2685 → 26,85). Escribe la conversión en vez de null.
const valores = {
  rpm: r[0],               // sin escala: 1500 son 1500 rpm
  temp_refrigerante: null, // TODO 1
  presion_aceite: r[2],    // kPa, sin escala
  voltaje_bateria: null,   // TODO 2
  carga: r[4],             // %
};
console.log('Valores con unidad:', valores);

// OJO: la temperatura es un entero con signo (int16): -40 °C llega como 65 136. Con r[1] / 10
// basta mientras el motor esté sobre 0 °C; la versión completa es aInt16() en decodificacion.js.
