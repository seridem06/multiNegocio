// Ejecutar: node --test tests/logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../frontend/logic.js';

const hoy = new Date(2026, 11, 23);
const ventas = { campos: L.PLANTILLAS.Ventas, config: { idAutomatico: true } };

test('números escritos de varias formas', () => {
  for (const [t, n] of [['12.5', 12.5], ['12,50', 12.5], ['1,234.50', 1234.5], ['1.234,50', 1234.5], ['3,000', 3000], ['S/ 8.90', 8.9], ['', null], ['abc', null], ['1-2', null], [0, 0]])
    assert.equal(L.aNumero(t), n, String(t));
});
test('edad exacta el día del cumpleaños', () => {
  assert.equal(L.edad('2000-12-23', hoy), 26);
  assert.equal(L.edad('2000-12-24', hoy), 25);
});
test('estado de licencia en los límites', () => {
  assert.equal(L.estadoLicencia('2026-12-22', hoy), 'Vencida');
  assert.equal(L.estadoLicencia('2026-12-23', hoy), 'Por vencer');
  assert.equal(L.estadoLicencia('2027-01-22', hoy), 'Por vencer');
  assert.equal(L.estadoLicencia('2027-01-23', hoy), 'Vigente');
});
test('esquema antiguo: sin operación multiplica y el id no se duplica', () => {
  const s = { config: { idAutomatico: true }, campos: [{ key: 'id', type: 'number' }, { key: 'p', type: 'number' }, { key: 'c', type: 'number' }, { key: 't', type: 'calculated', field1: 'p', field2: 'c' }] };
  assert.equal(L.calcular(s.campos, { p: '2.50', c: 3 }).t, 7.5);
  assert.equal(L.camposVisibles(s).length, 3);
});
test('fecha imposible se rechaza', () => assert.equal(L.aFecha('31/02/2026'), null));
test('importar desde Excel valida, numera y reporta', () => {
  const r = L.leerImportacion('FECHA\tProducto\tPrecio\tCantidad\tPago\tNota\n23/12/2026\tPan\t0,50\t10\tyape\tx\n23/12/2026\tLeche\tcaro\t1\t\t', ventas, [{ contenido: { id: 7 } }]);
  assert.equal(r.validos.length, 1);
  assert.deepEqual([r.validos[0].id, r.validos[0].total, r.validos[0].fecha, r.validos[0].pago], [8, 5, '2026-12-23', 'Yape']);
  assert.equal(r.errores[0].fila, 2);
  assert.deepEqual(r.ignoradas, ['Nota']);
});
test('JSON sin columnas conocidas no crea registros vacíos', () => {
  const s = { config: {}, campos: [{ key: 'a', label: 'A', type: 'text' }] };
  assert.equal(L.leerImportacion('{"zzz":1}', s, []).validos.length, 0);
});
test('CSV escapa comillas y fórmulas', () => {
  const s = { config: {}, campos: [{ key: 'a', label: 'A', type: 'text' }] };
  assert.equal(L.aCSV(s, [{ a: '=1+1' }, { a: 'x, "y"' }]), 'A\r\n\'=1+1\r\n"x, ""y"""');
});
