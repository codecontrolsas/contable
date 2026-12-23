export const ARCA_ENVIRONMENT_LABELS = {
  HOMOLOGACION: 'Homologación (pruebas)',
  PRODUCCION: 'Producción',
} as const;

/**
 * Tamaño máximo de un certificado o una clave PEM (caracteres; PEM es ASCII, así que también
 * bytes). Un .crt o .key de ARCA ocupa entre 1 y 4 KB: el límite frena archivos equivocados.
 */
export const ARCA_PEM_MAX_CHARS = 20_000;
