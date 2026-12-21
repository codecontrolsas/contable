/**
 * Maestros de la demo: clientes, proveedores, productos, depósitos, listas de precios,
 * tesorería (bancos, cajas, tarjetas, socios), regímenes de retención y puntos de venta.
 */
import type { DemoContext, RefProduct } from './context';
import { d, r2 } from './context';

const CUSTOMERS = [
  ['Distribuidora del Sur S.A.', '30-71234567-1', 'RESPONSABLE_INSCRIPTO', 30, 'ventas@delsur.com.ar', 'Av. Mitre 1450, Avellaneda'],
  ['Ferretería San Martín S.R.L.', '30-70987654-3', 'RESPONSABLE_INSCRIPTO', 15, 'compras@ferresanmartin.com.ar', 'San Martín 820, Quilmes'],
  ['Constructora Los Álamos S.A.', '30-71555888-9', 'RESPONSABLE_INSCRIPTO', 45, 'administracion@losalamos.com.ar', 'Ruta 2 km 45, La Plata'],
  ['Juan Pérez', '20-28456789-5', 'MONOTRIBUTISTA', 0, 'juanperez@gmail.com', 'Belgrano 233, Lanús'],
  ['Cooperativa Agrícola Pampa', '30-50001234-6', 'EXENTO', 30, 'coop@agropampa.org.ar', 'Calle 9 N° 45, Tandil'],
  ['María Gómez', null, 'CONSUMIDOR_FINAL', 0, 'mgomez@hotmail.com', 'Rivadavia 5100, CABA'],
  ['Talleres Unidos S.A.', '30-71777222-4', 'RESPONSABLE_INSCRIPTO', 30, 'pagos@talleresunidos.com.ar', 'Av. Calchaquí 3200, Florencio Varela'],
] as const;

const SUPPLIERS = [
  ['PROV-001', 'Aceros Argentinos S.A.', 'Aceros AR', '30-50012345-7', 'RESPONSABLE_INSCRIPTO', 30],
  ['PROV-002', 'Pinturas del Plata S.R.L.', 'Pinturas del Plata', '30-70123987-2', 'RESPONSABLE_INSCRIPTO', 15],
  ['PROV-003', 'Herramientas Industriales S.A.', 'HerraIndustrial', '30-71098765-0', 'RESPONSABLE_INSCRIPTO', 30],
  ['PROV-004', 'Logística Express S.R.L.', 'LogEx', '30-71444555-8', 'RESPONSABLE_INSCRIPTO', 0],
  ['PROV-005', 'Inmobiliaria Centro S.A.', 'Inmobiliaria Centro', '30-69999888-1', 'RESPONSABLE_INSCRIPTO', 0],
  ['PROV-006', 'Estudio Contable Ruiz', 'Estudio Ruiz', '20-22333444-9', 'MONOTRIBUTISTA', 0],
  ['PROV-007', 'Edenor S.A.', 'Edenor', '30-65511620-2', 'RESPONSABLE_INSCRIPTO', 0],
] as const;

