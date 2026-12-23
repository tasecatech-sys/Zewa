/* ==========================================================
   Capa de datos: modelo en memoria, reglas de negocio,
   numeración, cálculos financieros y auditoría.
   Persistencia en Supabase: ver assets/nube.js y supabase_facturacion.sql.
   ========================================================== */
const DB_KEY = 'tsf_db_v1'; // datos de la versión anterior (solo navegador), para migrarlos

/* ---------- usuarios, roles y permisos por módulo ---------- */
const MODULOS = [
  { k: 'dashboard', label: 'Panel de control' },
  { k: 'busqueda', label: 'Búsqueda inteligente' },
  { k: 'clientes', label: 'Clientes' },
  { k: 'inventario', label: 'Inventario' },
  { k: 'cotizaciones', label: 'Presupuestos' },
  { k: 'abonos', label: 'Cobros' },
  { k: 'facturas', label: 'Facturación' },
  { k: 'compras', label: 'Compras y gastos' },
  { k: 'nominas', label: 'Nóminas' },
  { k: 'tesoreria', label: 'Tesorería (flujo de caja)' },
  { k: 'obras', label: 'Costes de obra' },
  { k: 'impuestos', label: 'Impuestos' },
  { k: 'resultados', label: 'Balance y resultados' },
  { k: 'plantillas', label: 'Plantillas' },
  { k: 'documentos', label: 'Gestión documental' },
  { k: 'auditoria', label: 'Auditoría' },
  { k: 'usuarios', label: 'Usuarios y permisos' },
  { k: 'config', label: 'Configuración' },
];
const PERM_LEVELS = [
  { k: 'ninguno', label: 'Sin acceso' },
  { k: 'ver', label: 'Solo ver' },
  { k: 'gestionar', label: 'Gestionar' },
];
function defaultRoles() {
  const todoGestionar = {}; MODULOS.forEach((m) => { todoGestionar[m.k] = 'gestionar'; });
  return [
    { id: 'rol_admin', nombre: 'Administrador', descripcion: 'Acceso completo a todos los módulos, incluida la gestión de usuarios y permisos.', sistema: true, permisos: todoGestionar },
    { id: 'rol_comercial', nombre: 'Comercial', descripcion: 'Clientes, inventario y presupuestos. Solo lectura de facturación.', sistema: false, permisos: { dashboard: 'ver', busqueda: 'ver', clientes: 'gestionar', inventario: 'ver', cotizaciones: 'gestionar', abonos: 'gestionar', facturas: 'ver', compras: 'ninguno', nominas: 'ninguno', tesoreria: 'ninguno', obras: 'ver', impuestos: 'ninguno', resultados: 'ninguno', plantillas: 'ninguno', documentos: 'gestionar', auditoria: 'ninguno', usuarios: 'ninguno', config: 'ninguno' } },
    { id: 'rol_contable', nombre: 'Contabilidad', descripcion: 'Facturación, cobros, compras, nóminas, tesorería e impuestos. Solo lectura de clientes y presupuestos.', sistema: false, permisos: { dashboard: 'ver', busqueda: 'ver', clientes: 'ver', inventario: 'ver', cotizaciones: 'ver', abonos: 'gestionar', facturas: 'gestionar', compras: 'gestionar', nominas: 'gestionar', tesoreria: 'gestionar', obras: 'ver', impuestos: 'gestionar', resultados: 'ver', plantillas: 'ninguno', documentos: 'ver', auditoria: 'ver', usuarios: 'ninguno', config: 'ninguno' } },
  ];
}
function defaultUsuarios() {
  return [
    { id: 'admin', codigo: 'USR-0001', nombre: 'Administrador', email: 'admin@zewareformas.es', rolId: 'rol_admin', activo: true, passHash: '', creado: new Date().toISOString(), creadoPor: 'Sistema' },
    { id: 'comercial', codigo: 'USR-0002', nombre: 'Laura Gómez', email: 'laura@zewareformas.es', rolId: 'rol_comercial', activo: true, passHash: '', creado: new Date().toISOString(), creadoPor: 'Sistema' },
    { id: 'contable', codigo: 'USR-0003', nombre: 'Carlos Ruiz', email: 'carlos@zewareformas.es', rolId: 'rol_contable', activo: true, passHash: '', creado: new Date().toISOString(), creadoPor: 'Sistema' },
  ];
}

const ESTADOS_COT = ['Borrador', 'Enviado', 'Aprobado', 'Facturado', 'Vencido', 'Anulado'];
const FORMAS_PAGO = ['Transferencia', 'Bizum', 'Tarjeta', 'Domiciliación', 'Efectivo'];
const BANCOS = ['CaixaBank', 'Banco Santander', 'BBVA', 'Banco Sabadell', 'Bankinter', 'ING', 'Unicaja', 'Kutxabank', 'Abanca', 'Ibercaja'];
const BLOQUES = {
  encabezado: 'Encabezado y logo',
  cliente: 'Datos del cliente',
  general: 'Datos generales / proyecto',
  detalle: 'Detalle de conceptos',
  totales: 'Totales',
  condiciones: 'Condiciones comerciales',
  abonos: 'Pagos a cuenta',
  banco: 'Datos bancarios',
  notas: 'Observaciones',
  firma: 'Firmas',
  pie: 'Pie de página',
  condGenerales: 'Condiciones generales (2.ª página)',
};

/* Condiciones generales del presupuesto (segunda página). Formato:
   "1. TÍTULO" → apartado · "* texto" → viñeta · línea en blanco → nuevo párrafo */
const CONDICIONES_ZEWA_TITULO = 'Condiciones generales y aceptación del presupuesto';
const CONDICIONES_ZEWA = `1. CONDICIONES DE PAGO
* 5% reserva de fecha + IVA
* 45% antes del inicio de la obra + IVA
* 40% a mitad de obra + IVA
* 10% durante la última semana de obra + IVA

En caso de aceptación del presupuesto, el cliente deberá realizar un primer pago de 5% en concepto de paga y señal, que permitirá formalizar la contratación, reservar la fecha prevista de inicio de los trabajos.

2. COMPROMISOS DEL CLIENTE
Con la aceptación del presupuesto, el cliente se compromete a:
* Cumplir los plazos de pago establecidos, realizando los abonos correspondientes según el calendario acordado.
* Suministrar en los plazos previstos todos aquellos materiales, elementos y electrodomésticos cuya adquisición sea responsabilidad de la propiedad, según lo especificado en el presupuesto.
* Validar las decisiones relativas al proyecto (distribución, materiales, acabados y otros detalles) dentro de los plazos acordados, con el fin de no interferir en la planificación de los trabajos.
* Facilitar el acceso a la vivienda y las condiciones necesarias para el correcto desarrollo de la obra.

Los retrasos derivados de la falta de suministro de materiales, decisiones pendientes o circunstancias imputables al cliente podrán ocasionar modificaciones en el calendario de ejecución, sin que Zewá Reformas sea responsable de dichos retrasos.

3. MODIFICACIONES, TRABAJOS ADICIONALES Y PLAZOS DE EJECUCIÓN
El presente presupuesto contempla únicamente los trabajos y suministros expresamente detallados en sus partidas. Cualquier modificación solicitada por el cliente, así como los trabajos adicionales que puedan surgir durante la ejecución de la obra y que no estuvieran contemplados inicialmente, deberán valorarse y comunicarse previamente para su aceptación. Estas modificaciones podrán implicar ajustes en el importe final y en los plazos de ejecución. La fecha de inicio y el plazo estimado de ejecución se concretarán una vez formalizada la reserva y definidos los aspectos necesarios del proyecto. Los plazos podrán verse modificados por imprevistos técnicos, cambios solicitados por el cliente, retrasos en el suministro de materiales o circunstancias ajenas al control de Zewá Reformas. En caso de incumplimiento de los plazos de pago acordados, Zewá Reformas se reserva el derecho de suspender temporalmente los trabajos, previa comunicación al cliente, hasta que se regularicen los importes pendientes. Esta suspensión podrá implicar una reprogramación de la obra y de su fecha de finalización.`;

