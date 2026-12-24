// frontend/app.js — interfaz
import {
  TIPOS, OPERACIONES, PLANTILLAS, esAuto, camposVisibles, opciones, crearKey, aNumero, aFecha, isoFecha,
  calcular, validar, siguienteId, leerImportacion, aCSV, campoSuma, agrupar
} from "./logic.js";

const $ = id => document.getElementById(id);
const VISTA_PREVIA = document.documentElement.hasAttribute('data-demo');
const POR_PAGINA = 100;

let store = null, auth = null, esDemo = false;
let negocios = [], actual = null, registros = [];
let filtro = '', orden = { key: 'id', dir: -1 }, grupo = null, limite = POR_PAGINA, turno = 0;

// ── Utilidades ───────────────────────────────────────────────
// Todo texto entra como nodo de texto: lo que escriba el usuario nunca se ejecuta como HTML.
function h(tag, props = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...hijos.flat().filter(x => x !== null && x !== undefined && x !== false));
  if (tag === 'select' && props.value !== undefined) el.value = props.value;
  return el;
}

const fmt = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
const fmt2 = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numero = (campo, v) => (campo?.type === 'calculated' || (campo?.type === 'number' && campo.isInteger === false) ? fmt2 : fmt).format(v);
const esNumero = c => ['number', 'calculated', 'age'].includes(c.type);
const plural = (n, uno, varios) => `${fmt.format(n)} ${n === 1 ? uno : varios}`;
const plano = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function mostrar(campo, v) {
  if (v === null || v === undefined || v === '') return '—';
  if (campo.type === 'date') {
    const f = aFecha(v);
    return f ? f.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : String(v);
  }
  if (esNumero(campo)) { const n = aNumero(v); return n === null ? String(v) : numero(campo, n); }
  return String(v);
}

let relojAviso;
function avisar(texto, { error = false, accion, alPulsar } = {}) {
  const el = $('aviso');
  el.className = `aviso${error ? ' error' : ''}`;
  el.replaceChildren(texto);
  if (accion) el.append(h('button', { class: 'enlace', onclick: () => { el.hidePopover(); alPulsar(); } }, accion));
  if (el.matches(':popover-open')) el.hidePopover();
  el.showPopover();
  clearTimeout(relojAviso);
  relojAviso = setTimeout(() => el.matches(':popover-open') && el.hidePopover(), accion ? 7000 : 4000);
}

function explicar(e) {
  console.error(e);
  if (e.code === 'permission-denied') return 'Firebase rechazó la operación. Revisa las reglas de Firestore.';
  if (e.code === 'unavailable') return 'Sin conexión con la base de datos. Inténtalo otra vez.';
  return `No se pudo completar: ${e.message}`;
}

// Bloquea el botón mientras dura la operación y muestra el error si falla.
async function ocupado(boton, tarea) {
  if (boton?.disabled) return false;
  if (boton) boton.disabled = true;
  try { await tarea(); return true; }
  catch (e) { avisar(explicar(e), { error: true }); return false; }
  finally { if (boton) boton.disabled = false; }
}

function abrir(id, ...contenido) {
  const d = $(id);
  d.replaceChildren(...contenido);
  if (!d.open) d.showModal();
  return d;
}

const botonCancelar = id => h('button', { type: 'button', class: 'btn', onclick: () => $(id).close() }, 'Cancelar');

function confirmar({ titulo, texto, boton, alAceptar }) {
  const ok = h('button', { class: 'btn peligro' }, boton);
  abrir('dlgConfirmar', h('form', {
    onsubmit: async e => {
      e.preventDefault();
      if (await ocupado(ok, alAceptar)) $('dlgConfirmar').close();
    }
  }, h('h2', { id: 'tituloConfirmar' }, titulo), h('p', {}, texto),
  h('div', { class: 'pie' }, botonCancelar('dlgConfirmar'), ok)));
}

