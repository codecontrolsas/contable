/**
 * Para los logs: solo el nombre del error y, en los de Prisma, su código; nunca el objeto ni el
 * mensaje, que pueden traer datos del usuario o leídos de un archivo.
 */
export function describeError(error: unknown): { name: string; code?: string } {
  const name = error instanceof Error ? error.name : typeof error;
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
  return typeof code === 'string' ? { name, code } : { name };
}