/* ---------- finanzas: compras, nóminas, tesorería e impuestos (ver assets/finanzas.js) ---------- */
const COLECCIONES_FIN = ['proveedores', 'compras', 'empleados', 'partes', 'nominas', 'movimientos'];
/* Parámetros fiscales por defecto (España). Orientativos: se ajustan en Configuración con la gestoría. */
const FISCAL_DEFAULT = {
  tesSaldoInicial: 0,          // saldo en bancos en la fecha indicada
  tesSaldoCaja: 0,             // efectivo en caja en la misma fecha
  tesFechaSaldo: new Date().getFullYear() + '-01-01',
  tipoIS: 25,                  // Impuesto sobre Sociedades (general 25 %; empresas de reducida dimensión pueden tener menos)
  ssTrabPct: 6.5,              // cuota obrera: contingencias comunes 4,70 + desempleo 1,55 + FP 0,10 + MEI 0,15
  ssEmpPct: 30.65,             // cuota patronal: contingencias comunes 23,60 + desempleo 5,50 + FOGASA 0,20 + FP 0,60 + MEI 0,75
  ssAtPct: 6.7,                // accidentes de trabajo y enfermedades profesionales (según CNAE; construcción ≈ 6,70)
  irpfDefault: 15,             // retención por defecto a trabajadores (depende de cada persona)
};

/* ---------- identidad visual Zewá ---------- */
const ZEWA_COLORES = { azul: '#283d6a', dorado: '#c19c73', linea: '#b8a48f' };
const ZEWA_LOGO = 'assets/img/zewa-logo.png';

