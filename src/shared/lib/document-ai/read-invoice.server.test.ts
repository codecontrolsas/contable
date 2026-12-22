import Anthropic from '@anthropic-ai/sdk';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { validRaw } from './__fixtures__/raw-invoice';
import type { RawInvoice } from './invoice-schema';

vi.mock('server-only', () => ({}));
const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock('@/shared/lib/logger', () => ({ logger: log }));

const { readInvoice } = await import('./read-invoice.server');
const { DocumentAiError } = await import('./errors');

const textPdf = readFileSync(resolve(__dirname, '__fixtures__', 'factura-texto.pdf'));
const usage = { input_tokens: 10, output_tokens: 20 };
const parse = vi.spyOn(Anthropic.Messages.prototype, 'parse');
const create = vi.spyOn(Anthropic.Messages.prototype, 'create');
const claudeReads = (parsed_output: RawInvoice) =>
  parse.mockResolvedValue({ stop_reason: 'end_turn', parsed_output, usage } as never);

const claudeConfig = { provider: 'anthropic' as const, model: 'claude-opus-5-5', apiKey: 'clave-claude' };
const backupConfig = { ...claudeConfig, model: 'claude-opus-4-8' };
const minimaxConfig = { provider: 'minimax' as const, model: 'MiniMax-M4', apiKey: 'clave-minimax' };

afterEach(() => {
  parse.mockReset();
  create.mockReset();
  Object.values(log).forEach((fn) => fn.mockReset());
});

describe('readInvoice', () => {
  it('prepara el archivo, lo lee y normaliza los datos', async () => {
    claudeReads(validRaw);
    await expect(readInvoice(textPdf, claudeConfig)).resolves.toMatchObject({
      voucherType: 'FACTURA_A',
      issuer: { taxId: '30111111118' },
      total: 1240,
    });
    expect(parse.mock.calls[0][0]).toMatchObject({ model: 'claude-opus-5-5' });
  });

  it('deja lugar para el razonamiento adaptativo y la respuesta: 32000 tokens', async () => {
    claudeReads(validRaw);
    await readInvoice(textPdf, claudeConfig);
    expect(parse.mock.calls[0][0]).toMatchObject({ max_tokens: 32_000, thinking: { type: 'adaptive' } });
  });

  it('no registra el contenido del documento', async () => {
    claudeReads(validRaw);
    await readInvoice(textPdf, claudeConfig);
    const logged = JSON.stringify(Object.values(log).flatMap((fn) => fn.mock.calls));
    expect(log.info).toHaveBeenCalled();
    for (const text of ['30111111118', '30-11111111-8', 'Proveedor de Prueba', 'Tornillo']) {
      expect(logged).not.toContain(text);
    }
  });

  it('con MiniMax manda el texto del PDF', async () => {
    create.mockResolvedValue({
      content: [{ type: 'tool_use', id: 't', name: 'entregar_datos', input: validRaw }],
      stop_reason: 'tool_use',
      usage,
    } as never);
    await expect(readInvoice(textPdf, minimaxConfig)).resolves.toMatchObject({ number: '00001234' });
    expect(JSON.stringify(create.mock.calls[0][0])).toContain('FACTURA A 0001-00001234');
    expect(parse).not.toHaveBeenCalled();
  });

  it('con MiniMax, una respuesta sin condición fiscal del receptor se lee igual', async () => {
    const recipient = { name: validRaw.recipient.name, taxId: validRaw.recipient.taxId };
    create.mockResolvedValue({
      content: [{ type: 'tool_use', id: 't', name: 'entregar_datos', input: { ...validRaw, recipient } }],
      stop_reason: 'tool_use',
      usage,
    } as never);
    await expect(readInvoice(textPdf, minimaxConfig)).resolves.toMatchObject({
      number: '00001234',
      recipient: { taxId: '30222222229', taxCondition: null },
    });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('un rechazo no prueba otro modelo; la config de respaldo recibida sí se usa', async () => {
    parse.mockResolvedValue({ stop_reason: 'refusal', parsed_output: null, usage } as never);
    const error = await readInvoice(textPdf, claudeConfig).catch((e) => e);
    expect(error).toBeInstanceOf(DocumentAiError);
    expect(error.code).toBe('REFUSED');
    expect(parse).toHaveBeenCalledTimes(1);

    claudeReads(validRaw);
    await readInvoice(textPdf, backupConfig);
    expect(parse.mock.calls[1][0]).toMatchObject({
      model: 'claude-opus-4-8',
      thinking: { type: 'adaptive' },
    });
  });

  it('una imagen demasiado pesada para Claude no se envía', async () => {
    const heavy = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(8 * 1024 * 1024)]);
    await expect(readInvoice(heavy, claudeConfig)).rejects.toMatchObject({ code: 'IMAGE_TOO_LARGE' });
    expect(parse).not.toHaveBeenCalled();
  });

  it('sin número, emisor ni total no es una factura', async () => {
    const issuer = { name: '', taxId: '', taxCondition: 'UNKNOWN' as const };
    claudeReads({ ...validRaw, number: '', issuer, total: '' });
    await expect(readInvoice(textPdf, claudeConfig)).rejects.toMatchObject({ code: 'NOT_READABLE' });

    claudeReads({ ...validRaw, number: '', issuer });
    await expect(readInvoice(textPdf, claudeConfig)).resolves.toMatchObject({ number: null, total: 1240 });
  });
});
