import type { OfferedAlternative, ReadPurchaseInvoiceResult } from './reading.types';

/** Pedido de lectura de un archivo. */
export interface ReadingRequest {
  file: File;
  /** Solo en el pedido que el usuario autorizó. */
  alternative?: OfferedAlternative;
  controller: AbortController;
}

/** Arma los pedidos de lectura, de a uno: devuelve null si ya hay uno en curso. */
export function createReadingRequests() {
  let current: AbortController | null = null;

  const begin = (file: File, alternative?: OfferedAlternative): ReadingRequest | null => {
    if (current) return null;
    current = new AbortController();
    return { file, alternative, controller: current };
  };

  return {
    /** Al elegir el archivo y al reintentar: siempre con el proveedor configurado. */
    configured: (file: File) => begin(file),
    /** Solo desde el botón que confirma la autorización; vale para este pedido y nada más. */
    authorized: (file: File, alternative: OfferedAlternative) => begin(file, alternative),
    /** El pedido terminó: ya se puede hacer otro. */
    settle: (request: ReadingRequest) => {
      if (current === request.controller) current = null;
    },
    cancel: () => {
      current?.abort();
      current = null;
    },
  };
}

interface SendReadingDeps {
  prepare: (file: File) => Promise<File>;
  send: (formData: FormData) => Promise<ReadPurchaseInvoiceResult>;
}

/** Envía un pedido; si se canceló mientras se preparaba el archivo, lanza sin enviarlo. */
export async function sendReading(
  { file, alternative, controller }: ReadingRequest,
  { prepare, send }: SendReadingDeps
): Promise<ReadPurchaseInvoiceResult> {
  const formData = new FormData();
  formData.set('file', await prepare(file));
  if (alternative) formData.set('alternative', alternative.id);
  controller.signal.throwIfAborted();
  return send(formData);
}
