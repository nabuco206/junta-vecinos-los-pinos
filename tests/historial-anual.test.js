import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

class Element {
  constructor(text = '', value = '') {
    this.children = [];
    this.dataset = {};
    this.listeners = {};
    this.value = value;
    this.textContent = text;
    this.elements = { anio: {}, fecha: {}, mes: {} };
    this.className = '';
    this.classList = {
      add: name => { this.className = `${this.className} ${name}`.trim(); },
      toggle() {}
    };
  }
  addEventListener(name, callback) { this.listeners[name] = callback; }
  setAttribute() {}
  add(child) { this.children.push(child); }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  showModal() { this.open = true; }
  close() { this.open = false; }
}

test('el selector de Pagos por Año contiene exclusivamente los años 2014 a 2027', () => {
  const app = setup([]);
  const options = app.document.querySelector('#history-overview-year').children;
  assert.deepEqual(options.map(option => option.value), Array.from({ length: 14 }, (_, i) => String(2027 - i)));
  const selected = Number(app.document.querySelector('#history-overview-year').value);
  assert.ok(selected >= 2014 && selected <= 2027);
});

test('el recálculo muestra la propuesta y descarta respuestas anteriores', async () => {
  const app = setup([]);
  app.context.payment = { id: 10, fecha: null, monto: 2000, aplicaciones: [{ mes: '2021-01-01', monto: 2000 }] };
  let resolveFirst;
  app.context.mockRpc = (_, args) => args.p_monto === 3000
    ? new Promise(resolve => { resolveFirst = resolve; })
    : Promise.resolve([{ id: 10, monto: 500, antes: { aplicaciones: [] }, aplicaciones: [{ mes: '2021-01-01', monto: 500 }] }]);
  runInContext('session = {}; editingPayment = { payment }; rpc = mockRpc; paymentCalculationVersion = 1', app.context);
  const first = runInContext('calculatePaymentEdit(editingPayment, 3000, 1)', app.context);
  runInContext('paymentCalculationVersion = 2', app.context);
  await runInContext('calculatePaymentEdit(editingPayment, 500, 2)', app.context);
  resolveFirst([{ id: 10, monto: 3000, antes: { aplicaciones: [] }, aplicaciones: [{ mes: '2021-01-01', monto: 3000 }] }]);
  await first;
  assert.match(app.document.querySelector('#payment-edit-auto-status').textContent, /Propuesta calculada/);
  assert.equal(app.document.querySelector('#payment-edit-months').children[0].children[1].children[0].value, '500');
  assert.equal(runInContext('paymentAutomatic[0].monto', app.context), 500);
});

test('el error de recálculo bloquea la propuesta hasta un ajuste manual', async () => {
  const app = setup([]);
  app.context.payment = { id: 10, fecha: null, monto: 2000, aplicaciones: [] };
  app.context.mockRpc = async () => { throw new Error('Falta configurar el monto'); };
  runInContext('session = {}; editingPayment = { payment }; rpc = mockRpc; paymentCalculationVersion = 1', app.context);
  await runInContext('calculatePaymentEdit(editingPayment, 3000, 1)', app.context);
  assert.equal(runInContext('paymentCalculationFailed', app.context), true);
  assert.match(app.document.querySelector('#payment-edit-auto-status').textContent, /Falta configurar/);
  runInContext('useManualPaymentEdit()', app.context);
  assert.equal(runInContext('paymentCalculationFailed', app.context), false);
});

test('al abrir y modificar un pago calcula la propuesta incluso si se conserva el monto', async () => {
  const app = setup();
  const form = app.document.querySelector('#payment-edit-form');
  form.reset = () => {};
  form.elements.fecha = { value: '', focus() {} };
  form.elements.monto = { value: '' };
  app.context.payment = { id: 10, comprobante: '287', fecha: '2018-05-20', monto: 20000,
    aplicaciones: [{ mes: '2018-03-01', monto: 20000 }] };
  app.context.calls = [];
  app.context.setTimeout = callback => { app.context.scheduled = callback; return 1; };
  app.context.clearTimeout = () => {};
  app.context.mockRpc = async (name, args) => {
    app.context.calls.push({ name, args });
    return [{ id: 10, comprobante: '287', fecha: args.p_fecha, monto: args.p_monto,
      antes: args.p_original, aplicaciones: [{ mes: '2018-03-01', monto: 1000 }, { mes: '2018-04-01', monto: args.p_monto - 1000 }] }];
  };
  runInContext('session = {}; rpc = mockRpc; startPaymentEdit(payment, { nombre: "Vecino" })', app.context);
  assert.equal(runInContext('paymentCalculationPending', app.context), true);
  await app.context.scheduled();
  assert.equal(app.context.calls[0].name, 'cuotas_previsualizar_redistribucion');
  assert.equal(app.context.calls[0].args.p_monto, 20000);
  assert.equal(app.document.querySelector('#payment-edit-months').children.length, 2);
  assert.match(app.document.querySelector('#payment-edit-auto-status').textContent, /Propuesta calculada/);
  form.elements.monto.value = '25000';
  form.listeners.input({ target: { name: 'monto' } });
  form.elements.monto.value = '20000';
  form.listeners.input({ target: { name: 'monto' } });
  await app.context.scheduled();
  assert.equal(app.context.calls.at(-1).args.p_monto, 20000);
  form.elements.fecha.value = '2018-06-01';
  form.listeners.input({ target: { name: 'fecha' } });
  await app.context.scheduled();
  assert.equal(app.context.calls.at(-1).args.p_fecha, '2018-06-01');
});

test('no guarda si el recálculo automático está pendiente o falla', async () => {
  const app = setup();
  const form = app.document.querySelector('#payment-edit-form');
  form.reset = () => {};
  form.elements.fecha = { value: '', focus() {} };
  form.elements.monto = { value: '' };
  app.context.payment = { id: 10, comprobante: '287', fecha: null, monto: 20000, aplicaciones: [] };
  app.context.setTimeout = callback => { app.context.scheduled = callback; return 1; };
  app.context.clearTimeout = () => {};
  app.context.mockRpc = async () => { throw new Error('El monto supera las cuotas disponibles'); };
  app.context.confirm = () => { throw new Error('No debe solicitar confirmación'); };
  runInContext('session = {}; rpc = mockRpc; startPaymentEdit(payment, { nombre: "Vecino" })', app.context);
  form.listeners.submit({ preventDefault() {}, currentTarget: form });
  assert.match(app.document.querySelector('#message').textContent, /Espera/);
  await app.context.scheduled();
  assert.match(app.document.querySelector('#payment-edit-auto-status').textContent, /supera las cuotas disponibles/);
  form.listeners.submit({ preventDefault() {}, currentTarget: form });
  assert.match(app.document.querySelector('#message').textContent, /Corrige el error/);
});

test('guarda la distribución automática revisada, no solo el mes original', async () => {
  const app = setup();
  const form = app.document.querySelector('#payment-edit-form');
  form.reset = () => {};
  form.elements.fecha = { value: '', focus() {} };
  form.elements.monto = { value: '' };
  app.context.payment = { id: 10, comprobante: '287', fecha: null, monto: 2000,
    aplicaciones: [{ mes: '2018-03-01', monto: 2000 }] };
  app.context.setTimeout = callback => { app.context.scheduled = callback; return 1; };
  app.context.clearTimeout = () => {};
  app.context.confirm = () => true;
  app.context.mockRpc = async (name, args) => {
    if (name === 'cuotas_previsualizar_redistribucion') return [{
      id: 10, comprobante: '287', fecha: null, monto: 2000, antes: args.p_original,
      aplicaciones: [{ mes: '2018-03-01', monto: 1000 }, { mes: '2018-04-01', monto: 1000 }]
    }];
    app.context.saved = { name, args };
  };
  app.document.querySelectorAll = selector => selector === '#payment-edit-months .payment-edit-month'
    ? app.document.querySelector('#payment-edit-months').children.map(row => ({
      querySelector: query => row.children[query.includes('mes') ? 0 : 1].children[0]
    })) : [];
  app.context.mockBusy = (_form, action) => { app.context.savePromise = action(); };
  app.context.mockUpdate = async () => {};
  runInContext('session = {}; rpc = mockRpc; withBusy = mockBusy; updateAfterSave = mockUpdate; startPaymentEdit(payment, { nombre: "Vecino" })', app.context);
  await app.context.scheduled();
  form.listeners.submit({ preventDefault() {}, currentTarget: form });
  await app.context.savePromise;
  assert.equal(app.context.saved.name, 'cuotas_guardar_redistribucion');
  assert.deepEqual(Array.from(app.context.saved.args.p_distribucion[0].aplicaciones, a => [a.mes, a.monto]),
    [['2018-03-01', 1000], ['2018-04-01', 1000]]);
});

