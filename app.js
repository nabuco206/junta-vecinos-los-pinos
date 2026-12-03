'use strict';

const SUPABASE_URL = 'https://xzjootgfnstlxxdumhsl.supabase.co';
const SUPABASE_KEY = 'sb_publishable_4xGqOhRfPpMpyAUbgjuOUQ_QxYwdWo1';
const $ = (selector) => document.querySelector(selector);
const message = $('#message');
const yearInput = $('#year');
const money = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
let session = null;
let refreshPromise = null;
let loadVersion = 0;
let editingNeighbor = null;
let neighbors = [];
let neighborSort = { key: 'nombre', direction: 'asc' };
let historyVersion = 0;
let historyReceiptQuery = '';
let historyYearVersion = 0;
let historyOverviewVersion = 0;
let historyOverviewPayments = null;
let historyOverviewLoading = false;
let receiptsVersion = 0;
let receipts = null;
let receiptSort = { key: 'comprobante', direction: 'asc' };
let receiptsExporting = false;
let editingReceiptDate = null;
let savingReceiptDate = false;
let monthlyPaymentsVersion = 0;
let monthlyPayments = null;
let monthlyExporting = false;
let otherIncomeVersion = 0;
let otherIncomeAuthVersion = 0;
let expensesVersion = 0;
let expensesAuthVersion = 0;
let otherIncomes = null;
let expenses = null;
let incomePage = 1;
const incomePageSize = 20;
let incomeSort = { key: 'fecha', direction: 'desc' };
let expenseSort = { key: 'fecha', direction: 'desc' };
let editingIncome = null;
let editingExpense = null;
let paymentEditVersion = 0;
let paymentEditQuery = '';
let editingPayment = null;
let paymentCalculationVersion = 0;
let paymentCalculationTimer = null;
let paymentAutomatic = null;
let paymentCalculationPending = false;
let paymentCalculationFailed = false;
const overviewFirstYear = 2014;
const overviewLastYear = 2027;

function defaultOverviewYear() {
  return String(Math.min(overviewLastYear, Math.max(overviewFirstYear, new Date().getFullYear())));
}

function showMessage(text, error = false) {
  message.textContent = text;
  message.classList.toggle('error', error);
  message.hidden = false;
}

function setAuthenticated(authenticated) {
  $('#login-section').hidden = authenticated;
  $('#app').hidden = !authenticated;
  $('#logout').hidden = !authenticated;
  if (!authenticated) {
    loadVersion++;
    showView('dashboard');
    $('#portal-password-form').reset();
    resetNeighborForm();
    $('#neighbors-list').replaceChildren();
    $('#neighbors-empty').hidden = true;
    $('#payments').replaceChildren();
    neighbors = [];
    historyVersion++;
    $('#history-search').value = '';
    $('#history-receipt-search').value = '';
    historyReceiptQuery = '';
    setHistoryReceiptMode(false);
    $('#history-neighbor').replaceChildren(new Option('Selecciona un vecino', ''));
    $('#history-status').textContent = 'Selecciona un vecino para ver sus pagos.';
    historyYearVersion++;
    $('#history-year-search').value = '';
    $('#history-year-neighbor').replaceChildren(new Option('Selecciona un vecino', ''));
    $('#history-year-enrollment').textContent = '';
    $('#history-year-status').textContent = 'Selecciona un vecino para ver sus pagos.';
    $('#history-year-status').classList.toggle('overdue', false);
    $('#history-year-balance').textContent = '';
    $('#history-year-months').replaceChildren();
    clearHistoryOverview();
    clearReceipts();
    clearMonthlyPayments();
    $('#history-overview-year').value = defaultOverviewYear();
    $('#payment-form').elements.vecino.replaceChildren();
    paymentEditVersion++;
    paymentEditQuery = '';
    $('#payment-edit-search').value = '';
    $('#payment-edit-search-status').textContent = '';
    $('#payment-edit-results').replaceChildren();
    resetPaymentEdit();
    $('#current-fee').textContent = '';
    $('#fee-list').replaceChildren();
    $('#fee-list-table').hidden = true;
    $('#fee-list-status').textContent = '';
    otherIncomeVersion++;
    otherIncomeAuthVersion++;
    otherIncomes = null;
    incomePage = 1;
    resetMovementEdit('income');
    $('#other-income-list').replaceChildren();
    $('#other-income-table').hidden = true;
    $('#other-income-pagination').hidden = true;
    $('#other-income-page-status').textContent = '';
    $('#other-income-status').textContent = '';
    $('#other-income-retry').hidden = true;
    expensesVersion++;
    expensesAuthVersion++;
    expenses = null;
    resetMovementEdit('expense');
    $('#expenses-list').replaceChildren();
    $('#expenses-table').hidden = true;
    $('#expenses-status').textContent = '';
    $('#expenses-retry').hidden = true;
    $('#export-cuotas-status').textContent = '';
    $('#summary-neighbors').textContent = '—';
    $('#summary-paid').textContent = '—';
    $('#summary-debt').textContent = '—';
    $('#summary-info').textContent = '';
  }
}

function clearHistoryOverview() {
  historyOverviewVersion++;
  historyOverviewPayments = null;
  historyOverviewLoading = false;
  $('#history-overview-rows').replaceChildren();
  $('#history-overview-status').textContent = '';
  $('#history-overview-total').textContent = '';
  $('#history-overview-retry').hidden = true;
}

function overviewRows(year) {
  const { snapshot, paymentsByNeighbor } = historyOverviewPayments;
  return snapshot.map(neighbor => {
    const months = Array.from({ length: 12 }, () => []);
    let total = 0;
    for (const payment of paymentsByNeighbor.get(String(neighbor.id))) {
      if (payment.anulado_en) continue;
      for (const application of payment.aplicaciones) {
        if (application.mes.slice(0, 4) === year) {
          months[Number(application.mes.slice(5, 7)) - 1].push(payment);
          total += Number(application.monto);
        }
      }
    }
    return { neighbor, months, total };
  });
}

function renderHistoryOverview() {
  const rows = $('#history-overview-rows');
  rows.replaceChildren();
  if (!historyOverviewPayments) return;
  const year = $('#history-overview-year').value;
  const overview = overviewRows(year);
  for (const { neighbor, months } of overview) {
    const row = document.createElement('tr');
    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = neighbor.nombre;
    if (neighbor.no_paga_cuota) {
      const exempt = document.createElement('small');
      exempt.textContent = 'No paga cuota';
      name.append(exempt);
    }
    row.append(name);
    for (const payments of months) {
      const month = cell(row, '');
      for (const payment of payments) {
        const entry = document.createElement('div');
        entry.className = 'history-overview-entry';
        const receipt = document.createElement(!payment.fecha && payment.comprobante ? 'button' : 'span');
        receipt.textContent = payment.comprobante || 'Sin comprobante';
        if (!payment.fecha && payment.comprobante) {
          receipt.type = 'button';
          receipt.className = 'history-overview-date-link';
          receipt.setAttribute('aria-label', `Ingresar fecha del comprobante ${payment.comprobante} de ${neighbor.nombre}, pago ${payment.id}`);
          receipt.addEventListener('click', () => openReceiptDate({
            comprobante: payment.comprobante, vecino: neighbor.nombre, pago: payment
          }));
        }
        const date = document.createElement('small');
        date.textContent = payment.fecha ? payment.fecha.split('-').reverse().join('/') : '';
        entry.append(receipt, date);
        month.append(entry);
      }
    }
    rows.append(row);
  }
  const count = historyOverviewPayments.snapshot.length;
  $('#history-overview-status').textContent = count
    ? `Pagos aplicados a ${year} para ${count} vecinos.`
    : 'No hay vecinos registrados.';
  const total = overview.reduce((sum, item) => sum + item.total, 0);
  $('#history-overview-total').textContent = `Monto recaudado aplicado a cuotas de ${year}: ${money.format(total)}.`;
}

async function loadHistoryOverview() {
  const version = ++historyOverviewVersion;
  const activeSession = session;
  if (!activeSession) return;
  historyOverviewPayments = null;
  historyOverviewLoading = true;
  $('#history-overview-rows').replaceChildren();
  $('#history-overview-total').textContent = '';
  $('#history-overview-status').textContent = 'Cargando historial general…';
  $('#history-overview-retry').hidden = true;
  const snapshot = [...neighbors];
  try {
    const payments = await fetchNeighborHistories(snapshot, () => version === historyOverviewVersion && session === activeSession);
    if (version !== historyOverviewVersion || session !== activeSession) return;
    historyOverviewLoading = false;
    historyOverviewPayments = { snapshot, paymentsByNeighbor: payments };
    renderHistoryOverview();
  } catch (error) {
    if (version !== historyOverviewVersion || session !== activeSession) return;
    historyOverviewVersion++;
    historyOverviewLoading = false;
    $('#history-overview-status').textContent = error.code === 'PGRST202'
      ? 'Para habilitar el historial, ejecuta supabase/historial_vecino.sql en Supabase.'
      : `No se pudo cargar el historial general: ${error.message}`;
    $('#history-overview-retry').hidden = false;
  }
}

async function fetchNeighborHistories(snapshot, isCurrent) {
  const payments = new Map();
  let next = 0;
  async function worker() {
    while (next < snapshot.length && isCurrent()) {
      const neighbor = snapshot[next++];
      const data = await rpc('cuotas_historial_vecino', { p_vecino: Number(neighbor.id) });
      payments.set(String(neighbor.id), data);
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, snapshot.length) }, worker));
  return payments;
}

function clearReceipts() {
  receiptsVersion++;
  receipts = null;
  $('#receipts-list').replaceChildren();
  $('#receipts-status').textContent = '';
  $('#export-receipts').disabled = true;
  $('#receipts-duplicates').disabled = true;
  const dialog = $('#receipts-duplicates-dialog');
  if (dialog.open) dialog.close();
  const dateDialog = $('#receipt-date-dialog');
  if (dateDialog.open) dateDialog.close();
  editingReceiptDate = null;
  $('#receipts-duplicates-list').replaceChildren();
  $('#receipts-duplicates-status').textContent = '';
}

