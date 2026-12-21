/**
 * Compras y tesorería: órdenes de compra, recepciones, facturas, gastos, órdenes de pago, cheques, bancos y cajas.
 * Los pasos se agendan con s.at(fecha) y corren en orden cronológico (numeración y asientos correlativos).
 */
import { type DemoContext, d, r2 } from './context';
import { createExpense, createInvoice, createOrder, createReceiving, type ExpenseInput, type InvoiceInput, type OrderInput, type ReceivingInput } from './purchases-docs';
import { bankMove, type BankMoveInput, bankToCash, bankTransfer, cashExpense, cashToBank, costCenter, createState, partner, pendingOf, pick, type PurchasesState, refreshBankBalances } from './purchases-lib';
import { buildCashSessions, cashOwnCheck, cashStart, createPaymentOrder, createProjection, payCardStatement, type PaymentOrderInput, type ProjectionInput } from './purchases-treasury';

const [ACEROS, PINTURAS, HERRAMIENTAS, LOGEX, INMOBILIARIA, ESTUDIO, EDENOR] = [1, 2, 3, 4, 5, 6, 7].map((n) => `PROV-00${n}`);
const NACION = 'Banco Nación';
const GALICIA = 'Banco Galicia';
const MP = 'Mercado Pago';
const RENTS = [
  ['2026-07-01', 320_000],
  ['2026-08-03', 320_000],
  ['2026-09-01', 320_000],
  ['2026-10-01', 350_000],
  ['2026-11-02', 350_000],
  ['2026-12-01', 350_000],
] as const;
const POWER = [
  ['2026-07-14', '2026-07-24', 86_400],
  ['2026-08-13', '2026-08-24', 91_250.5],
  ['2026-09-14', '2026-09-24', 88_730],
  ['2026-10-14', '2026-10-26', 94_120.75],
  ['2026-11-13', '2026-12-03', 102_380.4],
  ['2026-12-14', '2026-12-28', 108_900],
] as const;

export async function seedPurchases(ctx: DemoContext) {
  const s = await createState(ctx);
  const main = await cashStart(s, 'CAJA-01', 350_000);
  const petty = await cashStart(s, 'CAJA-02', 0);
  /** Caja Principal si la fecha no cae en sesiones ya cerradas por ventas; si no, Caja Chica */
  const cashFor = (date: string) => (!main.closedUntil || date > main.closedUntil ? 'CAJA-01' : 'CAJA-02');

  schedulePurchases(s);
  scheduleExpenses(s);
  schedulePayments(s, cashFor);
  scheduleTreasury(s, cashFor);
  await s.runTimeline();

  await buildCashSessions(s, 'CAJA-01', main, [
    { from: '2026-07-01', to: '2026-07-31' },
    { from: '2026-08-01', to: '2026-08-31' },
    { from: '2026-09-01', to: '2026-09-30', difference: -1_500 },
    { from: '2026-10-01', to: '2026-10-31' },
    { from: '2026-11-01', to: '2026-11-30' },
    { from: '2026-12-01' },
  ]);
  await buildCashSessions(s, 'CAJA-02', petty, [
    { from: '2026-07-01', to: '2026-08-31' },
    { from: '2026-09-01', to: '2026-10-31', difference: -350 },
    { from: '2026-11-01', to: '2026-11-30', difference: 200 },
    { from: '2026-12-01' },
  ]);
  await seedProjections(s);
  await refreshBankBalances(s);
}

// ---------------------------------------------------------------- Compras

