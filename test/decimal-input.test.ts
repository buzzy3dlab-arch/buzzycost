import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeDecimal } from '../src/decimal-input.ts';

test('número colado do jeito brasileiro vira o número que o campo entende', () => {
  assert.equal(normalizeDecimal('99,90'), '99.90');
  assert.equal(normalizeDecimal('R$ 1.234,56'), '1234.56');
  assert.equal(normalizeDecimal('1.000'), '1.000');
  assert.equal(normalizeDecimal('12.5'), '12.5');
  assert.equal(normalizeDecimal(' 850 g '), '850');
});