async function loadReceipts() {
  const activeSession = session;
  if (!activeSession) return;
  clearReceipts();
  const version = receiptsVersion;
  $('#receipts-status').textContent = 'Cargando comprobantes…';
  const snapshot = [...neighbors];
  try {
    const histories = await fetchNeighborHistories(snapshot, () => version === receiptsVersion && session === activeSession);
    if (version !== receiptsVersion || session !== activeSession) return;
    const rows = [];
    for (const neighbor of snapshot) {
      for (const payment of histories.get(String(neighbor.id))) {
        if (!payment.comprobante || !payment.comprobante.trim()) continue;
        rows.push({
          comprobante: payment.comprobante, vecino: neighbor.nombre, vecinoId: String(neighbor.id),
          fecha: payment.fecha ? payment.fecha.split('-').reverse().join('/') : '',
          monto: Number(payment.monto), estado: payment.anulado_en ? 'Anulado' : 'Registrado',
          pago: payment
        });
      }
    }
    receipts = rows;
    renderReceipts();
    $('#receipts-status').textContent = rows.length ? `${rows.length} ${rows.length === 1 ? 'pago con comprobante' : 'pagos con comprobante'}.` : 'No hay comprobantes registrados.';
    $('#export-receipts').disabled = !rows.length || receiptsExporting;
    $('#receipts-duplicates').disabled = false;
  } catch (error) {
    if (version !== receiptsVersion || session !== activeSession) return;
    $('#receipts-status').textContent = error.code === 'PGRST202'
      ? 'Para habilitar el historial, ejecuta supabase/historial_vecino.sql en Supabase.'
      : `No se pudieron cargar los comprobantes: ${error.message}`;
  }
}

function sortReceiptRows(items, key, direction) {
  const collator = new Intl.Collator('es-CL', { numeric: true, sensitivity: 'base' });
  const multiplier = direction === 'desc' ? -1 : 1;
  return [...items].sort((a, b) => {
    if (key === 'fecha') {
      const left = a.pago.fecha;
      const right = b.pago.fecha;
      if (!left || !right) return left ? -1 : right ? 1 : 0;
      return collator.compare(left, right) * multiplier;
    }
    if (key === 'monto') return (a.monto - b.monto) * multiplier;
    return collator.compare(a[key], b[key]) * multiplier;
  });
}

function renderReceipts() {
  if (!receipts) return;
  receipts = sortReceiptRows(receipts, receiptSort.key, receiptSort.direction);
  const list = $('#receipts-list');
  list.replaceChildren();
  for (const item of receipts) {
    const row = document.createElement('tr');
    for (const value of [item.comprobante, item.vecino, item.fecha, money.format(item.monto), item.estado]) cell(row, value);
    const action = cell(row, '');
    if (!item.pago.anulado_en) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'outline';
      button.textContent = item.pago.fecha ? 'Modificar fecha' : 'Ingresar fecha';
      button.setAttribute('aria-label', `${button.textContent} del comprobante ${item.comprobante} de ${item.vecino}, pago ${item.pago.id}`);
      button.addEventListener('click', () => openReceiptDate(item));
      action.append(button);
    }
    list.append(row);
  }
  for (const header of document.querySelectorAll('#receipts-sort-headers th[aria-sort]')) {
    const button = header.querySelector('[data-receipt-sort]');
    const active = button.dataset.receiptSort === receiptSort.key;
    header.setAttribute('aria-sort', active ? (receiptSort.direction === 'asc' ? 'ascending' : 'descending') : 'none');
  }
}

function sortReceiptsBy(key) {
  if (receiptSort.key === key) receiptSort.direction = receiptSort.direction === 'asc' ? 'desc' : 'asc';
  else receiptSort = { key, direction: 'asc' };
  renderReceipts();
}

function openReceiptDate(item) {
  if (!session || savingReceiptDate) return;
  editingReceiptDate = item;
  $('#receipt-date-description').textContent = `Comprobante ${item.comprobante} · ${item.vecino} · Pago #${item.pago.id}`;
  $('#receipt-date-form').elements.fecha.value = item.pago.fecha || '';
  $('#receipt-date-error').hidden = true;
  $('#receipt-date-dialog').showModal();
}

async function saveReceiptDate(form) {
  const item = editingReceiptDate;
  const activeSession = session;
  if (!item || !activeSession || savingReceiptDate) return;
  const payment = item.pago;
  const applications = payment.aplicaciones.map(application => ({ mes: application.mes, monto: Number(application.monto) }));
  const original = { fecha: payment.fecha, monto: Number(payment.monto), aplicaciones: applications };
  const submit = form.querySelector('button[type="submit"]');
  const cancel = $('#receipt-date-cancel');
  savingReceiptDate = true;
  submit.disabled = true;
  cancel.disabled = true;
  $('#receipt-date-error').hidden = true;
  try {
    try {
      await rpc('cuotas_editar_pago', {
        p_pago: Number(payment.id), p_fecha: form.elements.fecha.value,
        p_monto: original.monto, p_aplicaciones: applications, p_original: original
      });
    } catch (error) {
      if (error.code === 'PGRST202') throw new Error('Para modificar pagos, ejecuta supabase/editar_pago.sql en Supabase.');
      throw error;
    }
    if (session !== activeSession) return;
    if ($('#receipt-date-dialog').open) $('#receipt-date-dialog').close();
    editingReceiptDate = null;
    await updateAfterSave('Fecha del pago guardada.');
  } catch (error) {
    if (session === activeSession && editingReceiptDate === item) {
      $('#receipt-date-error').textContent = error.message;
      $('#receipt-date-error').hidden = false;
    }
  } finally {
    savingReceiptDate = false;
    submit.disabled = false;
    cancel.disabled = false;
  }
}

function showDuplicateReceipts() {
  if (!session || !receipts) return;
  const activeReceipts = receipts.filter(item => !item.pago.anulado_en);
  const owners = new Map();
  for (const item of activeReceipts) {
    const key = item.comprobante.trim().toUpperCase();
    if (!owners.has(key)) owners.set(key, new Set());
    owners.get(key).add(item.vecinoId);
  }
  const repeated = activeReceipts.filter(item => owners.get(item.comprobante.trim().toUpperCase()).size > 1);
  const list = $('#receipts-duplicates-list');
  list.replaceChildren();
  for (const item of repeated) {
    const row = document.createElement('tr');
    for (const value of [item.comprobante, item.vecino, item.fecha, money.format(item.monto), item.estado]) cell(row, value);
    list.append(row);
  }
  const count = [...owners.values()].filter(ownerIds => ownerIds.size > 1).length;
  $('#receipts-duplicates-status').textContent = count
    ? `${count} ${count === 1 ? 'número repetido' : 'números repetidos'} entre distintos vecinos.`
    : 'No hay comprobantes repetidos entre distintos vecinos.';
  $('#receipts-duplicates-dialog').showModal();
}

function clearMonthlyPayments() {
  monthlyPaymentsVersion++;
  monthlyPayments = null;
  const dialog = $('#monthly-payments-dialog');
  if (dialog.open) dialog.close();
  $('#monthly-payments-status').textContent = '';
  $('#monthly-payments-form').querySelector('button[type="submit"]').disabled = true;
  $('#monthly-report-download').disabled = true;
}

function monthlyPaymentRows(year, month) {
  const prefix = `${year}-${String(month).padStart(2, '0')}-`;
  return monthlyPayments.filter(item => item.pago.fecha && item.pago.fecha.startsWith(prefix) && !item.pago.anulado_en)
    .sort((a, b) => a.pago.fecha.localeCompare(b.pago.fecha)
      || a.vecino.localeCompare(b.vecino, 'es', { sensitivity: 'base' })
      || String(a.pago.id).localeCompare(String(b.pago.id), 'es', { numeric: true }));
}

function renderMonthlyPayments() {
  const form = $('#monthly-payments-form');
  const submit = form.querySelector('button[type="submit"]');
  const report = $('#monthly-report-download');
  if (!monthlyPayments) {
    submit.disabled = true;
    report.disabled = true;
    return;
  }
  const year = form.elements.anio.value;
  const month = form.elements.mes.value;
  if (!/^(20\d{2}|2100)$/.test(year) || !/^(0[1-9]|1[0-2])$/.test(month)) {
    $('#monthly-payments-status').textContent = 'Selecciona un año y un mes válidos.';
    submit.disabled = true;
    report.disabled = true;
    return;
  }
  const rows = monthlyPaymentRows(year, month);
  const total = rows.reduce((sum, item) => sum + Number(item.pago.monto), 0);
  $('#monthly-payments-status').textContent = `${rows.length} ${rows.length === 1 ? 'pago' : 'pagos'}. Total de ingresos: ${money.format(total)}.`;
  submit.disabled = monthlyExporting;
  report.disabled = monthlyExporting;
}

async function openMonthlyPayments() {
  if (!session) return;
  clearMonthlyPayments();
  const activeSession = session;
  const version = monthlyPaymentsVersion;
  const form = $('#monthly-payments-form');
  form.elements.anio.value = String(new Date().getFullYear());
  form.elements.mes.value = String(new Date().getMonth() + 1).padStart(2, '0');
  $('#monthly-payments-status').textContent = 'Cargando pagos…';
  $('#monthly-payments-dialog').showModal();
  const snapshot = [...neighbors];
  try {
    const histories = await fetchNeighborHistories(snapshot, () =>
      session === activeSession && version === monthlyPaymentsVersion);
    if (session !== activeSession || version !== monthlyPaymentsVersion) return;
    monthlyPayments = snapshot.flatMap(neighbor =>
      histories.get(String(neighbor.id)).map(pago => ({ vecino: neighbor.nombre, pago })));
    renderMonthlyPayments();
  } catch (error) {
    if (session !== activeSession || version !== monthlyPaymentsVersion) return;
    $('#monthly-payments-status').textContent = `No se pudieron cargar los pagos: ${error.message}. Cierra y vuelve a intentar.`;
  }
}

