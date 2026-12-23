import { unstable_rethrow } from 'next/navigation';

/**
 * En producción Next.js oculta el mensaje de los errores lanzados por server actions.
 * Las acciones que necesitan mostrarle al usuario por qué fallaron devuelven un
 * ActionResult en lugar de lanzar.
 */
export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Error cuyo mensaje es apto para mostrarle al usuario tal cual */
export class UserFacingError extends Error {}

/** En el cliente (p. ej. en un mutationFn): devuelve el dato o tira el mensaje para el onError. */
export function unwrapActionResult<T>(result: ActionResult<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

/**
 * Ejecuta la acción y convierte el resultado en ActionResult.
 * Los UserFacingError conservan su mensaje; cualquier otro error se reemplaza por `fallback`.
 * Los errores de control de Next (redirect, notFound) se relanzan.
 */
export async function toActionResult<T>(
  fn: () => Promise<T>,
  fallback: string,
  onError?: (error: unknown) => void,
): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof UserFacingError) return { ok: false, error: error.message };
    onError?.(error);
    return { ok: false, error: fallback };
  }
}
