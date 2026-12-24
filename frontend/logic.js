// frontend/logic.js — reglas de negocio puras (sin DOM ni Firebase)

export const TIPOS = {
  text: 'Texto',
  number: 'Número',
  select: 'Lista de opciones',
  date: 'Fecha',
  calculated: 'Calculado',
  age: 'Edad (automática)',
  license_status: 'Estado de licencia (automático)'
};
export const OPERACIONES = { '*': '×', '+': '+', '-': '−', '/': '÷' };
export const AUTOMATICOS = ['calculated', 'age', 'license_status'];
export const DIAS_POR_VENCER = 30;

export const esAuto = campo => AUTOMATICOS.includes(campo.type);

// Con ID automático, el campo "id" guardado en esquemas antiguos se muestra aparte.
export const camposVisibles = schema =>
  schema.campos.filter(c => !(schema.config?.idAutomatico && c.key === 'id'));

export function opciones(campo) {
  const lista = Array.isArray(campo.options) ? campo.options : String(campo.options || '').split(',');
  return [...new Set(lista.map(o => String(o).trim()).filter(Boolean))];
}

export function crearKey(label, usadas = []) {
  const base = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'campo';
  let key = base, n = 2;
  while (key === 'id' || usadas.includes(key)) key = `${base}_${n++}`;
  return key;
}

// Acepta 12.5, "12,50", "1,234.50" y "S/ 12.50". Devuelve null si no es número.
export function aNumero(valor) {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  let t = String(valor ?? '').replace(/s\/\.?/i, '').replace(/\s/g, '');
  if (!t) return null;
  if (t.includes(',') && t.includes('.')) {
    t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (/^-?\d{1,3}(,\d{3})+$/.test(t)) t = t.replace(/,/g, '');
  else t = t.replace(',', '.');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
}

// Fecha local: new Date("2000-01-01") se lee en UTC y en Perú cae un día antes.
export function aFecha(valor) {
  const t = String(valor ?? '').trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/), a, mes, d;
  if (m) [, a, mes, d] = m;
  else if ((m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/))) [, d, mes, a] = m;
  else return null;
  const f = new Date(+a, mes - 1, +d);
  return f.getMonth() === mes - 1 && f.getDate() === +d ? f : null;
}