async function exportMonthlyPayments(form, report = false) {
  if (!session || !monthlyPayments || monthlyExporting || !form.reportValidity()) return;
  const activeSession = session;
  const version = monthlyPaymentsVersion;
  const year = form.elements.anio.value;
  const month = form.elements.mes.value;
  if (!/^(20\d{2}|2100)$/.test(year) || !/^(0[1-9]|1[0-2])$/.test(month)) return;
  const rows = monthlyPaymentRows(year, month).map(item => ({
    fecha: item.pago.fecha.split('-').reverse().join('/'),
    comprobante: item.pago.comprobante || '',
    vecino: item.vecino,
    monto: Number(item.pago.monto)
  }));
  monthlyExporting = true;
  renderMonthlyPayments();
  let downloadError = null;
  try {
    const buffer = report
      ? await ExportarVecinos.crearInformePagosMes(rows, year, month)
      : await ExportarVecinos.crearArchivoPagosMes(rows);
    if (session !== activeSession || version !== monthlyPaymentsVersion) return;
    const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${report ? 'informe-tesoreria' : 'pagos'}-${year}-${month}.xlsx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    if (session === activeSession && version === monthlyPaymentsVersion) {
      downloadError = `No se pudo descargar el Excel: ${error.message}`;
    }
  } finally {
    monthlyExporting = false;
    renderMonthlyPayments();
    if (downloadError) $('#monthly-payments-status').textContent = downloadError;
  }
}

function resetPaymentEdit() {
  paymentCalculationVersion++;
  clearTimeout(paymentCalculationTimer);
  paymentCalculationPending = false;
  paymentCalculationFailed = false;
  paymentAutomatic = null;
  editingPayment = null;
  $('#payment-edit-form').reset();
  $('#payment-edit-form').hidden = true;
  $('#payment-edit-months').replaceChildren();
  $('#payment-edit-sum').textContent = '';
  $('#payment-edit-auto-status').textContent = '';
  $('#payment-edit-redistribution').replaceChildren();
}

function originalPayment(payment) {
  return {
    fecha: payment.fecha || null,
    monto: Number(payment.monto),
    aplicaciones: payment.aplicaciones.map(item => ({ mes: item.mes, monto: Number(item.monto) }))
      .sort((a, b) => a.mes.localeCompare(b.mes))
  };
}

function useManualPaymentEdit() {
  paymentCalculationVersion++;
  clearTimeout(paymentCalculationTimer);
  paymentCalculationPending = false;
  paymentCalculationFailed = false;
  paymentAutomatic = null;
  $('#payment-edit-redistribution').replaceChildren();
  $('#payment-edit-auto-status').textContent = 'Ajuste manual. Revisa los meses y montos antes de guardar.';
}

async function calculatePaymentEdit(selected, amount, version) {
  const activeSession = session;
  const date = $('#payment-edit-form').elements.fecha.value || null;
  try {
    const distribution = await rpc('cuotas_previsualizar_redistribucion', {
      p_pago: selected.payment.id, p_fecha: date, p_monto: amount, p_original: originalPayment(selected.payment)
    });
    if (version !== paymentCalculationVersion || session !== activeSession || editingPayment !== selected) return;
    const selectedResult = distribution.find(item => item.id === selected.payment.id);
    if (!selectedResult) throw new Error('La distribución no incluye el pago seleccionado.');
    paymentAutomatic = distribution;
    paymentCalculationPending = false;
    $('#payment-edit-months').replaceChildren();
    for (const application of selectedResult.aplicaciones) addPaymentEditMonth(application);
    updatePaymentEditSum();
    const preview = $('#payment-edit-redistribution');
    preview.replaceChildren();
    const heading = document.createElement('h4');
    heading.textContent = 'Cambios propuestos para todos los pagos vigentes';
    preview.append(heading);
    const describe = applications => applications.length
      ? applications.map(item => `${item.mes.slice(0, 7)}: ${money.format(item.monto)}`).join(', ')
      : 'Sin meses';
    for (const item of distribution) {
      const entry = document.createElement('div');
      const label = document.createElement('strong');
      label.textContent = `Comprobante ${item.comprobante || 'sin número'} · Pago #${item.id} · ${item.fecha || 'sin fecha'} · ${money.format(item.monto)}`;
      const before = document.createElement('p');
      before.textContent = `Antes: ${describe(item.antes.aplicaciones)}`;
      const after = document.createElement('p');
      after.textContent = `Después: ${describe(item.aplicaciones)}`;
      entry.append(label, before, after);
      preview.append(entry);
    }
    $('#payment-edit-auto-status').textContent = 'Propuesta calculada. Revisa todos los cambios antes de guardar.';
  } catch (error) {
    if (version !== paymentCalculationVersion || session !== activeSession || editingPayment !== selected) return;
    paymentCalculationPending = false;
    paymentCalculationFailed = true;
    $('#payment-edit-auto-status').textContent = error.code === 'PGRST202'
      ? 'Para recalcular, ejecuta supabase/redistribuir_pagos.sql en Supabase.'
      : `No se pudieron recalcular los meses: ${error.message}`;
  }
}

function schedulePaymentCalculation() {
  if (!editingPayment) return;
  const form = $('#payment-edit-form');
  const amount = Number(form.elements.monto.value);
  const selected = editingPayment;
  const version = ++paymentCalculationVersion;
  clearTimeout(paymentCalculationTimer);
  paymentAutomatic = null;
  $('#payment-edit-redistribution').replaceChildren();
  paymentCalculationPending = false;
  paymentCalculationFailed = false;
  if (!Number.isInteger(amount) || amount < 1 || amount > 1000000000) {
    $('#payment-edit-auto-status').textContent = 'Ingresa un monto válido para recalcular los meses.';
    return;
  }
  paymentCalculationPending = true;
  $('#payment-edit-auto-status').textContent = 'Recalculando meses…';
  paymentCalculationTimer = setTimeout(() => calculatePaymentEdit(selected, amount, version), 350);
}

function updatePaymentEditSum() {
  const amounts = [...document.querySelectorAll('#payment-edit-months input[name="aplicado"]')];
  const valid = amounts.every(input => input.validity.valid && input.value !== '');
  const total = amounts.reduce((sum, input) => sum + Number(input.value), 0);
  $('#payment-edit-sum').textContent = valid
    ? `Total aplicado a meses: ${money.format(total)}.`
    : 'Completa los montos aplicados a cada mes.';
}

function addPaymentEditMonth(application = null) {
  const row = document.createElement('div');
  row.className = 'payment-edit-month';
  const monthLabel = document.createElement('label');
  monthLabel.textContent = 'Mes';
  const month = document.createElement('input');
  month.type = 'month';
  month.name = 'mes';
  month.required = true;
  month.value = application ? application.mes.slice(0, 7) : '';
  month.addEventListener('input', useManualPaymentEdit);
  monthLabel.append(month);
  const amountLabel = document.createElement('label');
  amountLabel.textContent = 'Monto aplicado';
  const amount = document.createElement('input');
  amount.type = 'number';
  amount.name = 'aplicado';
  amount.min = '1';
  amount.max = '1000000000';
  amount.step = '1';
  amount.required = true;
  amount.value = application ? String(application.monto) : '';
  amount.addEventListener('input', () => { useManualPaymentEdit(); updatePaymentEditSum(); });
  amountLabel.append(amount);
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'outline';
  remove.textContent = 'Quitar mes';
  remove.addEventListener('click', () => { useManualPaymentEdit(); row.remove(); updatePaymentEditSum(); });
  row.append(monthLabel, amountLabel, remove);
  $('#payment-edit-months').append(row);
  updatePaymentEditSum();
}

function startPaymentEdit(payment, neighbor) {
  resetPaymentEdit();
  editingPayment = { payment, neighbor };
  const form = $('#payment-edit-form');
  form.elements.fecha.value = payment.fecha || '';
  form.elements.monto.value = payment.monto;
  $('#payment-edit-description').textContent = `${neighbor.nombre} · Comprobante: ${payment.comprobante || '—'}`;
  for (const application of payment.aplicaciones) addPaymentEditMonth(application);
  updatePaymentEditSum();
  form.hidden = false;
  form.elements.fecha.focus();
  schedulePaymentCalculation();
}

async function searchPaymentEdit() {
  const query = paymentEditQuery;
  const version = ++paymentEditVersion;
  const activeSession = session;
  const snapshot = [...neighbors];
  $('#payment-edit-results').replaceChildren();
  if (!query || !activeSession) {
    $('#payment-edit-search-status').textContent = 'Ingresa un número de comprobante.';
    return;
  }
  $('#payment-edit-search-status').textContent = 'Buscando comprobante…';
  try {
    const histories = await fetchNeighborHistories(snapshot, () => version === paymentEditVersion && session === activeSession);
    if (version !== paymentEditVersion || session !== activeSession) return;
    let matches = 0;
    for (const neighbor of snapshot) {
      for (const payment of histories.get(String(neighbor.id))) {
        if (!payment.comprobante || !payment.comprobante.toUpperCase().includes(query.toUpperCase())) continue;
        const result = document.createElement('div');
        result.className = 'payment-edit-result';
        const detail = document.createElement('span');
        const date = payment.fecha ? payment.fecha.split('-').reverse().join('/') : '';
        detail.textContent = `${neighbor.nombre} · Comprobante: ${payment.comprobante} · Pago #${payment.id}${date ? ` · ${date}` : ''} · ${money.format(payment.monto)}${payment.anulado_en ? ' · Anulado' : ''}`;
        result.append(detail);
        if (!payment.anulado_en) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'outline';
          button.textContent = 'Modificar';
          button.setAttribute('aria-label', `Modificar pago ${payment.id}, comprobante ${payment.comprobante} de ${neighbor.nombre}${date ? `, ${date}` : ''}, ${money.format(payment.monto)}`);
          button.addEventListener('click', () => startPaymentEdit(payment, neighbor));
          result.append(button);
        }
        $('#payment-edit-results').append(result);
        matches++;
      }
    }
    $('#payment-edit-search-status').textContent = matches
      ? `${matches} ${matches === 1 ? 'pago encontrado' : 'pagos encontrados'}.`
      : 'No se encontraron pagos para ese comprobante.';
  } catch (error) {
    if (version !== paymentEditVersion || session !== activeSession) return;
    paymentEditVersion++;
    $('#payment-edit-results').replaceChildren();
    $('#payment-edit-search-status').textContent = `No se pudo buscar el comprobante: ${error.message}`;
  }
}