test('ordena vecinos alfabéticamente y números de socio en orden natural', () => {
  const app = setup([]);
  app.context.testNeighbors = [
    { id: 1, nombre: 'Zoe', numero_socio: '10' },
    { id: 2, nombre: 'Ángela', numero_socio: '2' },
    { id: 3, nombre: 'Ana', numero_socio: '001' }
  ];
  assert.deepEqual(
    Array.from(runInContext("sortNeighborRows(testNeighbors, 'nombre', 'asc')", app.context), neighbor => neighbor.id),
    [3, 2, 1]
  );
  assert.deepEqual(
    Array.from(runInContext("sortNeighborRows(testNeighbors, 'numero_socio', 'asc')", app.context), neighbor => neighbor.id),
    [3, 2, 1]
  );
  assert.deepEqual(
    Array.from(runInContext("sortNeighborRows(testNeighbors, 'numero_socio', 'desc')", app.context), neighbor => neighbor.id),
    [1, 2, 3]
  );
});

test('lista comprobantes de todos los vecinos, incluyendo repetidos y anulados', async () => {
  const app = setup([]);
  app.context.neighborList = [{ id: 1, nombre: 'Ana' }, { id: 2, nombre: 'Luis' }];
  app.context.mockRpc = async (_, args) => args.p_vecino === 1
    ? [{ comprobante: '406', fecha: null, monto: 1000 }, { comprobante: null, monto: 300 }]
    : [{ comprobante: '2', fecha: '2025-03-04', monto: 500, anulado_en: '2025-03-05' }, { comprobante: '406', fecha: null, monto: 700 }];
  runInContext('neighbors = neighborList; session = {}; rpc = mockRpc', app.context);
  await runInContext('loadReceipts()', app.context);
  const rows = app.document.querySelector('#receipts-list').children;
  assert.deepEqual(rows.map(row => row.children.slice(0, 5).map(item => item.textContent)), [
    ['2', 'Luis', '04/03/2025', '$500', 'Anulado'],
    ['406', 'Ana', '', '$1.000', 'Registrado'],
    ['406', 'Luis', '', '$700', 'Registrado']
  ]);
  assert.equal(app.document.querySelector('#export-receipts').disabled, false);
  assert.equal(rows[0].children[5].children.length, 0);
  assert.equal(rows[1].children[5].children[0].textContent, 'Ingresar fecha');
  app.context.mockRpc = async () => { throw new Error('Conexión perdida'); };
  runInContext('rpc = mockRpc', app.context);
  await runInContext('loadReceipts()', app.context);
  assert.equal(app.document.querySelector('#receipts-list').children.length, 0);
  assert.match(app.document.querySelector('#receipts-status').textContent, /Conexión perdida/);
  assert.equal(app.document.querySelector('#export-receipts').disabled, true);
});

test('ordena comprobantes por fecha, monto y texto en ambos sentidos', async () => {
  const app = setup([]);
  app.context.neighborList = [{ id: 1, nombre: 'Zoe' }, { id: 2, nombre: 'Ana' }];
  app.context.mockRpc = async (_, args) => args.p_vecino === 1
    ? [{ id: 1, comprobante: '10', fecha: '2024-12-01', monto: 200 }]
    : [{ id: 2, comprobante: '2', fecha: '2025-01-02', monto: 100, anulado_en: '2025-02-01' },
       { id: 3, comprobante: '1', fecha: null, monto: 150 }];
  runInContext('neighbors = neighborList; session = {}; rpc = mockRpc', app.context);
  await runInContext('loadReceipts()', app.context);
  const numbers = () => app.document.querySelector('#receipts-list').children.map(row => row.children[0].textContent);
  assert.deepEqual(numbers(), ['1', '2', '10']);
  runInContext("sortReceiptsBy('fecha')", app.context);
  assert.deepEqual(numbers(), ['10', '2', '1']);
  runInContext("sortReceiptsBy('fecha')", app.context);
  assert.deepEqual(numbers(), ['2', '10', '1']);
  runInContext("sortReceiptsBy('monto')", app.context);
  assert.deepEqual(numbers(), ['2', '1', '10']);
  runInContext("sortReceiptsBy('monto')", app.context);
  assert.deepEqual(numbers(), ['10', '1', '2']);
  runInContext("sortReceiptsBy('vecino')", app.context);
  assert.deepEqual(numbers(), ['1', '2', '10']);
  runInContext("sortReceiptsBy('estado')", app.context);
  assert.equal(numbers()[0], '2');
  runInContext("sortReceiptsBy('estado')", app.context);
  assert.equal(numbers()[2], '2');
  assert.equal(runInContext('receipts[2].comprobante', app.context), '2');
  await runInContext('loadReceipts()', app.context);
  assert.equal(numbers()[2], '2');
});

test('guarda la fecha de un comprobante sin alterar el monto ni las aplicaciones', async () => {
  const app = setup([]);
  const item = {
    comprobante: '406', vecino: 'Ana', pago: {
      id: 8, fecha: null, monto: 1000, aplicaciones: [{ mes: '2018-01-01', monto: 500 }]
    }
  };
  app.context.item = item;
  app.context.calls = [];
  app.context.mockRpc = async (name, args) => { app.context.calls.push({ name, args }); };
  app.context.mockUpdate = async text => { app.context.updated = text; };
  const form = app.document.querySelector('#receipt-date-form');
  const submit = new Element();
  form.querySelector = () => submit;
  form.elements.fecha = { value: '' };
  runInContext('session = {}; rpc = mockRpc; updateAfterSave = mockUpdate; openReceiptDate(item)', app.context);
  form.elements.fecha.value = '2024-06-03';
  await runInContext('saveReceiptDate(document.querySelector("#receipt-date-form"))', app.context);
  assert.equal(app.context.calls.length, 1);
  const { name, args } = app.context.calls[0];
  assert.equal(name, 'cuotas_editar_pago');
  assert.equal(args.p_pago, 8);
  assert.equal(args.p_fecha, '2024-06-03');
  assert.equal(args.p_monto, 1000);
  assert.equal(args.p_original.fecha, null);
  assert.equal(args.p_original.monto, 1000);
  assert.deepEqual(Array.from(args.p_aplicaciones, a => [a.mes, a.monto]), [['2018-01-01', 500]]);
  assert.deepEqual(Array.from(args.p_original.aplicaciones, a => [a.mes, a.monto]), [['2018-01-01', 500]]);
  assert.equal(app.context.updated, 'Fecha del pago guardada.');
  assert.equal(app.document.querySelector('#receipt-date-dialog').open, false);
});

test('muestra errores de edición en el diálogo y conserva la fecha ingresada', async () => {
  const app = setup([]);
  app.context.item = { comprobante: '1', vecino: 'Ana', pago: { id: 1, fecha: null, monto: 1000, aplicaciones: [] } };
  app.context.mockRpc = async () => { throw Object.assign(new Error('No existe'), { code: 'PGRST202' }); };
  const form = app.document.querySelector('#receipt-date-form');
  form.elements.fecha = { value: '' };
  form.querySelector = () => new Element();
  runInContext('session = {}; rpc = mockRpc; openReceiptDate(item)', app.context);
  form.elements.fecha.value = '2024-06-03';
  await runInContext('saveReceiptDate(document.querySelector("#receipt-date-form"))', app.context);
  assert.equal(form.elements.fecha.value, '2024-06-03');
  assert.equal(app.document.querySelector('#receipt-date-dialog').open, true);
  assert.match(app.document.querySelector('#receipt-date-error').textContent, /editar_pago.sql/);
  assert.equal(app.document.querySelector('#receipt-date-error').hidden, false);
});

test('descarta el listado de comprobantes si se cierra la sesión durante la carga', async () => {
  const app = setup([]);
  let resolve;
  app.context.mockRpc = () => new Promise(done => { resolve = done; });
  runInContext('session = {}; rpc = mockRpc', app.context);
  const loading = runInContext('loadReceipts()', app.context);
  runInContext('session = null; clearReceipts()', app.context);
  resolve([{ comprobante: '406', monto: 1000 }]);
  await loading;
  assert.equal(app.document.querySelector('#receipts-list').children.length, 0);
  assert.equal(app.document.querySelector('#export-receipts').disabled, true);
});