function schedulePurchases(s: PurchasesState) {
  const order = (key: string, o: OrderInput) => s.at(o.date, () => createOrder(s, key, o));
  const receive = (r: ReceivingInput) => s.at(r.date, () => createReceiving(s, r));
  const invoice = (key: string, f: InvoiceInput) => s.at(f.date, () => createInvoice(s, key, f));
  const iibb = (rate: number) => ({ type: 'IIBB' as const, jurisdiction: 'Buenos Aires', rate });

  // OC1: recibida y facturada completa
  order('OC1', { supplier: ACEROS, date: '2026-07-03', delivery: '2026-07-10', status: 'APPROVED', lines: [['PRD-001', 20], ['PRD-002', 10]] });
  receive({ date: '2026-07-10', order: 'OC1', lines: [['PRD-001', 20], ['PRD-002', 10]] });
  invoice('F1', { supplier: ACEROS, type: 'FACTURA_A', number: '0003-00012450', date: '2026-07-10', due: '2026-08-10', order: 'OC1', lines: [{ code: 'PRD-001', qty: 20 }, { code: 'PRD-002', qty: 10 }] });
  invoice('F2', { supplier: LOGEX, type: 'FACTURA_A', number: '0002-00004810', date: '2026-07-10', due: '2026-07-10', lines: [{ description: 'Flete Aceros - Depósito Central', qty: 1, cost: 45_000 }] });
  invoice('F3', { supplier: ESTUDIO, type: 'FACTURA_C', number: '0001-00000731', date: '2026-07-31', due: '2026-08-05', lines: [{ description: 'Honorarios contables julio 2026', qty: 1, cost: 180_000, vatRate: 0 }] });

  // OC2: recibida en dos remitos
  order('OC2', { supplier: PINTURAS, date: '2026-08-04', delivery: '2026-08-14', status: 'APPROVED', lines: [['PRD-004', 10], ['PRD-005', 20], ['PRD-006', 25]] });
  receive({ date: '2026-08-11', order: 'OC2', lines: [['PRD-004', 10], ['PRD-005', 8]], notes: 'Entrega parcial, resto la semana próxima' });
  receive({ date: '2026-08-18', order: 'OC2', lines: [['PRD-005', 12], ['PRD-006', 25]] });
  invoice('F4', { supplier: PINTURAS, type: 'FACTURA_A', number: '0005-00008812', date: '2026-08-18', due: '2026-09-02', order: 'OC2', perceptions: [iibb(3)], lines: [{ code: 'PRD-004', qty: 10 }, { code: 'PRD-005', qty: 20 }, { code: 'PRD-006', qty: 25 }] });

  // Compra directa con IVA 10,5%, devolución parcial y saldo vencido
  invoice('F5', { supplier: ACEROS, type: 'FACTURA_A', number: '0003-00012688', date: '2026-08-25', due: '2026-09-24', lines: [{ code: 'PRD-012', qty: 10 }] });
  receive({ date: '2026-08-26', invoice: 'F5', lines: [['PRD-012', 10, 'Una bolsa con el envase dañado']] });
  invoice('NC1', { supplier: ACEROS, type: 'NOTA_CREDITO_A', number: '0003-00000914', date: '2026-10-16', original: 'F5', lines: [{ code: 'PRD-012', qty: 1 }], notes: 'Devolución de bolsa dañada' });

  // OC3: pagada con retenciones
  order('OC3', { supplier: HERRAMIENTAS, date: '2026-09-07', delivery: '2026-09-15', status: 'APPROVED', lines: [['PRD-007', 6], ['PRD-008', 4], ['PRD-009', 15]] });
  receive({ date: '2026-09-15', order: 'OC3', lines: [['PRD-007', 6], ['PRD-008', 4], ['PRD-009', 15]] });
  invoice('F6', { supplier: HERRAMIENTAS, type: 'FACTURA_A', number: '0010-00023317', date: '2026-09-15', due: '2026-10-15', order: 'OC3', perceptions: [{ type: 'IVA', rate: 3 }], lines: [{ code: 'PRD-007', qty: 6 }, { code: 'PRD-008', qty: 4 }, { code: 'PRD-009', qty: 15 }] });
  invoice('F7', { supplier: LOGEX, type: 'FACTURA_B', number: '0002-00001205', date: '2026-09-22', due: '2026-09-22', lines: [{ description: 'Flete urgente (IVA incluido)', qty: 1, cost: 60_500, vatRate: 0 }] });

  // OC4: tres cuotas, facturadas dos
  order('OC4', { supplier: ACEROS, date: '2026-10-05', delivery: '2026-10-13', status: 'APPROVED', installments: ['2026-10-20', '2026-12-14', '2027-01-13'], conditions: '3 cuotas iguales', lines: [['PRD-002', 15], ['PRD-003', 15]] });
  receive({ date: '2026-10-13', order: 'OC4', lines: [['PRD-002', 15], ['PRD-003', 15]] });
  invoice('F8', { supplier: ACEROS, type: 'FACTURA_A', number: '0003-00012977', date: '2026-10-13', due: '2026-10-20', order: 'OC4', installment: 1, lines: [{ code: 'PRD-002', qty: 5 }, { code: 'PRD-003', qty: 5 }], notes: 'Cuota 1/3' });
  invoice('F12', { supplier: ACEROS, type: 'FACTURA_A', number: '0003-00013240', date: '2026-11-13', due: '2026-12-14', order: 'OC4', installment: 2, lines: [{ code: 'PRD-002', qty: 5 }, { code: 'PRD-003', qty: 5 }], notes: 'Cuota 2/3' });

  invoice('F9', { supplier: PINTURAS, type: 'FACTURA_A', number: '0005-00009107', date: '2026-10-20', due: '2026-11-04', lines: [{ code: 'PRD-006', qty: 20 }, { code: 'PRD-005', qty: 10 }] });
  receive({ date: '2026-10-21', invoice: 'F9', warehouse: 'DEP-02', lines: [['PRD-006', 20], ['PRD-005', 10]] });
  order('OC5', { supplier: HERRAMIENTAS, date: '2026-10-22', delivery: '2026-11-05', status: 'CANCELLED', lines: [['PRD-008', 6]], notes: 'Cancelada: el proveedor no tenía stock' });
  invoice('F10', { supplier: ESTUDIO, type: 'FACTURA_C', number: '0001-00000758', date: '2026-10-30', due: '2026-11-06', lines: [{ description: 'Honorarios contables octubre 2026', qty: 1, cost: 195_000, vatRate: 0 }] });

  // Remito mal cargado: confirmado y anulado (se repone el stock)
  receive({ date: '2026-11-05', supplier: HERRAMIENTAS, lines: [['PRD-009', 5]], status: 'CANCELLED', cancelledOn: '2026-11-06', notes: 'Anulado: la mercadería era de otro cliente' });

  // OC6: recepción parcial; factura vencida impaga
  order('OC6', { supplier: HERRAMIENTAS, date: '2026-11-03', delivery: '2026-11-20', status: 'APPROVED', lines: [['PRD-010', 60], ['PRD-011', 50], ['PRD-009', 20]] });
  receive({ date: '2026-11-12', order: 'OC6', lines: [['PRD-010', 60], ['PRD-011', 20]], notes: 'Faltan discos y 30 cajas de tornillos' });
  receive({ date: '2026-12-18', order: 'OC6', lines: [['PRD-011', 30], ['PRD-009', 20]], status: 'DRAFT', notes: 'Pendiente de control en depósito' });
  invoice('F11', { supplier: HERRAMIENTAS, type: 'FACTURA_A', number: '0010-00023980', date: '2026-11-12', due: '2026-12-14', order: 'OC6', lines: [{ code: 'PRD-010', qty: 60 }, { code: 'PRD-011', qty: 20 }] });

  invoice('F13', { supplier: LOGEX, type: 'FACTURA_A', number: '0002-00005066', date: '2026-11-18', due: '2026-11-20', lines: [{ description: 'Fletes a obra noviembre', qty: 2, cost: 40_000 }] });
  order('OC7', { supplier: PINTURAS, date: '2026-11-20', delivery: '2026-12-02', status: 'APPROVED', lines: [['PRD-004', 10], ['PRD-005', 20]], notes: 'Recibida, falta la factura' });
  receive({ date: '2026-12-02', order: 'OC7', warehouse: 'DEP-02', lines: [['PRD-004', 10], ['PRD-005', 20]] });
  invoice('F14', { supplier: HERRAMIENTAS, type: 'FACTURA_A', number: '0010-00024155', date: '2026-11-25', due: '2026-12-28', perceptions: [iibb(2.5)], lines: [{ code: 'PRD-008', qty: 3 }] });
  receive({ date: '2026-11-26', invoice: 'F14', lines: [['PRD-008', 3]] });
  invoice('F15', { supplier: ESTUDIO, type: 'FACTURA_C', number: '0001-00000771', date: '2026-11-30', due: '2026-12-21', lines: [{ description: 'Honorarios contables noviembre 2026', qty: 1, cost: 195_000, vatRate: 0 }] });
  invoice('F18', { supplier: LOGEX, type: 'FACTURA_A', number: '0002-00005091', date: '2026-12-01', due: '2026-12-10', status: 'CANCELLED', lines: [{ description: 'Flete duplicado', qty: 1, cost: 40_000 }], notes: 'Anulada: comprobante cargado por error' });
  invoice('NC2', { supplier: HERRAMIENTAS, type: 'NOTA_CREDITO_A', number: '0010-00001733', date: '2026-12-03', lines: [{ description: 'Bonificación por volumen', qty: 1, cost: 40_000 }] });
  invoice('NC3', { supplier: LOGEX, type: 'NOTA_CREDITO_A', number: '0002-00000288', date: '2026-12-04', lines: [{ description: 'Descuento por demora en la entrega', qty: 1, cost: 15_000 }], notes: 'Sin facturas pendientes: queda como saldo a favor' });
  order('OC8', { supplier: ACEROS, date: '2026-12-02', delivery: '2026-12-28', status: 'APPROVED', lines: [['PRD-001', 30], ['PRD-012', 10]] });
  invoice('F16', { supplier: PINTURAS, type: 'FACTURA_A', number: '0005-00009466', date: '2026-12-09', due: '2026-12-24', lines: [{ code: 'PRD-004', qty: 5 }] });
  receive({ date: '2026-12-10', invoice: 'F16', lines: [['PRD-004', 5]] });
  order('OC9', { supplier: HERRAMIENTAS, date: '2026-12-10', delivery: '2027-01-08', status: 'PENDING_APPROVAL', installments: ['2027-01-20', '2027-02-19'], conditions: '2 cuotas iguales', lines: [['PRD-007', 8], ['PRD-009', 25]] });
  invoice('ND1', { supplier: ACEROS, type: 'NOTA_DEBITO_A', number: '0003-00000402', date: '2026-12-15', due: '2026-12-30', original: 'F5', lines: [{ description: 'Intereses por pago fuera de término', qty: 1, cost: 18_000 }] });
  order('OC10', { supplier: PINTURAS, date: '2026-12-17', status: 'DRAFT', lines: [['PRD-006', 40]], notes: 'Reposición de enero, a confirmar cantidades' });
  invoice('F17', { supplier: ACEROS, type: 'FACTURA_A', number: '0003-00013502', date: '2026-12-18', due: '2027-01-18', status: 'DRAFT', lines: [{ code: 'PRD-003', qty: 8 }] });
  invoice('NC4', { supplier: PINTURAS, type: 'NOTA_CREDITO_A', number: '0005-00000620', date: '2026-12-18', status: 'DRAFT', original: 'F16', lines: [{ code: 'PRD-004', qty: 1 }], notes: 'Pendiente de aprobación del proveedor' });
}

