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

/** Minúsculas, sin acentos, sin puntos y con un solo espacio entre palabras. */
function simplify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/[,\s]+/g, ' ')
    .trim();
}

const PROVINCE_PREFIX = /^(?:provincia|pcia|prov)\s+(?:del?\s+)?/;

/** Otros nombres con que se imprime una jurisdicción, ya simplificados. */
const ALIASES = new Map([
  ['ciudad autonoma de buenos aires', 'CABA'],
  ['ciudad de buenos aires', 'CABA'],
  ['capital federal', 'CABA'],
  ['bs as', 'Buenos Aires'],
  ['bsas', 'Buenos Aires'],
  ['pba', 'Buenos Aires'],
  ['tierra del fuego antartida e islas del atlantico sur', 'Tierra del Fuego'],
]);

const BY_SIMPLE_NAME = new Map(IIBB_JURISDICTIONS.map((name) => [simplify(name), name]));

/**
 * La jurisdicción de IIBB con el nombre de la lista ('Pcia. de Córdoba' → 'Córdoba'), sin importar
 * acentos, mayúsculas ni el prefijo "Provincia de". `null` si no coincide con ninguna.
 */
export function matchIibbJurisdiction(text: string): string | null {
  const simple = simplify(text);
  const withoutPrefix = simple.replace(PROVINCE_PREFIX, '');
  for (const candidate of [simple, withoutPrefix]) {
    const match = BY_SIMPLE_NAME.get(candidate) ?? ALIASES.get(candidate);
    if (match) return match;
  }
  return null;
}
