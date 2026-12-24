// frontend/store-demo.js — modo demo: mismos métodos que Firebase, guardado en este navegador
import { PLANTILLAS, calcular, isoFecha } from "./logic.js";

const CLAVE = 'multinegocio-demo-v1';
const copia = x => JSON.parse(JSON.stringify(x));
const dia = n => { const f = new Date(); f.setDate(f.getDate() + n); return isoFecha(f); };
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

function ejemplo() {
  const filas = {
    'Bodega Central': ['Ventas', ['fecha', 'cliente', 'producto', 'precio', 'cantidad', 'pago'], [
      [-6, 'Lucía Ramos', 'Arroz 5 kg', 24.5, 2, 'Yape'], [-6, 'Jorge Medina', 'Aceite 1 L', 9.8, 3, 'Efectivo'],
      [-5, 'Ana Flores', 'Leche evaporada', 4.2, 12, 'Efectivo'], [-5, 'Carlos Vega', 'Gaseosa 3 L', 12.5, 4, 'Plin'],
      [-4, 'Lucía Ramos', 'Azúcar 1 kg', 4.6, 5, 'Yape'], [-3, 'Restaurante Sur', 'Arroz 5 kg', 24.5, 8, 'Tarjeta'],
      [-3, 'Pedro Salas', 'Detergente', 15.9, 2, 'Efectivo'], [-2, 'Ana Flores', 'Aceite 1 L', 9.8, 6, 'Yape'],
      [-1, 'María Quispe', 'Gaseosa 3 L', 12.5, 6, 'Yape'], [-1, 'Jorge Medina', 'Leche evaporada', 4.2, 24, 'Efectivo'],
      [0, 'Carlos Vega', 'Detergente', 15.9, 3, 'Plin'], [0, 'Restaurante Sur', 'Aceite 1 L', 9.8, 12, 'Tarjeta']]],
    'Botica Salud': ['Inventario', ['producto', 'categoria', 'stock', 'costo_unitario', 'vencimiento'], [
      ['Paracetamol 500 mg', 'Analgésicos', 240, 0.15, 420], ['Alcohol 70° 250 ml', 'Curación', 36, 3.8, 610],
      ['Gasa estéril', 'Curación', 80, 1.1, 300], ['Protector solar', 'Cuidado personal', 14, 32, 200],
      ['Suero oral', 'Hidratación', 48, 4.5, 95]]],
    'Transportes Misti': ['Choferes', ['nombre', 'dni', 'fecha_de_nacimiento', 'vence_licencia'], [
      ['Raúl Mamani', '00000001', '1984-03-12', 400], ['Elena Torres', '00000002', '1991-11-30', 18],
      ['Víctor Rojas', '00000003', '1978-07-05', -12], ['Sofía Lazo', '00000004', '1996-01-22', 730]]]
  };
  const bd = { esquemas: [], datos: [] };
  for (const [nombre, [plantilla, keys, valores]] of Object.entries(filas)) {
    const campos = copia(PLANTILLAS[plantilla]);
    bd.esquemas.push({ id: uid(), nombre, campos, config: { idAutomatico: true } });
    valores.forEach((v, i) => {
      const r = { id: i + 1 };
      keys.forEach((k, j) => {
        const esFecha = campos.find(c => c.key === k).type === 'date';
        r[k] = esFecha && typeof v[j] === 'number' ? dia(v[j]) : v[j];
      });
      bd.datos.push({ id: uid(), negocio: nombre, contenido: calcular(campos, r) });
    });
  }
  return bd;
}

let bd;
try { bd = JSON.parse(localStorage.getItem(CLAVE)); } catch { /* sin almacenamiento */ }
if (!bd?.esquemas || !bd?.datos) bd = ejemplo();
const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(bd)); } catch { /* solo en memoria */ } };

export const store = {
  async listSchemas() { return copia(bd.esquemas); },
  async createSchema(schema) {
    const nuevo = { ...copia(schema), id: uid() };
    bd.esquemas.push(nuevo); guardar();
    return copia(nuevo);
  },
  async updateSchema(id, cambios) { Object.assign(bd.esquemas.find(e => e.id === id), copia(cambios)); guardar(); },
  async deleteSchema(schema) {
    bd.datos = bd.datos.filter(d => d.negocio !== schema.nombre);
    bd.esquemas = bd.esquemas.filter(e => e.id !== schema.id); guardar();
  },
  async listRecords(negocio) { return copia(bd.datos.filter(d => d.negocio === negocio)); },
  async createRecords(negocio, contenidos) {
    contenidos.forEach(contenido => bd.datos.push({ id: uid(), negocio, contenido: copia(contenido) })); guardar();
  },
  async updateRecord(id, contenido) { bd.datos.find(d => d.id === id).contenido = copia(contenido); guardar(); },
  async deleteRecord(id) { bd.datos = bd.datos.filter(d => d.id !== id); guardar(); },
  reiniciar() { bd = ejemplo(); guardar(); }
};
