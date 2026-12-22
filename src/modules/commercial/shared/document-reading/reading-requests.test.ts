import { describe, expect, it, vi } from 'vitest';
import { createReadingRequests, sendReading, type ReadingRequest } from './reading-requests';
import type { ReadPurchaseInvoiceResult } from '../../features/purchases/features/invoices/create/reading.types';
import type { OfferedAlternative } from './types';

const file = new File(['x'], 'factura.pdf', { type: 'application/pdf' });
const alternative: OfferedAlternative = { id: 'anthropic-backup', label: 'Claude Opus 4.8' };
const refused: ReadPurchaseInvoiceResult = { ok: false, error: 'Rechazado', alternative };

/** Lo que hace la pantalla con cada pedido, con un servidor que siempre rechaza y ofrece otra. */
function setup() {
  const send = vi.fn<(formData: FormData) => Promise<ReadPurchaseInvoiceResult>>(async () => refused);
  const prepare = vi.fn(async (original: File) => original);
  const requests = createReadingRequests();
  const run = async (request: ReadingRequest | null) => {
    if (!request) return null;
    try {
      return await sendReading(request, { prepare, send });
    } finally {
      requests.settle(request);
    }
  };
  const sentAlternatives = () => send.mock.calls.map(([formData]) => formData.get('alternative'));
  return { requests, run, send, prepare, sentAlternatives };
}

describe('pedidos de lectura', () => {
  it('leer y reintentar nunca mandan la alternativa, aunque el servidor la ofrezca', async () => {
    const { requests, run, sentAlternatives } = setup();
    await run(requests.configured(file));
    await run(requests.configured(file));
    expect(sentAlternatives()).toEqual([null, null]);
  });

  it('la autorización vale para un solo pedido: reintentar después vuelve al configurado', async () => {
    const { requests, run, sentAlternatives } = setup();
    await run(requests.configured(file));
    await run(requests.authorized(file, alternative));
    await run(requests.configured(file));
    expect(sentAlternatives()).toEqual([null, 'anthropic-backup', null]);
  });

  it('un segundo clic mientras lee no envía otro pedido', async () => {
    const { requests, run, sentAlternatives } = setup();
    const first = requests.authorized(file, alternative);
    expect(requests.authorized(file, alternative)).toBeNull();
    expect(requests.configured(file)).toBeNull();
    await run(first);
    expect(sentAlternatives()).toEqual(['anthropic-backup']);
  });

  it('cancelar mientras se prepara el archivo no envía nada y deja volver a leer', async () => {
    const { requests, run, send, prepare } = setup();
    prepare.mockImplementationOnce(async (original) => {
      requests.cancel();
      return original;
    });
    await expect(run(requests.configured(file))).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
    await run(requests.configured(file));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('el final tardío de una lectura cancelada no libera a la nueva', () => {
    const { requests } = setup();
    const cancelled = requests.configured(file);
    requests.cancel();
    expect(requests.configured(file)).not.toBeNull();
    if (cancelled) requests.settle(cancelled);
    expect(requests.configured(file)).toBeNull();
  });
});