// ---------------------------------------------------------------- Gastos

function scheduleExpenses(s: PurchasesState) {
  const expense = (key: string, e: ExpenseInput) => s.at(e.date, () => createExpense(s, key, e));

  for (const [i, [date, amount]] of RENTS.entries()) {
    expense(`ALQ${i + 7}`, { category: 'Alquileres', supplier: INMOBILIARIA, description: `Alquiler local y depósito ${date.slice(5, 7)}/2026`, amount, date, due: `${date.slice(0, 7)}-10`, costCenter: 'Administración' });
  }
  for (const [i, [date, due, amount]] of POWER.entries()) {
    expense(`LUZ${i + 7}`, { category: 'Servicios', supplier: EDENOR, description: `Energía eléctrica ${date.slice(5, 7)}/2026`, amount, date, due, costCenter: 'Depósito' });
  }
  for (const [key, date, due, amount] of [
    ['NET8', '2026-08-10', '2026-08-20', 38_000],
    ['NET10', '2026-10-09', '2026-10-20', 41_500],
    ['NET12', '2026-12-10', '2026-12-22', 41_500],
  ] as const) {
    expense(key, { category: 'Servicios', description: `Internet y telefonía ${date.slice(5, 7)}/2026`, amount, date, due, costCenter: 'Administración' });
  }
  for (const [key, date, amount] of [
    ['NAFTA9', '2026-09-08', 32_000],
    ['NAFTA10', '2026-10-07', 35_500],
    ['NAFTA11', '2026-11-11', 38_200],
    ['NAFTA12', '2026-12-09', 40_100],
  ] as const) {
    expense(key, { category: 'Movilidad', description: 'Combustible camioneta de reparto', amount, date, due: date, costCenter: 'Logística' });
  }
  expense('PORTON', { category: 'Mantenimiento', description: 'Reparación del portón del depósito', amount: 290_000, date: '2026-08-26', due: '2026-08-28', costCenter: 'Depósito' });
  expense('LIB9', { category: 'Librería', description: 'Resmas y tóner', amount: 28_500, date: '2026-09-03', due: '2026-09-04', costCenter: 'Administración' });
  expense('VIAJE', { category: 'Movilidad', description: 'Viáticos visita a clientes en Rosario', amount: 84_000, date: '2026-09-17', due: '2026-09-17', costCenter: 'Comercial' });
  expense('REVISTA', { category: 'Librería', description: 'Suscripción revista técnica', amount: 15_000, date: '2026-10-21', costCenter: 'Dirección', status: 'CANCELLED', notes: 'Anulado: estaba duplicado' });
  expense('ELEVADOR', { category: 'Mantenimiento', description: 'Service del autoelevador', amount: 260_000, date: '2026-11-16', due: '2026-12-04', costCenter: 'Depósito' });
  expense('LIB11', { category: 'Librería', description: 'Artículos de oficina', amount: 31_750, date: '2026-11-19', due: '2026-11-19', costCenter: 'Administración' });
  expense('LEGAL', { category: 'Honorarios', description: 'Revisión del contrato de alquiler', amount: 220_000, date: '2026-12-16', due: '2027-01-08', costCenter: 'Dirección', status: 'DRAFT' });
  expense('PINTURA', { category: 'Mantenimiento', description: 'Pintura de oficinas', amount: 175_000, date: '2026-12-18', due: '2027-01-15', costCenter: 'Administración', status: 'DRAFT' });
}

