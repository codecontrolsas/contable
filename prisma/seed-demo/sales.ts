/**
 * Ventas: presupuestos, remitos, facturas, notas de crédito/débito, cobranzas, cheques de
 * terceros y stock. Los hechos se cargan en orden cronológico (julio a diciembre de 2026).
 */
import type { DemoContext } from './context';
import { d, r2 } from './context';
import { SalesSeed, seedInitialStock, seedPadrons } from './sales-common';
import { amendQuote, createDeliveryNote, createInvoice, createQuote, finalizeQuote } from './sales-documents';
import { type CheckRef, clearCheck, createReceipt, depositCheck, rejectCheck } from './sales-receipts';

export async function seedSales(ctx: DemoContext) {
  const s = new SalesSeed(ctx);
  const [delSur, sanMartin, losAlamos, juanPerez, cooperativa, mariaGomez, talleres] = ctx.refs.customers;
  const leads = await ctx.db.lead.findMany({ where: { companyId: ctx.companyId }, select: { id: true, name: true } });
  const leadId = (name: string) => {
    const lead = leads.find((l) => l.name === name);
    if (!lead) throw new Error(`Lead ${name} no existe en masters.ts`);
    return lead.id;
  };
  const checks: CheckRef[] = [];

  await seedPadrons(s);
  await seedInitialStock(s);

  // ---------- Julio ----------
  const q1 = await createQuote(s, {
    date: '2026-07-06',
    expires: '2026-07-21',
    customer: delSur,
    status: 'ACCEPTED',
    conditions: 'Pago a 30 días. Entrega inmediata.',
    lines: [{ code: 'PRD-001', qty: 10 }, { code: 'PRD-005', qty: 6 }],
  });
  const f1 = await createInvoice(s, {
    date: '2026-07-15',
    customer: delSur,
    quote: q1,
    lines: [{ code: 'PRD-001', qty: 10 }, { code: 'PRD-005', qty: 6 }],
  });
  const f2 = await createInvoice(s, {
    date: '2026-07-22',
    customer: sanMartin,
    lines: [{ code: 'PRD-009', qty: 4 }, { code: 'PRD-010', qty: 6 }, { code: 'PRD-011', qty: 6 }],
  });

  // ---------- Agosto ----------
  const q2 = await createQuote(s, {
    date: '2026-08-03',
    expires: '2026-08-31',
    customer: losAlamos,
    status: 'ACCEPTED',
    notes: 'Obra Ruta 2, etapa 1',
    conditions: 'Pago a 45 días. Entregas parciales según avance de obra.',
    lines: [{ code: 'PRD-002', qty: 10 }, { code: 'PRD-003', qty: 10 }, { code: 'SRV-002', qty: 2 }],
  });
  const f3 = await createInvoice(s, {
    date: '2026-08-05',
    customer: mariaGomez,
    lines: [{ code: 'PRD-005', qty: 2 }, { code: 'PRD-006', qty: 2 }],
  });
  await createReceipt(s, {
    date: '2026-08-05',
    customer: mariaGomez,
    items: [{ invoice: f3, amount: f3.total }],
    payments: [{ method: 'CASH', amount: f3.total }],
  });
  await createReceipt(s, {
    date: '2026-08-10',
    customer: delSur,
    items: [{ invoice: f1, amount: f1.total }],
    payments: [{ method: 'TRANSFER', bank: 'Banco Nación', amount: f1.total, reference: 'TRF 00458812' }],
  });
  const [checkCleared] = await createReceipt(s, {
    date: '2026-08-12',
    customer: sanMartin,
    items: [{ invoice: f2, amount: f2.total }],
    payments: [
      { method: 'CHECK', amount: 120_000, number: '00012457', bankName: 'Banco Provincia', due: '2026-09-10' },
      { method: 'CASH', amount: r2(f2.total - 120_000) },
    ],
  });
  checks.push(checkCleared);
  const f4 = await createInvoice(s, {
    date: '2026-08-20',
    customer: losAlamos,
    quote: q2,
    lines: [{ code: 'PRD-002', qty: 10 }, { code: 'PRD-003', qty: 10 }],
  });
  await s.transfer({
    date: d('2026-08-28'),
    from: 'DEP-01',
    to: 'DEP-02',
    notes: 'Reposición sucursal Quilmes',
    lines: [['PRD-005', 5], ['PRD-006', 4], ['PRD-011', 5]],
  });

  // ---------- Septiembre ----------
  const q3 = await createQuote(s, {
    date: '2026-09-01',
    expires: '2026-09-15',
    customer: juanPerez,
    status: 'ACCEPTED',
    lines: [{ code: 'PRD-004', qty: 2 }],
  });
  const f5 = await createInvoice(s, {
    date: '2026-09-08',
    customer: juanPerez,
    quote: q3,
    lines: [{ code: 'PRD-004', qty: 1 }],
  });
  await createReceipt(s, {
    date: '2026-09-08',
    customer: juanPerez,
    items: [{ invoice: f5, amount: f5.total }],
    payments: [{ method: 'DEBIT_CARD', bank: 'Mercado Pago', amount: f5.total, last4: '7731' }],
  });
  await createQuote(s, {
    date: '2026-09-10',
    expires: '2026-09-25',
    customer: sanMartin,
    status: 'REJECTED',
    globalDiscountPercent: 5,
    notes: 'Rechazado por precio',
    lines: [{ code: 'PRD-007', qty: 2 }, { code: 'PRD-009', qty: 10 }],
  });
  await depositCheck(s, checkCleared, 'Banco Galicia', '2026-09-10');
  await clearCheck(s, checkCleared, '2026-09-12');
  await amendQuote(s, q2, {
    date: '2026-09-15',
    reason: 'Ampliación de obra y actualización del flete',
    changes: [{ line: 0, addQuantity: 4 }, { line: 2, newUnitPrice: 48_000 }],
  });
  const f6 = await createInvoice(s, {
    date: '2026-09-17',
    customer: talleres,
    pos: 2,
    lines: [{ code: 'PRD-001', qty: 6 }, { code: 'PRD-010', qty: 8 }],
  });
  await createInvoice(s, {
    date: '2026-09-25',
    customer: talleres,
    pos: 2,
    kind: 'NOTA_CREDITO',
    original: f6,
    notes: 'Devolución de chapas golpeadas',
    lines: [{ code: 'PRD-001', qty: 2 }],
  });
  await finalizeQuote(s, q3);

  // ---------- Octubre ----------
  await createDeliveryNote(s, {
    date: '2026-10-02',
    customer: losAlamos,
    warehouse: 'DEP-01',
    status: 'ACCEPTED',
    quote: q2,
    notes: 'Entrega en obra Ruta 2 km 45',
    lines: [{ code: 'PRD-002', qty: 4, notes: 'Recibió el capataz' }],
  });
  const withholdings = [
    { tax: 'IVA', rate: 10.5, amount: r2(f4.subtotal * 0.105), certificate: '0001-00004521' },
    { tax: 'GANANCIAS', rate: 2, amount: r2(f4.subtotal * 0.02), certificate: '0001-00004522' },
    { tax: 'IIBB', rate: 1.75, amount: r2(f4.subtotal * 0.0175), certificate: '0001-00004523' },
    { tax: 'SUSS', rate: 1, amount: r2(f4.subtotal * 0.01), certificate: '0001-00004524' },
  ] as const;
  await createReceipt(s, {
    date: '2026-10-05',
    customer: losAlamos,
    items: [{ invoice: f4, amount: f4.total }],
    payments: [
      {
        method: 'TRANSFER',
        bank: 'Banco Nación',
        amount: r2(f4.total - withholdings.reduce((sum, w) => sum + w.amount, 0)),
        reference: 'TRF 00513390',
      },
    ],
    withholdings: [...withholdings],
    notes: 'Cobro con retenciones sufridas',
  });
  await createQuote(s, {
    date: '2026-10-05',
    expires: '2026-10-20',
    customer: cooperativa,
    status: 'EXPIRED',
    lines: [{ code: 'PRD-012', qty: 4 }],
  });
  const f7 = await createInvoice(s, {
    date: '2026-10-06',
    customer: delSur,
    lines: [{ code: 'PRD-003', qty: 6 }, { code: 'SRV-001', qty: 4 }],
  });
  await createInvoice(s, {
    date: '2026-10-14',
    customer: cooperativa,
    internalNotes: 'Reclamar pago: vencida',
    lines: [{ code: 'PRD-012', qty: 2 }, { code: 'SRV-002', qty: 1 }],
  });
  await s.moveStock({
    warehouse: 'DEP-01',
    product: s.product('PRD-006'),
    type: 'LOSS',
    quantity: -1,
    date: d('2026-10-15'),
    notes: 'Envase roto en depósito',
    referenceType: 'loss',
  });
  const q5 = await createQuote(s, {
    date: '2026-10-20',
    expires: '2026-11-05',
    customer: talleres,
    status: 'ACCEPTED',
    notes: 'Las horas de corte y plegado se facturan según consumo',
    lines: [{ code: 'SRV-001' }, { code: 'PRD-010', qty: 10 }],
  });
  const [echeqDeposited] = await createReceipt(s, {
    date: '2026-10-20',
    customer: talleres,
    items: [{ invoice: f6, amount: f6.pending }],
    payments: [
      { method: 'ECHEQ', amount: f6.pending, number: 'E-7740012', bankName: 'Banco Santander', bank: 'Banco Galicia', due: '2026-12-18' },
    ],
  });
  checks.push(echeqDeposited);
  const f9 = await createInvoice(s, {
    date: '2026-10-28',
    customer: sanMartin,
    lines: [{ code: 'PRD-004', qty: 3 }, { code: 'PRD-006', qty: 6 }],
  });
  checks.push(
    ...(await createReceipt(s, {
      date: '2026-10-30',
      customer: delSur,
      items: [{ invoice: f7, amount: 150_000 }],
      payments: [
        {
          method: 'CHECK',
          amount: 150_000,
          number: '00098113',
          bankName: 'Banco Macro',
          due: '2027-01-15',
          drawer: { name: 'Corralón El Progreso S.R.L.', taxId: '30-70555123-8' },
        },
      ],
      notes: 'Pago a cuenta con cheque de tercero',
    }))
  );

  // ---------- Noviembre ----------
  const f10 = await createInvoice(s, {
    date: '2026-11-05',
    customer: talleres,
    quote: q5,
    lines: [{ code: 'SRV-001', qty: 12 }, { code: 'PRD-010', qty: 10 }],
  });
  const [checkRejected] = await createReceipt(s, {
    date: '2026-11-10',
    customer: sanMartin,
    items: [{ invoice: f9, amount: f9.total }],
    payments: [{ method: 'CHECK', amount: f9.total, number: '00012499', bankName: 'Banco Provincia', due: '2026-11-25' }],
  });
  checks.push(checkRejected);
  const f11 = await createInvoice(s, {
    date: '2026-11-12',
    customer: losAlamos,
    lines: [{ code: 'PRD-001', qty: 8, discountPercent: 5 }, { code: 'PRD-002', qty: 6 }],
  });
  const f12 = await createInvoice(s, {
    date: '2026-11-13',
    customer: mariaGomez,
    lines: [{ code: 'PRD-009', qty: 1 }, { code: 'SRV-002', qty: 1 }],
  });
  await createReceipt(s, {
    date: '2026-11-13',
    customer: mariaGomez,
    items: [{ invoice: f12, amount: f12.total }],
    payments: [{ method: 'CREDIT_CARD', amount: f12.total, last4: '4402', reference: 'Cupón 001873' }],
  });
  await amendQuote(s, q5, {
    date: '2026-11-16',
    reason: 'Nuevo valor hora desde diciembre',
    changes: [{ line: 0, newUnitPrice: 26_000 }],
  });
  await s.transfer({
    date: d('2026-11-16'),
    from: 'DEP-01',
    to: 'DEP-02',
    notes: 'Reposición sucursal Quilmes',
    lines: [['PRD-001', 8], ['PRD-010', 8]],
  });
  await createQuote(s, {
    date: '2026-11-18',
    expires: '2026-12-30',
    leadId: leadId('Agro Las Heras'),
    status: 'SENT',
    lines: [{ code: 'PRD-012', qty: 3, discountPercent: 5 }, { code: 'SRV-002', qty: 1 }],
  });
  const nd1 = await createInvoice(s, {
    date: '2026-11-20',
    customer: delSur,
    kind: 'NOTA_DEBITO',
    original: f7,
    lines: [{ code: 'SRV-002', qty: 1, description: 'Flete adicional no facturado' }],
  });
  const re2 = await createDeliveryNote(s, {
    date: '2026-11-24',
    customer: delSur,
    warehouse: 'DEP-01',
    status: 'ACCEPTED',
    lines: [{ code: 'PRD-001', qty: 8 }, { code: 'PRD-002', qty: 3 }],
  });
  await depositCheck(s, checkRejected, 'Banco Nación', '2026-11-25');
  const f13 = await createInvoice(s, {
    date: '2026-11-26',
    customer: delSur,
    deliveryNote: re2,
    // La app factura remitos a precio de lista general
    lines: [
      { code: 'PRD-001', qty: 8, price: s.product('PRD-001').salePrice },
      { code: 'PRD-002', qty: 3, price: s.product('PRD-002').salePrice },
    ],
  });
  await rejectCheck(s, checkRejected, sanMartin, '2026-11-27', 'Sin fondos suficientes');
  await createReceipt(s, {
    date: '2026-11-30',
    customer: talleres,
    items: [{ invoice: f10, amount: 200_000 }],
    payments: [{ method: 'TRANSFER', bank: 'Banco Galicia', amount: 200_000, reference: 'TRF 00577104' }],
    notes: 'Pago a cuenta',
  });

  // ---------- Diciembre ----------
  checks.push(
    ...(await createReceipt(s, {
      date: '2026-12-01',
      customer: losAlamos,
      status: 'CANCELLED',
      items: [{ invoice: f11, amount: f11.total }],
      payments: [{ method: 'CHECK', amount: f11.total, number: '00450021', bankName: 'Banco Nación', due: '2027-01-30' }],
      notes: 'Anulado: cheque mal confeccionado, devuelto al cliente',
    }))
  );
  const usdRate = 1480;
  const usdPrice = r2(s.product('PRD-008').salePrice / usdRate);
  const q7 = await createQuote(s, {
    date: '2026-12-02',
    expires: '2026-12-17',
    customer: losAlamos,
    status: 'ACCEPTED',
    currency: 'USD',
    conditions: 'Precios en dólares, facturación en pesos al tipo de cambio del día.',
    lines: [{ code: 'PRD-008', qty: 1, price: usdPrice }],
  });
  const f14 = await createInvoice(s, {
    date: '2026-12-03',
    customer: juanPerez,
    lines: [{ code: 'PRD-006', qty: 1 }, { code: 'PRD-011', qty: 3 }],
  });
  await createReceipt(s, {
    date: '2026-12-03',
    customer: juanPerez,
    items: [{ invoice: f14, amount: f14.total }],
    payments: [{ method: 'CASH', amount: f14.total }],
  });
  await createInvoice(s, {
    date: '2026-12-04',
    customer: losAlamos,
    quote: q7,
    usdRate,
    lines: [{ code: 'PRD-008', qty: 1 }],
  });
  const f16 = await createInvoice(s, {
    date: '2026-12-09',
    customer: sanMartin,
    lines: [{ code: 'PRD-005', qty: 5 }, { code: 'PRD-007', qty: 1 }],
  });
  await createQuote(s, {
    date: '2026-12-10',
    expires: '2027-01-09',
    customer: sanMartin,
    status: 'SENT',
    conditions: 'Validez 30 días.',
    lines: [{ code: 'PRD-008', qty: 2 }, { code: 'PRD-009', qty: 12, discountPercent: 10 }],
  });
  await createDeliveryNote(s, {
    date: '2026-12-10',
    customer: talleres,
    warehouse: 'DEP-02',
    status: 'ACCEPTED',
    lines: [{ code: 'PRD-001', qty: 2 }, { code: 'PRD-010', qty: 5 }],
  });
  await createInvoice(s, {
    date: '2026-12-11',
    customer: delSur,
    kind: 'NOTA_CREDITO',
    original: f13,
    notes: 'Devolución de una chapa',
    lines: [{ code: 'PRD-001', qty: 1, price: s.product('PRD-001').salePrice }],
  });
  await createDeliveryNote(s, {
    date: '2026-12-12',
    customer: sanMartin,
    warehouse: 'DEP-01',
    status: 'CANCELLED',
    cancelledOn: '2026-12-14',
    notes: 'Anulado: el cliente no estaba para recibir',
    lines: [{ code: 'PRD-003', qty: 2 }],
  });
  checks.push(
    ...(await createReceipt(s, {
      date: '2026-12-14',
      customer: sanMartin,
      items: [{ invoice: f16, amount: f16.total }],
      payments: [
        { method: 'CHECK', amount: 100_000, number: '00012533', bankName: 'Banco Provincia', due: '2027-01-30' },
        { method: 'TRANSFER', bank: 'Mercado Pago', amount: r2(f16.total - 100_000), reference: 'MP 88120455' },
      ],
    }))
  );
  await createInvoice(s, {
    date: '2026-12-14',
    customer: juanPerez,
    status: 'CANCELLED',
    notes: 'Anulada antes de confirmar: el cliente desistió de la compra',
    lines: [{ code: 'PRD-007', qty: 1 }],
  });
  const f17 = await createInvoice(s, {
    date: '2026-12-15',
    customer: talleres,
    lines: [{ code: 'PRD-007', qty: 1 }, { code: 'PRD-010', qty: 6 }],
  });
  await s.transfer({
    date: d('2026-12-15'),
    from: 'DEP-01',
    to: 'DEP-03',
    notes: 'En viaje a Quilmes',
    lines: [['PRD-003', 2], ['PRD-009', 3]],
  });
  // Factura original ya cobrada: la NC queda como saldo a favor del cliente, sin aplicar
  await createInvoice(s, {
    date: '2026-12-16',
    customer: juanPerez,
    kind: 'NOTA_CREDITO',
    original: f14,
    notes: 'Devolución de mercadería, saldo a favor',
    lines: [{ code: 'PRD-011', qty: 1 }],
  });
  await createQuote(s, {
    date: '2026-12-16',
    expires: '2027-01-15',
    customer: delSur,
    status: 'DRAFT',
    globalDiscountPercent: 10,
    lines: [{ code: 'PRD-002', qty: 8 }, { code: 'PRD-003', qty: 8 }, { code: 'SRV-002', qty: 1 }],
  });
  await createInvoice(s, {
    date: '2026-12-17',
    customer: cooperativa,
    pos: 2,
    status: 'DRAFT',
    lines: [{ code: 'PRD-012', qty: 1 }],
  });
  await depositCheck(s, echeqDeposited, 'Banco Galicia', '2026-12-18');
  checks.push(
    ...(await createReceipt(s, {
      date: '2026-12-18',
      customer: delSur,
      items: [{ invoice: nd1, amount: nd1.total }, { invoice: f13, amount: 200_000 }],
      payments: [
        {
          method: 'ECHEQ',
          amount: r2(nd1.total + 200_000),
          number: 'E-8810345',
          bankName: 'Banco BBVA',
          bank: 'Banco Nación',
          due: '2027-02-18',
        },
      ],
    }))
  );
  await createInvoice(s, {
    date: '2026-12-18',
    customer: delSur,
    status: 'DRAFT',
    lines: [{ code: 'PRD-005', qty: 3 }, { code: 'PRD-009', qty: 2 }],
  });
  await createQuote(s, {
    date: '2026-12-18',
    leadId: leadId('Metalúrgica Norte S.A.'),
    status: 'DRAFT',
    lines: [{ code: 'PRD-001', qty: 20 }, { code: 'SRV-001' }],
  });
  await createDeliveryNote(s, {
    date: '2026-12-19',
    customer: cooperativa,
    warehouse: 'DEP-02',
    status: 'PENDING_DELIVERY',
    lines: [{ code: 'PRD-012', qty: 1 }],
  });
  await createReceipt(s, {
    date: '2026-12-21',
    customer: talleres,
    status: 'DRAFT',
    items: [{ invoice: f17, amount: f17.total }],
    payments: [{ method: 'TRANSFER', bank: 'Banco Nación', amount: f17.total }],
    notes: 'Pendiente de confirmar la acreditación',
  });

  ctx.refs.receivedChecks.push(...checks.map((c) => ({ id: c.id, amount: c.amount, status: c.status })));
}