/** [código, nombre, tipo, categoría, costo, margen %, IVA, unidad, marca] */
const PRODUCTS = [
  ['PRD-001', 'Chapa galvanizada 0,5 mm (1x2 m)', 'PRODUCT', 'Metales', 18_500, 40, 21, 'UN', 'Acindar'],
  ['PRD-002', 'Perfil C 100x50 (6 m)', 'PRODUCT', 'Metales', 32_000, 35, 21, 'UN', 'Acindar'],
  ['PRD-003', 'Caño estructural 40x40 (6 m)', 'PRODUCT', 'Metales', 24_800, 35, 21, 'UN', 'Siderar'],
  ['PRD-004', 'Pintura sintética blanca 20 L', 'PRODUCT', 'Pinturas', 58_000, 45, 21, 'UN', 'Alba'],
  ['PRD-005', 'Antióxido gris 4 L', 'PRODUCT', 'Pinturas', 14_200, 45, 21, 'UN', 'Sinteplast'],
  ['PRD-006', 'Diluyente 5 L', 'PRODUCT', 'Pinturas', 7_900, 50, 21, 'UN', 'Alba'],
  ['PRD-007', 'Amoladora angular 115 mm', 'PRODUCT', 'Herramientas', 62_000, 38, 21, 'UN', 'Bosch'],
  ['PRD-008', 'Taladro percutor 13 mm', 'PRODUCT', 'Herramientas', 88_000, 38, 21, 'UN', 'Makita'],
  ['PRD-009', 'Disco de corte 115 mm (x25)', 'PRODUCT', 'Herramientas', 9_800, 55, 21, 'CAJA', 'Tyrolit'],
  ['PRD-010', 'Electrodos 2,5 mm (kg)', 'PRODUCT', 'Insumos', 6_500, 50, 21, 'KG', 'Conarco'],
  ['PRD-011', 'Tornillo autoperforante 14x1" (x100)', 'PRODUCT', 'Insumos', 4_300, 60, 21, 'CAJA', 'Fischer'],
  ['PRD-012', 'Semillas de pasto (bolsa 25 kg)', 'PRODUCT', 'Agro', 41_000, 30, 10.5, 'UN', 'Gentos'],
  ['SRV-001', 'Servicio de corte y plegado', 'SERVICE', 'Servicios', 0, 0, 21, 'HS', null],
  ['SRV-002', 'Flete y entrega a obra', 'SERVICE', 'Servicios', 0, 0, 21, 'UN', null],
] as const;
const SERVICE_PRICES: Record<string, number> = { 'SRV-001': 25_000, 'SRV-002': 45_000 };