function showView(name) {
  for (const view of document.querySelectorAll('.view')) {
    view.hidden = view.id !== `view-${name}`;
  }
  for (const button of document.querySelectorAll('#treasury-menu [data-view]')) {
    const active = button.dataset.view === name;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
}

async function request(path, body, token) {
  const headers = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}${path}`, {
      method: 'POST', headers, body: JSON.stringify(body)
    });
  } catch {
    throw new Error('No se pudo confirmar la operación. Revisa la conexión y verifica el resultado antes de intentarlo nuevamente.');
  }
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error('El servidor devolvió una respuesta inesperada.');
  }
  if (!response.ok) {
    const error = new Error(data?.msg || data?.message || data?.error_description || `Error del servidor (${response.status}).`);
    error.code = data?.code;
    throw error;
  }
  return data;
}

function rememberSession(data) {
  if (!data?.access_token || !data?.refresh_token || !data?.expires_in) {
    throw new Error('La respuesta de autenticación no contiene una sesión válida.');
  }
  session = { access: data.access_token, refresh: data.refresh_token, expires: Date.now() + data.expires_in * 1000 };
}

async function accessToken() {
  if (!session) throw new Error('Inicia sesión nuevamente.');
  if (Date.now() < session.expires - 60000) return session.access;
  if (!refreshPromise) {
    const previous = session;
    refreshPromise = request('/auth/v1/token?grant_type=refresh_token', { refresh_token: previous.refresh })
      .then((data) => {
        if (session !== previous) throw new Error('La sesión terminó.');
        rememberSession(data);
        return session.access;
      })
      .catch(() => {
        session = null;
        setAuthenticated(false);
        throw new Error('La sesión venció. Inicia sesión nuevamente.');
      })
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

async function rpc(name, parameters) {
  return request(`/rest/v1/rpc/${name}`, parameters, await accessToken());
}

function cell(row, value) {
  const td = document.createElement('td');
  td.textContent = value;
  row.append(td);
  return td;
}

function updateOtherIncomeType() {
  const form = $('#other-income-form');
  const certificate = form.elements.tipo.value === 'certificado_residencia';
  $('#other-income-folio-label').hidden = !certificate;
  form.elements.folio.disabled = !certificate;
  form.elements.folio.required = certificate;
  form.elements.monto.min = certificate ? '0' : '1';
  if (!certificate) form.elements.folio.value = '';
}

function resetMovementEdit(kind) {
  const isIncome = kind === 'income';
  const form = $(isIncome ? '#other-income-form' : '#expenses-form');
  if (isIncome) editingIncome = null;
  else editingExpense = null;
  form.reset();
  form.querySelector('button[type="submit"]').textContent = isIncome ? 'Guardar ingreso' : 'Guardar egreso';
  $(isIncome ? '#other-income-cancel' : '#expenses-cancel').hidden = true;
  if (isIncome) updateOtherIncomeType();
}

function startMovementEdit(kind, item) {
  const isIncome = kind === 'income';
  const form = $(isIncome ? '#other-income-form' : '#expenses-form');
  if (isIncome) {
    editingIncome = item;
    form.elements.tipo.value = item.tipo;
    updateOtherIncomeType();
    form.elements.folio.value = item.folio || '';
  } else {
    editingExpense = item;
    form.elements.comprobante.value = item.comprobante;
  }
  form.elements.fecha.value = item.fecha;
  form.elements.descripcion.value = item.descripcion;
  form.elements.monto.value = item.monto;
  form.querySelector('button[type="submit"]').textContent = 'Guardar cambios';
  $(isIncome ? '#other-income-cancel' : '#expenses-cancel').hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  form.elements.fecha.focus();
}

function addMovementActions(row, kind, item) {
  const actions = cell(row, '');
  const edit = document.createElement('button');
  edit.type = 'button';
  edit.className = 'outline';
  edit.textContent = 'Modificar';
  edit.setAttribute('aria-label', `Modificar ${kind === 'income' ? 'ingreso' : 'egreso'}: ${item.descripcion}`);
  edit.addEventListener('click', () => startMovementEdit(kind, item));
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'danger';
  remove.textContent = 'Eliminar';
  remove.setAttribute('aria-label', `Eliminar ${kind === 'income' ? 'ingreso' : 'egreso'}: ${item.descripcion}`);
  remove.addEventListener('click', async () => {
    if (!confirm('¿Eliminar este registro? Se retirará del listado y del total.')) return;
    const isIncome = kind === 'income';
    const authVersion = isIncome ? otherIncomeAuthVersion : expensesAuthVersion;
    remove.disabled = true;
    try {
      await rpc(isIncome ? 'cuotas_eliminar_otro_ingreso' : 'cuotas_eliminar_egreso',
        { p_id: item.id, p_revision: item.revision });
      if (!session || authVersion !== (isIncome ? otherIncomeAuthVersion : expensesAuthVersion)) return;
      if ((isIncome ? editingIncome : editingExpense)?.id === item.id) resetMovementEdit(kind);
      showMessage(isIncome ? 'Ingreso eliminado.' : 'Egreso eliminado.');
      await (isIncome ? loadOtherIncome() : loadExpenses());
    } catch (error) {
      if (session && authVersion === (isIncome ? otherIncomeAuthVersion : expensesAuthVersion)) {
        showMessage(error.code === 'PGRST202'
          ? 'Para modificar o eliminar, ejecuta supabase/editar_ingresos_egresos.sql en Supabase.'
          : error.message, true);
      }
    } finally {
      remove.disabled = false;
    }
  });
  if (!Number.isInteger(item.revision)) {
    edit.disabled = true;
    remove.disabled = true;
  }
  actions.append(edit, remove);
}

const incomeTypes = {
  certificado_residencia: 'Certificado de residencia',
  fondo_concursable: 'Fondo Concursable',
  interes_libreta_ahorro: 'Interés Libreta ahorro'
};

function incomeStatus(income) {
  return income.tipo === 'certificado_residencia' && Number(income.monto) === 0 ? 'Nulo' : 'Vigente';
}

function renderMovements(kind) {
  const isIncome = kind === 'income';
  const items = isIncome ? otherIncomes : expenses;
  if (!items) return;
  const sort = isIncome ? incomeSort : expenseSort;
  const list = $(isIncome ? '#other-income-list' : '#expenses-list');
  const collator = new Intl.Collator('es-CL', { numeric: true, sensitivity: 'base' });
  const value = item => sort.key === 'tipo' ? incomeTypes[item.tipo]
    : sort.key === 'estado' ? incomeStatus(item) : item[sort.key];
  const multiplier = sort.direction === 'desc' ? -1 : 1;
  const sorted = [...items].sort((a, b) => {
    const left = value(a);
    const right = value(b);
    if (left == null || right == null) return left == null ? (right == null ? 0 : 1) : -1;
    return (sort.key === 'monto' ? Number(left) - Number(right) : collator.compare(left, right)) * multiplier;
  });
  let start = 0;
  let visible = sorted;
  if (isIncome) {
    const pages = Math.ceil(sorted.length / incomePageSize);
    incomePage = Math.min(incomePage, Math.max(1, pages));
    start = (incomePage - 1) * incomePageSize;
    visible = sorted.slice(start, start + incomePageSize);
    $('#other-income-pagination').hidden = pages === 0;
    $('#other-income-page-status').textContent = pages
      ? `Página ${incomePage} de ${pages} · Ingresos ${start + 1}–${start + visible.length} de ${sorted.length}`
      : '';
    $('#other-income-previous').disabled = incomePage === 1;
    $('#other-income-next').disabled = incomePage >= pages;
  }
  list.replaceChildren();
  for (const [index, item] of visible.entries()) {
    const row = document.createElement('tr');
    if (isIncome) cell(row, String(start + index + 1));
    cell(row, item.fecha.split('-').reverse().join('/'));
    if (isIncome) {
      cell(row, incomeTypes[item.tipo]);
      cell(row, item.folio || '—');
    } else {
      cell(row, item.comprobante);
    }
    cell(row, item.descripcion);
    cell(row, money.format(item.monto));
    if (isIncome) cell(row, incomeStatus(item));
    addMovementActions(row, kind, item);
    list.append(row);
  }
  const headers = isIncome ? '#other-income-sort-headers' : '#expenses-sort-headers';
  for (const header of document.querySelectorAll(`${headers} th[aria-sort]`)) {
    const active = header.querySelector('[data-movement-sort]').dataset.movementSort === sort.key;
    header.setAttribute('aria-sort', active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none');
  }
}

function sortMovementsBy(kind, key) {
  const sort = kind === 'income' ? incomeSort : expenseSort;
  if (sort.key === key) sort.direction = sort.direction === 'asc' ? 'desc' : 'asc';
  else {
    sort.key = key;
    sort.direction = 'asc';
  }
  if (kind === 'income') incomePage = 1;
  renderMovements(kind);
}

async function loadOtherIncome() {
  if (!session) return;
  const version = ++otherIncomeVersion;
  const list = $('#other-income-list');
  otherIncomes = null;
  list.replaceChildren();
  $('#other-income-table').hidden = true;
  $('#other-income-pagination').hidden = true;
  $('#other-income-retry').hidden = true;
  $('#other-income-status').textContent = 'Cargando ingresos…';
  try {
    const incomes = await rpc('cuotas_listar_otros_ingresos', {});
    if (!session || version !== otherIncomeVersion) return;
    if (!Array.isArray(incomes)) throw new Error('La respuesta de ingresos está incompleta.');
    for (const income of incomes) {
      if (!Object.hasOwn(incomeTypes, income.tipo)) throw new Error('Se encontró un tipo de ingreso desconocido.');
    }
    otherIncomes = incomes;
    renderMovements('income');
    const total = incomes.reduce((sum, income) => sum + Number(income.monto), 0);
    $('#other-income-table').hidden = incomes.length === 0;
    $('#other-income-status').textContent = `${incomes.length} ${incomes.length === 1 ? 'ingreso registrado' : 'ingresos registrados'}. Total: ${money.format(total)}.${incomes.some(item => !Number.isInteger(item.revision)) ? ' Para modificar o eliminar, ejecuta supabase/editar_ingresos_egresos.sql en Supabase.' : ''}`;
  } catch (error) {
    if (!session || version !== otherIncomeVersion) return;
    otherIncomes = null;
    list.replaceChildren();
    $('#other-income-table').hidden = true;
    $('#other-income-pagination').hidden = true;
    $('#other-income-status').textContent = error.code === 'PGRST202'
      ? 'Para habilitar Otros ingresos, ejecuta supabase/otros_ingresos.sql en Supabase.'
      : `No se pudieron cargar los ingresos: ${error.message}`;
    $('#other-income-retry').hidden = false;
  }
}

async function loadExpenses() {
  if (!session) return;
  const version = ++expensesVersion;
  const list = $('#expenses-list');
  expenses = null;
  list.replaceChildren();
  $('#expenses-table').hidden = true;
  $('#expenses-retry').hidden = true;
  $('#expenses-status').textContent = 'Cargando egresos…';
  try {
    const loadedExpenses = await rpc('cuotas_listar_egresos', {});
    if (!session || version !== expensesVersion) return;
    if (!Array.isArray(loadedExpenses)) throw new Error('La respuesta de egresos está incompleta.');
    expenses = loadedExpenses;
    renderMovements('expense');
    const total = expenses.reduce((sum, expense) => sum + Number(expense.monto), 0);
    $('#expenses-table').hidden = expenses.length === 0;
    $('#expenses-status').textContent = `${expenses.length} ${expenses.length === 1 ? 'egreso registrado' : 'egresos registrados'}. Total: ${money.format(total)}.${expenses.some(item => !Number.isInteger(item.revision)) ? ' Para modificar o eliminar, ejecuta supabase/editar_ingresos_egresos.sql en Supabase.' : ''}`;
  } catch (error) {
    if (!session || version !== expensesVersion) return;
    expenses = null;
    list.replaceChildren();
    $('#expenses-table').hidden = true;
    $('#expenses-status').textContent = error.code === 'PGRST202'
      ? 'Para habilitar Egresos, ejecuta supabase/egresos.sql en Supabase.'
      : `No se pudieron cargar los egresos: ${error.message}`;
    $('#expenses-retry').hidden = false;
  }
}

function validRut(value) {
  return formatRut(value) !== null;
}

function formatRut(value) {
  const normalized = value.toUpperCase().replace(/[\s.,-]/g, '');
  if (!/^\d{1,8}[\dK]$/.test(normalized)) return null;
  const body = normalized.slice(0, -1);
  if (Number(body) === 0) return null;
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    sum += Number(body[body.length - 1 - i]) * (2 + i % 6);
  }
  const digit = (11 - sum % 11) % 11;
  if (normalized.at(-1) !== (digit === 10 ? 'K' : String(digit))) return null;
  const groups = [];
  for (let end = body.length; end > 0; end -= 3) {
    groups.unshift(body.slice(Math.max(0, end - 3), end));
  }
  return `${groups.join('.')}-${normalized.at(-1)}`;
}

function resetNeighborForm() {
  editingNeighbor = null;
  $('#neighbor-form').reset();
  $('#neighbor-form-title').textContent = 'Agregar vecino';
  $('#neighbor-submit').textContent = 'Guardar vecino';
  $('#neighbor-cancel').hidden = true;
}

function editNeighbor(neighbor) {
  editingNeighbor = { id: neighbor.id, inicio: neighbor.inicio.slice(0, 7), no_paga_cuota: neighbor.no_paga_cuota };
  const form = $('#neighbor-form');
  form.elements.nombre.value = neighbor.nombre;
  form.elements.rut.value = neighbor.rut;
  form.elements.numero_socio.value = neighbor.numero_socio || '';
  form.elements.inicio.value = editingNeighbor.inicio;
  form.elements.no_paga_cuota.checked = neighbor.no_paga_cuota;
  $('#neighbor-form-title').textContent = 'Modificar vecino';
  $('#neighbor-submit').textContent = 'Guardar cambios';
  $('#neighbor-cancel').hidden = false;
  message.hidden = true;
  form.elements.nombre.focus();
}

function sortNeighborRows(items, key, direction) {
  const collator = new Intl.Collator('es-CL', { numeric: true, sensitivity: 'base' });
  const multiplier = direction === 'desc' ? -1 : 1;
  return [...items].sort((a, b) => {
    let left = a[key] ?? '';
    let right = b[key] ?? '';
    if (key === 'cuota') {
      left = a.no_paga_cuota ? 'No paga cuota' : 'Paga cuota';
      right = b.no_paga_cuota ? 'No paga cuota' : 'Paga cuota';
    }
    return collator.compare(String(left), String(right)) * multiplier;
  });
}

function renderNeighborList() {
  const list = $('#neighbors-list');
  list.replaceChildren();
  const sorted = sortNeighborRows(neighbors, neighborSort.key, neighborSort.direction);
  $('#neighbors-empty').hidden = neighbors.length > 0;
  for (const neighbor of sorted) {
    const row = document.createElement('tr');
    cell(row, neighbor.nombre);
    cell(row, neighbor.rut);
    cell(row, neighbor.numero_socio || '');
    cell(row, `${monthNames[Number(neighbor.inicio.slice(5, 7)) - 1]} ${neighbor.inicio.slice(0, 4)}`);
    cell(row, neighbor.no_paga_cuota ? 'No paga cuota' : 'Paga cuota');
    const action = cell(row, '');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'outline';
    button.textContent = '✎ Modificar';
    button.setAttribute('aria-label', `Modificar a ${neighbor.nombre}`);
    button.addEventListener('click', () => editNeighbor(neighbor));
    action.append(button);
    list.append(row);
  }
  for (const header of document.querySelectorAll('#neighbors-sort-headers th[aria-sort]')) {
    const button = header.querySelector('[data-neighbor-sort]');
    const active = button.dataset.neighborSort === neighborSort.key;
    header.setAttribute('aria-sort', active ? (neighborSort.direction === 'asc' ? 'ascending' : 'descending') : 'none');
  }
}

function sortNeighborsBy(key) {
  if (neighborSort.key === key) {
    neighborSort.direction = neighborSort.direction === 'asc' ? 'desc' : 'asc';
  } else {
    neighborSort = { key, direction: 'asc' };
  }
  renderNeighborList();
}

function updateHistoryOptions(preserveSelection = false, prefix = 'history') {
  const select = $(`#${prefix}-neighbor`);
  const selected = preserveSelection ? select.value : '';
  const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-CL');
  const search = normalize($(`#${prefix}-search`).value.trim());
  const matching = neighbors.filter(neighbor => normalize(neighbor.nombre).includes(search) || String(neighbor.id) === selected);
  select.replaceChildren(new Option(matching.length ? 'Selecciona un vecino' : 'No hay vecinos que coincidan', ''));
  for (const neighbor of matching) {
    select.add(new Option(`${neighbor.nombre} · ${neighbor.rut}`, String(neighbor.id)));
  }
  select.value = matching.some(neighbor => String(neighbor.id) === selected) ? selected : '';
}