/* ---------- helpers ---------- */
const uid = (p = 'id') => p + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const todayISO = () => new Date().toISOString().slice(0, 10);
const addMonths = (iso, n) => { const d = new Date(iso + 'T12:00:00'); const dia = d.getDate(); d.setMonth(d.getMonth() + n); if (d.getDate() !== dia) d.setDate(0); return d.toISOString().slice(0, 10); };
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
const MONEDAS = {
  EUR: { code: 'EUR', locale: 'es-ES', dec: 2, simbolo: '€', nombre: 'Euro (EUR)' },
  COP: { code: 'COP', locale: 'es-CO', dec: 0, simbolo: '$', nombre: 'Peso colombiano (COP)' },
  USD: { code: 'USD', locale: 'en-US', dec: 2, simbolo: 'US$', nombre: 'Dólar (USD)' },
  MXN: { code: 'MXN', locale: 'es-MX', dec: 2, simbolo: '$', nombre: 'Peso mexicano (MXN)' },
};
const moneda = () => MONEDAS[(typeof DB !== 'undefined' && DB?.empresa?.moneda) || 'EUR'] || MONEDAS.EUR;
/* Números al estilo español: punto para miles y coma para decimales (1.234,56), también con 4 cifras */
const fmtNumero = (n, dMin = 2, dMax = dMin) => {
  const v = Number(n) || 0;
  const [ent, dec] = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: dMin, maximumFractionDigits: dMax, useGrouping: false }).split('.');
  return (v < 0 && (+ent || +dec) ? '-' : '') + ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (dec ? ',' + dec : '');
};
/* Lee lo que escribe el usuario: «1.234,56», «1234,56», «1234.56» o «1.500» (= mil quinientos) */
const parseNum = (x) => {
  if (typeof x === 'number') return isFinite(x) ? x : 0;
  let t = String(x ?? '').trim().replace(/[\s\u00a0€$%]/g, '');
  if (!t) return 0;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const v = parseFloat(t);
  return isFinite(v) ? v : 0;
};
/* Valor para mostrar dentro de un campo editable (sin decimales forzados) */
const fmtInputNum = (n) => (n === '' || n === null || n === undefined ? '' : fmtNumero(parseNum(n), 0, 4));
const fmtPct = (n) => fmtNumero(n, 0, 2) + '%';
const fmtMoney = (n) => {
  const m = moneda();
  if (m.code === 'EUR') return `${fmtNumero(n, m.dec)}\u00a0€`;
  if (m.code === 'COP') return `$\u00a0${fmtNumero(n, m.dec)}`;
  return new Intl.NumberFormat(m.locale, { style: 'currency', currency: m.code, minimumFractionDigits: m.dec, maximumFractionDigits: m.dec }).format(+n || 0);
};
const fmtShort = (n) => {
  const a = Math.abs(n), m = moneda();
  const v = a >= 1e9 ? (n / 1e9).toFixed(1).replace('.', ',') + ' mil M' : a >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' M' : a >= 1e3 ? Math.round(n / 1e3) + ' mil' : String(Math.round(n));
  return m.code === 'EUR' ? `${v} €` : m.simbolo + v; // en España el símbolo va detrás
};
const fmtDate = (iso) => iso ? new Date(iso.length > 10 ? iso : iso + 'T12:00:00').toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const fmtDateTime = (iso) => iso ? new Date(iso).toLocaleString('es-ES', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const clone = (o) => JSON.parse(JSON.stringify(o));

/* ---------- store ----------
   Los datos viven en Supabase (assets/nube.js). DB es la copia en memoria
   del usuario conectado; Store.save() envía al servidor lo que cambió. */
let DB;
const Store = {
  /* Completa valores por defecto tras cargar desde el servidor */
  prepare() {
    DB.empresa = { moneda: 'EUR', ivaDefault: 21, pais: 'España', codigoPostal: '', provincia: '', ...FISCAL_DEFAULT, ...DB.empresa };
    ['clientes', 'cotizaciones', 'abonos', 'facturas', 'plantillas', 'documentos', 'auditoria', 'inventario', 'roles', 'usuarios', ...COLECCIONES_FIN].forEach((k) => { DB[k] = DB[k] || []; });
    DB.seq = { COT: 0, FAC: 0, ABO: 0, CLI: 0, INV: 0, USR: 0, COM: 0, PRV: 0, EMP: 0, MOV: 0, ...DB.seq };
    migrarLexicoES(DB);
    this.syncSeq();
    return DB;
  },
  /* Ajusta los contadores al mayor número ya usado (tras cargar o importar) */
  syncSeq() {
    const y = new Date().getFullYear();
    const max = (list, campo, pref, anual) => list.reduce((m, o) => {
      const r = String(o[campo] || '').match(anual ? new RegExp(`^${pref}-${y}-(\\d+)$`) : new RegExp(`^${pref}-(\\d+)$`));
      return r ? Math.max(m, +r[1]) : m;
    }, 0);
    const S = DB.seq;
    S.COT = Math.max(S.COT || 0, max(DB.cotizaciones, 'numero', 'PRE', true));
    S.FAC = Math.max(S.FAC || 0, max(DB.facturas, 'numero', 'FAC', true));
    S.ABO = Math.max(S.ABO || 0, max(DB.abonos, 'numero', 'REC', true));
    S.CLI = Math.max(S.CLI || 0, max(DB.clientes, 'codigo', 'CLI', false));
    S.INV = Math.max(S.INV || 0, max(DB.inventario, 'codigo', 'INV', false));
    S.USR = Math.max(S.USR || 0, max(DB.usuarios, 'codigo', 'USR', false));
    S.COM = Math.max(S.COM || 0, max(DB.compras || [], 'numero', 'COM', true));
    S.MOV = Math.max(S.MOV || 0, max(DB.movimientos || [], 'numero', 'MOV', true));
    S.PRV = Math.max(S.PRV || 0, max(DB.proveedores || [], 'codigo', 'PRV', false));
    S.EMP = Math.max(S.EMP || 0, max(DB.empleados || [], 'codigo', 'EMP', false));
  },
  save() { return Nube.persist(); },
  user() { return DB.usuarios.find((u) => u.id === DB.usuarioActual) || { id: '', nombre: 'Sistema', rolId: '' }; },
  nextNumber(tipo) {
    const year = new Date().getFullYear();
    const pref = { COT: 'PRE', FAC: 'FAC', ABO: 'REC', CLI: 'CLI', INV: 'INV', USR: 'USR', COM: 'COM', MOV: 'MOV', PRV: 'PRV', EMP: 'EMP' }[tipo];
    DB.seq[tipo] = (DB.seq[tipo] || 0) + 1;
    return ['CLI', 'INV', 'USR', 'PRV', 'EMP'].includes(tipo) ? `${pref}-${String(DB.seq[tipo]).padStart(4, '0')}` : `${pref}-${year}-${String(DB.seq[tipo]).padStart(4, '0')}`;
  },
};

/* ---------- migración al léxico de España (datos guardados antes del cambio) ---------- */
function migrarLexicoES(db) {
  if (db.lexico === 'es-ES') return;
  const EST = { Enviada: 'Enviado', Aprobada: 'Aprobado', Facturada: 'Facturado', Vencida: 'Vencido', Anulada: 'Anulado' };
  (db.cotizaciones || []).forEach((c) => { if (EST[c.estado]) c.estado = EST[c.estado]; });
  (db.clientes || []).forEach((c) => { if (c.tipo === 'Natural') c.tipo = 'Física'; });
  const ENT = { 'Cotización': 'Presupuesto', Abono: 'Cobro' };
  (db.auditoria || []).forEach((a) => { if (ENT[a.entidad]) a.entidad = ENT[a.entidad]; });
  const TPL = { 'Cotización corporativa': 'Presupuesto corporativo', 'Recibo de abono': 'Recibo de pago', 'Cotización minimal (verde)': 'Presupuesto minimalista (verde)' };
  (db.plantillas || []).forEach((p) => { if (TPL[p.nombre]) p.nombre = TPL[p.nombre]; });
  const CAT = { 'Soporte de pago': 'Justificante de pago', 'Orden de compra': 'Pedido' };
  (db.documentos || []).forEach((d) => { if (CAT[d.categoria]) d.categoria = CAT[d.categoria]; });
  db.lexico = 'es-ES';
}

/* ---------- permisos ---------- */
const getRol = (id) => DB.roles.find((r) => r.id === id);
const rolDe = (u) => getRol(u?.rolId) || DB.roles[0];
const permisoModulo = (modulo, u = Store.user()) => { const r = rolDe(u); return r?.permisos?.[modulo] || (r?.sistema ? 'gestionar' : 'ninguno'); };
const puedeVer = (modulo, u) => permisoModulo(modulo, u) !== 'ninguno';
const puedeGestionar = (modulo, u) => permisoModulo(modulo, u) === 'gestionar';
/* Simula si, tras aplicar nuevosPermisos al rol rolId, seguiría habiendo algún usuario activo
   capaz de gestionar usuarios y roles (evita que el administrador se quede sin acceso). */
function tendriaAccesoAdmin(rolId, nuevosPermisos) {
  return DB.usuarios.some((u) => {
    if (u.activo === false) return false;
    const permisos = u.rolId === rolId ? nuevosPermisos : rolDe(u)?.permisos;
    return permisos?.usuarios === 'gestionar';
  });
}

/* ---------- auditoría ---------- */
function diffObjects(a, b, ignore = ['items', 'firma', 'actualizado', 'versiones']) {
  const out = [];
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  keys.forEach((k) => {
    if (ignore.includes(k)) return;
    const va = a?.[k], vb = b?.[k];
    if (typeof va === 'object' || typeof vb === 'object') return;
    if (String(va ?? '') !== String(vb ?? '')) out.push({ campo: k, antes: va ?? '', despues: vb ?? '' });
  });
  if (a && b && JSON.stringify(a.items) !== JSON.stringify(b.items)) out.push({ campo: 'items', antes: `${a.items?.length || 0} líneas`, despues: `${b.items?.length || 0} líneas` });
  return out;
}
function audit(accion, entidad, ref, detalle = '', cambios = []) {
  const u = Store.user();
  DB.auditoria.unshift({ id: uid('au'), fecha: new Date().toISOString(), usuario: u?.nombre || 'Sistema', rol: rolDe(u)?.nombre || '', accion, entidad, ref, detalle, cambios });
  if (DB.auditoria.length > 2000) DB.auditoria.length = 2000;
}

/* ---------- cálculos ---------- */
function lineCalc(it) {
  const bruto = (+it.cantidad || 0) * (+it.valor || 0);
  const descuento = bruto * ((+it.desc || 0) / 100);
  const base = bruto - descuento;
  const iva = base * ((+it.iva || 0) / 100);
  return { bruto, descuento, base, iva, total: base + iva };
}
function docTotals(items = []) {
  return items.reduce((t, it) => {
    const l = lineCalc(it);
    t.subtotal += l.bruto; t.descuento += l.descuento; t.base += l.base; t.iva += l.iva; t.total += l.total;
    return t;
  }, { subtotal: 0, descuento: 0, base: 0, iva: 0, total: 0 });
}
const getCliente = (id) => DB.clientes.find((c) => c.id === id);
const getCot = (id) => DB.cotizaciones.find((c) => c.id === id);
const getFac = (id) => DB.facturas.find((c) => c.id === id);
const getAbo = (id) => DB.abonos.find((c) => c.id === id);
const getInvItem = (id) => DB.inventario.find((i) => i.id === id);
const invMargen = (i) => (+i.precioVenta > 0 ? ((+i.precioVenta - (+i.costo || 0)) / +i.precioVenta) * 100 : 0);
const abonosDe = (tipo, id) => DB.abonos.filter((a) => a.estado !== 'Anulado' && (tipo === 'cot' ? a.cotizacionId === id : a.facturaId === id));
const sumAbonos = (list) => list.reduce((s, a) => s + (+a.valor || 0), 0);

function facturaResumen(f) {
  const t = docTotals(f.items);
  const ab = abonosDe('fac', f.id);
  const abonado = sumAbonos(ab);
  return { ...t, abonado, saldo: Math.max(0, t.total - abonado), abonos: ab };
}
function facturaEstado(f) {
  if (f.estado === 'Anulada') return 'Anulada';
  const r = facturaResumen(f);
  if (r.saldo <= 0.5) return 'Pagada';
  if (f.vence && f.vence < todayISO()) return 'Vencida';
  if (r.abonado > 0) return 'En Proceso';
  return 'Pendiente';
}
function cotEstado(c) {
  if (['Anulado', 'Facturado'].includes(c.estado)) return c.estado;
  if (c.vence && c.vence < todayISO() && c.estado !== 'Aprobado') return 'Vencido';
  return c.estado;
}
/* Control financiero de un proyecto (presupuesto → cobros → factura) */
function proyectoResumen(cot) {
  const total = docTotals(cot.items).total;
  const fac = cot.facturaId ? getFac(cot.facturaId) : null;
  const abonos = DB.abonos.filter((a) => a.estado !== 'Anulado' && (a.cotizacionId === cot.id || (fac && a.facturaId === fac.id)));
  const uniq = [...new Map(abonos.map((a) => [a.id, a])).values()];
  const abonado = sumAbonos(uniq);
  return { total, abonado, saldo: Math.max(0, total - abonado), abonos: uniq.sort((a, b) => a.fecha.localeCompare(b.fecha)), pct: total ? Math.min(100, (abonado / total) * 100) : 0 };
}

/* ---------- plantillas (versionadas: los documentos guardan {id, version}) ---------- */
function plantillaActiva(tipo) {
  const p = DB.plantillas.find((x) => x.tipo === tipo && x.estado === 'Activa') || DB.plantillas.find((x) => x.tipo === tipo);
  return p ? { id: p.id, version: p.versiones[p.versiones.length - 1].version } : null;
}
function plantillaConfig(ref) {
  const p = ref && DB.plantillas.find((x) => x.id === ref.id);
  if (!p) return defaultTemplateConfig('cotizacion');
  return (p.versiones.find((v) => v.version === ref.version) || p.versiones[p.versiones.length - 1]).config;
}
function defaultTemplateConfig(tipo) {
  const orden = {
    cotizacion: ['encabezado', 'cliente', 'general', 'detalle', 'totales', 'condiciones', 'notas', 'firma', 'pie', 'condGenerales'],
    factura: ['encabezado', 'cliente', 'general', 'detalle', 'totales', 'abonos', 'banco', 'notas', 'firma', 'pie'],
    abono: ['encabezado', 'cliente', 'general', 'detalle', 'totales', 'banco', 'notas', 'firma', 'pie'],
    nomina: ['encabezado', 'empleado', 'devengos', 'deducciones', 'liquido', 'firma', 'pie'],
  }[tipo];
  return {
    // Estilo corporativo Zewá (membrete "Plantilla Zewa.docx"): azul marino + dorado, logo arriba a la izquierda
    estilo: 'zewa', color: ZEWA_COLORES.azul, color2: ZEWA_COLORES.dorado, fuente: 'Montserrat', logo: ZEWA_LOGO,
    encabezado: 'ZEWÁ REFORMAS · NIF B00000000\nCalle Ejemplo, 1 · 28001 Madrid · 641 486 231',
    contacto: 'contacto@zewa.com',
    pie: 'Gracias por su confianza · contacto@zewa.com',
    firmaNombre: 'ZEWÁ REFORMAS', firmaCargo: 'Gerencia',
    bloques: orden.map((k) => ({ k, on: true })),
    ...(tipo === 'cotizacion' ? { condTitulo: CONDICIONES_ZEWA_TITULO, condGenerales: CONDICIONES_ZEWA } : {}),
    html: '', pdfBase: '',
    formato: 'diseno', docx: '', docxNombre: '',
  };
}

/* ---------- datos de ejemplo ---------- */
function seed() {
  const now = new Date();
  const iso = (dOff) => { const d = new Date(now); d.setDate(d.getDate() + dOff); return d.toISOString().slice(0, 10); };
  const db = {
    version: 1, lexico: 'es-ES', usuarioActual: 'admin', seq: { COT: 0, FAC: 0, ABO: 0, CLI: 0, INV: 0, USR: 3 },
    empresa: { razonSocial: 'ZEWÁ REFORMAS', nit: 'B00000000', direccion: 'Calle Ejemplo, 1', ciudad: 'Madrid', codigoPostal: '28001', provincia: 'Madrid', pais: 'España', moneda: 'EUR', ivaDefault: 21, telefono: '641 486 231', email: 'zewareformas@gmail.com', banco: 'CaixaBank', titular: 'ZEWÁ REFORMAS', cuenta: 'ES00 0000 0000 0000 0000 0000' },
    clientes: [], cotizaciones: [], abonos: [], facturas: [], plantillas: [], documentos: [], auditoria: [], inventario: [],
    proveedores: [], compras: [], empleados: [], partes: [], nominas: [], movimientos: [],
    roles: defaultRoles(), usuarios: defaultUsuarios(),
  };
  DB = db;
  const mkCli = (o) => { const c = { id: uid('cli'), codigo: Store.nextNumber('CLI'), pais: 'España', creado: new Date(now - 200 * 864e5).toISOString(), creadoPor: 'Administrador', adjuntos: [], ...o }; db.clientes.push(c); return c; };
  const c1 = mkCli({ tipo: 'Jurídica', razonSocial: 'Construcciones Levante S.L.', nombreComercial: 'Levante Obras', nit: 'B46123456', telefono: '963 52 14 20', celular: '612 345 678', email: 'compras@levanteobras.es', direccion: 'Av. del Puerto, 120, 3.º', codigoPostal: '46023', ciudad: 'Valencia', departamento: 'Valencia', contacto: 'María Fernanda López', cargo: 'Jefa de Compras', observaciones: 'Cliente estratégico. Pago a 30 días.' });
  const c2 = mkCli({ tipo: 'Jurídica', razonSocial: 'Café Origen S.L.', nombreComercial: 'Café Origen', nit: 'B87654321', telefono: '914 22 11 00', celular: '622 223 344', email: 'admin@cafeorigen.es', direccion: 'Calle de Fuencarral, 45', codigoPostal: '28004', ciudad: 'Madrid', departamento: 'Madrid', contacto: 'Julián Restrepo', cargo: 'Gerente', observaciones: '3 locales. Interesados en reformar un local nuevo.' });
  const c3 = mkCli({ tipo: 'Física', razonSocial: 'Natalia Torres Vargas', nombreComercial: 'Estudio NT Diseño', nit: '12345678Z', telefono: '', celular: '600 987 654', email: 'natalia@estudiont.es', direccion: 'Carrer d’Aragó, 210, 2.º 1.ª', codigoPostal: '08011', ciudad: 'Barcelona', departamento: 'Barcelona', contacto: 'Natalia Torres', cargo: 'Propietaria', observaciones: '' });
  const c4 = mkCli({ tipo: 'Jurídica', razonSocial: 'Clínica Dental Sonrisa S.L.', nombreComercial: 'Sonrisa Dental', nit: 'B41987654', telefono: '954 36 04 40', celular: '618 444 556', email: 'gerencia@sonrisadental.es', direccion: 'Av. de la Constitución, 18', codigoPostal: '41001', ciudad: 'Sevilla', departamento: 'Sevilla', contacto: 'Dr. Ricardo Palacio', cargo: 'Director', observaciones: 'Cliente desde 2025.' });
  const c5 = mkCli({ tipo: 'Jurídica', razonSocial: 'Logística Express del Norte S.A.', nombreComercial: 'LogiExpress', nit: 'A48111222', telefono: '944 66 12 00', celular: '611 000 778', email: 'tesoreria@logiexpress.es', direccion: 'Polígono Industrial Asua, Nave 14', codigoPostal: '48950', ciudad: 'Erandio', departamento: 'Bizkaia', contacto: 'Paola Méndez', cargo: 'Tesorera', observaciones: '' });
  const c6 = mkCli({ tipo: 'Física', razonSocial: 'Jorge Iván Castaño', nombreComercial: 'JC Asesoría', nit: '79555111C', telefono: '', celular: '617 123 456', email: 'jorge@jcasesoria.es', direccion: 'Calle Larios, 8', codigoPostal: '29005', ciudad: 'Málaga', departamento: 'Málaga', contacto: 'Jorge Castaño', cargo: 'Asesor fiscal', observaciones: '' });

  ['cotizacion', 'factura', 'abono', 'nomina'].forEach((t) => {
    const cfg = defaultTemplateConfig(t);
    db.plantillas.push({ id: uid('tpl'), tipo: t, nombre: { cotizacion: 'Presupuesto corporativo', factura: 'Factura estándar', abono: 'Recibo de pago', nomina: 'Recibo de nómina' }[t], estado: 'Activa', creado: new Date(now - 180 * 864e5).toISOString(), creadoPor: 'Administrador', versiones: [{ version: 1, fecha: new Date(now - 180 * 864e5).toISOString(), usuario: 'Administrador', nota: 'Versión inicial', config: cfg }] });
  });
  const alt = defaultTemplateConfig('cotizacion');
  alt.color = '#0f766e'; alt.color2 = '#134e4a';
  db.plantillas.push({ id: uid('tpl'), tipo: 'cotizacion', nombre: 'Presupuesto minimalista (verde)', estado: 'Inactiva', creado: new Date(now - 60 * 864e5).toISOString(), creadoPor: 'Laura Gómez', versiones: [{ version: 1, fecha: new Date(now - 60 * 864e5).toISOString(), usuario: 'Laura Gómez', nota: 'Propuesta alternativa', config: alt }] });

  const svc = {
    demolicion: { concepto: 'Demolición y retirada de escombros', descripcion: 'Incluye contenedor y gestión de residuos', cantidad: 1, valor: 850, iva: 21, desc: 0 },
    alicatado: { concepto: 'Alicatado (m²)', descripcion: 'Azulejo cerámico, material y mano de obra', cantidad: 24, valor: 38, iva: 21, desc: 0 },
    fontaneria: { concepto: 'Instalación de fontanería', descripcion: 'Tomas de agua, desagües y sanitarios', cantidad: 1, valor: 1200, iva: 21, desc: 0 },
    electricidad: { concepto: 'Instalación eléctrica', descripcion: 'Cableado, mecanismos y boletín', cantidad: 1, valor: 1600, iva: 21, desc: 0 },
    pintura: { concepto: 'Pintura de paredes y techos (m²)', descripcion: 'Pintura plástica lisa, dos manos', cantidad: 120, valor: 9, iva: 21, desc: 0 },
    cocina: { concepto: 'Montaje de cocina', descripcion: 'Muebles, encimera y electrodomésticos (mano de obra)', cantidad: 1, valor: 2400, iva: 21, desc: 5 },
  };
  const mkInv = (o) => { const i = { id: uid('inv'), codigo: Store.nextNumber('INV'), estado: 'Activo', iva: db.empresa.ivaDefault ?? 21, creado: new Date(now - 150 * 864e5).toISOString(), creadoPor: 'Administrador', ...o }; db.inventario.push(i); return i; };
  mkInv({ tipo: 'Servicio', categoria: 'Demolición', unidad: 'ud', nombre: 'Demolición y retirada de escombros', descripcion: 'Incluye contenedor y gestión de residuos', costo: 450, precioVenta: 850 });
  mkInv({ tipo: 'Servicio', categoria: 'Alicatado', unidad: 'm²', nombre: 'Alicatado', descripcion: 'Azulejo cerámico, material y mano de obra', costo: 22, precioVenta: 38 });
  mkInv({ tipo: 'Servicio', categoria: 'Fontanería', unidad: 'ud', nombre: 'Instalación de fontanería', descripcion: 'Tomas de agua, desagües y sanitarios', costo: 650, precioVenta: 1200 });
  mkInv({ tipo: 'Servicio', categoria: 'Electricidad', unidad: 'ud', nombre: 'Instalación eléctrica', descripcion: 'Cableado, mecanismos y boletín', costo: 900, precioVenta: 1600 });
  mkInv({ tipo: 'Servicio', categoria: 'Pintura', unidad: 'm²', nombre: 'Pintura de paredes y techos', descripcion: 'Pintura plástica lisa, dos manos', costo: 4.5, precioVenta: 9 });
  mkInv({ tipo: 'Servicio', categoria: 'Cocina', unidad: 'ud', nombre: 'Montaje de cocina', descripcion: 'Muebles, encimera y electrodomésticos (mano de obra)', costo: 1500, precioVenta: 2400 });
  mkInv({ tipo: 'Material', categoria: 'Alicatado', unidad: 'm²', nombre: 'Azulejo cerámico 30x60', descripcion: 'Material cerámico de primera calidad', costo: 9, precioVenta: 16 });
  mkInv({ tipo: 'Material', categoria: 'Pintura', unidad: 'l', nombre: 'Pintura plástica blanca', descripcion: 'Litro de pintura plástica lisa mate', costo: 4, precioVenta: 7.5 });
  mkInv({ tipo: 'Material', categoria: 'Fontanería', unidad: 'ud', nombre: 'Sanitario completo (inodoro + cisterna)', descripcion: 'Inodoro de porcelana con cisterna', costo: 85, precioVenta: 150 });
  mkInv({ tipo: 'Material', categoria: 'Electricidad', unidad: 'ud', nombre: 'Cuadro eléctrico 12 módulos', descripcion: 'Cuadro de protección con magnetotérmicos', costo: 60, precioVenta: 110 });
  const tplCot = plantillaActiva('cotizacion'), tplFac = plantillaActiva('factura'), tplAbo = plantillaActiva('abono');
  const mkCot = (cli, off, proyecto, items, estado, extra = {}) => {
    const c = { id: uid('cot'), numero: Store.nextNumber('COT'), fecha: iso(off), vence: iso(off + 30), proyecto, descripcion: `Presupuesto para ${proyecto.toLowerCase()}.`, clienteId: cli.id, items: items.map(clone), validez: '30 días', formaPago: '50% a la aceptación, 50% a la finalización', tiempoEjecucion: '4 semanas', observaciones: 'Precios en euros. Incluye retirada de escombros y limpieza final de obra.', responsable: 'Laura Gómez', estado, plantilla: tplCot, firma: '', facturaId: null, creado: new Date(now.getTime() + off * 864e5).toISOString(), creadoPor: 'Laura Gómez', ...extra };
    db.cotizaciones.push(c); return c;
  };
  const mkFac = (cot, off, venceDias = 30) => {
    const f = { id: uid('fac'), numero: Store.nextNumber('FAC'), fecha: iso(off), fechaOperacion: iso(off), vence: iso(off + venceDias), clienteId: cot.clienteId, cotizacionId: cot.id, items: clone(cot.items), metodoPago: 'Transferencia', banco: db.empresa.banco, titular: db.empresa.titular, cuenta: db.empresa.cuenta, observaciones: 'Por favor, indique el número de factura en el concepto de la transferencia.', estado: 'Emitida', plantilla: tplFac, creado: new Date(now.getTime() + off * 864e5).toISOString(), creadoPor: 'Carlos Ruiz' };
    cot.estado = 'Facturado'; cot.facturaId = f.id; db.facturas.push(f);
    db.abonos.filter((a) => a.cotizacionId === cot.id).forEach((a) => { a.facturaId = f.id; });
    return f;
  };
  const mkAbo = (cot, off, pct, concepto, forma = 'Transferencia', banco = 'CaixaBank') => {
    const total = docTotals(cot.items).total;
    const a = { id: uid('abo'), numero: Store.nextNumber('ABO'), fecha: iso(off), cotizacionId: cot.id, facturaId: cot.facturaId || null, clienteId: cot.clienteId, concepto, referencia: 'OP' + Math.floor(1e7 + Math.random() * 9e7), formaPago: forma, banco, valor: Math.round(total * pct * 100) / 100, estado: 'Aplicado', plantilla: tplAbo, creado: new Date(now.getTime() + off * 864e5).toISOString(), creadoPor: 'Carlos Ruiz' };
    db.abonos.push(a); return a;
  };

  // Historia de ~6 meses
  let k = mkCot(c1, -170, 'Reforma de oficinas centrales', [svc.demolicion, svc.electricidad, svc.pintura], 'Aprobado'); mkAbo(k, -165, .5, 'Anticipo 50%'); mkFac(k, -150); mkAbo(k, -135, .5, 'Pago final');
  k = mkCot(c2, -150, 'Reforma de 3 locales', [{ ...svc.cocina, cantidad: 3 }, { ...svc.pintura, cantidad: 300 }], 'Aprobado'); mkAbo(k, -145, .4, 'Anticipo 40%'); mkFac(k, -120); mkAbo(k, -100, .3, 'Segundo pago'); mkAbo(k, -80, .3, 'Pago final', 'Domiciliación');
  k = mkCot(c4, -130, 'Reforma de gabinetes dentales', [svc.fontaneria, svc.electricidad], 'Aprobado'); mkFac(k, -115); mkAbo(k, -95, 1, 'Pago total', 'Transferencia', 'Banco Sabadell');
  k = mkCot(c5, -110, 'Adecuación de nave', [svc.demolicion, svc.electricidad, { ...svc.pintura, cantidad: 400 }], 'Aprobado'); mkAbo(k, -105, .5, 'Anticipo 50%', 'Transferencia', 'BBVA'); mkFac(k, -70, 45); mkAbo(k, -40, .25, 'Pago parcial', 'Transferencia', 'BBVA');
  k = mkCot(c6, -95, 'Pintura de despacho', [{ ...svc.pintura, cantidad: 60 }], 'Aprobado'); mkFac(k, -88, 15); mkAbo(k, -86, 1, 'Pago total', 'Tarjeta', 'Banco Santander');
  k = mkCot(c3, -80, 'Reforma de baño', [svc.demolicion, svc.alicatado, svc.fontaneria], 'Anulado');
  k = mkCot(c1, -60, 'Reforma de aseos', [{ ...svc.alicatado, cantidad: 40 }, svc.fontaneria], 'Aprobado'); mkAbo(k, -55, .3, 'Anticipo 30%'); mkFac(k, -40, 20);
  k = mkCot(c2, -45, 'Montaje de cocina en local', [svc.cocina], 'Aprobado'); mkFac(k, -30); mkAbo(k, -12, 1, 'Pago total', 'Bizum');
  k = mkCot(c4, -28, 'Ampliación de recepción', [svc.demolicion, { ...svc.pintura, cantidad: 80 }], 'Aprobado'); mkAbo(k, -20, .5, 'Anticipo 50%', 'Transferencia', 'Banco Sabadell'); mkFac(k, -5);
  k = mkCot(c5, -20, 'Mantenimiento 2.º semestre 2026', [svc.electricidad], 'Enviado'); k.vence = iso(4);
  k = mkCot(c6, -10, 'Reforma de cocina', [svc.cocina, svc.alicatado], 'Enviado'); k.vence = iso(6);
  k = mkCot(c3, -5, 'Reforma integral de baño', [svc.demolicion, svc.alicatado, svc.fontaneria], 'Borrador');
  k = mkCot(c2, -50, 'Local nuevo – reforma', [svc.electricidad, { ...svc.pintura, cantidad: 150 }], 'Enviado');
  k = mkCot(c1, -3, 'Pintura de fachada', [{ ...svc.pintura, concepto: 'Pintura de fachada (m²)', descripcion: 'Pintura pétrea, incluye andamio', cantidad: 200, valor: 14 }], 'Enviado'); k.vence = iso(27);

  // Finanzas de ejemplo: proveedores, compras imputadas a obras, empleados, nóminas y pagos
  const mkPrv = (o) => { const p = { id: uid('prv'), codigo: Store.nextNumber('PRV'), tipo: 'Empresa', diasPago: 30, retencionTipo: '', creado: new Date(now - 190 * 864e5).toISOString(), creadoPor: 'Administrador', ...o }; db.proveedores.push(p); return p; };
  const pMat = mkPrv({ razonSocial: 'Almacenes Cerámicos del Centro S.L.', nit: 'B28456123', categoria: 'Materiales', telefono: '915 55 22 10', email: 'pedidos@ceramicascentro.es', ciudad: 'Getafe', provincia: 'Madrid' });
  const pEle = mkPrv({ razonSocial: 'Electro Suministros Ibérica S.A.', nit: 'A28999888', categoria: 'Materiales', telefono: '916 44 33 22', email: 'ventas@electroiberica.es', ciudad: 'Alcobendas', provincia: 'Madrid' });
  const pSub = mkPrv({ razonSocial: 'Fontanería Hermanos Ruiz S.L.', nit: 'B86111222', categoria: 'Subcontratas', telefono: '622 111 333', email: 'admin@fontaneriaruiz.es', ciudad: 'Madrid', provincia: 'Madrid' });
  const pAse = mkPrv({ razonSocial: 'Elena Martín Asesores', nit: '50123456K', tipo: 'Autónomo', categoria: 'Asesoría y gestoría', retencionTipo: 'prof', telefono: '600 222 444', email: 'elena@martinasesores.es', ciudad: 'Madrid', provincia: 'Madrid' });
  const pAlq = mkPrv({ razonSocial: 'Inmuebles Prado S.L.', nit: 'B84777666', categoria: 'Alquiler de local', retencionTipo: 'alq', diasPago: 5, ciudad: 'Madrid', provincia: 'Madrid' });
  const pGas = mkPrv({ razonSocial: 'Estación de Servicio Castellana', nit: 'B81222333', categoria: 'Combustible', diasPago: 0 });
  const inv = (nombre) => db.inventario.find((i) => i.nombre.startsWith(nombre));
  const pagos = [];
  const mkCom = (prov, off, numFra, items, extra = {}) => {
    const c = { id: uid('com'), numero: Store.nextNumber('COM'), numeroFactura: numFra, fecha: iso(off), vence: iso(off + (prov.diasPago ?? 30)), proveedorId: prov.id, categoria: prov.categoria, obraId: '', items, retencionTipo: prov.retencionTipo || '', retencionPct: prov.retencionTipo === 'prof' ? 15 : prov.retencionTipo === 'alq' ? 19 : 0, ivaNoDeducible: false, formaPago: 'Transferencia', observaciones: '', estado: 'Registrada', creado: new Date(now.getTime() + off * 864e5).toISOString(), creadoPor: 'Carlos Ruiz', ...extra };
    db.compras.push(c); return c;
  };
  const pagar = (c, off, cuenta = 'Banco') => {
    const t = docTotals(c.items), ret = c.retencionTipo ? Math.round(t.base * c.retencionPct) / 100 : 0;
    pagos.push({ fecha: iso(off), tipo: 'Salida', categoria: 'Pago a proveedor', concepto: `Pago ${db.proveedores.find((p) => p.id === c.proveedorId).razonSocial} · Fra. ${c.numeroFactura}`, importe: Math.round((t.total - ret) * 100) / 100, cuenta, compraId: c.id, obraId: c.obraId });
  };
  const obras = db.cotizaciones.filter((c) => ['Aprobado', 'Facturado'].includes(c.estado));
  obras.forEach((o, k) => {
    const off = Math.round((Date.parse(o.fecha) - now) / 864e5) + 6;
    const mat = mkCom(k % 2 ? pEle : pMat, off, `${k % 2 ? 'EL' : 'AC'}-${2026}/${String(140 + k).padStart(4, '0')}`, k % 2
      ? [{ concepto: 'Cuadro eléctrico 12 módulos', cantidad: 2, valor: 58, desc: 0, iva: 21, invId: inv('Cuadro')?.id }, { concepto: 'Cable 2,5 mm² (rollo 100 m)', cantidad: 4, valor: 46, desc: 5, iva: 21 }]
      : [{ concepto: 'Azulejo cerámico 30x60', cantidad: 30, valor: 8.6, desc: 0, iva: 21, invId: inv('Azulejo')?.id }, { concepto: 'Pintura plástica blanca', cantidad: 40, valor: 3.9, desc: 0, iva: 21, invId: inv('Pintura plástica')?.id }], { obraId: o.id });
    if (off + 25 < 0) pagar(mat, off + 25);
    if (k % 3 === 0) { const sub = mkCom(pSub, off + 10, `FHR-${String(30 + k).padStart(3, '0')}`, [{ concepto: 'Instalación de fontanería (subcontrata)', cantidad: 1, valor: 680, desc: 0, iva: 21 }], { obraId: o.id }); if (off + 40 < 0) pagar(sub, off + 40); }
  });
  for (let m = 5; m >= 0; m--) {
    const off = -m * 30 - 3;
    const a = mkCom(pAlq, off, `ALQ-${m}`, [{ concepto: 'Alquiler de nave-almacén', cantidad: 1, valor: 900, desc: 0, iva: 21 }]); if (m > 0) pagar(a, off + 2);
    const g = mkCom(pGas, off + 8, `T-${5520 + m}`, [{ concepto: 'Gasóleo furgonetas', cantidad: 1, valor: 210, desc: 0, iva: 21 }], { formaPago: 'Tarjeta' }); pagar(g, off + 8);
    if (m % 3 === 0) { const s = mkCom(pAse, off + 12, `EM-${26}/${m}`, [{ concepto: 'Asesoría fiscal, laboral y contable (trimestre)', cantidad: 1, valor: 450, desc: 0, iva: 21 }]); if (m > 0) pagar(s, off + 20); }
  }
  const mkEmp = (o) => { const e = { id: uid('emp'), codigo: Store.nextNumber('EMP'), estado: 'Alta', pagas: '14 pagas', tipoContrato: 'Indefinido', jornada: 'Completa', fechaAlta: iso(-400), complementos: 0, creado: new Date(now - 400 * 864e5).toISOString(), creadoPor: 'Administrador', ...o }; db.empleados.push(e); return e; };
  const emps = [
    mkEmp({ nombre: 'Javier Moreno Sánchez', nif: '05432198M', naf: '28/12345678/90', puesto: 'Oficial de 1.ª albañil', grupoCotizacion: '8 · Oficiales de 1.ª y 2.ª', salarioBrutoAnual: 25200, irpfPct: 12 }),
    mkEmp({ nombre: 'Andrea López Gil', nif: 'Y1234567X', naf: '28/23456789/01', puesto: 'Oficial de 2.ª pintora', grupoCotizacion: '8 · Oficiales de 1.ª y 2.ª', salarioBrutoAnual: 21000, irpfPct: 9, pagas: '14 pagas prorrateadas' }),
    mkEmp({ nombre: 'Rubén Díaz Ortega', nif: '47852369T', naf: '28/34567890/12', puesto: 'Peón', grupoCotizacion: '10 · Peones', salarioBrutoAnual: 17500, irpfPct: 4, tipoContrato: 'Fijo discontinuo', complementos: 60 }),
  ];
  const cfgSS = { ssTrabPct: FISCAL_DEFAULT.ssTrabPct, ssEmpPct: FISCAL_DEFAULT.ssEmpPct, ssAtPct: FISCAL_DEFAULT.ssAtPct };
  for (let m = 3; m >= 0; m--) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 15), per = d.toISOString().slice(0, 7);
    emps.forEach((e, k) => {
      const anual = e.salarioBrutoAnual, modo = /prorrate/.test(e.pagas) ? '14p' : '14', mes = d.getMonth() + 1;
      const n = { id: uid('nom'), periodo: per, empleadoId: e.id, obraId: obras[(obras.length - 1 - k - m + 20) % obras.length]?.id || '', obraPct: 25, salarioBase: Math.round(anual / 14 * 100) / 100, complementos: e.complementos, horasExtra: k === 0 && m === 1 ? 120 : 0, pagaExtra: modo === '14p' ? Math.round(anual / 84 * 100) / 100 : (mes === 6 || mes === 12) ? Math.round(anual / 14 * 100) / 100 : 0, dietas: k === 2 ? 45 : 0, otrasDeducciones: 0, prorrataCC: Math.round(anual / 84 * 100) / 100, irpfPct: e.irpfPct, ...cfgSS, estado: 'Calculada', creado: d.toISOString(), creadoPor: 'Carlos Ruiz' };
      db.nominas.push(n);
      if (m > 0) {
        const dev = n.salarioBase + n.complementos + n.horasExtra + n.pagaExtra + n.dietas, base = n.salarioBase + n.complementos + n.horasExtra + n.prorrataCC;
        const liq = Math.round((dev - Math.round(base * n.ssTrabPct) / 100 - Math.round((dev - n.dietas) * n.irpfPct) / 100) * 100) / 100;
        pagos.push({ fecha: new Date(d.getFullYear(), d.getMonth() + 1, 0, 12).toISOString().slice(0, 10), tipo: 'Salida', categoria: 'Nómina', concepto: `Nómina ${per} · ${e.nombre}`, importe: liq, cuenta: 'Banco', nominaId: n.id, obraId: n.obraId });
      }
    });
  }
  pagos.push({ fecha: iso(-150), tipo: 'Entrada', categoria: 'Préstamo recibido', concepto: 'Préstamo ICO furgoneta', importe: 18000, cuenta: 'Banco' });
  for (let m = 4; m >= 0; m--) pagos.push({ fecha: iso(-m * 30 - 1), tipo: 'Salida', categoria: 'Cuota de préstamo', concepto: 'Cuota préstamo ICO', importe: 345.2, cuenta: 'Banco' });
  for (let m = 5; m >= 0; m--) pagos.push({ fecha: iso(-m * 30 - 2), tipo: 'Salida', categoria: 'Comisiones bancarias', concepto: 'Comisión de mantenimiento', importe: 15, cuenta: 'Banco' });
  pagos.filter((x) => x.fecha <= iso(0)).sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach((x) => db.movimientos.push({ id: uid('mov'), numero: Store.nextNumber('MOV'), compraId: '', nominaId: '', obraId: '', referencia: '', estado: 'Aplicado', creado: new Date(x.fecha + 'T12:00:00').toISOString(), creadoPor: 'Carlos Ruiz', ...x }));
  db.empresa = { ...db.empresa, ...FISCAL_DEFAULT, tesFechaSaldo: iso(-200), tesSaldoInicial: 12000, tesSaldoCaja: 300 };

  // Documentos libres de ejemplo
  db.documentos.push({ id: uid('doc'), nombre: 'Contrato de obra.pdf', mime: 'application/pdf', categoria: 'Contrato', clienteId: c1.id, proyecto: 'Reforma de oficinas centrales', etiquetas: ['contrato', 'firmado'], versiones: [{ v: 1, fecha: new Date(now - 168 * 864e5).toISOString(), usuario: 'Administrador', size: 182000, data: '' }], creado: new Date(now - 168 * 864e5).toISOString() });
  db.documentos.push({ id: uid('doc'), nombre: 'Escrituras Café Origen.pdf', mime: 'application/pdf', categoria: 'Documento legal', clienteId: c2.id, proyecto: '', etiquetas: ['escrituras'], versiones: [{ v: 1, fecha: new Date(now - 150 * 864e5).toISOString(), usuario: 'Laura Gómez', size: 96000, data: '' }, { v: 2, fecha: new Date(now - 20 * 864e5).toISOString(), usuario: 'Laura Gómez', size: 98000, data: '' }], creado: new Date(now - 150 * 864e5).toISOString() });
  db.documentos.push({ id: uid('doc'), nombre: 'Foto final de obra local norte.jpg', mime: 'image/jpeg', categoria: 'Imagen', clienteId: c2.id, proyecto: 'Reforma de 3 locales', etiquetas: ['evidencia', 'entrega'], versiones: [{ v: 1, fecha: new Date(now - 82 * 864e5).toISOString(), usuario: 'Carlos Ruiz', size: 420000, data: '' }], creado: new Date(now - 82 * 864e5).toISOString() });

  // Auditoría inicial derivada
  const pushAu = (fecha, usuario, accion, entidad, ref, detalle) => db.auditoria.push({ id: uid('au'), fecha, usuario, rol: '', accion, entidad, ref, detalle, cambios: [] });
  db.clientes.forEach((c) => pushAu(c.creado, c.creadoPor, 'Crear', 'Cliente', c.codigo, c.razonSocial));
  db.cotizaciones.forEach((c) => pushAu(c.creado, c.creadoPor, 'Crear', 'Presupuesto', c.numero, c.proyecto));
  db.facturas.forEach((f) => pushAu(f.creado, f.creadoPor, 'Convertir', 'Factura', f.numero, 'Generada desde ' + getCot(f.cotizacionId).numero));
  db.abonos.forEach((a) => pushAu(a.creado, a.creadoPor, 'Registrar', 'Cobro', a.numero, `${a.concepto} · ${fmtMoney(a.valor)}`));
  db.compras.forEach((c) => pushAu(c.creado, c.creadoPor, 'Crear', 'Compra', c.numero, `Fra. ${c.numeroFactura} · ${fmtMoney(docTotals(c.items).total)}`));
  db.auditoria.sort((a, b) => b.fecha.localeCompare(a.fecha));
  return db;
}
