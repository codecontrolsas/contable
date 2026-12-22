import type { RawInvoice } from '../invoice-schema';

/** Lectura inventada de una Factura A completa, con los textos como los devuelve el modelo. */
export const validRaw: RawInvoice = {
  documentKind: 'INVOICE',
  letter: 'A',
  pointOfSale: '0001',
  number: '00001234',
  issueDate: '05/03/2026',
  dueDate: '04/04/2026',
  cae: '71234567890123',
  caeExpiryDate: '15/03/2026',
  currency: 'ARS',
  exchangeRate: '',
  issuer: {
    name: 'Proveedor de Prueba SA',
    taxId: '30-11111111-8',
    taxCondition: 'RESPONSABLE_INSCRIPTO',
  },
  recipient: { name: 'Empresa de Prueba SRL', taxId: '30-22222222-9', taxCondition: 'UNKNOWN' },
  lines: [
    {
      code: 'ART-1',
      description: 'Tornillo',
      quantity: '10',
      unitPrice: '100,00',
      subtotal: '1.000,00',
      vatRate: '21%',
      lineType: 'TAXED',
      doubtful: false,
    },
  ],
  perceptions: [
    {
      type: 'IIBB',
      description: 'Percepción IIBB Mendoza',
      jurisdiction: 'Mendoza',
      rate: '3,000%',
      baseAmount: '1.000,00',
      amount: '30,00',
    },
  ],
  total: '$ 1.240,00',
  doubtful: [],
};