function buildIndividualDues(neighbor, fees, payments, now = new Date()) {
  const feeByYear = new Map(fees.map(fee => [Number(fee.anio), Number(fee.monto)]));
  const paidByMonth = new Map();
  for (const payment of payments) {
    if (payment.anulado_en) continue;
    for (const application of payment.aplicaciones) {
      const entry = paidByMonth.get(application.mes) || { pagado: 0, comprobantes: new Set() };
      entry.pagado += Number(application.monto);
      if (payment.comprobante) entry.comprobantes.add(payment.comprobante);
      paidByMonth.set(application.mes, entry);
    }
  }
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;
  const monthNow = `${currentYear}-${String(currentMonth).padStart(2, '0')}-01`;
  const startYear = Number(neighbor.inicio.slice(0, 4));
  const startMonth = Number(neighbor.inicio.slice(5, 7));
  let configuracionCompleta = true;
  if (!neighbor.no_paga_cuota) {
    for (let year = startYear; year <= currentYear; year++) {
      if (![2019, 2020].includes(year) && !feeByYear.has(year)) configuracionCompleta = false;
    }
  }
  const cuotas = [];
  let deuda = 0;
  for (let year = startYear, month = startMonth; year < currentYear || (year === currentYear && month <= currentMonth);) {
    const mes = `${year}-${String(month).padStart(2, '0')}-01`;
    const noCobrado = [2019, 2020].includes(year);
    const monto = neighbor.no_paga_cuota || noCobrado ? 0 : (feeByYear.get(year) ?? null);
    const paid = paidByMonth.get(mes);
    const pagado = paid?.pagado ?? 0;
    const comprobantes = [...(paid?.comprobantes ?? [])].sort();
    cuotas.push({ mes, monto, no_cobrado: noCobrado, pagado, comprobantes });
    if (monto !== null && !neighbor.no_paga_cuota && !noCobrado) deuda += Math.max(monto - pagado, 0);
    if (++month === 13) { month = 1; year++; }
  }
  for (const [mes, paid] of [...paidByMonth].sort(([a], [b]) => a.localeCompare(b))) {
    if (mes <= monthNow || mes < neighbor.inicio) continue;
    const year = Number(mes.slice(0, 4));
    const noCobrado = [2019, 2020].includes(year);
    cuotas.push({
      mes, monto: neighbor.no_paga_cuota || noCobrado ? 0 : (feeByYear.get(year) ?? null),
      no_cobrado: noCobrado, pagado: paid.pagado, comprobantes: [...paid.comprobantes].sort()
    });
  }
  return { vecino: neighbor, mes_actual: monthNow, configuracion_completa: configuracionCompleta, deuda_hasta_hoy: deuda, cuotas };
}

