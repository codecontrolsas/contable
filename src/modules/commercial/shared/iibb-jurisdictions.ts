// Mapeo de jurisdicciones a códigos SIRCAR
export const JURISDICTION_MAP: Record<string, string> = {
  'Buenos Aires': '902',
  CABA: '901',
  Catamarca: '903',
  Chaco: '904',
  Chubut: '905',
  Córdoba: '906',
  Corrientes: '907',
  'Entre Ríos': '908',
  Formosa: '909',
  Jujuy: '910',
  'La Pampa': '911',
  'La Rioja': '912',
  Mendoza: '913',
  Misiones: '914',
  Neuquén: '915',
  'Río Negro': '916',
  Salta: '917',
  'San Juan': '918',
  'San Luis': '919',
  'Santa Cruz': '920',
  'Santa Fe': '921',
  'Santiago del Estero': '922',
  'Tierra del Fuego': '923',
  Tucumán: '924',
};

/** Las 24 jurisdicciones de Ingresos Brutos, en orden de código. */
export const IIBB_JURISDICTIONS = Object.keys(JURISDICTION_MAP).sort((a, b) =>
  JURISDICTION_MAP[a].localeCompare(JURISDICTION_MAP[b])
);