export async function seedMasters(ctx: DemoContext) {
  const { db, companyId, userId, refs } = ctx;

  // Puntos de venta
  for (const [number, name, afipEnabled] of [
    [1, 'Casa Central', false],
    [2, 'Sucursal Quilmes', false],
  ] as const) {
    const sp = await db.salesPointOfSale.create({
      data: { companyId, number, name, afipEnabled, createdBy: userId },
    });
    refs.salesPoints.push({ id: sp.id, number, name });
  }

  // Listas de precios
  const listGeneral = await db.priceList.create({
    data: { companyId, name: 'Lista General', description: 'Precio de venta al público', isDefault: true, createdBy: userId },
  });
  const listMayorista = await db.priceList.create({
    data: { companyId, name: 'Mayorista', description: '10% menos que la lista general', createdBy: userId },
  });
  refs.priceLists.push(
    { id: listGeneral.id, name: listGeneral.name, isDefault: true },
    { id: listMayorista.id, name: listMayorista.name, isDefault: false }
  );

  // Clientes con su contacto principal
  for (const [i, [name, taxId, taxCondition, paymentTermDays, email, address]] of CUSTOMERS.entries()) {
    const c = await db.contractor.create({
      data: {
        companyId,
        name,
        taxId,
        taxCondition,
        paymentTermDays,
        email,
        address,
        phone: `11-4${String(200 + i).padStart(3, '0')}-${String(1000 + i * 37).slice(0, 4)}`,
        creditLimit: taxCondition === 'RESPONSABLE_INSCRIPTO' ? 5_000_000 : null,
        priceListId: i % 3 === 0 ? listMayorista.id : listGeneral.id,
        defaultAccountId: ctx.accounts['4.1.01'],
      },
    });
    refs.customers.push({ id: c.id, name, taxId, taxCondition, paymentTermDays });
    const [firstName, ...rest] = ['Laura Fernández', 'Diego Romero', 'Sofía Álvarez', 'Juan Pérez', 'Carlos Medina', 'María Gómez', 'Pablo Ríos'][i].split(' ');
    await db.contact.create({
      data: { companyId, contractorId: c.id, firstName, lastName: rest.join(' '), email, position: i < 3 ? 'Compras' : null },
    });
  }

  // Leads (uno convertido en cliente)
  const leads = [
    ['Metalúrgica Norte S.A.', '30-71888999-2', 'NEW', 'Pidió catálogo por la web'],
    ['Obras y Servicios SRL', '30-71666777-5', 'CONTACTED', 'Llamar la semana próxima'],
    ['Agro Las Heras', '30-71222333-0', 'NEGOTIATING', 'Presupuesto de semillas en curso'],
    ['Talleres Unidos S.A.', '30-71777222-4', 'CONVERTED', 'Convertido en cliente'],
    ['Kiosco El Paso', null, 'REJECTED', 'No le interesa por ahora'],
  ] as const;
  for (const [name, taxId, status, notes] of leads) {
    const converted = status === 'CONVERTED' ? refs.customers.find((c) => c.name === name) : undefined;
    const lead = await db.lead.create({
      data: {
        companyId,
        name,
        taxId: converted ? null : taxId,
        status,
        notes,
        email: `contacto@${name.toLowerCase().replace(/[^a-z]/g, '').slice(0, 12)}.com.ar`,
        convertedAt: converted ? d('2026-08-12') : null,
        convertedToClientId: converted?.id ?? null,
      },
    });
    if (!converted) {
      await db.contact.create({ data: { companyId, leadId: lead.id, firstName: 'Contacto', lastName: name.split(' ')[0] } });
    }
  }

  // Proveedores
  for (const [code, businessName, tradeName, taxId, taxCondition, paymentTermDays] of SUPPLIERS) {
    const s = await db.supplier.create({
      data: {
        companyId,
        code,
        businessName,
        tradeName,
        taxId,
        taxCondition,
        paymentTermDays,
        email: `administracion@${tradeName.toLowerCase().replace(/[^a-z]/g, '')}.com.ar`,
        city: 'Buenos Aires',
        state: 'Buenos Aires',
        defaultAccountId: code === 'PROV-005' ? ctx.accounts['5.2.04'] : code === 'PROV-006' ? ctx.accounts['5.2.06'] : code === 'PROV-007' ? ctx.accounts['5.2.05'] : code === 'PROV-004' ? ctx.accounts['5.3.02'] : ctx.accounts['5.1.02'],
        iibbCondition: 'CONVENIO_MULTILATERAL',
        iibbJurisdiction: 'Buenos Aires',
        contactName: 'Administración',
        createdBy: userId,
      },
    });
    refs.suppliers.push({ id: s.id, code, name: businessName, taxId, taxCondition, paymentTermDays });
  }

  // Categorías y grupos de productos
  const categories: Record<string, string> = {};
  const parent = await db.productCategory.create({ data: { companyId, name: 'Construcción', description: 'Materiales para obra' } });
  for (const name of ['Metales', 'Pinturas', 'Herramientas', 'Insumos', 'Agro', 'Servicios']) {
    const cat = await db.productCategory.create({
      data: { companyId, name, parentId: ['Metales', 'Pinturas', 'Insumos'].includes(name) ? parent.id : null },
    });
    categories[name] = cat.id;
  }
  const groupPerfiles = await db.productGroup.create({ data: { companyId, name: 'Perfilería', notes: 'Perfiles y caños estructurales' } });
  const groupHerr = await db.productGroup.create({ data: { companyId, name: 'Herramientas eléctricas' } });

  // Productos
  for (const [code, name, type, category, cost, margin, vatRate, unit, brand] of PRODUCTS) {
    const salePrice = type === 'SERVICE' ? SERVICE_PRICES[code] : r2(cost * (1 + margin / 100));
    const product = await db.product.create({
      data: {
        companyId,
        code,
        name,
        type,
        usage: type === 'SERVICE' ? 'SALE' : 'PURCHASE_SALE',
        categoryId: categories[category],
        unitOfMeasure: unit,
        costPrice: cost,
        profitMargin: margin,
        salePrice,
        salePriceWithTax: r2(salePrice * (1 + vatRate / 100)),
        vatRate,
        trackStock: type === 'PRODUCT',
        minStock: type === 'PRODUCT' ? 5 : null,
        maxStock: type === 'PRODUCT' ? 200 : null,
        brand,
        barcode: type === 'PRODUCT' ? `779${code.replace(/\D/g, '').padStart(10, '0')}` : null,
        productGroupId: ['PRD-002', 'PRD-003'].includes(code) ? groupPerfiles.id : ['PRD-007', 'PRD-008'].includes(code) ? groupHerr.id : null,
        createdBy: userId,
      },
    });
    const ref: RefProduct = { id: product.id, code, name, type, costPrice: cost, salePrice, vatRate };
    refs.products.push(ref);

    for (const [list, factor] of [[listGeneral, 1], [listMayorista, 0.9]] as const) {
      const price = r2(salePrice * factor);
      await db.priceListItem.create({
        data: { priceListId: list.id, productId: product.id, price, priceWithTax: r2(price * (1 + vatRate / 100)), updatedBy: userId },
      });
    }
  }

  // Proveedor habitual de cada producto
  const supplierFor: Record<string, string> = { Metales: 'PROV-001', Pinturas: 'PROV-002', Herramientas: 'PROV-003', Insumos: 'PROV-003', Agro: 'PROV-001' };
  for (const [code, , type, category, cost] of PRODUCTS) {
    if (type === 'SERVICE') continue;
    const product = refs.products.find((p) => p.code === code)!;
    const supplier = refs.suppliers.find((s) => s.code === supplierFor[category])!;
    await db.productSupplier.create({
      data: { productId: product.id, supplierId: supplier.id, supplierCode: `${supplier.code}-${code}`, supplierPrice: cost },
    });
  }

  // Depósitos (el stock lo cargan los movimientos de sales.ts / purchases.ts)
  for (const [code, name, type, city] of [
    ['DEP-01', 'Depósito Central', 'MAIN', 'Avellaneda'],
    ['DEP-02', 'Sucursal Quilmes', 'BRANCH', 'Quilmes'],
    ['DEP-03', 'Mercadería en tránsito', 'TRANSIT', null],
  ] as const) {
    const w = await db.warehouse.create({ data: { companyId, code, name, type, city, state: city ? 'Buenos Aires' : null } });
    refs.warehouses.push({ id: w.id, code, name });
  }

  for (const [name, percentage] of [['Pago contado', 5], ['Cliente frecuente', 10], ['Liquidación', 20]] as const) {
    await db.discountPreset.create({ data: { companyId, name, percentage } });
  }

  for (const [name, description] of [
    ['Servicios', 'Luz, gas, agua, internet y telefonía'],
    ['Alquileres', 'Alquiler de local y depósito'],
    ['Honorarios', 'Contador, abogado y otros profesionales'],
    ['Mantenimiento', 'Reparaciones y mantenimiento edilicio'],
    ['Movilidad', 'Combustible, peajes y estacionamiento'],
    ['Librería', 'Artículos de oficina'],
  ] as const) {
    const cat = await db.expenseCategory.create({ data: { companyId, name, description } });
    refs.expenseCategories.push({ id: cat.id, name });
  }

  // Tesorería: bancos y cajas (los saldos iniciales coinciden con el asiento de apertura)
  for (const [bankName, accountNumber, accountType, accountCode, balance, cbu, alias] of [
    ['Banco Nación', '0011-2233445/5', 'CHECKING', '1.1.1.03', 8_500_000, '0110012230001122334455', 'EMPRESA.DEMO.NACION'],
    ['Banco Galicia', '4021-0098765/3', 'CHECKING', '1.1.1.04', 3_200_000, '0070021230004021009876', 'DEMO.GALICIA.CC'],
    ['Mercado Pago', 'MP-998877', 'VIRTUAL_WALLET', '1.1.1.06', 0, '0000003100099887766554', 'empresa.demo.mp'],
  ] as const) {
    const ba = await db.bankAccount.create({
      data: { companyId, bankName, accountNumber, accountType, cbu, alias, balance, accountId: ctx.accounts[accountCode], createdBy: userId },
    });
    // La app recalcula el saldo sumando movimientos: el saldo inicial también es un movimiento
    if (balance > 0) {
      await db.bankMovement.create({
        data: {
          companyId,
          bankAccountId: ba.id,
          type: 'DEPOSIT',
          amount: balance,
          date: d('2026-01-01'),
          description: 'Saldo inicial según asiento de apertura',
          reconciled: true,
          reconciledAt: d('2026-01-20'),
          reconciledBy: userId,
          createdBy: userId,
        },
      });
    }
    refs.bankAccounts.push({ id: ba.id, bankName, accountCode, currency: 'ARS' });
  }
  for (const [code, name, accountCode, isDefault] of [
    ['CAJA-01', 'Caja Principal', '1.1.1.01', true],
    ['CAJA-02', 'Caja Chica Administración', '1.1.1.02', false],
  ] as const) {
    const cr = await db.cashRegister.create({
      data: { companyId, code, name, location: 'Casa Central', isDefault, accountId: ctx.accounts[accountCode], createdBy: userId },
    });
    refs.cashRegisters.push({ id: cr.id, code, name, accountCode });
  }

  // Socios y tarjetas
  for (const [name, taxId] of [['Roberto Martínez', '20-17888999-3'], ['Ana Lucía Torres', '27-23444555-6']] as const) {
    const p = await db.partner.create({ data: { companyId, name, taxId, email: null, createdBy: userId } });
    refs.partners.push({ id: p.id, name });
  }
  for (const [name, cardType, brand, lastFour, ownerType, partnerIdx] of [
    ['Visa Empresa Galicia', 'CREDIT', 'Visa', '4521', 'COMPANY', null],
    ['Mastercard Nación', 'CREDIT', 'Mastercard', '5398', 'COMPANY', null],
    ['Débito Nación', 'DEBIT', 'Visa Débito', '1180', 'COMPANY', null],
    ['Amex Roberto Martínez', 'CREDIT', 'American Express', '3007', 'PARTNER', 0],
  ] as const) {
    const card = await db.card.create({
      data: {
        companyId,
        name,
        cardType,
        brand,
        lastFour,
        ownerType,
        partnerId: partnerIdx === null ? null : refs.partners[partnerIdx].id,
        creditLimit: cardType === 'CREDIT' ? 4_000_000 : null,
        closingDay: cardType === 'CREDIT' ? 25 : null,
        dueDay: cardType === 'CREDIT' ? 5 : null,
        createdBy: userId,
      },
    });
    refs.cards.push({ id: card.id, name, cardType });
  }

  // Regímenes de retención (como agente de retención en pagos)
  for (const [tax, name, regimeCode, rate, minimumNotSubject, accountCode, jurisdiction] of [
    ['GANANCIAS', 'Ganancias - Compra de bienes', '78', 2, 224_000, '2.1.2.04', null],
    ['GANANCIAS', 'Ganancias - Locaciones de servicios', '94', 2, 67_170, '2.1.2.04', null],
    ['IVA', 'IVA - RG 2854 Bienes', '1', 10.5, 0, '2.1.2.03', null],
    ['IIBB', 'IIBB Buenos Aires - Agente de retención', 'ARBA', 1.75, 0, '2.1.2.05', 'Buenos Aires'],
    ['SUSS', 'SUSS - Construcción', '755', 1.2, 0, '2.1.2.06', null],
  ] as const) {
    const wr = await db.withholdingRegime.create({
      data: { companyId, tax, name, regimeCode, defaultRate: rate, minimumNotSubject, accountId: ctx.accounts[accountCode], jurisdiction },
    });
    refs.withholdingRegimes.push({ id: wr.id, tax, name, rate, accountCode });
  }
}