async function loadHistoryYear() {
  const selected = $('#history-year-neighbor').value;
  const version = ++historyYearVersion;
  const activeSession = session;
  $('#history-year-months').replaceChildren();
  $('#history-year-enrollment').textContent = '';
  $('#history-year-balance').textContent = '';
  $('#history-year-status').classList.toggle('overdue', false);
  if (!selected || !activeSession) {
    $('#history-year-status').textContent = 'Selecciona un vecino para ver sus pagos.';
    return;
  }
  $('#history-year-status').textContent = 'Cargando cuotas…';
  try {
    const [payments, data] = await Promise.all([
      rpc('cuotas_historial_vecino', { p_vecino: Number(selected) }),
      rpc('cuotas_datos', { p_anio: Number(yearInput.value) })
    ]);
    if (version !== historyYearVersion || session !== activeSession) return;
    const neighbor = data.vecinos.find(item => String(item.id) === selected);
    if (!neighbor || !Array.isArray(payments) || !Array.isArray(data.aranceles)) {
      throw new Error('Los datos del vecino o sus cuotas están incompletos.');
    }
    const vista = buildIndividualDues(neighbor, data.aranceles, payments);
    $('#history-year-enrollment').textContent =
      `Inscripción : ${monthNames[Number(neighbor.inicio.slice(5, 7)) - 1]} ${neighbor.inicio.slice(0, 4)}`;
    mostrarVistaCuotas(vista, {
      status: $('#history-year-status'), balance: $('#history-year-balance'), dues: $('#history-year-months')
    });
  } catch (error) {
    if (version !== historyYearVersion || session !== activeSession) return;
    $('#history-year-status').textContent = error.code === 'PGRST202'
      ? 'Para habilitar el historial, ejecuta supabase/historial_vecino.sql en Supabase.'
      : `No se pudo cargar el historial: ${error.message}`;
  }
}

function setHistoryReceiptMode(enabled) {
  $('#history-neighbor-column').hidden = !enabled;
  document.querySelector('.history-table').classList.toggle('search-results', enabled);
}

function appendHistoryPayment(payment, neighbor) {
  const row = document.createElement('tr');
  if (neighbor) {
    const neighborCell = cell(row, neighbor.nombre);
    neighborCell.dataset.label = 'Vecino';
    neighborCell.className = 'history-neighbor-cell';
  }
  const date = payment.fecha ? payment.fecha.split('-').reverse().join('/') : '';
  cell(row, date).dataset.label = 'Fecha';
  cell(row, payment.comprobante || '—').dataset.label = 'N.º comprobante';
  const months = cell(row, '');
  months.dataset.label = 'Cuota mes y año';
  months.className = 'history-months-cell';
  const list = document.createElement('div');
  list.className = 'history-months';
  for (const item of payment.aplicaciones) {
    const month = document.createElement('span');
    month.className = 'history-month';
    const name = document.createElement('span');
    name.textContent = `${monthNames[Number(item.mes.slice(5, 7)) - 1].toUpperCase()}-${item.mes.slice(0, 4)}`;
    const amount = document.createElement('small');
    amount.textContent = money.format(item.monto);
    month.append(name, amount);
    list.append(month);
  }
  if (!payment.aplicaciones.length) list.textContent = 'Sin cuotas aplicadas';
  months.append(list);
  cell(row, money.format(payment.monto)).dataset.label = 'Monto total';
  cell(row, payment.anulado_en ? `Anulado: ${payment.motivo_anulacion}` : 'Registrado').dataset.label = 'Estado';
  const action = cell(row, '');
  if (!payment.anulado_en) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'danger';
    button.textContent = 'Anular';
    button.addEventListener('click', () => cancelPayment(payment.id, button));
    action.append(button);
  }
  $('#payments').append(row);
}

async function loadHistoryReceipt() {
  const query = historyReceiptQuery;
  const version = ++historyVersion;
  const activeSession = session;
  const snapshot = [...neighbors];
  $('#payments').replaceChildren();
  setHistoryReceiptMode(true);
  if (!query || !activeSession) {
    $('#history-status').textContent = 'Escribe un comprobante para buscar.';
    return;
  }
  $('#history-status').textContent = 'Buscando comprobante en todos los vecinos…';
  try {
    const histories = await fetchNeighborHistories(snapshot, () => version === historyVersion && session === activeSession);
    if (version !== historyVersion || session !== activeSession) return;
    let matches = 0;
    const normalizedQuery = query.toUpperCase();
    for (const neighbor of snapshot) {
      for (const payment of histories.get(String(neighbor.id))) {
        if (payment.comprobante && payment.comprobante.toUpperCase().includes(normalizedQuery)) {
          appendHistoryPayment(payment, neighbor);
          matches++;
        }
      }
    }
    $('#history-status').textContent = matches
      ? `${matches} ${matches === 1 ? 'pago encontrado' : 'pagos encontrados'} para el comprobante «${query}».`
      : `No se encontraron pagos para el comprobante «${query}».`;
  } catch (error) {
    if (version !== historyVersion || session !== activeSession) return;
    historyVersion++;
    $('#payments').replaceChildren();
    $('#history-status').textContent = error.code === 'PGRST202'
      ? 'Para habilitar el historial, ejecuta supabase/historial_vecino.sql en Supabase.'
      : `No se pudo buscar el comprobante: ${error.message}`;
  }
}

async function loadHistory() {
  const selected = $('#history-neighbor').value;
  const version = ++historyVersion;
  const activeSession = session;
  $('#payments').replaceChildren();
  setHistoryReceiptMode(false);
  if (!selected || !activeSession) {
    $('#history-status').textContent = 'Selecciona un vecino para ver sus pagos.';
    return;
  }
  $('#history-status').textContent = 'Cargando pagos…';
  try {
    const data = await rpc('cuotas_historial_vecino', { p_vecino: Number(selected) });
    if (version !== historyVersion || session !== activeSession) return;
    const neighbor = neighbors.find(item => String(item.id) === selected);
    for (const payment of data) appendHistoryPayment(payment);
    $('#history-status').textContent = data.length ? `Pagos de ${neighbor.nombre}.` : `No hay pagos registrados para ${neighbor.nombre}.`;
  } catch (error) {
    if (version !== historyVersion || session !== activeSession) return;
    $('#payments').replaceChildren();
    $('#history-status').textContent = error.code === 'PGRST202'
      ? 'Para habilitar el historial, ejecuta supabase/historial_vecino.sql en Supabase.'
      : `No se pudo cargar el historial: ${error.message}`;
  }
}

function renderCurrentFee(fees) {
  const year = new Date().getFullYear();
  const fee = fees.find(item => Number(item.anio) === year);
  $('#current-fee').textContent = fee
    ? `Cuota mensual actual (${year}): ${money.format(fee.monto)}.`
    : `No se ha configurado la cuota mensual para ${year}.`;
}

function renderFeeList(fees) {
  const list = $('#fee-list');
  list.replaceChildren();
  for (const fee of [...fees].sort((a, b) => Number(b.anio) - Number(a.anio))) {
    const row = document.createElement('tr');
    cell(row, String(fee.anio));
    cell(row, money.format(fee.monto));
    list.append(row);
  }
  $('#fee-list-table').hidden = !fees.length;
  $('#fee-list-status').textContent = fees.length ? '' : 'No hay valores de cuota registrados.';
}

function render(data) {
  const select = $('#payment-form').elements.vecino;
  const selected = select.value;
  const historySelected = $('#history-neighbor').value;
  const historyYearSelected = $('#history-year-neighbor').value;
  select.replaceChildren(new Option('Selecciona un vecino', ''));
  neighbors = data.vecinos;
  for (const neighbor of data.vecinos) {
    if (!neighbor.no_paga_cuota) select.add(new Option(`${neighbor.nombre} · ${neighbor.rut}`, neighbor.id));
  }
  renderNeighborList();
  select.value = [...select.options].some(option => option.value === selected) ? selected : '';
  updateHistoryOptions(true);
  if (historySelected && !$('#history-neighbor').value) loadHistory();
  updateHistoryOptions(true, 'history-year');
  if (historyYearSelected && !$('#history-year-neighbor').value) loadHistoryYear();

  let total = 0;
  const paidTotal = data.pagos.reduce((sum, payment) => payment.anulado_en ? sum : sum +
    payment.aplicaciones.filter(item => Number(item.mes.slice(0, 4)) === Number(yearInput.value))
      .reduce((subtotal, item) => subtotal + Number(item.monto), 0), 0);
  let unconfigured = false;
  for (const due of data.cuotas) {
    const balance = due.monto === null ? null : Math.max(due.monto - due.pagado, 0);
    if (balance !== null) total += balance;
    else unconfigured = true;
  }
  renderCurrentFee(data.aranceles);
  renderFeeList(data.aranceles);
  $('#summary-neighbors').textContent = String(data.vecinos.length);
  $('#summary-paid').textContent = money.format(paidTotal);
  $('#summary-debt').textContent = money.format(total);
  $('#summary-info').textContent = unconfigured
    ? `Resumen de ${yearInput.value}. Hay cuotas sin monto configurado; la deuda mostrada no las incluye.`
    : `Resumen de ${yearInput.value}. Los montos pagados corresponden a cuotas aplicadas a ese año.`;
}

async function load() {
  if (!yearInput.reportValidity()) return;
  const version = ++loadVersion;
  const data = await rpc('cuotas_datos', { p_anio: Number(yearInput.value) });
  if (version === loadVersion && session) render(data);
}

async function withBusy(form, operation) {
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  message.hidden = true;
  try {
    await operation();
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    button.disabled = false;
  }
}