// ---------------------------------------------------------------- Pagos

function schedulePayments(s: PurchasesState, cashFor: (date: string) => string) {
  const pay = (p: PaymentOrderInput) => s.at(p.date, () => createPaymentOrder(s, p));

  pay({ date: '2026-07-03', supplier: INMOBILIARIA, items: [{ expense: 'ALQ7' }], payments: [{ method: 'TRANSFER', bank: NACION }] });
  pay({ date: '2026-07-10', supplier: LOGEX, items: [{ invoice: 'F2' }], payments: [{ method: 'CASH', register: cashFor('2026-07-10') }] });
  pay({ date: '2026-07-21', supplier: EDENOR, items: [{ expense: 'LUZ7' }], payments: [{ method: 'TRANSFER', bank: GALICIA }] });
  pay({ date: '2026-08-05', supplier: ESTUDIO, items: [{ invoice: 'F3' }], payments: [{ method: 'TRANSFER', bank: GALICIA }] });
  pay({ date: '2026-08-05', supplier: INMOBILIARIA, items: [{ expense: 'ALQ8' }], payments: [{ method: 'TRANSFER', bank: NACION }] });
  pay({ date: '2026-08-07', supplier: ACEROS, items: [{ invoice: 'F1' }], payments: [{ method: 'TRANSFER', bank: NACION }] });
  pay({ date: '2026-08-14', items: [{ expense: 'NET8' }], payments: [{ method: 'TRANSFER', bank: MP }] });
  pay({ date: '2026-08-20', supplier: EDENOR, items: [{ expense: 'LUZ8' }], payments: [{ method: 'TRANSFER', bank: MP }] });
  pay({ date: '2026-08-28', items: [{ expense: 'PORTON' }], payments: [{ method: 'CREDIT_CARD', card: 'Mastercard Nación', installments: 6 }], notes: '6 cuotas sin interés' });
  // Cheque propio + transferencia
  pay({ date: '2026-09-02', supplier: PINTURAS, items: [{ invoice: 'F4' }], payments: [{ method: 'CHECK', bank: NACION, number: '00012301', due: '2026-09-30', amount: 700_000 }, { method: 'TRANSFER', bank: GALICIA }] });
  pay({ date: '2026-09-03', supplier: INMOBILIARIA, items: [{ expense: 'ALQ9' }], payments: [{ method: 'TRANSFER', bank: NACION }] });
  pay({ date: '2026-09-04', items: [{ expense: 'LIB9' }], payments: [{ method: 'CASH', register: 'CAJA-02' }] });
  pay({ date: '2026-09-08', items: [{ expense: 'NAFTA9' }], payments: [{ method: 'CASH', register: 'CAJA-02' }] });
  pay({ date: '2026-09-17', items: [{ expense: 'VIAJE' }], payments: [{ method: 'CREDIT_CARD', card: 'Amex Roberto Martínez', installments: 1 }], notes: 'Pagado con la tarjeta del socio' });
  pay({ date: '2026-09-21', supplier: EDENOR, items: [{ expense: 'LUZ9' }], payments: [{ method: 'TRANSFER', bank: MP }] });
  pay({ date: '2026-09-22', supplier: LOGEX, items: [{ invoice: 'F7' }], payments: [{ method: 'DEBIT_CARD', bank: NACION, card: 'Débito Nación' }] });
  // Pago parcial con e-cheq: el resto queda vencido
  pay({ date: '2026-09-24', supplier: ACEROS, items: [{ invoice: 'F5', amount: 250_000 }], payments: [{ method: 'ECHEQ', bank: GALICIA, number: 'E0004581', due: '2026-10-23' }] });
  pay({ date: '2026-10-02', supplier: INMOBILIARIA, items: [{ expense: 'ALQ10' }], payments: [{ method: 'CHECK', bank: NACION, number: '00012302', due: '2026-10-16' }] });
  pay({ date: '2026-10-07', items: [{ expense: 'NAFTA10' }], payments: [{ method: 'CASH', register: 'CAJA-02' }] });
  // Retenciones practicadas: Ganancias sobre el neto menos el mínimo no sujeto ($224.000) e IIBB sobre el neto
  pay({
    date: '2026-10-14',
    supplier: HERRAMIENTAS,
    items: [{ invoice: 'F6' }],
    withholdings: [{ regime: 'Ganancias - Compra de bienes', base: 871_000 - 224_000 }, { regime: 'IIBB Buenos Aires - Agente de retención', base: 871_000 }],
    payments: [{ method: 'TRANSFER', bank: GALICIA }],
  });
  pay({ date: '2026-10-16', items: [{ expense: 'NET10' }], payments: [{ method: 'TRANSFER', bank: MP }] });
  pay({
    date: '2026-10-20',
    supplier: ACEROS,
    items: [{ invoice: 'F8' }],
    withholdings: [{ regime: 'Ganancias - Compra de bienes', base: 284_000 - 224_000 }, { regime: 'IIBB Buenos Aires - Agente de retención', base: 284_000 }],
    payments: [{ method: 'TRANSFER', bank: NACION }],
    notes: 'Cuota 1/3 de la orden de compra',
  });
  pay({ date: '2026-10-21', supplier: EDENOR, items: [{ expense: 'LUZ10' }], payments: [{ method: 'TRANSFER', bank: NACION }] });
  pay({ date: '2026-10-26', partner: { name: 'Roberto Martínez', installments: 1 }, payments: [{ method: 'TRANSFER', bank: GALICIA }], notes: 'Devolución de viáticos pagados con su tarjeta' });
  pay({ date: '2026-11-04', supplier: PINTURAS, items: [{ invoice: 'F9' }], payments: [{ method: 'CREDIT_CARD', card: 'Visa Empresa Galicia', installments: 3 }] });
  pay({ date: '2026-11-05', supplier: INMOBILIARIA, items: [{ expense: 'ALQ11' }], payments: [{ method: 'ECHEQ', bank: GALICIA, number: 'E0004592', due: '2026-12-22' }] });
  // Pago combinado: efectivo + transferencia
  pay({ date: '2026-11-06', supplier: ESTUDIO, items: [{ invoice: 'F10' }], payments: [{ method: 'CASH', register: cashFor('2026-11-06'), amount: 45_000 }, { method: 'TRANSFER', bank: GALICIA }] });
  pay({ date: '2026-11-11', items: [{ expense: 'NAFTA11' }], payments: [{ method: 'CASH', register: 'CAJA-02' }] });
  pay({ date: '2026-11-19', items: [{ expense: 'LIB11' }], payments: [{ method: 'CASH', register: 'CAJA-02' }] });
  pay({ date: '2026-11-20', supplier: LOGEX, items: [{ invoice: 'F13' }], payments: [{ method: 'CREDIT_CARD', card: 'Amex Roberto Martínez', installments: 2 }], notes: 'Pagado con la tarjeta del socio' });
  pay({ date: '2026-11-27', items: [{ expense: 'ELEVADOR', amount: 130_000 }], payments: [{ method: 'TRANSFER', bank: NACION }], notes: '50% de anticipo' });
  pay({ date: '2026-12-04', supplier: INMOBILIARIA, items: [{ expense: 'ALQ12', amount: 150_000 }], payments: [{ method: 'TRANSFER', bank: NACION }] });
  pay({ date: '2026-12-09', items: [{ expense: 'NAFTA12' }], payments: [{ method: 'CASH', register: 'CAJA-02' }] });
  pay({ date: '2026-12-09', partner: { name: 'Roberto Martínez', installments: 1 }, payments: [{ method: 'TRANSFER', bank: GALICIA }], notes: 'Devolución cuota de tarjeta' });
  pay({ date: '2026-12-11', supplier: ACEROS, items: [{ invoice: 'F12', amount: 150_000 }], payments: [{ method: 'CHECK', bank: NACION, number: '00012304', due: '2027-01-15' }], notes: 'A cuenta de la cuota 2/3' });
  s.at('2026-12-16', () => endorseReceivedCheck(s));
  // Anulada antes de confirmar: el comprobante era un duplicado
  pay({ date: '2026-12-02', supplier: LOGEX, items: [{ invoice: 'F18' }], payments: [{ method: 'TRANSFER', bank: GALICIA }], status: 'CANCELLED', notes: 'Anulada: factura cargada por error' });
  pay({ date: '2026-12-18', supplier: ESTUDIO, items: [{ invoice: 'F15' }], payments: [{ method: 'TRANSFER', bank: NACION }], status: 'DRAFT', notes: 'Pendiente de autorización' });
  pay({ date: '2026-12-21', supplier: EDENOR, items: [{ expense: 'LUZ11' }, { expense: 'LUZ12' }], payments: [{ method: 'TRANSFER', bank: GALICIA }], status: 'DRAFT' });
}