test('el diálogo excluye pagos anulados al detectar comprobantes repetidos', async () => {
  const app = setup([]);
  app.context.neighborList = [{ id: 1, nombre: 'Ana' }, { id: 2, nombre: 'Ana' }, { id: 3, nombre: 'Luis' }];
  app.context.mockRpc = async (_, args) => args.p_vecino === 1
    ? [{ comprobante: ' abc ', monto: 100 }, { comprobante: 'abc', monto: 200 }, { comprobante: '2', monto: 300 }, { comprobante: '2', monto: 400 }]
    : args.p_vecino === 2
      ? [{ comprobante: 'ABC', monto: 500, anulado_en: '2025-01-01' }, { comprobante: '02', monto: 600 }, { comprobante: '2', monto: 700 }]
      : [{ comprobante: '2', monto: 800, anulado_en: '2025-01-01' }];
  runInContext('neighbors = neighborList; session = {}; rpc = mockRpc', app.context);
  await runInContext('loadReceipts();', app.context);
  runInContext('showDuplicateReceipts()', app.context);
  const dialog = app.document.querySelector('#receipts-duplicates-dialog');
  const rows = app.document.querySelector('#receipts-duplicates-list').children;
  assert.equal(dialog.open, true);
  assert.deepEqual(rows.map(row => row.children[0].textContent), ['2', '2', '2']);
  assert.ok(rows.every(row => row.children[4].textContent === 'Registrado'));
  assert.match(app.document.querySelector('#receipts-duplicates-status').textContent, /^1 número repetido/);
  assert.equal(app.document.querySelector('#receipts-list').children.length, 8);
  runInContext("receipts.find(item => item.vecinoId === '2' && item.comprobante === '2').pago.anulado_en = '2025-01-02'", app.context);
  runInContext("document.querySelector('#receipts-duplicates-dialog').close(); showDuplicateReceipts()", app.context);
  assert.equal(app.document.querySelector('#receipts-duplicates-list').children.length, 0);
  assert.match(app.document.querySelector('#receipts-duplicates-status').textContent, /No hay comprobantes repetidos/);
  runInContext('clearReceipts()', app.context);
  assert.equal(dialog.open, false);
  assert.equal(app.document.querySelector('#receipts-duplicates-list').children.length, 0);
});

test('el diálogo informa cuando no hay comprobantes repetidos', async () => {
  const app = setup([]);
  app.context.mockRpc = async () => [{ comprobante: '10', monto: 100 }];
  runInContext('session = {}; rpc = mockRpc', app.context);
  await runInContext('loadReceipts()', app.context);
  runInContext('showDuplicateReceipts()', app.context);
  assert.match(app.document.querySelector('#receipts-duplicates-status').textContent, /No hay comprobantes repetidos/);
  assert.equal(app.document.querySelector('#receipts-duplicates-list').children.length, 0);
});

function setup() {
  const elements = new Map();
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, new Element());
      return elements.get(selector);
    },
    querySelectorAll() { return []; },
    createElement() { return new Element(); }
  };
  document.querySelector('#monthly-payments-form').querySelector = () => new Element();
  const otherIncomeForm = document.querySelector('#other-income-form');
  otherIncomeForm.elements = { tipo: { value: '' }, fecha: { value: '' }, folio: { value: '' }, descripcion: { value: '' }, monto: { value: '' } };
  otherIncomeForm.reset = () => { for (const field of Object.values(otherIncomeForm.elements)) field.value = ''; };
  otherIncomeForm.querySelector = () => new Element();
  otherIncomeForm.scrollIntoView = () => {};
  otherIncomeForm.elements.fecha.focus = () => {};
  const expensesForm = document.querySelector('#expenses-form');
  expensesForm.elements = { fecha: { value: '' }, comprobante: { value: '' }, descripcion: { value: '' }, monto: { value: '' } };
  expensesForm.reset = () => { for (const field of Object.values(expensesForm.elements)) field.value = ''; };
  expensesForm.querySelector = () => new Element();
  expensesForm.scrollIntoView = () => {};
  expensesForm.elements.fecha.focus = () => {};
  const context = createContext({ document, Option: Element, setTimeout, clearTimeout });
  runInContext(readFileSync(new URL('../vista-cuotas.js', import.meta.url), 'utf8'), context);
  runInContext(readFileSync(new URL('../app.js', import.meta.url), 'utf8'), context);
  runInContext("neighbors = [{ id: 1, nombre: 'Vecino' }]", context);
  document.querySelector('#history-year-neighbor').value = '1';
  return { context, document };
}

test('registra egresos con comprobante y muestra lista y total', async () => {
  const app = setup();
  const form = app.document.querySelector('#expenses-form');
  const calls = [];
  app.context.mockRpc = async (name, args) => {
    calls.push({ name, args });
    if (name === 'cuotas_listar_egresos') return [
      { id: 2, revision: 1, fecha: '2026-02-02', comprobante: 'AB-2', descripcion: 'Servicio', monto: 10000 },
      { id: 1, revision: 1, fecha: '2026-01-03', comprobante: '001', descripcion: 'Material', monto: 5000 }
    ];
  };
  app.context.mockBusy = (_form, operation) => { app.context.savePromise = operation(); };
  runInContext('session = {}; rpc = mockRpc; withBusy = mockBusy', app.context);
  form.elements.fecha.value = '2026-01-03';
  form.elements.comprobante.value = ' 001 ';
  form.elements.descripcion.value = ' Material ';
  form.elements.monto.value = '5000';
  form.listeners.submit({ preventDefault() {}, currentTarget: form });
  await app.context.savePromise;
  assert.equal(calls[0].name, 'cuotas_registrar_egreso');
  assert.equal(calls[0].args.p_comprobante, '001');
  assert.equal(calls[0].args.p_descripcion, 'Material');
  assert.equal(calls[0].args.p_monto, 5000);
  assert.equal(app.document.querySelector('#expenses-status').textContent, '2 egresos registrados. Total: $15.000.');
  assert.deepEqual(app.document.querySelector('#expenses-list').children.map(row => row.children.map(cell => cell.textContent)), [
    ['02/02/2026', 'AB-2', 'Servicio', '$10.000', ''],
    ['03/01/2026', '001', 'Material', '$5.000', '']
  ]);
});

test('egresos informa errores y descarta cargas antiguas', async () => {
  const app = setup();
  let resolveFirst;
  app.context.mockRpc = () => new Promise(resolve => { resolveFirst = resolve; });
  runInContext('session = {}; rpc = mockRpc', app.context);
  const old = runInContext('loadExpenses()', app.context);
  app.context.mockRpc = async () => { throw Object.assign(new Error('No existe'), { code: 'PGRST202' }); };
  runInContext('rpc = mockRpc', app.context);
  await runInContext('loadExpenses()', app.context);
  resolveFirst([{ fecha: '2026-01-01', comprobante: '1', descripcion: 'Antiguo', monto: 1000 }]);
  await old;
  assert.match(app.document.querySelector('#expenses-status').textContent, /egresos.sql/);
  assert.equal(app.document.querySelector('#expenses-list').children.length, 0);
  assert.equal(app.document.querySelector('#expenses-retry').hidden, false);
});

test('ordena egresos desde los encabezados sin cambiar totales ni acciones', async () => {
  const app = setup();
  const headers = ['fecha', 'monto'].map(key => ({
    querySelector: () => ({ dataset: { movementSort: key } }),
    setAttribute: (_name, value) => { headers.find(header => header.key === key).sort = value; },
    key
  }));
  app.document.querySelectorAll = selector => selector === '#expenses-sort-headers th[aria-sort]' ? headers : [];
  const rows = [
    { id: 1, revision: 1, fecha: '2026-03-01', comprobante: '10', descripcion: 'Zeta', monto: 200 },
    { id: 2, revision: 1, fecha: '2025-12-01', comprobante: '2', descripcion: 'Árbol', monto: 100 },
    { id: 3, revision: 1, fecha: '2026-01-01', comprobante: '1', descripcion: 'Mesa', monto: 150 }
  ];
  let calls = 0;
  app.context.mockRpc = async () => { calls++; return rows; };
  runInContext('session = {}; rpc = mockRpc', app.context);
  await runInContext('loadExpenses()', app.context);
  const list = app.document.querySelector('#expenses-list');
  const order = () => list.children.map(row => row.children[1].textContent);
  const click = key => app.document.querySelector('#expenses-sort-headers').listeners.click({
    target: { closest: () => ({ dataset: { movementSort: key } }) }
  });
  assert.deepEqual(order(), ['10', '1', '2']);
  click('fecha');
  assert.deepEqual(order(), ['2', '1', '10']);
  click('fecha');
  assert.deepEqual(order(), ['10', '1', '2']);
  click('comprobante');
  assert.deepEqual(order(), ['1', '2', '10']);
  click('comprobante');
  assert.deepEqual(order(), ['10', '2', '1']);
  click('descripcion');
  assert.deepEqual(order(), ['2', '1', '10']);
  click('monto');
  assert.deepEqual(order(), ['2', '1', '10']);
  assert.equal(headers[0].sort, 'none');
  assert.equal(headers[1].sort, 'ascending');
  click('monto');
  assert.deepEqual(order(), ['10', '1', '2']);
  assert.equal(headers[1].sort, 'descending');
  assert.equal(app.document.querySelector('#expenses-status').textContent, '3 egresos registrados. Total: $450.');
  list.children[0].children.at(-1).children[0].listeners.click();
  assert.equal(app.document.querySelector('#expenses-form').elements.comprobante.value, '10');
  assert.equal(calls, 1);
  await runInContext('loadExpenses()', app.context);
  assert.deepEqual(order(), ['10', '1', '2']);
});