export const isoFecha = f =>
  `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;

export function edad(valor, hoy = new Date()) {
  const n = aFecha(valor);
  if (!n || n > hoy) return null;
  const cumplio = hoy.getMonth() > n.getMonth() ||
    (hoy.getMonth() === n.getMonth() && hoy.getDate() >= n.getDate());
  return hoy.getFullYear() - n.getFullYear() - (cumplio ? 0 : 1);
}

export function estadoLicencia(valor, hoy = new Date()) {
  const vence = aFecha(valor);
  if (!vence) return null;
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const dias = Math.round((vence - inicio) / 864e5);
  return dias < 0 ? 'Vencida' : dias <= DIAS_POR_VENCER ? 'Por vencer' : 'Vigente';
}

function operar(a, b, op = '*') {
  if (a === null || b === null) return null;
  const r = op === '+' ? a + b : op === '-' ? a - b : op === '/' ? (b === 0 ? null : a / b) : a * b;
  return r === null ? null : Math.round((r + Number.EPSILON) * 100) / 100;
}

// Recalcula los campos automáticos: la edad y la licencia cambian con el día.
export function calcular(campos, registro, hoy = new Date()) {
  const r = { ...registro };
  for (const c of campos) {
    if (c.type === 'calculated' && c.field1 && c.field2) r[c.key] = operar(aNumero(r[c.field1]), aNumero(r[c.field2]), c.op);
    if (c.type === 'age' && c.sourceField) r[c.key] = edad(r[c.sourceField], hoy);
    if (c.type === 'license_status' && c.sourceField) r[c.key] = estadoLicencia(r[c.sourceField], hoy);
  }
  return r;
}

// Devuelve { valor, errores }. errores: { key: mensaje }
export function validar(campos, entrada) {
  const valor = {}, errores = {};
  for (const c of campos) {
    if (esAuto(c)) continue;
    const t = String(entrada[c.key] ?? '').trim();
    if (!t) {
      if (c.required) errores[c.key] = 'Falta completar este dato';
      valor[c.key] = '';
      continue;
    }
    valor[c.key] = t;
    if (c.type === 'number') {
      const n = aNumero(t);
      if (n === null) errores[c.key] = 'Debe ser un número';
      else if (c.isInteger && !Number.isInteger(n)) errores[c.key] = 'Debe ser un número entero';
      else valor[c.key] = n;
    } else if (c.type === 'date') {
      const f = aFecha(t);
      if (f) valor[c.key] = isoFecha(f);
      else errores[c.key] = 'Fecha no válida (usa AAAA-MM-DD o DD/MM/AAAA)';
    } else if (c.type === 'select') {
      const op = opciones(c).find(o => o.toLowerCase() === t.toLowerCase());
      if (op) valor[c.key] = op;
      else errores[c.key] = `Opciones válidas: ${opciones(c).join(', ')}`;
    } else if (+c.maxLength && t.length > +c.maxLength) {
      errores[c.key] = `Máximo ${c.maxLength} caracteres`;
    }
  }
  return { valor: calcular(campos, valor), errores };
}

export const siguienteId = registros =>
  registros.reduce((m, r) => Math.max(m, Number(r.contenido.id) || 0), 0) + 1;

// ── Importar: JSON o tabla pegada desde Excel / CSV ──────────
function leerTabla(texto) {
  const cab = texto.split(/\r?\n/, 1)[0];
  const sep = cab.includes('\t') ? '\t' : cab.includes(';') ? ';' : ',';
  const filas = [[]];
  let celda = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (comillas) {
      if (ch === '"' && texto[i + 1] === '"') { celda += '"'; i++; }
      else if (ch === '"') comillas = false;
      else celda += ch;
    } else if (ch === '"' && !celda) comillas = true;
    else if (ch === sep) { filas.at(-1).push(celda); celda = ''; }
    else if (ch === '\n') { filas.at(-1).push(celda); celda = ''; filas.push([]); }
    else if (ch !== '\r') celda += ch;
  }
  filas.at(-1).push(celda);
  const [encabezado, ...resto] = filas.filter(f => f.some(c => c.trim()));
  if (!resto.length) throw new Error('Pega los títulos de las columnas en la primera fila y al menos un registro debajo.');
  return resto.map(f => Object.fromEntries(encabezado.map((h, i) => [h.trim(), f[i] ?? ''])));
}

export function leerImportacion(texto, schema, registros) {
  const t = texto.replace(/^\ufeff/, '').trim();
  if (!t) return { validos: [], errores: [], ignoradas: [] };
  let filas;
  if (/^[[{]/.test(t)) {
    try { filas = JSON.parse(t); } catch { throw new Error('El JSON está incompleto o mal escrito. Revisa comas, comillas y llaves.'); }
    if (!Array.isArray(filas)) filas = [filas];
  } else filas = leerTabla(t);

  const campos = camposVisibles(schema);
  const norm = s => crearKey(String(s));
  const mapa = new Map();
  campos.forEach(c => { mapa.set(norm(c.label), c.key); mapa.set(norm(c.key), c.key); });
  const auto = schema.config?.idAutomatico;
  const usados = new Set(registros.map(r => Number(r.contenido.id)));
  let id = siguienteId(registros);
  const validos = [], errores = [], ignoradas = new Set();

  filas.forEach((fila, i) => {
    if (!fila || typeof fila !== 'object' || Array.isArray(fila)) {
      errores.push({ fila: i + 1, mensaje: 'No es un registro válido' });
      return;
    }
    const entrada = {};
    let propio = null;
    for (const [k, v] of Object.entries(fila)) {
      if (auto && k.trim().toLowerCase() === 'id') { propio = aNumero(v); continue; }
      const key = mapa.get(norm(k));
      if (key) entrada[key] = v; else ignoradas.add(k);
    }
    const { valor, errores: e } = validar(campos, entrada);
    const malos = Object.entries(e);
    if (!malos.length && !campos.some(c => !esAuto(c) && valor[c.key] !== '')) malos.push(['', 'Ninguna columna coincide con los campos del negocio']);
    if (malos.length) {
      const [key, msg] = malos[0];
      const label = campos.find(c => c.key === key)?.label;
      errores.push({ fila: i + 1, mensaje: label ? `${label}: ${msg}` : msg });
      return;
    }
    if (auto) {
      if (!Number.isInteger(propio) || propio < 1 || usados.has(propio)) {
        while (usados.has(id)) id++;
        propio = id;
      }
      usados.add(propio);
      valor.id = propio;
    }
    validos.push(valor);
  });
  return { validos, errores, ignoradas: [...ignoradas] };
}

// ── Exportar ─────────────────────────────────────────────────
export function aCSV(schema, contenidos) {
  const cols = camposVisibles(schema).map(c => [c.key, c.label]);
  if (schema.config?.idAutomatico) cols.unshift(['id', 'ID']);
  const celda = v => {
    let t = String(v ?? '');
    if (typeof v === 'string' && /^[=+\-@\t]/.test(t) && aNumero(t) === null) t = `'${t}`; // evita fórmulas en Excel
    return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return [cols.map(c => celda(c[1])), ...contenidos.map(r => cols.map(c => celda(r[c[0]])))]
    .map(f => f.join(',')).join('\r\n');
}

// ── Resumen ──────────────────────────────────────────────────
export const campoSuma = campos =>
  campos.find(c => c.type === 'calculated') || campos.find(c => c.type === 'number');

export function agrupar(contenidos, key, sumaKey) {
  const g = new Map();
  for (const r of contenidos) {
    const k = String(r[key] ?? '').trim() || 'Sin dato';
    g.set(k, (g.get(k) || 0) + (sumaKey ? aNumero(r[sumaKey]) || 0 : 1));
  }
  return [...g].map(([nombre, valor]) => ({ nombre, valor })).sort((a, b) => b.valor - a.valor);
}

// ── Plantillas ───────────────────────────────────────────────
const f = (label, type = 'text', extra = {}) => ({ key: crearKey(label), label, type, ...extra });
export const PLANTILLAS = {
  Ventas: [
    f('Fecha', 'date', { required: true }), f('Cliente'), f('Producto', 'text', { required: true }),
    f('Precio', 'number', { required: true, isInteger: false }), f('Cantidad', 'number', { required: true, isInteger: true }),
    f('Total', 'calculated', { field1: 'precio', op: '*', field2: 'cantidad' }),
    f('Pago', 'select', { options: 'Efectivo, Yape, Plin, Tarjeta' })
  ],
  Inventario: [
    f('Producto', 'text', { required: true }), f('Categoría'), f('Stock', 'number', { required: true, isInteger: true }),
    f('Costo unitario', 'number', { isInteger: false }), f('Valor en stock', 'calculated', { field1: 'stock', op: '*', field2: 'costo_unitario' }),
    f('Vencimiento', 'date')
  ],
  Choferes: [
    f('Nombre', 'text', { required: true }), f('DNI', 'text', { maxLength: 8 }), f('Fecha de nacimiento', 'date'),
    f('Edad', 'age', { sourceField: 'fecha_de_nacimiento' }), f('Vence licencia', 'date', { required: true }),
    f('Estado', 'license_status', { sourceField: 'vence_licencia' })
  ]
};