/** Paga parte de una factura endosando un cheque de cobranza, si ventas dejó más de uno en cartera */
async function endorseReceivedCheck(s: PurchasesState) {
  const { db, companyId } = s.ctx;
  const date = '2026-12-16';
  const checks = await db.check.findMany({
    where: { companyId, type: 'THIRD_PARTY', status: 'PORTFOLIO', receiptPayment: { receipt: { status: 'CONFIRMED', date: { lte: d(date) } } } },
    orderBy: { amount: 'asc' },
    select: { id: true, amount: true, isElectronic: true },
  });
  if (checks.length < 2) return;
  for (const [key, code] of [['F11', HERRAMIENTAS], ['F5', ACEROS], ['F16', PINTURAS], ['F14', HERRAMIENTAS]] as const) {
    const check = checks.find((c) => Number(c.amount) <= pendingOf(pick(s.invoices, key)));
    if (!check) continue;
    const amount = Number(check.amount);
    await createPaymentOrder(s, {
      date,
      supplier: code,
      items: [{ invoice: key, amount }],
      payments: [{ method: check.isElectronic ? 'ECHEQ' : 'CHECK', endorsedCheckId: check.id, amount }],
      notes: 'Pago con cheque de terceros endosado',
    });
    return;
  }
}

// ---------------------------------------------------------------- Bancos, cajas y socios

