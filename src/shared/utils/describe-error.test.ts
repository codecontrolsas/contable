import { describe, expect, it } from 'vitest';
import { describeError } from './describe-error';

describe('describeError', () => {
  it('deja solo el nombre y el código, nunca el mensaje ni los datos', () => {
    const error = Object.assign(new Error('CUIT 30-11111111-8 repetido'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2002',
      meta: { target: ['tax_id'] },
    });
    expect(describeError(error)).toEqual({ name: 'PrismaClientKnownRequestError', code: 'P2002' });
    expect(describeError(new TypeError('dato leído'))).toEqual({ name: 'TypeError' });
    expect(describeError('texto')).toEqual({ name: 'string' });
  });
});