test('ordena ingresos por fecha, tipo, folio, descripción, monto y estado', async () => {
  const app = setup();
  const rows = [
    { id: 1, revision: 1, fecha: '2026-03-01', tipo: 'certificado_residencia', folio: '10', descripcion: 'Zeta', monto: 0 },
    { id: 2, revision: 1, fecha: '2025-12-01', tipo: 'fondo_concursable', folio: null, descripcion: 'Árbol', monto: 100 },
    { id: 3, revision: 1, fecha: '2026-01-01', tipo: 'certificado_residencia', folio: '2', descripcion: 'Mesa', monto: 150 }
  ];
  let calls = 0;
  app.context.mockRpc = async () => { calls++; return rows; };
  runInContext('session = {}; rpc = mockRpc', app.context);
  await runInContext('loadOtherIncome()', app.context);
  const list = app.document.querySelector('#other-income-list');
  const order = () => list.children.map(row => row.children[4].textContent);
  const click = key => app.document.querySelector('#other-income-sort-headers').listeners.click({
    target: { closest: () => ({ dataset: { movementSort: key } }) }
  });
  assert.deepEqual(order(), ['Zeta', 'Mesa', 'Árbol']);
  click('fecha');
  assert.deepEqual(order(), ['Árbol', 'Mesa', 'Zeta']);
  click('tipo');
  assert.deepEqual(order(), ['Zeta', 'Mesa', 'Árbol']);
  click('tipo');
  assert.deepEqual(order(), ['Árbol', 'Zeta', 'Mesa']);
  click('folio');
  assert.deepEqual(order(), ['Mesa', 'Zeta', 'Árbol']);
  click('folio');
  assert.deepEqual(order(), ['Zeta', 'Mesa', 'Árbol']);
  click('descripcion');
  assert.deepEqual(order(), ['Árbol', 'Mesa', 'Zeta']);
  click('monto');
  assert.deepEqual(order(), ['Zeta', 'Árbol', 'Mesa']);
  click('estado');
  assert.deepEqual(order(), ['Zeta', 'Árbol', 'Mesa']);
  click('estado');
  assert.deepEqual(order(), ['Árbol', 'Mesa', 'Zeta']);
  assert.equal(app.document.querySelector('#other-income-status').textContent, '3 ingresos registrados. Total: $250.');
  list.children[0].children.at(-1).children[0].listeners.click();
  assert.equal(app.document.querySelector('#other-income-form').elements.descripcion.value, 'Árbol');
  assert.equal(calls, 1);
  await runInContext('loadOtherIncome()', app.context);
  assert.deepEqual(order(), ['Árbol', 'Mesa', 'Zeta']);
});

test('pagina y enumera ingresos ordenados, ajustando la página al eliminar', async () => {
  const app = setup();
  let rows = Array.from({ length: 41 }, (_, index) => ({
    id: index + 1, revision: 1, fecha: '2026-01-01', tipo: 'certificado_residencia',
    folio: String(index + 1), descripcion: `Ingreso ${index + 1}`, monto: index + 1
  }));
  const calls = [];
  app.context.mockRpc = async (name, args) => {
    calls.push(name);
    if (name === 'cuotas_listar_otros_ingresos') return rows;
    if (name === 'cuotas_eliminar_otro_ingreso') rows = rows.filter(row => row.id !== args.p_id);
  };
  app.context.confirm = () => true;
  runInContext('session = {}; rpc = mockRpc', app.context);
  await runInContext('loadOtherIncome()', app.context);
  const list = app.document.querySelector('#other-income-list');
  const previous = app.document.querySelector('#other-income-previous');
  const next = app.document.querySelector('#other-income-next');
  const page = app.document.querySelector('#other-income-page-status');
  assert.equal(app.document.querySelector('#other-income-pagination').hidden, false);
  assert.equal(list.children.length, 20);
  assert.equal(list.children[0].children[0].textContent, '1');
  assert.equal(list.children[19].children[0].textContent, '20');
  assert.equal(page.textContent, 'Página 1 de 3 · Ingresos 1–20 de 41');
  assert.equal(previous.disabled, true);
  assert.equal(next.disabled, false);
  assert.equal(app.document.querySelector('#other-income-status').textContent, '41 ingresos registrados. Total: $861.');
  next.listeners.click();
  assert.equal(list.children.length, 20);
  assert.equal(list.children[0].children[0].textContent, '21');
  assert.equal(list.children[0].children[4].textContent, 'Ingreso 21');
  assert.equal(previous.disabled, false);
  next.listeners.click();
  assert.equal(list.children.length, 1);
  assert.equal(list.children[0].children[0].textContent, '41');
  assert.equal(next.disabled, true);
  assert.equal(page.textContent, 'Página 3 de 3 · Ingresos 41–41 de 41');
  assert.deepEqual(calls, ['cuotas_listar_otros_ingresos']);
  list.children[0].children.at(-1).children[0].listeners.click();
  assert.equal(app.document.querySelector('#other-income-form').elements.folio.value, '41');
  await list.children[0].children.at(-1).children[1].listeners.click();
  assert.equal(page.textContent, 'Página 2 de 2 · Ingresos 21–40 de 40');
  assert.equal(list.children.length, 20);
  assert.equal(next.disabled, true);
  assert.equal(app.document.querySelector('#other-income-status').textContent, '40 ingresos registrados. Total: $820.');
  app.document.querySelector('#other-income-sort-headers').listeners.click({
    target: { closest: () => ({ dataset: { movementSort: 'monto' } }) }
  });
  assert.equal(page.textContent, 'Página 1 de 2 · Ingresos 1–20 de 40');
  assert.equal(list.children[0].children[4].textContent, 'Ingreso 1');
  app.document.querySelector('#other-income-sort-headers').listeners.click({
    target: { closest: () => ({ dataset: { movementSort: 'monto' } }) }
  });
  assert.equal(list.children[0].children[4].textContent, 'Ingreso 40');
  next.listeners.click();
  assert.equal(list.children[0].children[0].textContent, '21');
  assert.equal(list.children[0].children[4].textContent, 'Ingreso 20');
  previous.listeners.click();
  assert.equal(page.textContent, 'Página 1 de 2 · Ingresos 1–20 de 40');
  rows = [];
  await runInContext('loadOtherIncome()', app.context);
  assert.equal(list.children.length, 0);
  assert.equal(app.document.querySelector('#other-income-pagination').hidden, true);
  assert.equal(app.document.querySelector('#other-income-status').textContent, '0 ingresos registrados. Total: $0.');
});

for (const kind of ['income', 'expense']) {
  test(`permite modificar y confirmar eliminación de ${kind}`, async () => {
    const app = setup();
    const income = kind === 'income';
    const form = app.document.querySelector(income ? '#other-income-form' : '#expenses-form');
    const list = app.document.querySelector(income ? '#other-income-list' : '#expenses-list');
    const item = income
      ? { id: 8, revision: 3, tipo: 'certificado_residencia', fecha: '2026-01-03', folio: '001', descripcion: 'Original', monto: 1000 }
      : { id: 9, revision: 2, fecha: '2026-01-03', comprobante: '001', descripcion: 'Original', monto: 1000 };
    const calls = [];
    app.context.mockRpc = async (name, args) => {
      calls.push({ name, args });
      if (name.startsWith('cuotas_listar_')) return [item];
    };
    app.context.mockBusy = (_form, operation) => { app.context.savePromise = operation(); };
    app.context.confirm = () => false;
    runInContext('session = {}; rpc = mockRpc; withBusy = mockBusy', app.context);
    await runInContext(income ? 'loadOtherIncome()' : 'loadExpenses()', app.context);
    const actions = list.children[0].children.at(-1).children;
    actions[0].listeners.click();
    assert.equal(form.elements.descripcion.value, 'Original');
    form.elements.descripcion.value = 'Corregido';
    form.listeners.submit({ preventDefault() {}, currentTarget: form });
    await app.context.savePromise;
    assert.equal(calls[1].name, income ? 'cuotas_modificar_otro_ingreso' : 'cuotas_modificar_egreso');
    assert.equal(calls[1].args.p_id, item.id);
    assert.equal(calls[1].args.p_revision, item.revision);
    assert.equal(calls[1].args.p_descripcion, 'Corregido');
    const newActions = list.children[0].children.at(-1).children;
    await newActions[1].listeners.click();
    assert.equal(calls.length, 3);
    app.context.confirm = () => true;
    await newActions[1].listeners.click();
    assert.equal(calls[3].name, income ? 'cuotas_eliminar_otro_ingreso' : 'cuotas_eliminar_egreso');
    assert.equal(calls[3].args.p_revision, item.revision);
  });
}