function scheduleTreasury(s: PurchasesState, cashFor: (date: string) => string) {
  const { db, companyId, userId, postEntry } = s.ctx;
  const move = (m: BankMoveInput) => s.at(m.date, async () => void (await bankMove(s, m)));
  const onMain = (date: string, run: (register: string) => Promise<void>) => {
    if (cashFor(date) === 'CAJA-01') s.at(date, () => run('CAJA-01'));
  };

  // Fondeo de cajas y transferencias entre cuentas
  for (const [date, amount] of [['2026-07-02', 120_000], ['2026-10-01', 100_000], ['2026-11-03', 100_000], ['2026-12-02', 80_000]] as const) {
    s.at(date, () => bankToCash(s, { from: NACION, to: 'CAJA-02', amount, date, description: 'Reposición de caja chica' }));
  }
  onMain('2026-08-10', (to) => bankToCash(s, { from: NACION, to, amount: 100_000, date: '2026-08-10', description: 'Extracción para caja principal' }));
  onMain('2026-10-08', (register) => cashExpense(s, { register, amount: 12_500, date: '2026-10-08', description: 'Artículos de limpieza', costCenter: 'Administración' }));
  onMain('2026-11-24', (from) => cashToBank(s, { from, to: GALICIA, amount: 100_000, date: '2026-11-24', description: 'Depósito de efectivo de caja' }));
  s.at('2026-12-15', () => cashExpense(s, { register: 'CAJA-02', amount: 9_500, date: '2026-12-15', description: 'Refrigerio reunión de equipo', costCenter: 'Dirección' }));
  s.at('2026-12-21', () => cashExpense(s, { register: cashFor('2026-12-21'), amount: 14_800, date: '2026-12-21', description: 'Moto mensajería', costCenter: 'Logística' }));
  s.at('2026-08-12', () => bankTransfer(s, { from: GALICIA, to: MP, amount: 400_000, date: '2026-08-12', description: 'Fondeo de billetera para servicios' }));
  s.at('2026-09-30', () => bankTransfer(s, { from: NACION, to: GALICIA, amount: 200_000, date: '2026-09-30', description: 'Traspaso entre cuentas propias' }));

  // Comisiones e impuesto a los débitos y créditos
  for (const [month, day] of [['07', '31'], ['08', '31'], ['09', '30'], ['10', '30'], ['11', '30']] as const) {
    const date = `2026-${month}-${day}`;
    move({ bank: NACION, type: 'FEE', amount: 9_800, date, description: 'Comisión mantenimiento de cuenta', counterpart: { account: '5.4.01' } });
    move({ bank: GALICIA, type: 'FEE', amount: 8_450.6, date, description: 'Comisión paquete empresas', counterpart: { account: '5.4.01' } });
    move({ bank: NACION, type: 'DEBIT', amount: 6_214.35, date, description: 'Impuesto Ley 25.413 débitos y créditos', reconciled: month === '11' ? false : undefined, counterpart: { account: '5.4.01' } });
  }
  move({ bank: NACION, type: 'FEE', amount: 4_300, date: '2026-12-16', description: 'Comisión emisión de chequera', counterpart: { account: '5.4.01' } });
  for (const [date, amount] of [['2026-09-30', 3_250.4], ['2026-10-30', 2_980.15], ['2026-11-30', 2_610.85]] as const) {
    move({ bank: MP, type: 'INTEREST', amount, date, description: 'Rendimientos de la cuenta', counterpart: { account: '4.2.02' } });
  }

  // Préstamo bancario: acreditación y cuotas (capital e interés por separado)
  move({ bank: NACION, type: 'DEPOSIT', amount: 3_000_000, date: '2026-09-28', description: 'Acreditación préstamo capital de trabajo', reference: 'PR-55410', counterpart: { account: '2.1.4.02' } });
  for (const [i, date] of ['2026-10-28', '2026-11-30', '2026-12-21'].entries()) {
    move({ bank: NACION, type: 'DEBIT', amount: 250_000, date, description: `Préstamo PR-55410 cuota ${i + 1}/12 - capital`, reference: 'PR-55410', counterpart: { account: '2.1.4.02' } });
    move({ bank: NACION, type: 'DEBIT', amount: r2(117_000 - i * 9_750), date, description: `Préstamo PR-55410 cuota ${i + 1}/12 - interés`, reference: 'PR-55410', counterpart: { account: '5.4.02' } });
  }

  // Depósito de las retenciones practicadas en octubre (Ganancias 2% e IIBB 1,75%)
  move({ bank: NACION, type: 'DEBIT', amount: 14_140, date: '2026-11-10', description: 'VEP retenciones Ganancias octubre', reference: 'VEP-884120', counterpart: { account: '2.1.2.04' } });
  move({ bank: NACION, type: 'DEBIT', amount: 20_212.5, date: '2026-11-10', description: 'Pago retenciones IIBB octubre', reference: 'ARBA-10/2026', counterpart: { account: '2.1.2.05' } });

  // Resúmenes de tarjetas y débito de cheques propios
  for (const date of ['2026-09-07', '2026-10-05', '2026-11-05', '2026-12-07']) s.at(date, () => payCardStatement(s, { card: 'Mastercard Nación', bank: NACION, date }));
  s.at('2026-12-07', () => payCardStatement(s, { card: 'Visa Empresa Galicia', bank: GALICIA, date: '2026-12-07' }));
  s.at('2026-09-30', () => cashOwnCheck(s, '00012301', '2026-09-30'));
  s.at('2026-10-19', () => cashOwnCheck(s, '00012302', '2026-10-19'));
  s.at('2026-10-23', () => cashOwnCheck(s, 'E0004581', '2026-10-23'));
  s.at('2026-12-03', async () => {
    await db.check.create({
      data: {
        companyId,
        type: 'OWN',
        status: 'VOIDED',
        checkNumber: '00012303',
        bankName: NACION,
        amount: 85_000,
        issueDate: d('2026-12-03'),
        dueDate: d('2026-12-31'),
        drawerName: s.companyName,
        drawerTaxId: s.companyTaxId,
        notes: 'Anulado: error en el importe',
        createdBy: userId,
      },
    });
  });

  // Cuenta particular de socios: aportes, devoluciones y ajuste (con su asiento)
  const partnerMove = (name: string, type: 'OWED' | 'REPAYMENT' | 'ADJUSTMENT', amount: number, date: string, description: string) =>
    s.at(date, async () => {
      await db.partnerAccountMovement.create({ data: { companyId, partnerId: partner(s, name).id, type, amount, date: d(date), description, createdBy: userId } });
      if (type === 'ADJUSTMENT') {
        await postEntry({
          date: d(date),
          description: `Cuenta particular ${name} - ${description}`,
          lines: [
            { account: '5.2.01', debit: amount, description, costCenterId: costCenter(s, 'Dirección') },
            { account: '2.1.4.01', credit: amount, description },
          ],
        });
      } else {
        await bankMove(s, { bank: GALICIA, type: type === 'OWED' ? 'DEPOSIT' : 'WITHDRAWAL', amount, date, description: `${description} - ${name}`, counterpart: { account: '2.1.4.01' } });
      }
    });
  partnerMove('Ana Lucía Torres', 'OWED', 600_000, '2026-08-14', 'Aporte transitorio de fondos');
  partnerMove('Ana Lucía Torres', 'REPAYMENT', 150_000, '2026-10-05', 'Devolución parcial del aporte');
  partnerMove('Roberto Martínez', 'ADJUSTMENT', 15_000, '2026-11-30', 'Reconocimiento de gastos menores');
  partnerMove('Ana Lucía Torres', 'REPAYMENT', 50_000, '2026-12-15', 'Devolución parcial del aporte');
}