// ── Negocios ─────────────────────────────────────────────────
async function cargarNegocios(idElegido) {
  $('panel').replaceChildren(h('p', { class: 'nota' }, 'Cargando negocios…'));
  try {
    negocios = (await store.listSchemas()).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  } catch (e) {
    $('panel').replaceChildren(h('div', { class: 'vacio' }, h('h2', {}, 'No se cargaron tus negocios'), h('p', {}, explicar(e)),
      h('button', { class: 'btn', onclick: () => cargarNegocios(idElegido) }, 'Reintentar')));
    return;
  }
  const elegido = negocios.find(n => n.id === idElegido) || negocios[0];
  if (elegido) return elegir(elegido);
  actual = null;
  pintarLista();
  $('panel').replaceChildren(h('div', { class: 'vacio' },
    h('h2', {}, 'Crea tu primer negocio'),
    h('p', {}, 'Empieza con una plantilla y ajusta los campos, o arma el tuyo desde cero.'),
    h('div', {}, Object.keys(PLANTILLAS).map(p => h('button', { class: 'btn', onclick: () => editarNegocio(null, p) }, p)),
      h('button', { class: 'btn lleno', onclick: () => editarNegocio() }, 'Desde cero'))));
}

function pintarLista() {
  $('listaNegocios').replaceChildren(...negocios.map(n =>
    h('button', { 'aria-current': String(n.id === actual?.id), onclick: () => elegir(n) }, n.nombre)));
  $('listaNegocios').querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

async function elegir(negocio) {
  actual = negocio;
  registros = []; filtro = ''; grupo = null; limite = POR_PAGINA;
  orden = { key: 'id', dir: -1 };
  pintarLista();
  $('panel').replaceChildren(h('div', { class: 'cabecera' }, h('h1', {}, negocio.nombre)), h('p', { class: 'nota' }, 'Cargando registros…'));
  await recargar();
}

async function recargar() {
  const mio = ++turno, negocio = actual;
  try {
    const datos = await store.listRecords(negocio.nombre);
    if (mio !== turno) return; // el usuario ya cambió de negocio
    registros = datos.map(r => ({ ...r, contenido: calcular(negocio.campos, r.contenido) }));
    pintarPanel();
  } catch (e) {
    if (mio !== turno) return;
    $('panel').replaceChildren(h('div', { class: 'vacio' }, h('h2', {}, 'No se cargaron los registros'), h('p', {}, explicar(e)),
      h('button', { class: 'btn', onclick: recargar }, 'Reintentar')));
  }
}

function borrarNegocio() {
  const n = actual;
  confirmar({
    titulo: `¿Eliminar ${n.nombre}?`,
    texto: `Se borrará el negocio con ${plural(registros.length, 'registro', 'registros')}. Esta acción no se puede deshacer.`,
    boton: 'Eliminar negocio',
    alAceptar: async () => { await store.deleteSchema(n); avisar(`${n.nombre} eliminado`); await cargarNegocios(); }
  });
}

// ── Panel ────────────────────────────────────────────────────
function pintarPanel() {
  const cabecera = h('div', { class: 'cabecera' },
    h('h1', {}, actual.nombre),
    h('button', { class: 'btn', onclick: () => editarNegocio(actual) }, 'Editar campos'),
    h('button', { class: 'btn', onclick: importar }, 'Importar'),
    h('button', { class: 'btn lleno', onclick: () => editarRegistro() }, 'Nuevo registro'));
  const eliminar = h('button', { class: 'enlace rojo', onclick: borrarNegocio }, 'Eliminar este negocio');

  if (!registros.length) {
    $('panel').replaceChildren(cabecera, h('div', { class: 'vacio' },
      h('h2', {}, 'Todavía no hay registros'),
      h('p', {}, 'Agrega el primero a mano o pega una tabla que ya tengas en Excel.'),
      h('div', {}, h('button', { class: 'btn lleno', onclick: () => editarRegistro() }, 'Nuevo registro'),
        h('button', { class: 'btn', onclick: importar }, 'Importar'))), eliminar);
    return;
  }
  const buscador = h('input', {
    id: 'buscar', type: 'search', placeholder: 'Buscar en los registros', 'aria-label': 'Buscar en los registros', value: filtro,
    oninput: e => { filtro = e.target.value; limite = POR_PAGINA; pintarDatos(); }
  });
  $('panel').replaceChildren(cabecera, h('div', { class: 'resumen', id: 'resumen' }),
    h('div', { class: 'registros' }, h('div', { class: 'herramientas' }, buscador, h('p', { class: 'nota', id: 'conteo', role: 'status' }),
      h('button', { class: 'btn', onclick: exportar }, VISTA_PREVIA ? 'Copiar CSV' : 'Exportar CSV')),
    h('div', { id: 'datos' })), eliminar);
  pintarDatos();
}

function visibles() {
  const campos = camposVisibles(actual);
  const palabras = plano(filtro).split(/\s+/).filter(Boolean);
  const lista = registros.filter(r => {
    const texto = plano([r.contenido.id, ...campos.map(c => `${r.contenido[c.key] ?? ''} ${mostrar(c, r.contenido[c.key])}`)].join(' '));
    return palabras.every(p => texto.includes(p));
  });
  const { key, dir } = orden;
  const numerico = key === 'id' || esNumero(campos.find(c => c.key === key) || {});
  return lista.sort((a, b) => {
    const x = a.contenido[key], y = b.contenido[key];
    const vx = x === '' || x === null || x === undefined, vy = y === '' || y === null || y === undefined;
    if (vx || vy) return vx - vy; // los vacíos siempre al final
    return dir * (numerico ? (aNumero(x) ?? 0) - (aNumero(y) ?? 0) : String(x).localeCompare(String(y), 'es', { numeric: true }));
  });
}

function pintarDatos() {
  const lista = visibles();
  $('conteo').textContent = filtro.trim()
    ? `${fmt.format(lista.length)} de ${plural(registros.length, 'registro', 'registros')}`
    : plural(registros.length, 'registro', 'registros');
  pintarResumen(lista.map(r => r.contenido));
  pintarTabla(lista);
}

function pintarResumen(contenidos) {
  const campos = camposVisibles(actual);
  const suma = campoSuma(campos);
  const licencia = campos.find(c => c.type === 'license_status');
  const agrupables = campos.filter(c => ['text', 'select', 'license_status'].includes(c.type));
  grupo = agrupables.find(c => c.key === grupo)?.key
    || (licencia || agrupables.find(c => /producto|categor/i.test(c.label)) || agrupables[0])?.key;

  const total = suma ? contenidos.reduce((t, r) => t + (aNumero(r[suma.key]) || 0), 0) : contenidos.length;
  const cifra = h('div', { class: 'cifra' },
    h('h3', {}, suma ? `Suma de ${suma.label.toLowerCase()}` : 'Registros'),
    h('div', {}, h('strong', {}, suma ? numero(suma, total) : fmt.format(total)),
      suma && contenidos.length > 0 && h('p', {}, `Promedio por registro: ${fmt2.format(total / contenidos.length)}`)));

  const cajas = [cifra];
  if (grupo) {
    const grupos = agrupar(contenidos, grupo, suma?.key);
    const max = Math.max(...grupos.map(g => g.valor), 0) || 1;
    cajas.push(h('div', {},
      h('div', { class: 'barras-top' }, h('label', { for: 'agrupar' }, h('h3', {}, 'Los 5 mayores por')),
        h('select', { id: 'agrupar', value: grupo, onchange: e => { grupo = e.target.value; pintarDatos(); $('agrupar').focus(); } },
          agrupables.map(c => h('option', { value: c.key }, c.label)))),
      grupos.length ? grupos.slice(0, 5).map(g => h('div', { class: 'fila-barra' },
        h('span', { title: g.nombre }, g.nombre), h('b', {}, suma ? numero(suma, g.valor) : fmt.format(g.valor)),
        h('i', { style: `width:${Math.max(g.valor / max * 100, 0.5)}%` }))) : h('p', { class: 'nota' }, 'Sin resultados para esta búsqueda.')));
  }
  $('resumen').replaceChildren(...cajas);
}

function pintarTabla(lista) {
  if (!lista.length) {
    $('datos').replaceChildren(h('div', { class: 'vacio' }, h('p', {}, `Ningún registro coincide con «${filtro.trim()}».`),
      h('button', { class: 'btn', onclick: () => { filtro = $('buscar').value = ''; pintarDatos(); } }, 'Limpiar búsqueda')));
    return;
  }
  const campos = camposVisibles(actual);
  const cols = actual.config?.idAutomatico ? [{ key: 'id', label: 'ID', type: 'number' }, ...campos] : campos;
  const titulo = c => {
    const activo = orden.key === c.key;
    return h('th', { scope: 'col', class: esNumero(c) ? 'num' : null, 'aria-sort': activo ? (orden.dir > 0 ? 'ascending' : 'descending') : null },
      h('button', { onclick: () => { orden = { key: c.key, dir: activo ? -orden.dir : 1 }; pintarDatos(); } },
        c.label, activo ? (orden.dir > 0 ? ' ↑' : ' ↓') : ''));
  };
  const celda = (c, r) => {
    const texto = mostrar(c, r.contenido[c.key]);
    return h('td', { class: esNumero(c) ? 'num' : null, 'data-l': c.label },
      c.type === 'license_status' && texto !== '—' ? h('span', { class: `estado ${texto.replace(/\s.*/, '')}` }, texto) : h('span', {}, texto));
  };
  $('datos').replaceChildren(
    h('div', { class: 'tabla' }, h('table', {},
      h('thead', {}, h('tr', {}, cols.map(titulo), h('td', {}))),
      h('tbody', {}, lista.slice(0, limite).map(r => h('tr', {}, cols.map(c => celda(c, r)),
        h('td', { class: 'acciones' },
          h('button', { class: 'enlace', onclick: () => editarRegistro(r) }, 'Editar'),
          h('button', { class: 'enlace rojo', onclick: e => borrarRegistro(r, e.currentTarget) }, 'Borrar'))))))),
    lista.length > limite ? h('button', { class: 'btn', style: 'margin-top:16px', onclick: () => { limite += POR_PAGINA; pintarDatos(); } },
      `Ver más (quedan ${fmt.format(lista.length - limite)})`) : '');
}

// ── Registros ────────────────────────────────────────────────
function editarRegistro(registro) {
  const negocio = actual, campos = camposVisibles(negocio);
  const inputs = {}, mensajes = {};
  const leer = () => Object.fromEntries(campos.map(c => [c.key, inputs[c.key].value]));
  const recalcular = () => {
    const r = calcular(campos, leer());
    campos.filter(esAuto).forEach(c => { const t = mostrar(c, r[c.key]); inputs[c.key].value = t === '—' ? '' : t; });
  };
  const caja = c => {
    const v = registro ? registro.contenido[c.key] ?? '' : c.type === 'date' && /^fecha$/i.test(c.label) ? isoFecha(new Date()) : '';
    const props = { id: `r_${c.key}`, 'aria-describedby': `e_${c.key}`, required: c.required };
    let el;
    if (c.type === 'select') {
      const ops = opciones(c);
      if (v !== '' && !ops.includes(String(v))) ops.push(String(v)); // conserva valores antiguos
      el = h('select', { ...props, value: v }, h('option', { value: '' }, 'Elegir…'), ops.map(o => h('option', { value: o }, o)));
    } else if (esAuto(c)) el = h('input', { ...props, readonly: true, tabindex: -1, placeholder: 'Se calcula solo' });
    else el = h('input', { ...props, type: c.type === 'date' ? 'date' : 'text', inputmode: c.type === 'number' ? 'decimal' : null,
      maxlength: c.type === 'text' ? c.maxLength : null, value: v, autocomplete: 'off' });
    inputs[c.key] = el;
    mensajes[c.key] = h('span', { class: 'mensaje', id: `e_${c.key}` });
    return h('div', { class: 'campo' }, h('label', { for: `r_${c.key}` }, c.label, c.required ? ' *' : ''), el, mensajes[c.key]);
  };
  const guardar = h('button', { class: 'btn lleno', value: 'cerrar' }, 'Guardar');
  const otro = !registro && h('button', { class: 'btn', value: 'otro' }, 'Guardar y agregar otro');

  abrir('dlgRegistro', h('form', {
    novalidate: true, oninput: recalcular,
    onsubmit: async e => {
      e.preventDefault();
      const seguir = e.submitter?.value === 'otro';
      const { valor, errores } = validar(campos, leer());
      campos.forEach(c => {
        mensajes[c.key].textContent = errores[c.key] || '';
        inputs[c.key].setAttribute('aria-invalid', String(!!errores[c.key]));
      });
      const primero = campos.find(c => errores[c.key]);
      if (primero) return inputs[primero.key].focus();
      if (guardar.disabled || (otro && otro.disabled)) return;
      if (otro) otro.disabled = true;
      const listo = await ocupado(guardar, async () => {
        if (registro) await store.updateRecord(registro.id, { ...registro.contenido, ...valor });
        else {
          if (negocio.config?.idAutomatico) valor.id = siguienteId(registros);
          await store.createRecords(negocio.nombre, [valor]);
        }
        await recargar();
      });
      if (otro) otro.disabled = false;
      if (!listo) return;
      avisar(registro ? 'Cambios guardados' : 'Registro guardado');
      if (seguir) editarRegistro(); else $('dlgRegistro').close();
    }
  }, h('h2', { id: 'tituloRegistro' }, registro ? 'Editar registro' : 'Nuevo registro'),
  h('div', { class: 'campos' }, campos.map(caja)),
  h('div', { class: 'pie' }, botonCancelar('dlgRegistro'), otro, guardar)));
  recalcular();
  inputs[campos.find(c => !esAuto(c))?.key]?.focus();
}

async function borrarRegistro(r, boton) {
  const negocio = actual;
  await ocupado(boton, async () => {
    await store.deleteRecord(r.id);
    registros = registros.filter(x => x.id !== r.id);
    pintarPanel();
    avisar('Registro borrado', { accion: 'Deshacer', alPulsar: () => ocupado(null, async () => {
      await store.createRecords(negocio.nombre, [r.contenido]);
      if (actual?.id === negocio.id) await recargar();
    }) });
  });
}

// ── Crear o editar negocio ───────────────────────────────────
function editarNegocio(negocio = null, plantilla = null) {
  let n = 0;
  const conUid = c => ({ ...c, _u: ++n });
  let fijos = negocio ? negocio.campos.filter(c => !camposVisibles(negocio).includes(c)) : [];
  let campos = (negocio ? camposVisibles(negocio) : plantilla ? PLANTILLAS[plantilla] : [{ label: '', type: 'text' }]).map(conUid);
  // Las fórmulas apuntan al campo mismo, así cambiarle el nombre no las rompe.
  const enlazar = () => campos.forEach(c => ['field1', 'field2', 'sourceField'].forEach(p => {
    c[`_${p}`] = campos.find(x => x.key && x.key === c[p])?._u ?? '';
  }));
  enlazar();

  const nombre = h('input', { id: 'n_nombre', value: negocio?.nombre || '', readonly: !!negocio, maxlength: 60, autocomplete: 'off', placeholder: 'Ej.: Bodega Central' });
  const auto = h('input', { type: 'checkbox', id: 'n_auto', checked: negocio ? !!negocio.config?.idAutomatico : true });
  const cajaCampos = h('div'), msg = h('p', { class: 'mensaje', role: 'alert' });

  const elegirCampo = (c, prop, etiqueta, tipos) => {
    const lista = campos.filter(x => x !== c && tipos.includes(x.type));
    return h('div', { class: 'campo' }, h('label', { for: `${prop}${c._u}` }, etiqueta),
      h('select', { id: `${prop}${c._u}`, value: c[`_${prop}`], onchange: e => { c[`_${prop}`] = +e.target.value || ''; } },
        h('option', { value: '' }, 'Elegir campo…'), lista.map(x => h('option', { value: x._u }, x.label || 'Sin nombre'))));
  };
  const config = c => {
    if (c.type === 'calculated') return [
      elegirCampo(c, 'field1', 'Primer campo', ['number', 'calculated']),
      h('div', { class: 'campo op' }, h('label', { for: `op${c._u}` }, 'Operación'),
        h('select', { id: `op${c._u}`, value: c.op || '*', onchange: e => { c.op = e.target.value; } },
          Object.entries(OPERACIONES).map(([v, t]) => h('option', { value: v }, t)))),
      elegirCampo(c, 'field2', 'Segundo campo', ['number', 'calculated'])];
    if (c.type === 'age') return [elegirCampo(c, 'sourceField', 'Fecha de nacimiento', ['date'])];
    if (c.type === 'license_status') return [elegirCampo(c, 'sourceField', 'Fecha de vencimiento', ['date'])];
    return [
      c.type === 'select' && h('div', { class: 'campo' }, h('label', { for: `ops${c._u}` }, 'Opciones separadas por comas'),
        h('input', { id: `ops${c._u}`, value: opciones(c).join(', '), placeholder: 'Efectivo, Yape, Tarjeta', oninput: e => { c.options = e.target.value; } })),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!c.required, onchange: e => { c.required = e.target.checked; } }), 'Obligatorio'),
      c.type === 'number' && h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!c.isInteger, onchange: e => { c.isInteger = e.target.checked; } }), 'Solo enteros')];
  };
  const pintar = () => cajaCampos.replaceChildren(...campos.map(c => h('div', { class: 'def' },
    h('div', { class: 'campo' }, h('label', { for: `l${c._u}` }, 'Nombre del campo'),
      h('input', { id: `l${c._u}`, value: c.label, maxlength: 40, autocomplete: 'off', oninput: e => { c.label = e.target.value; }, onchange: () => setTimeout(refrescarNombres) })),
    h('div', { class: 'campo' }, h('label', { for: `t${c._u}` }, 'Tipo'),
      h('select', { id: `t${c._u}`, value: c.type, onchange: e => { c.type = e.target.value; pintar(); $(`t${c._u}`).focus(); } },
        Object.entries(TIPOS).map(([v, t]) => h('option', { value: v }, t)))),
    h('button', { type: 'button', class: 'enlace rojo', 'aria-label': `Quitar ${c.label || 'campo'}`, onclick: () => { campos = campos.filter(x => x !== c); pintar(); } }, 'Quitar'),
    h('div', { class: 'config' }, config(c)))));
  const refrescarNombres = () => cajaCampos.querySelectorAll('.config select option').forEach(o => {
    const c = campos.find(x => String(x._u) === o.value);
    if (c) o.textContent = c.label || 'Sin nombre';
  });

  const armar = () => {
    const nom = nombre.value.trim();
    if (!nom) return [null, 'Escribe el nombre del negocio.', nombre];
    if (!negocio && negocios.some(x => plano(x.nombre) === plano(nom))) return [null, `Ya tienes un negocio llamado ${nom}.`, nombre];
    if (!campos.some(c => !esAuto(c))) return [null, 'Agrega al menos un campo que se pueda llenar.'];
    const vistos = new Set();
    for (const c of campos) {
      const l = c.label.trim(), en = p => campos.find(x => x._u === c[`_${p}`] && x !== c);
      if (!l) return [null, 'Hay un campo sin nombre.', $(`l${c._u}`)];
      if (vistos.has(plano(l))) return [null, `El campo «${l}» está repetido.`, $(`l${c._u}`)];
      vistos.add(plano(l));
      if (c.type === 'select' && !opciones(c).length) return [null, `Escribe las opciones de «${l}».`, $(`ops${c._u}`)];
      if (c.type === 'calculated') {
        const partes = [en('field1'), en('field2')];
        if (partes.some(x => !x || !['number', 'calculated'].includes(x.type))) return [null, `Elige los dos campos numéricos de «${l}».`, $(`field1${c._u}`)];
        if (partes.some(x => campos.indexOf(x) > campos.indexOf(c) && x.type === 'calculated')) return [null, `«${l}» usa un cálculo que está más abajo. Ponlo después de ese campo.`, $(`field1${c._u}`)];
      }
      if (['age', 'license_status'].includes(c.type) && en('sourceField')?.type !== 'date') return [null, `Elige la fecha que usa «${l}».`, $(`sourceField${c._u}`)];
    }
    // Un campo existente conserva su clave: así no se pierden los datos ya guardados.
    const usadas = [...fijos, ...campos].map(c => c.key).filter(Boolean);
    campos.forEach(c => { if (!c.key) usadas.push(c.key = crearKey(c.label, usadas)); });
    const clave = u => campos.find(x => x._u === u).key;
    const limpios = campos.map(c => {
      const r = { key: c.key, label: c.label.trim(), type: c.type };
      if (!esAuto(c) && c.required) r.required = true;
      if (c.type === 'text' && c.maxLength) r.maxLength = c.maxLength;
      if (c.type === 'number') r.isInteger = !!c.isInteger;
      if (c.type === 'select') r.options = opciones(c).join(', ');
      if (c.type === 'calculated') Object.assign(r, { field1: clave(c._field1), op: c.op || '*', field2: clave(c._field2) });
      if (c.type === 'age' || c.type === 'license_status') r.sourceField = clave(c._sourceField);
      return r;
    });
    return [{ nombre: negocio?.nombre || nom, campos: [...fijos, ...limpios], config: { ...negocio?.config, idAutomatico: auto.checked } }];
  };

  const guardar = h('button', { class: 'btn lleno' }, negocio ? 'Guardar campos' : 'Crear negocio');
  pintar();
  abrir('dlgNegocio', h('form', {
    novalidate: true,
    onsubmit: async e => {
      e.preventDefault();
      const [schema, error, foco] = armar();
      msg.textContent = error || '';
      if (error) return foco?.focus();
      let id = negocio?.id;
      if (await ocupado(guardar, async () => {
        if (negocio) await store.updateSchema(id, { campos: schema.campos, config: schema.config });
        else id = (await store.createSchema(schema)).id;
      })) {
        $('dlgNegocio').close();
        avisar(negocio ? 'Campos actualizados' : `${schema.nombre} creado`);
        cargarNegocios(id);
      }
    }
  }, h('h2', { id: 'tituloNegocio' }, negocio ? `Campos de ${negocio.nombre}` : 'Nuevo negocio'),
  !negocio && h('div', { class: 'campo' }, h('label', { for: 'n_nombre' }, 'Nombre del negocio'), nombre),
  !negocio && h('div', { class: 'plantillas' }, h('span', { class: 'nota' }, 'Empezar con:'),
    Object.keys(PLANTILLAS).map(p => h('button', { type: 'button', class: 'btn', onclick: () => { campos = PLANTILLAS[p].map(conUid); enlazar(); pintar(); } }, p))),
  negocio && h('p', { class: 'nota' }, 'Quitar un campo lo oculta de la tabla; los datos guardados no se borran.'),
  cajaCampos,
  h('button', { type: 'button', class: 'btn', onclick: () => { const c = conUid({ label: '', type: 'text' }); campos.push(c); pintar(); $(`l${c._u}`).focus(); } }, '+ Agregar campo'),
  h('label', { class: 'check' }, auto, 'Numerar los registros automáticamente (ID)'),
  msg, h('div', { class: 'pie' }, botonCancelar('dlgNegocio'), guardar)));
  (negocio ? $(`l${campos[0]?._u}`) : nombre)?.focus();
}