test('registra los dos tipos de ingreso y muestra la lista separada', async () => {
  const app = setup();
  const form = app.document.querySelector('#other-income-form');
  const calls = [];
  app.context.mockRpc = async (name, args) => {
    calls.push({ name, args });
    if (name === 'cuotas_listar_otros_ingresos') return [
      { id: 3, revision: 1, fecha: '2026-03-01', tipo: 'interes_libreta_ahorro', folio: null, descripcion: 'Interés', monto: 1234 },
      { id: 2, revision: 1, fecha: '2026-02-02', tipo: 'fondo_concursable', folio: null, descripcion: 'Proyecto', monto: 100000 },
      { id: 1, revision: 1, fecha: '2026-01-03', tipo: 'certificado_residencia', folio: '001', descripcion: 'Certificado', monto: 5000 }
    ];
  };
  app.context.mockBusy = (_form, operation) => { app.context.savePromise = operation(); };
  runInContext('session = {}; rpc = mockRpc; withBusy = mockBusy', app.context);
  form.elements.tipo.value = 'certificado_residencia';
  form.listeners.change({ target: { name: 'tipo' } });
  assert.equal(form.elements.folio.required, true);
  form.elements.folio.value = ' 001 ';
  form.elements.fecha.value = '2026-01-03';
  form.elements.descripcion.value = ' Certificado ';
  form.elements.monto.value = '5000';
  form.listeners.submit({ preventDefault() {}, currentTarget: form });
  await app.context.savePromise;
  assert.equal(calls[0].name, 'cuotas_registrar_otro_ingreso');
  assert.equal(calls[0].args.p_folio, '001');
  assert.equal(calls[0].args.p_descripcion, 'Certificado');
  assert.equal(app.document.querySelector('#other-income-status').textContent, '3 ingresos registrados. Total: $106.234.');
  assert.deepEqual(app.document.querySelector('#other-income-list').children.map(row => row.children.map(cell => cell.textContent)), [
    ['1', '01/03/2026', 'Interés Libreta ahorro', '—', 'Interés', '$1.234', 'Vigente', ''],
    ['2', '02/02/2026', 'Fondo Concursable', '—', 'Proyecto', '$100.000', 'Vigente', ''],
    ['3', '03/01/2026', 'Certificado de residencia', '001', 'Certificado', '$5.000', 'Vigente', '']
  ]);
  form.elements.tipo.value = 'fondo_concursable';
  form.elements.folio.value = 'irrelevante';
  form.listeners.change({ target: { name: 'tipo' } });
  assert.equal(form.elements.folio.disabled, true);
  form.elements.fecha.value = '2026-02-02';
  form.elements.descripcion.value = 'Proyecto';
  form.elements.monto.value = '100000';
  form.listeners.submit({ preventDefault() {}, currentTarget: form });
  await app.context.savePromise;
  assert.equal(calls[2].args.p_folio, null);
  form.elements.tipo.value = 'interes_libreta_ahorro';
  form.listeners.change({ target: { name: 'tipo' } });
  assert.equal(form.elements.folio.disabled, true);
  form.elements.fecha.value = '2026-03-01';
  form.elements.descripcion.value = 'Interés';
  form.elements.monto.value = '1234';
  form.listeners.submit({ preventDefault() {}, currentTarget: form });
  await app.context.savePromise;
  assert.equal(calls[4].args.p_tipo, 'interes_libreta_ahorro');
  assert.equal(calls[4].args.p_folio, null);
});

test('registra y muestra un certificado nulo sin sumar ingresos', async () => {
  const app = setup();
  const form = app.document.querySelector('#other-income-form');
  const calls = [];
  app.context.mockRpc = async (name, args) => {
    calls.push({ name, args });
    if (name === 'cuotas_listar_otros_ingresos') return [
      { id: 1, revision: 1, fecha: '2026-01-03', tipo: 'certificado_residencia', folio: '001', descripcion: 'Nulo', monto: 0 }
    ];
  };
  app.context.mockBusy = (_form, operation) => { app.context.savePromise = operation(); };
  runInContext('session = {}; rpc = mockRpc; withBusy = mockBusy', app.context);
  form.elements.tipo.value = 'certificado_residencia';
  form.listeners.change({ target: { name: 'tipo' } });
  assert.equal(form.elements.monto.min, '0');
  form.elements.fecha.value = '2026-01-03';
  form.elements.folio.value = '001';
  form.elements.descripcion.value = 'Nulo';
  form.elements.monto.value = '0';
  form.listeners.submit({ preventDefault() {}, currentTarget: form });
  await app.context.savePromise;
  assert.equal(calls[0].args.p_monto, 0);
  assert.equal(app.document.querySelector('#other-income-list').children[0].children[6].textContent, 'Nulo');
  assert.equal(app.document.querySelector('#other-income-status').textContent, '1 ingreso registrado. Total: $0.');
  app.document.querySelector('#other-income-list').children[0].children.at(-1).children[0].listeners.click();
  assert.equal(form.elements.monto.value, 0);
  form.listeners.submit({ preventDefault() {}, currentTarget: form });
  await app.context.savePromise;
  assert.equal(calls[2].name, 'cuotas_modificar_otro_ingreso');
  assert.equal(calls[2].args.p_monto, 0);
  form.elements.tipo.value = 'fondo_concursable';
  form.listeners.change({ target: { name: 'tipo' } });
  assert.equal(form.elements.monto.min, '1');
});

test('otros ingresos informa errores y descarta cargas antiguas', async () => {
  const app = setup();
  let resolveFirst;
  app.context.mockRpc = () => new Promise(resolve => { resolveFirst = resolve; });
  runInContext('session = {}; rpc = mockRpc', app.context);
  const old = runInContext('loadOtherIncome()', app.context);
  app.context.mockRpc = async () => { throw Object.assign(new Error('No existe'), { code: 'PGRST202' }); };
  runInContext('rpc = mockRpc', app.context);
  await runInContext('loadOtherIncome()', app.context);
  resolveFirst([{ fecha: '2026-01-01', tipo: 'fondo_concursable', descripcion: 'Antiguo', monto: 1000 }]);
  await old;
  assert.match(app.document.querySelector('#other-income-status').textContent, /otros_ingresos.sql/);
  assert.equal(app.document.querySelector('#other-income-list').children.length, 0);
  assert.equal(app.document.querySelector('#other-income-retry').hidden, false);
});

test('muestra la cuota del año actual independientemente del año del tablero', () => {
  const app = setup([]);
  const currentYear = new Date().getFullYear();
  app.document.querySelector('#year').value = String(currentYear - 1);
  app.context.fees = [{ anio: currentYear - 1, monto: 500 }, { anio: currentYear, monto: 1000 }];
  runInContext('renderCurrentFee(fees)', app.context);
  assert.equal(app.document.querySelector('#current-fee').textContent, `Cuota mensual actual (${currentYear}): $1.000.`);
  app.context.fees = [{ anio: currentYear - 1, monto: 500 }];
  runInContext('renderCurrentFee(fees)', app.context);
  assert.equal(app.document.querySelector('#current-fee').textContent, `No se ha configurado la cuota mensual para ${currentYear}.`);
});

test('lista todos los valores por año y actualiza la lista cuando cambian', () => {
  const app = setup([]);
  app.context.fees = [{ anio: 2020, monto: 1000 }, { anio: 2025, monto: 1500 }, { anio: 2023, monto: 1200 }];
  runInContext('renderFeeList(fees)', app.context);
  const list = app.document.querySelector('#fee-list');
  assert.deepEqual(list.children.map(row => row.children.map(item => item.textContent)), [
    ['2025', '$1.500'], ['2023', '$1.200'], ['2020', '$1.000']
  ]);
  assert.equal(app.document.querySelector('#fee-list-table').hidden, false);
  app.context.fees = [{ anio: 2023, monto: 2000 }];
  runInContext('renderFeeList(fees)', app.context);
  assert.deepEqual(list.children.map(row => row.children.map(item => item.textContent)), [['2023', '$2.000']]);
  runInContext('renderFeeList([])', app.context);
  assert.equal(list.children.length, 0);
  assert.equal(app.document.querySelector('#fee-list-table').hidden, true);
  assert.equal(app.document.querySelector('#fee-list-status').textContent, 'No hay valores de cuota registrados.');
});

