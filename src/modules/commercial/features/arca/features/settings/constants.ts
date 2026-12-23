export const ARCA_ENVIRONMENT_LABELS = {
  HOMOLOGACION: 'Homologación (pruebas)',
  PRODUCCION: 'Producción',
} as const;

/**
 * Tamaño máximo de un certificado o una clave PEM (caracteres; PEM es ASCII, así que también
 * bytes). Un .crt o .key de ARCA ocupa entre 1 y 4 KB: el límite frena archivos equivocados.
 */
export const ARCA_PEM_MAX_CHARS = 20_000;

/** ARCA solo acepta un CUIT de 11 dígitos con el dígito verificador correcto. */
export const ARCA_INVALID_CUIT_MESSAGE =
  'El CUIT de la empresa no es válido (tiene que tener 11 dígitos y el dígito verificador correcto): corregilo en los datos de la empresa';