// ── Importar y exportar ──────────────────────────────────────
function importar() {
  const negocio = actual;
  const nombres = camposVisibles(negocio).filter(c => !esAuto(c)).map(c => c.label);
  let resultado = null;
  const previa = h('div', { class: 'previa', role: 'status' }, 'Pega los datos para revisarlos antes de guardar.');
  const boton = h('button', { class: 'btn lleno', disabled: true }, 'Importar');
  const revisar = () => {
    resultado = null;
    boton.disabled = true;
    boton.textContent = 'Importar';
    if (!texto.value.trim()) return previa.replaceChildren('Pega los datos para revisarlos antes de guardar.');
    try { resultado = leerImportacion(texto.value, negocio, registros); }
    catch (e) { return previa.replaceChildren(h('ul', {}, h('li', {}, e.message))); }
    const { validos, errores, ignoradas } = resultado;
    boton.disabled = !validos.length;
    if (validos.length) boton.textContent = `Importar ${plural(validos.length, 'registro', 'registros')}`;
    previa.replaceChildren(h('b', {}, `${plural(validos.length, 'registro listo', 'registros listos')}${errores.length ? `, ${errores.length} con errores que no se importarán` : ''}`),
      ignoradas.length ? h('p', {}, `Columnas sin campo, se ignoran: ${ignoradas.join(', ')}`) : '',
      errores.length ? h('ul', {}, errores.slice(0, 6).map(e => h('li', {}, `Fila ${e.fila}: ${e.mensaje}`)),
        errores.length > 6 && h('li', {}, `Y ${errores.length - 6} más`)) : '');
  };
  const texto = h('textarea', { id: 'i_texto', spellcheck: 'false', oninput: revisar, placeholder: `${nombres.join('\t')}\n…` });
  const archivo = h('input', { type: 'file', id: 'i_archivo', accept: '.csv,.tsv,.txt,.json',
    onchange: async e => { const a = e.target.files[0]; if (a) { texto.value = await a.text(); revisar(); } } });
  abrir('dlgImportar', h('form', {
    onsubmit: async e => {
      e.preventDefault();
      if (!resultado?.validos.length) return;
      const cuantos = resultado.validos.length;
      if (await ocupado(boton, async () => { await store.createRecords(negocio.nombre, resultado.validos); await recargar(); })) {
        $('dlgImportar').close();
        avisar(`${plural(cuantos, 'registro importado', 'registros importados')}`);
      }
    }
  }, h('h2', { id: 'tituloImportar' }, `Importar a ${negocio.nombre}`),
  h('p', { class: 'nota' }, `Copia las celdas desde Excel con sus títulos, o pega CSV o JSON. Columnas: ${nombres.join(', ')}.`),
  h('div', { class: 'campo' }, h('label', { for: 'i_texto' }, 'Datos'), texto),
  h('div', { class: 'campo' }, h('label', { for: 'i_archivo' }, 'O elige un archivo CSV o JSON'), archivo),
  previa, h('div', { class: 'pie' }, botonCancelar('dlgImportar'), boton)));
  texto.focus();
}