test('la vista individual aplica pagos vigentes, exención pandemia y saldos parciales', () => {
  const app = setup();
  app.context.neighbor = { id: 1, nombre: 'Ana', inicio: '2018-12-01', no_paga_cuota: false };
  app.context.fees = [{ anio: 2018, monto: 1000 }, { anio: 2021, monto: 1000 }];
  app.context.payments = [
    { comprobante: '123', aplicaciones: [{ mes: '2018-12-01', monto: 1000 }, { mes: '2021-01-01', monto: 400 }] },
    { comprobante: '124', anulado_en: '2021-01-01', aplicaciones: [{ mes: '2021-01-01', monto: 600 }] }
  ];
  const data = runInContext("buildIndividualDues(neighbor, fees, payments, new Date('2021-02-15T12:00:00Z'))", app.context);
  assert.equal(data.configuracion_completa, true);
  assert.equal(data.deuda_hasta_hoy, 1600);
  assert.equal(data.cuotas.length, 27);
  assert.equal(data.cuotas[1].no_cobrado, true);
  assert.equal(data.cuotas[25].pagado, 400);
  assert.deepEqual(Array.from(data.cuotas[25].comprobantes), ['123']);
  app.context.vista = data;
  runInContext("mostrarVistaCuotas(vista, {status: document.querySelector('#history-year-status'), balance: document.querySelector('#history-year-balance'), dues: document.querySelector('#history-year-months')})", app.context);
  assert.equal(app.document.querySelector('#history-year-status').textContent, 'Estado: Pendiente');
  const years = app.document.querySelector('#history-year-months').children;
  assert.deepEqual(years.map(year => year.dataset.year), ['2021', '2020', '2019', '2018']);
  assert.equal(years[0].children[1].children[0].children[2].textContent, 'Debe $600');
});

test('informa cuotas sin configurar y respeta vecinos exentos', () => {
  const app = setup();
  app.context.neighbor = { inicio: '2021-01-01', no_paga_cuota: false };
  const missing = runInContext("buildIndividualDues(neighbor, [], [], new Date('2021-01-05T00:00:00Z'))", app.context);
  assert.equal(missing.configuracion_completa, false);
  assert.equal(missing.cuotas[0].monto, null);
  app.context.neighbor.no_paga_cuota = true;
  const exempt = runInContext("buildIndividualDues(neighbor, [], [], new Date('2021-01-05T00:00:00Z'))", app.context);
  assert.equal(exempt.configuracion_completa, true);
  assert.equal(exempt.deuda_hasta_hoy, 0);
  assert.equal(exempt.cuotas[0].monto, 0);
});

test('muestra solo meses futuros con abonos vigentes sin sumarlos a la deuda', () => {
  const app = setup();
  app.context.neighbor = { inicio: '2025-01-01', no_paga_cuota: false };
  app.context.fees = [{ anio: 2025, monto: 1000 }, { anio: 2026, monto: 1000 }];
  app.context.payments = [
    { comprobante: '100', aplicaciones: [
      { mes: '2025-01-01', monto: 500 }, { mes: '2025-03-01', monto: 1000 },
      { mes: '2026-02-01', monto: 400 }, { mes: '2027-01-01', monto: 200 }
    ] },
    { comprobante: '101', anulado_en: '2025-01-01', aplicaciones: [{ mes: '2026-01-01', monto: 1000 }] }
  ];
  const data = runInContext("buildIndividualDues(neighbor, fees, payments, new Date('2025-01-15T12:00:00Z'))", app.context);
  assert.equal(data.deuda_hasta_hoy, 500);
  assert.equal(data.configuracion_completa, true);
  assert.deepEqual(Array.from(data.cuotas, due => due.mes), ['2025-01-01', '2025-03-01', '2026-02-01', '2027-01-01']);
  app.context.vista = data;
  runInContext("mostrarVistaCuotas(vista, {status: document.querySelector('#history-year-status'), balance: document.querySelector('#history-year-balance'), dues: document.querySelector('#history-year-months')})", app.context);
  const years = app.document.querySelector('#history-year-months').children;
  const unknown = years[0].children[1].children[0];
  assert.equal(unknown.children[2].textContent, 'Sin configurar');
  assert.equal(unknown.children[3].textContent, 'Abonado $200');
  const partial = years[1].children[1].children[0];
  assert.equal(partial.children[2].textContent, 'Abono anticipado');
  assert.equal(partial.children[3].textContent, 'Abonado $400 de $1.000');
  assert.notEqual(partial.className, 'dues-month overdue');
  assert.equal(years[2].children[1].children[1].children[2].textContent, 'Pagada anticipadamente');
});

test('la vista individual descarta respuestas obsoletas al cambiar de vecino', async () => {
  const app = setup();
  let resolveFirst;
  app.context.mockRpc = (name, args) => name === 'cuotas_datos'
    ? Promise.resolve({ vecinos: [{ id: 1, nombre: 'Ana', inicio: '2024-01-01' }, { id: 2, nombre: 'Luis', inicio: '2025-02-01' }], aranceles: [] })
    : args.p_vecino === 1 ? new Promise(resolve => { resolveFirst = resolve; }) : Promise.resolve([]);
  runInContext('session = {}; rpc = mockRpc', app.context);
  const first = runInContext('loadHistoryYear()', app.context);
  app.document.querySelector('#history-year-neighbor').value = '2';
  await runInContext('loadHistoryYear()', app.context);
  const status = app.document.querySelector('#history-year-status').textContent;
  assert.match(app.document.querySelector('#history-year-enrollment').textContent, /Febrero 2025/);
  resolveFirst([]);
  await first;
  assert.equal(app.document.querySelector('#history-year-status').textContent, status);
  assert.match(app.document.querySelector('#history-year-enrollment').textContent, /Febrero 2025/);
});

test('carga el historial de un vecino y muestra su estado individual', async () => {
  const app = setup();
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  app.context.mockRpc = async name => name === 'cuotas_datos'
    ? { vecinos: [{ id: 1, nombre: 'Ana', inicio: `${year}-${month}-01`, no_paga_cuota: false }], aranceles: [{ anio: year, monto: 1000 }] }
    : [{ comprobante: '008', aplicaciones: [{ mes: `${year}-${month}-01`, monto: 400 }] }];
  app.document.querySelector('#year').value = String(year);
  runInContext('session = {}; rpc = mockRpc', app.context);
  await runInContext('loadHistoryYear()', app.context);
  assert.equal(app.document.querySelector('#history-year-enrollment').textContent,
    `Inscripción : ${['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'][Number(month) - 1]} ${year}`);
  assert.equal(app.document.querySelector('#history-year-status').textContent, 'Estado: Pendiente');
  assert.match(app.document.querySelector('#history-year-balance').textContent, /\$600/);
  const card = app.document.querySelector('#history-year-months').children[0].children[1].children[0];
  assert.equal(card.children[1].textContent, 'N.º 008');
  assert.equal(card.children[2].textContent, 'Debe $600');
  app.context.mockRpc = async () => { throw new Error('Conexión perdida'); };
  runInContext('rpc = mockRpc', app.context);
  await runInContext('loadHistoryYear()', app.context);
  assert.match(app.document.querySelector('#history-year-status').textContent, /Conexión perdida/);
  assert.equal(app.document.querySelector('#history-year-enrollment').textContent, '');
  assert.equal(app.document.querySelector('#history-year-months').children.length, 0);
});

