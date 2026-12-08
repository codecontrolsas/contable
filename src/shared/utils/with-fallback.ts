import { unstable_rethrow } from 'next/navigation';

/**
 * Espera una carga secundaria y, si falla, devuelve `fallback` en lugar de propagar el error.
 * Sirve para que una sección opcional de una página (una pestaña, una tarjeta) no tire abajo
 * toda la página. Los errores de control de Next (redirect, notFound) se relanzan.
 */
export async function withFallback<T>(
  promise: Promise<T>,
  fallback: T,
  onError: (error: unknown) => void,
): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    unstable_rethrow(error);
    onError(error);
    return fallback;
  }
}