async function exportar() {
  const lista = visibles();
  if (!lista.length) return avisar('No hay registros para exportar', { error: true });
  const csv = aCSV(actual, lista.map(r => r.contenido));
  if (VISTA_PREVIA) {
    try { await navigator.clipboard.writeText(csv); avisar(`${plural(lista.length, 'registro copiado', 'registros copiados')} como CSV`); }
    catch { avisar('El navegador no permitió copiar', { error: true }); }
    return;
  }
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' })); // BOM: tildes correctas en Excel
  h('a', { href: url, download: `${crearKey(actual.nombre)}_${isoFecha(new Date())}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ── Sesión ───────────────────────────────────────────────────
function mostrarLogin() {
  store = null; actual = null; negocios = []; registros = []; turno++;
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  $('panel').replaceChildren(); $('listaNegocios').replaceChildren();
  $('app').hidden = true;
  $('login').hidden = false;
}

function entrar(almacen, etiqueta) {
  store = almacen;
  $('login').hidden = true;
  $('app').hidden = false;
  $('usuario').textContent = etiqueta;
  $('btnReiniciar').hidden = !esDemo;
  $('btnSalir').hidden = VISTA_PREVIA;
  cargarNegocios();
}

async function entrarDemo() {
  esDemo = true;
  entrar((await import('./store-demo.js')).store, 'Datos de ejemplo');
}

$('btnDemo').onclick = entrarDemo;
$('btnNuevoNegocio').onclick = () => editarNegocio();
$('btnReiniciar').onclick = () => confirmar({
  titulo: '¿Restablecer el ejemplo?', texto: 'Se perderán los cambios que hiciste en la demo.', boton: 'Restablecer',
  alAceptar: async () => { store.reiniciar(); await cargarNegocios(); }
});
$('btnSalir').onclick = async () => {
  if (esDemo) { esDemo = false; mostrarLogin(); }
  else await ocupado($('btnSalir'), () => auth.logout());
};

$('loginForm').onsubmit = async e => {
  e.preventDefault();
  const accion = e.submitter?.value || 'login';
  const msg = $('loginMsg'), email = $('email').value.trim(), clave = $('password').value;
  const decir = (t, ok = false) => { msg.textContent = t; msg.classList.toggle('ok', ok); };
  if (!auth) return decir('No hay conexión con Firebase. Recarga la página.');
  if (!email) return decir('Escribe tu correo.');
  if (accion !== 'reset' && !clave) return decir('Escribe tu contraseña.');
  const botones = [...e.target.querySelectorAll('button')];
  botones.forEach(b => { b.disabled = true; });
  decir('');
  try {
    if (accion === 'reset') { await auth.resetPassword(email); decir('Si el correo tiene cuenta, te llegará un enlace.', true); }
    else { await auth[accion](email, clave); $('password').value = ''; }
  } catch (err) { decir(auth.mensajeError(err)); }
  finally { botones.forEach(b => { b.disabled = false; }); }
};

if (VISTA_PREVIA) entrarDemo();
else {
  try {
    const [a, s] = await Promise.all([import('./auth.js'), import('./store-firebase.js')]);
    auth = a;
    auth.onAuthChange(user => {
      if (esDemo) return;
      if (user) entrar(s.store, user.email); else mostrarLogin();
    });
  } catch (e) {
    console.error(e);
    mostrarLogin();
    $('loginMsg').textContent = 'No se pudo conectar con Firebase. Revisa tu internet y recarga.';
  }
}