test('la vista general muestra cada comprobante vigente y deja en blanco las fechas desconocidas', () => {
  const app = setup([]);
  app.context.overview = {
    snapshot: [{ id: 1, nombre: 'Vecino 1' }, { id: 2, nombre: 'Vecino 2', no_paga_cuota: true }],
    paymentsByNeighbor: new Map([
      ['1', [
        { comprobante: '433', fecha: '2025-02-03', aplicaciones: [{ mes: '2025-01-01', monto: 1000 }, { mes: '2025-02-01', monto: 1000 }, { mes: '2024-01-01', monto: 1200 }] },
        { comprobante: '123', fecha: null, aplicaciones: [{ mes: '2025-01-01', monto: 500 }] },
        { comprobante: 'anulado', fecha: '2025-01-01', anulado_en: '2025-03-01', aplicaciones: [{ mes: '2025-01-01', monto: 1000 }] }
      ]],
      ['2', [{ comprobante: null, fecha: null, aplicaciones: [{ mes: '2025-12-01', monto: 1000 }] }]]
    ])
  };
  runInContext('historyOverviewPayments = overview', app.context);
  app.document.querySelector('#history-overview-year').value = '2025';
  runInContext('renderHistoryOverview()', app.context);
  const rows = app.document.querySelector('#history-overview-rows').children;
  const exportRows = runInContext("overviewRows('2025')", app.context);
  assert.deepEqual(exportRows[0].months[0].map(payment => payment.comprobante).join(','), '433,123');
  assert.equal(exportRows[0].months[2].length, 0);
  assert.equal(rows.length, 2);
  assert.equal(app.document.querySelector('#history-overview-total').textContent, 'Monto recaudado aplicado a cuotas de 2025: $3.500.');
  assert.equal(rows[0].children.length, 13);
  assert.equal(rows[0].children[0].textContent, 'Vecino 1');
  assert.deepEqual(rows[0].children[1].children.map(entry => entry.children.map(item => item.textContent)), [
    ['433', '03/02/2025'], ['123', '']
  ]);
  assert.deepEqual(rows[0].children[2].children[0].children.map(item => item.textContent), ['433', '03/02/2025']);
  assert.equal(rows[0].children[3].children.length, 0);
  assert.equal(rows[1].children[0].children[0].textContent, 'No paga cuota');
  assert.deepEqual(rows[1].children[12].children[0].children.map(item => item.textContent), ['Sin comprobante', '']);
  app.document.querySelector('#history-overview-year').value = '2024';
  runInContext('renderHistoryOverview()', app.context);
  const updated = app.document.querySelector('#history-overview-rows').children;
  assert.equal(updated[0].children[1].children[0].children[0].textContent, '433');
  assert.equal(updated[0].children[2].children.length, 0);
  assert.equal(app.document.querySelector('#history-overview-total').textContent, 'Monto recaudado aplicado a cuotas de 2024: $1.200.');
  app.document.querySelector('#history-overview-year').value = '2023';
  runInContext('renderHistoryOverview()', app.context);
  assert.equal(app.document.querySelector('#history-overview-total').textContent, 'Monto recaudado aplicado a cuotas de 2023: $0.');
  runInContext('clearHistoryOverview()', app.context);
  assert.equal(app.document.querySelector('#history-overview-total').textContent, '');
});

test('el comprobante sin fecha abre el diálogo de edición con su pago exacto', () => {
  const app = setup([]);
  app.context.overview = {
    snapshot: [{ id: 1, nombre: 'Ana' }],
    paymentsByNeighbor: new Map([['1', [
      { id: 12, comprobante: '008', fecha: null, monto: 1000, aplicaciones: [{ mes: '2025-01-01', monto: 1000 }] },
      { id: 13, comprobante: '008', fecha: '2025-02-01', monto: 500, aplicaciones: [{ mes: '2025-01-01', monto: 500 }] }
    ]]])
  };
  runInContext('session = {}; historyOverviewPayments = overview', app.context);
  app.document.querySelector('#history-overview-year').value = '2025';
  runInContext('renderHistoryOverview()', app.context);
  const entries = app.document.querySelector('#history-overview-rows').children[0].children[1].children;
  assert.equal(typeof entries[0].children[0].listeners.click, 'function');
  assert.equal(entries[1].children[0].listeners.click, undefined);
  entries[0].children[0].listeners.click();
  assert.equal(app.document.querySelector('#receipt-date-dialog').open, true);
  assert.match(app.document.querySelector('#receipt-date-description').textContent, /008.*Ana.*#12/);
  assert.equal(runInContext('editingReceiptDate.pago.id', app.context), 12);
});

test('pagos por mes usa fecha del pago y suma una sola vez, omitiendo anulados y sin fecha', async () => {
  const app = setup([]);
  app.context.neighborList = [{ id: 1, nombre: 'Ana' }, { id: 2, nombre: 'Luis' }];
  app.context.mockRpc = async (_, args) => args.p_vecino === 1 ? [
    { id: 1, comprobante: '001', fecha: '2025-04-03', monto: 9000, aplicaciones: [{ mes: '2024-01-01' }, { mes: '2024-02-01' }] },
    { id: 2, comprobante: '2', fecha: '2025-04-04', monto: 600, anulado_en: '2025-05-01', aplicaciones: [] },
    { id: 3, comprobante: '3', fecha: null, monto: 1000, aplicaciones: [{ mes: '2025-04-01' }] },
    { id: 4, comprobante: '4', fecha: '2025-05-01', monto: 700, aplicaciones: [] }
  ] : [{ id: 5, comprobante: null, fecha: '2025-04-02', monto: 500, aplicaciones: [] }];
  runInContext('session = {}; neighbors = neighborList; rpc = mockRpc', app.context);
  await runInContext('openMonthlyPayments()', app.context);
  const form = app.document.querySelector('#monthly-payments-form');
  form.elements.anio.value = '2025';
  form.elements.mes.value = '04';
  runInContext('renderMonthlyPayments()', app.context);
  assert.equal(app.document.querySelector('#monthly-payments-status').textContent, '2 pagos. Total de ingresos: $9.500.');
  assert.deepEqual(Array.from(runInContext("monthlyPaymentRows('2025','04')", app.context), x => x.pago.id), [5, 1]);
  form.elements.mes.value = '06';
  runInContext('renderMonthlyPayments()', app.context);
  assert.equal(app.document.querySelector('#monthly-payments-status').textContent, '0 pagos. Total de ingresos: $0.');
});

test('cerrar el informe mensual descarta una carga pendiente', async () => {
  const app = setup([]);
  let resolve;
  app.context.mockRpc = () => new Promise(done => { resolve = done; });
  runInContext('session = {}; rpc = mockRpc', app.context);
  const loading = runInContext('openMonthlyPayments()', app.context);
  runInContext('clearMonthlyPayments()', app.context);
  resolve([{ id: 1, fecha: '2025-04-01', monto: 1000 }]);
  await loading;
  assert.equal(runInContext('monthlyPayments', app.context), null);
});

test('descarga el informe del mes seleccionado solo con pagos vigentes y fechados', async () => {
  const app = setup();
  app.context.neighborList = [{ id: 1, nombre: 'Ana' }];
  app.context.mockRpc = async () => [
    { id: 1, fecha: '2026-01-03', comprobante: '001', monto: 12000 },
    { id: 2, fecha: '2026-01-04', comprobante: '2', monto: 1000, anulado_en: '2026-01-05' },
    { id: 3, fecha: null, comprobante: '3', monto: 2000 },
    { id: 4, fecha: '2026-02-01', comprobante: '4', monto: 3000 }
  ];
  app.context.ExportarVecinos = { crearInformePagosMes: async (...args) => { app.context.informe = args; return new Uint8Array(); } };
  app.context.URL = { createObjectURL: () => 'blob:test', revokeObjectURL() {} };
  app.context.Blob = Blob;
  app.context.setTimeout = () => {};
  app.document.createElement = () => ({ click() { app.context.descarga = this.download; } });
  runInContext('session = {}; neighbors = neighborList; rpc = mockRpc', app.context);
  await runInContext('openMonthlyPayments()', app.context);
  const form = app.document.querySelector('#monthly-payments-form');
  form.elements.anio.value = '2026';
  form.elements.mes.value = '01';
  form.reportValidity = () => true;
  runInContext('renderMonthlyPayments()', app.context);
  assert.equal(app.document.querySelector('#monthly-report-download').disabled, false);
  await app.document.querySelector('#monthly-report-download').listeners.click();
  assert.deepEqual(Array.from(app.context.informe[0], row => [row.fecha, row.comprobante, row.vecino, row.monto]),
    [['03/01/2026', '001', 'Ana', 12000]]);
  assert.deepEqual(app.context.informe.slice(1), ['2026', '01']);
  assert.equal(app.context.descarga, 'informe-tesoreria-2026-01.xlsx');
  assert.equal(app.document.querySelector('#monthly-payments-status').textContent, '1 pago. Total de ingresos: $12.000.');
  form.elements.mes.value = '';
  runInContext('renderMonthlyPayments()', app.context);
  assert.equal(app.document.querySelector('#monthly-report-download').disabled, true);
});

test('la carga general limita consultas, ignora respuestas antiguas y permite reintentar', async () => {
  const app = setup([]);
  app.context.neighborList = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, nombre: `Vecino ${i + 1}` }));
  const pending = [];
  app.context.mockRpc = (_, args) => new Promise((resolve, reject) => pending.push({ id: args.p_vecino, resolve, reject }));
  runInContext('neighbors = neighborList; session = {}; rpc = mockRpc', app.context);
  const first = runInContext('loadHistoryOverview()', app.context);
  assert.equal(pending.length, 6);
  pending[0].resolve([]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(pending.length, 7);
  runInContext('clearHistoryOverview()', app.context);
  for (const request of pending) request.resolve([]);
  await first;
  assert.equal(app.document.querySelector('#history-overview-rows').children.length, 0);
  const second = runInContext('loadHistoryOverview()', app.context);
  pending[7].reject(new Error('Conexión perdida'));
  await second;
  assert.match(app.document.querySelector('#history-overview-status').textContent, /Conexión perdida/);
  assert.equal(app.document.querySelector('#history-overview-retry').hidden, false);
  const third = runInContext('loadHistoryOverview()', app.context);
  for (let i = 13; i < 19; i++) pending[i].resolve([]);
  await new Promise(resolve => setImmediate(resolve));
  for (const request of pending.slice(19)) request.resolve([]);
  await third;
  assert.equal(app.document.querySelector('#history-overview-rows').children.length, 8);
  assert.equal(app.document.querySelector('#history-overview-retry').hidden, true);
});