async function updateAfterSave(text) {
  historyVersion++;
  paymentEditVersion++;
  if (paymentEditQuery) {
    $('#payment-edit-results').replaceChildren();
    $('#payment-edit-search-status').textContent = 'Actualizando resultados…';
  }
  if (historyReceiptQuery) {
    $('#payments').replaceChildren();
    $('#history-status').textContent = 'Actualizando resultados…';
  }
  clearHistoryOverview();
  clearReceipts();
  clearMonthlyPayments();
  try {
    await load();
    clearHistoryOverview();
    if (historyReceiptQuery) await loadHistoryReceipt();
    else if ($('#history-neighbor').value) await loadHistory();
    if ($('#history-year-neighbor').value) await loadHistoryYear();
    if (!$('#view-history-overview').hidden) await loadHistoryOverview();
    if (!$('#view-receipts').hidden) await loadReceipts();
    if (paymentEditQuery) await searchPaymentEdit();
    showMessage(text);
  } catch (error) {
    if (historyReceiptQuery) $('#history-status').textContent = `No se pudo actualizar la búsqueda: ${error.message}`;
    if (paymentEditQuery) $('#payment-edit-search-status').textContent = `No se pudo actualizar la búsqueda: ${error.message}`;
    if ($('#current-fee').textContent === 'Actualizando valor de la cuota…') {
      $('#current-fee').textContent = 'No se pudo actualizar el valor de la cuota.';
      $('#fee-list-status').textContent = 'No se pudo actualizar el listado de valores.';
    }
    showMessage(`${text} No se pudo actualizar la pantalla: ${error.message}`, true);
  }
}

$('#login-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  withBusy(form, async () => {
    const credentials = { email: form.elements.email.value.trim(), password: form.elements.password.value };
    const data = await request('/auth/v1/token?grant_type=password', credentials);
    rememberSession(data);
    form.elements.password.value = '';
    try {
      await load();
    } catch (error) {
      session = null;
      setAuthenticated(false);
      throw error;
    }
    setAuthenticated(true);
    showView('dashboard');
    showMessage('Sesión iniciada.');
  });
});

$('#treasury-menu').addEventListener('click', event => {
  const button = event.target.closest('[data-view]');
  if (button) {
    showView(button.dataset.view);
    if (button.dataset.view === 'history-overview' && !historyOverviewPayments && !historyOverviewLoading) loadHistoryOverview();
    if (button.dataset.view === 'receipts') loadReceipts();
    if (button.dataset.view === 'other-income') loadOtherIncome();
    if (button.dataset.view === 'expenses') loadExpenses();
  }
});

$('#open-access').addEventListener('click', () => showView('access'));

$('#expenses-cancel').addEventListener('click', () => resetMovementEdit('expense'));
$('#other-income-cancel').addEventListener('click', () => resetMovementEdit('income'));
$('#other-income-sort-headers').addEventListener('click', event => {
  const button = event.target.closest('[data-movement-sort]');
  if (button) sortMovementsBy('income', button.dataset.movementSort);
});
$('#other-income-previous').addEventListener('click', () => {
  if (otherIncomes && incomePage > 1) {
    incomePage--;
    renderMovements('income');
  }
});
$('#other-income-next').addEventListener('click', () => {
  if (otherIncomes && incomePage * incomePageSize < otherIncomes.length) {
    incomePage++;
    renderMovements('income');
  }
});
$('#expenses-sort-headers').addEventListener('click', event => {
  const button = event.target.closest('[data-movement-sort]');
  if (button) sortMovementsBy('expense', button.dataset.movementSort);
});
$('#expenses-retry').addEventListener('click', loadExpenses);
$('#expenses-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  withBusy(form, async () => {
    const version = expensesAuthVersion;
    const selected = editingExpense;
    try {
      await rpc(selected ? 'cuotas_modificar_egreso' : 'cuotas_registrar_egreso', {
        ...(selected ? { p_id: selected.id, p_revision: selected.revision } : {}),
        p_fecha: form.elements.fecha.value,
        p_comprobante: form.elements.comprobante.value.trim(),
        p_descripcion: form.elements.descripcion.value.trim(),
        p_monto: Number(form.elements.monto.value)
      });
    } catch (error) {
      if (error.code === 'PGRST202') throw new Error(selected
        ? 'Para modificar o eliminar, ejecuta supabase/editar_ingresos_egresos.sql en Supabase.'
        : 'Para habilitar Egresos, ejecuta supabase/egresos.sql en Supabase.');
      throw error;
    }
    if (!session || version !== expensesAuthVersion) return;
    if (editingExpense === selected) resetMovementEdit('expense');
    showMessage(selected ? 'Egreso modificado.' : 'Egreso guardado.');
    await loadExpenses();
  });
});

$('#other-income-form').addEventListener('change', event => {
  if (event.target.name === 'tipo') updateOtherIncomeType();
});
$('#other-income-retry').addEventListener('click', loadOtherIncome);
$('#other-income-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  withBusy(form, async () => {
    const version = otherIncomeAuthVersion;
    const selected = editingIncome;
    try {
      await rpc(selected ? 'cuotas_modificar_otro_ingreso' : 'cuotas_registrar_otro_ingreso', {
        ...(selected ? { p_id: selected.id, p_revision: selected.revision } : {}),
        p_tipo: form.elements.tipo.value, p_fecha: form.elements.fecha.value,
        p_folio: form.elements.tipo.value === 'certificado_residencia' ? form.elements.folio.value.trim() : null,
        p_descripcion: form.elements.descripcion.value.trim(), p_monto: Number(form.elements.monto.value)
      });
    } catch (error) {
      if (error.code === 'PGRST202') throw new Error(selected
        ? 'Para modificar o eliminar, ejecuta supabase/editar_ingresos_egresos.sql en Supabase.'
        : 'Para habilitar Otros ingresos, ejecuta supabase/otros_ingresos.sql en Supabase.');
      throw error;
    }
    if (!session || version !== otherIncomeAuthVersion) return;
    if (editingIncome === selected) resetMovementEdit('income');
    showMessage(selected ? 'Ingreso modificado.' : 'Ingreso guardado.');
    await loadOtherIncome();
  });
});

$('#neighbors-sort-headers').addEventListener('click', event => {
  const button = event.target.closest('[data-neighbor-sort]');
  if (button) sortNeighborsBy(button.dataset.neighborSort);
});

$('#history-search').addEventListener('input', () => {
  historyReceiptQuery = '';
  $('#history-receipt-search').value = '';
  updateHistoryOptions();
  loadHistory();
});
$('#history-neighbor').addEventListener('change', () => {
  historyReceiptQuery = '';
  $('#history-receipt-search').value = '';
  loadHistory();
});
$('#history-receipt-search').addEventListener('input', () => {
  historyReceiptQuery = '';
  historyVersion++;
  $('#history-neighbor').value = '';
  $('#payments').replaceChildren();
  setHistoryReceiptMode(true);
  $('#history-status').textContent = 'Escribe un comprobante y pulsa Buscar comprobante.';
});
$('#history-receipt-form').addEventListener('submit', event => {
  event.preventDefault();
  historyReceiptQuery = $('#history-receipt-search').value.trim();
  $('#history-search').value = '';
  updateHistoryOptions();
  loadHistoryReceipt();
});
$('#history-year-search').addEventListener('input', () => {
  updateHistoryOptions(false, 'history-year');
  loadHistoryYear();
});
$('#history-year-neighbor').addEventListener('change', () => {
  loadHistoryYear();
});
$('#history-overview-year').addEventListener('change', renderHistoryOverview);
$('#history-overview-retry').addEventListener('click', loadHistoryOverview);
$('#monthly-payments-open').addEventListener('click', openMonthlyPayments);
$('#monthly-payments-form').addEventListener('input', renderMonthlyPayments);
$('#monthly-payments-form').addEventListener('change', renderMonthlyPayments);
$('#monthly-payments-form').addEventListener('submit', event => {
  event.preventDefault();
  exportMonthlyPayments(event.currentTarget);
});
$('#monthly-report-download').addEventListener('click', () =>
  exportMonthlyPayments($('#monthly-payments-form'), true));
$('#monthly-payments-close').addEventListener('click', clearMonthlyPayments);
$('#monthly-payments-dialog').addEventListener('close', () => {
  if ($('#monthly-payments-dialog').open) return;
  monthlyPaymentsVersion++;
  monthlyPayments = null;
});
$('#receipts-refresh').addEventListener('click', loadReceipts);
$('#receipts-sort-headers').addEventListener('click', event => {
  const button = event.target.closest('[data-receipt-sort]');
  if (button) sortReceiptsBy(button.dataset.receiptSort);
});
$('#receipts-duplicates').addEventListener('click', showDuplicateReceipts);
$('#receipt-date-form').addEventListener('submit', event => {
  event.preventDefault();
  saveReceiptDate(event.currentTarget);
});
$('#receipt-date-cancel').addEventListener('click', () => $('#receipt-date-dialog').close());
$('#receipt-date-dialog').addEventListener('cancel', event => {
  if (savingReceiptDate) event.preventDefault();
});
$('#receipt-date-dialog').addEventListener('close', () => {
  if (!$('#receipt-date-dialog').open) editingReceiptDate = null;
});
$('#export-receipts').addEventListener('click', async () => {
  if (!session || !receipts?.length || receiptsExporting) return;
  const activeSession = session;
  const currentReceipts = receipts;
  const version = receiptsVersion;
  receiptsExporting = true;
  $('#export-receipts').disabled = true;
  message.hidden = true;
  try {
    const buffer = await ExportarVecinos.crearArchivoComprobantes(currentReceipts);
    if (session !== activeSession || version !== receiptsVersion || receipts !== currentReceipts) {
      throw new Error('La sesión o los datos cambiaron. Vuelve a intentar la descarga.');
    }
    const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'comprobantes.xlsx';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    if (session === activeSession) showMessage(`No se pudo descargar el Excel: ${error.message}`, true);
  } finally {
    receiptsExporting = false;
    $('#export-receipts').disabled = !receipts?.length;
  }
});
$('#logout').addEventListener('click', async () => {
  const previous = session;
  session = null;
  setAuthenticated(false);
  message.hidden = true;
  if (!previous) return;
  try {
    await request('/auth/v1/logout', {}, previous.access);
    showMessage('Sesión cerrada.');
  } catch (error) {
    showMessage(`La sesión se cerró en esta página, pero no se pudo cerrar en el servidor: ${error.message}`, true);
  }
});

