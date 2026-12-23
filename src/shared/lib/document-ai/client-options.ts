/** Tiempo máximo de toda la lectura: intentos, reintentos del SDK y sus esperas. */
export const DEADLINE_MS = 120_000;

/** Opciones comunes a los clientes de los proveedores. */
export const CLIENT_OPTIONS = {
  timeout: DEADLINE_MS,
  maxRetries: 1,
  // Los SDK, con ANTHROPIC_LOG=debug u OPENAI_LOG=debug, escriben en consola el contenido de los pedidos.
  logLevel: 'off',
} as const;