test('busca comprobantes entre todos los vecinos y años, incluidos los anulados', async () => {
  const app = setup([]);
  app.context.neighborList = [{ id: 1, nombre: 'Ana' }, { id: 2, nombre: 'Pedro' }];
  app.context.mockRpc = async (_, args) => args.p_vecino === 1 ? [
    { id: 1, comprobante: 'AB-123', fecha: null, monto: 1000, aplicaciones: [{ mes: '2021-01-01', monto: 1000 }] },
    { id: 2, comprobante: null, fecha: null, monto: 1000, aplicaciones: [] }
  ] : [
    { id: 3, comprobante: 'ab-123', fecha: '2025-03-04', monto: 500, anulado_en: '2025-04-01', motivo_anulacion: 'Error', aplicaciones: [] }
  ];
  runInContext("neighbors = neighborList; session = {}; rpc = mockRpc; historyReceiptQuery = 'Ab-12'", app.context);
  await runInContext('loadHistoryReceipt()', app.context);
  const rows = app.document.querySelector('#payments').children;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].children[0].textContent, 'Ana');
  assert.equal(rows[0].children[1].textContent, '');
  assert.equal(rows[0].children[2].textContent, 'AB-123');
  assert.equal(rows[1].children[0].textContent, 'Pedro');
  assert.equal(rows[1].children[5].textContent, 'Anulado: Error');
  assert.equal(rows[1].children[6].children.length, 0);
  assert.match(app.document.querySelector('#history-status').textContent, /2 pagos encontrados/);
  runInContext("historyReceiptQuery = 'sin coincidencia'", app.context);
  await runInContext('loadHistoryReceipt()', app.context);
  assert.equal(app.document.querySelector('#payments').children.length, 0);
  assert.match(app.document.querySelector('#history-status').textContent, /No se encontraron pagos/);
});

test('descarta respuestas antiguas y muestra errores al buscar comprobantes', async () => {
  const app = setup([]);
  let resolveFirst;
  app.context.mockRpc = () => new Promise(resolve => { resolveFirst = resolve; });
  runInContext("session = {}; rpc = mockRpc; historyReceiptQuery = '123'", app.context);
  const first = runInContext('loadHistoryReceipt()', app.context);
  runInContext('historyVersion++', app.context);
  resolveFirst([{ comprobante: '123', monto: 1000, aplicaciones: [] }]);
  await first;
  assert.equal(app.document.querySelector('#payments').children.length, 0);
  app.context.mockFailure = async () => { throw new Error('Conexión perdida'); };
  runInContext('rpc = mockFailure', app.context);
  await runInContext('loadHistoryReceipt()', app.context);
  assert.match(app.document.querySelector('#history-status').textContent, /Conexión perdida/);
  assert.equal(app.document.querySelector('#payments').children.length, 0);
});

test('la búsqueda para modificar distingue comprobantes repetidos y pagos anulados', async () => {
  const app = setup([]);
  app.context.neighborList = [{ id: 1, nombre: 'Ana' }, { id: 2, nombre: 'Pedro' }];
  app.context.mockRpc = async (_, args) => args.p_vecino === 1
    ? [{ id: 10, comprobante: '123', fecha: null, monto: 1000, aplicaciones: [] }]
    : [{ id: 11, comprobante: '123', fecha: '2025-01-02', monto: 2000, anulado_en: '2025-02-01', aplicaciones: [] }];
  runInContext("neighbors = neighborList; session = {}; rpc = mockRpc; paymentEditQuery = '123'", app.context);
  await runInContext('searchPaymentEdit()', app.context);
  const results = app.document.querySelector('#payment-edit-results').children;
  assert.equal(results.length, 2);
  assert.match(results[0].children[0].textContent, /Ana.*Pago #10/);
  assert.equal(results[0].children.length, 2);
  assert.match(results[1].children[0].textContent, /Pedro.*Pago #11.*Anulado/);
  assert.equal(results[1].children.length, 1);
});

test('el portal del vecino deja en blanco las fechas ausentes y conserva las registradas', async () => {
  const elements = new Map();
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, new Element());
      return elements.get(selector);
    },
    createElement() { return new Element(); }
  };
  const context = createContext({ document, Option: Element });
  runInContext(readFileSync(new URL('../vista-cuotas.js', import.meta.url), 'utf8'), context);
  runInContext(readFileSync(new URL('../vecino.js', import.meta.url), 'utf8'), context);
  context.testData = {
    anio_inicio: 2024, anio_actual: 2025, mes_actual: '2025-03-01', vecino: { nombre: 'Vecino' },
    configuracion_completa: true, deuda_hasta_hoy: 500,
    cuotas: [
      { mes: '2019-12-01', monto: 0, pagado: 500, comprobantes: ['100'], no_cobrado: true },
      { mes: '2020-01-01', monto: 0, pagado: 0, no_cobrado: true },
      { mes: '2024-12-01', monto: 1000, pagado: 1000, comprobantes: ['411'] },
      { mes: '2025-01-01', monto: 1000, pagado: 500, comprobantes: ['433', '434'] },
      { mes: '2025-02-01', monto: 1000, pagado: 0 },
      { mes: '2025-03-01', monto: null, pagado: 0 },
      { mes: '2026-01-01', monto: 1000, pagado: 1000, comprobantes: ['500'] }
    ],
    pagos: [
      { fecha: null, comprobante: '1', monto: 1000, aplicaciones: [] },
      { fecha: '2025-03-04', comprobante: '2', monto: 1000, aplicaciones: [] }
    ]
  };
  runInContext('session = {}; request = async () => testData', context);
  await runInContext('loadYear(2025, session)', context);
  const rows = document.querySelector('#payments').children;
  assert.equal(rows[0].children[0].textContent, '');
  assert.equal(rows[1].children[0].textContent, '04/03/2025');
  assert.equal(context.testData.pagos[0].fecha, null);
  const years = document.querySelector('#dues').children;
  assert.deepEqual(years.map(year => year.dataset.year), ['2026', '2025', '2024', '2020', '2019']);
  assert.equal(years[0].children[1].children[0].children[2].textContent, 'Pagada anticipadamente');
  assert.equal(years[1].children[0].textContent, '2025');
  assert.equal(years[3].children[0].textContent, '2020 (Sin Cobro por Pandemia Acuerdo a asamblea)');
  assert.equal(years[4].children[0].textContent, '2019 (Sin Cobro por Pandemia Acuerdo a asamblea)');
  const months = years[1].children[1].children;
  assert.equal(months[0].children[1].textContent, 'N.º 433, 434');
  assert.equal(months[0].children[2].textContent, 'Debe $500');
  assert.equal(months[0].children[3].textContent, 'Abonado $500');
  assert.equal(months[0].className, 'dues-month overdue');
  assert.equal(months[1].children[1].textContent, 'Debe $1.000');
  assert.equal(months[1].className, 'dues-month overdue');
  assert.equal(months[2].children[1].textContent, 'Sin configurar');
  assert.equal(months[2].className, 'dues-month unconfigured');
  const previousYearPaidMonth = years[2].children[1].children[0];
  assert.equal(previousYearPaidMonth.children[1].textContent, 'N.º 411');
  assert.equal(previousYearPaidMonth.children[2].textContent, 'Pagada');
  const pandemicMonth = years[4].children[1].children[0];
  assert.equal(pandemicMonth.className, 'dues-month not-charged');
  assert.equal(pandemicMonth.children[1].textContent, 'N.º 100');
  assert.equal(pandemicMonth.children[2].textContent, 'No cobrado');
  assert.equal(pandemicMonth.children[3].textContent, 'Pagado $500');
});
