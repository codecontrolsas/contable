import { describe, expect, it } from 'vitest';
import { applyValueAdjustment, buildDisposalLines } from './value-adjustment';

const accounts = { fixedAsset: 'bienes', accumulatedDepreciation: 'amort', gainLoss: 'resultado' };
const sum = (lines: Array<{ debit: number; credit: number }>, side: 'debit' | 'credit') =>
  Math.round(lines.reduce((total, line) => total + line[side], 0) * 100) / 100;

describe('applyValueAdjustment', () => {
  const asset = { grossValue: 1000, totalDepreciated: 300, currentBookValue: 700 };

  it('una revaluación aumenta el valor de origen, igual que la cuenta de bienes de uso', () => {
    expect(applyValueAdjustment(asset, 900)).toEqual({ grossValue: 1200, totalDepreciated: 300, currentBookValue: 900 });
  });

  it('un deterioro aumenta la amortización acumulada, igual que su cuenta', () => {
    expect(applyValueAdjustment(asset, 550)).toEqual({ grossValue: 1000, totalDepreciated: 450, currentBookValue: 550 });
  });

  it('redondea a centavos', () => {
    expect(applyValueAdjustment({ grossValue: 0.3, totalDepreciated: 0.1, currentBookValue: 0.2 }, 0.5)).toEqual({
      grossValue: 0.6,
      totalDepreciated: 0.1,
      currentBookValue: 0.5,
    });
  });
});

describe('buildDisposalLines', () => {
  it.each([
    ['sin ajustes', 700],
    ['después de una revaluación', 900],
    ['después de un deterioro', 550],
  ])('el asiento de baja balancea %s', (_, newValue) => {
    const asset = applyValueAdjustment({ grossValue: 1000, totalDepreciated: 300, currentBookValue: 700 }, newValue);
    const lines = buildDisposalLines(asset, accounts, { label: 'Notebook', result: 'Pérdida por baja' });
    expect(sum(lines, 'debit')).toBe(sum(lines, 'credit'));
    expect(lines.find((line) => line.accountId === 'resultado')?.debit).toBe(newValue);
  });

  it('no genera líneas en cero (la base las rechaza)', () => {
    const lines = buildDisposalLines({ grossValue: 1000, totalDepreciated: 0, currentBookValue: 1000 }, accounts, {
      label: 'Notebook',
      result: 'Pérdida por baja',
    });
    expect(lines.map((line) => line.accountId)).toEqual(['bienes', 'resultado']);
  });
});