// ---------------------------------------------------------------- Proyecciones de caja

async function seedProjections(s: PurchasesState) {
  const { db, companyId } = s.ctx;
  const f12 = pick(s.invoices, 'F12');
  const f11 = pick(s.invoices, 'F11');
  const rent = pick(s.expenses, 'ALQ12');
  const power = pick(s.expenses, 'LUZ12');
  const projections: ProjectionInput[] = [
    { type: 'EXPENSE', category: 'RENT', description: 'Alquiler diciembre', amount: rent.total, date: '2026-12-10', recurring: true, links: [{ expense: 'ALQ12', amount: rent.total }] },
    { type: 'EXPENSE', category: 'RENT', description: 'Alquiler enero', amount: 380_000, date: '2027-01-11', recurring: true },
    { type: 'EXPENSE', category: 'PURCHASES', description: 'Aceros Argentinos - cuota 2/3', amount: f12.total, date: '2026-12-14', links: [{ invoice: 'F12', amount: f12.total }] },
    { type: 'EXPENSE', category: 'PURCHASES', description: 'Reposición de herramientas e insumos', amount: 900_000, date: '2026-12-29', links: [{ invoice: 'F11', amount: f11.total }] },
    { type: 'EXPENSE', category: 'SERVICES', description: 'Energía eléctrica diciembre', amount: 120_000, date: '2026-12-28', recurring: true, links: [{ expense: 'LUZ12', amount: power.total }] },
    { type: 'EXPENSE', category: 'SALARIES', description: 'Sueldos diciembre y aguinaldo', amount: 1_850_000, date: '2026-12-30', recurring: true },
    { type: 'EXPENSE', category: 'TAXES', description: 'IVA diciembre', amount: 420_000, date: '2027-01-20', recurring: true, notes: 'Estimado según ventas del mes' },
    { type: 'INCOME', category: 'SALES', description: 'Cobranzas estimadas de enero', amount: 2_600_000, date: '2027-01-15' },
    { type: 'INCOME', category: 'OTHER', description: 'Reintegro de seguro', amount: 95_000, date: '2027-01-08' },
  ];

  // Cobranzas vinculadas a facturas de venta pendientes (si sales.ts ya corrió)
  const sales = await db.salesInvoice.findMany({
    where: { companyId, status: { in: ['CONFIRMED', 'PARTIAL_PAID'] }, voucherType: { in: ['FACTURA_A', 'FACTURA_B', 'FACTURA_C'] } },
    orderBy: { issueDate: 'desc' },
    take: 2,
    select: { id: true, fullNumber: true, total: true, dueDate: true, customer: { select: { name: true } } },
  });
  for (const [i, invoice] of sales.entries()) {
    const total = Number(invoice.total);
    projections.push({
      type: 'INCOME',
      category: 'SALES',
      description: `Cobranza ${invoice.customer.name}`,
      // La segunda queda parcialmente confirmada
      amount: i === 0 ? total : r2(total * 1.5),
      date: (invoice.dueDate ?? d('2026-12-29')).toISOString().slice(0, 10),
      links: [{ salesInvoiceId: invoice.id, amount: total }],
    });
  }
  for (const p of projections) await createProjection(s, p);
}