$('#neighbor-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  const rut = formatRut(form.elements.rut.value);
  if (!rut) {
    showMessage('Ingresa un RUT válido con su dígito verificador.', true);
    form.elements.rut.focus();
    return;
  }
  form.elements.rut.value = rut;
  const neighbor = editingNeighbor;
  if (neighbor && form.elements.inicio.value !== neighbor.inicio
    && !confirm('Cambiar el mes de inicio puede modificar la deuda. Los pagos existentes no se reasignarán. ¿Continuar?')) return;
  if (neighbor && form.elements.no_paga_cuota.checked !== neighbor.no_paga_cuota
    && !confirm('Cambiar esta opción afecta todas las cuotas, también las anteriores. Los pagos registrados se conservan. ¿Continuar?')) return;
  withBusy(form, async () => {
    const parameters = {
      p_nombre: form.elements.nombre.value.trim(), p_rut: rut,
      p_inicio: `${form.elements.inicio.value}-01`,
      p_no_paga_cuota: form.elements.no_paga_cuota.checked,
      p_numero_socio: form.elements.numero_socio.value.trim() || null
    };
    const name = neighbor ? 'cuotas_editar_vecino' : 'cuotas_crear_vecino';
    const args = neighbor ? { p_vecino: neighbor.id, ...parameters } : parameters;
    try {
      await rpc(name, args);
    } catch (error) {
      if (error.code !== 'PGRST202') throw error;
      if (parameters.p_numero_socio !== null) {
        throw new Error('Para guardar el número de socio, ejecuta supabase/numero_socio.sql en Supabase.');
      }
      const { p_numero_socio, ...withoutMemberNumber } = args;
      try {
        await rpc(name, withoutMemberNumber);
      } catch (legacyError) {
        if (legacyError.code !== 'PGRST202') throw legacyError;
        if (parameters.p_no_paga_cuota || neighbor?.no_paga_cuota !== undefined) {
          throw new Error('Para habilitar esta opción, ejecuta supabase/exencion_cuotas.sql en Supabase.');
        }
        const { p_no_paga_cuota, ...legacyArgs } = withoutMemberNumber;
        await rpc(name, legacyArgs);
      }
    }
    resetNeighborForm();
    await updateAfterSave(neighbor ? 'Datos del vecino modificados.' : 'Vecino agregado.');
  });
});
$('#neighbor-form [name="rut"]').addEventListener('blur', event => {
  const formatted = formatRut(event.currentTarget.value);
  if (formatted) event.currentTarget.value = formatted;
});

$('#neighbor-cancel').addEventListener('click', () => {
  resetNeighborForm();
  message.hidden = true;
  $('#neighbor-form').elements.nombre.focus();
});

$('#export-neighbors').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  message.hidden = true;
  try {
    if (!yearInput.reportValidity()) return;
    const version = loadVersion;
    const data = await rpc('cuotas_datos', { p_anio: Number(yearInput.value) });
    if (!session || version !== loadVersion) throw new Error('La sesión o los datos cambiaron. Vuelve a intentar la descarga.');
    const buffer = await ExportarVecinos.crearArchivo(data.vecinos);
    if (!session || version !== loadVersion) throw new Error('La sesión o los datos cambiaron. Vuelve a intentar la descarga.');
    const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'vecinos.xlsx';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    showMessage(`No se pudo descargar el Excel: ${error.message}`, true);
  } finally {
    button.disabled = false;
  }
});

$('#export-cuotas').addEventListener('click', async event => {
  if (!session) return;
  const button = event.currentTarget;
  let activeSession = session;
  button.disabled = true;
  $('#export-cuotas-status').textContent = 'Preparando Excel…';
  try {
    await accessToken();
    activeSession = session;
    const data = await rpc('cuotas_exportar_cuotas', {});
    if (session !== activeSession) return;
    const buffer = await ExportarVecinos.crearArchivoCuotas(data);
    if (session !== activeSession) return;
    const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'cuotas-universal.xlsx';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    $('#export-cuotas-status').textContent = 'Excel preparado con los datos del sistema.';
  } catch (error) {
    if (session === activeSession) {
      $('#export-cuotas-status').textContent = error.code === 'PGRST202'
        ? 'Para habilitar la descarga, ejecuta supabase/exportar_cuotas.sql en Supabase.'
        : `No se pudo descargar el Excel: ${error.message}`;
    }
  } finally {
    button.disabled = false;
  }
});

$('#fee-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  withBusy(form, async () => {
    await rpc('cuotas_guardar_arancel', { p_anio: Number(form.elements.anio.value), p_monto: Number(form.elements.monto.value) });
    yearInput.value = form.elements.anio.value;
    $('#current-fee').textContent = 'Actualizando valor de la cuota…';
    $('#fee-list').replaceChildren();
    $('#fee-list-table').hidden = true;
    $('#fee-list-status').textContent = 'Actualizando valores de cuota…';
    await updateAfterSave('Monto anual guardado.');
  });
});

$('#portal-password-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  withBusy(form, async () => {
    const password = form.elements.password.value;
    if (password !== form.elements.confirmation.value) {
      throw new Error('Las claves no coinciden.');
    }
    if (new TextEncoder().encode(password).length > 72) {
      throw new Error('La clave es demasiado larga. Usa un máximo de 72 bytes.');
    }
    await rpc('cuotas_cambiar_clave_portal', { p_clave: password });
    form.reset();
    showMessage('Clave común cambiada. Comunícala a los vecinos.');
  });
});

$('#payment-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  withBusy(form, async () => {
    await rpc('cuotas_registrar_pago', {
      p_vecino: Number(form.elements.vecino.value), p_monto: Number(form.elements.monto.value),
      p_fecha: form.elements.fecha.value, p_comprobante: form.elements.comprobante.value
    });
    form.elements.monto.value = '';
    form.elements.comprobante.value = '';
    resetPaymentEdit();
    await updateAfterSave('Pago registrado.');
  });
});

$('#payment-edit-search').addEventListener('input', () => {
  paymentEditVersion++;
  paymentEditQuery = '';
  resetPaymentEdit();
  $('#payment-edit-results').replaceChildren();
  $('#payment-edit-search-status').textContent = 'Ingresa un comprobante y pulsa Buscar comprobante.';
});
$('#payment-edit-search-form').addEventListener('submit', event => {
  event.preventDefault();
  resetPaymentEdit();
  paymentEditQuery = $('#payment-edit-search').value.trim();
  searchPaymentEdit();
});
$('#payment-edit-add-month').addEventListener('click', () => { useManualPaymentEdit(); addPaymentEditMonth(); });
$('#payment-edit-form').addEventListener('input', event => {
  if (event.target.name === 'monto' || event.target.name === 'fecha') schedulePaymentCalculation();
});
$('#payment-edit-cancel').addEventListener('click', resetPaymentEdit);
$('#payment-edit-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  const selected = editingPayment;
  if (!selected) return;
  const applications = [...document.querySelectorAll('#payment-edit-months .payment-edit-month')].map(row => ({
    mes: `${row.querySelector('input[name="mes"]').value}-01`,
    monto: Number(row.querySelector('input[name="aplicado"]').value)
  })).sort((a, b) => a.mes.localeCompare(b.mes));
  if (new Set(applications.map(item => item.mes)).size !== applications.length) {
    showMessage('No puedes repetir un mes en el mismo pago.', true);
    return;
  }
  const original = originalPayment(selected.payment);
  const amount = Number(form.elements.monto.value);
  if (paymentCalculationPending) {
    showMessage('Espera a que termine el recálculo de meses.', true);
    return;
  }
  if (paymentCalculationFailed) {
    showMessage('Corrige el error de recálculo o ajusta los meses manualmente.', true);
    return;
  }
  const total = applications.reduce((sum, item) => sum + item.monto, 0);
  if ((amount !== original.monto || JSON.stringify(applications) !== JSON.stringify(original.aplicaciones)) && total !== amount) {
    showMessage('La suma aplicada a los meses debe coincidir con el monto del pago.', true);
    return;
  }
  if (!confirm(`¿Guardar la modificación del comprobante ${selected.payment.comprobante} de ${selected.neighbor.nombre}? Monto: ${money.format(amount)}.${paymentAutomatic ? ' Se redistribuirán todos sus pagos vigentes según la vista previa.' : ' Esto puede modificar la deuda y los totales.'}`)) return;
  const activeSession = session;
  withBusy(form, async () => {
    try {
      const parameters = {
        p_pago: selected.payment.id, p_fecha: form.elements.fecha.value || null,
        p_monto: amount, p_original: original
      };
      if (paymentAutomatic) {
        await rpc('cuotas_guardar_redistribucion', { ...parameters, p_distribucion: paymentAutomatic });
      } else {
        await rpc('cuotas_editar_pago', { ...parameters, p_aplicaciones: applications });
      }
    } catch (error) {
      if (error.code === 'PGRST202') throw new Error(paymentAutomatic
        ? 'Para recalcular, ejecuta supabase/redistribuir_pagos.sql en Supabase.'
        : 'Para modificar pagos, ejecuta supabase/editar_pago.sql en Supabase.');
      throw error;
    }
    if (session !== activeSession) return;
    if (editingPayment === selected) resetPaymentEdit();
    await updateAfterSave('Pago modificado.');
  });
});

async function cancelPayment(id, button) {
  const reason = prompt('Indica el motivo de la anulación:');
  if (reason === null) return;
  if (!reason.trim()) { showMessage('Debes indicar un motivo de anulación.', true); return; }
  button.disabled = true;
  try {
    await rpc('cuotas_anular_pago', { p_pago: id, p_motivo: reason });
    resetPaymentEdit();
    await updateAfterSave('Pago anulado.');
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    button.disabled = false;
  }
}

function changeYear(value) {
  yearInput.value = value;
  load().catch(error => showMessage(error.message, true));
}

yearInput.addEventListener('change', () => changeYear(yearInput.value));
const today = new Date();
for (let year = overviewLastYear; year >= overviewFirstYear; year--) {
  $('#history-overview-year').add(new Option(String(year), String(year)));
}
$('#history-overview-year').value = defaultOverviewYear();
yearInput.value = today.getFullYear();
$('#fee-form').elements.anio.value = today.getFullYear();
$('#payment-form').elements.fecha.value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
