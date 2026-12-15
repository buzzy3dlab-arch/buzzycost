import test from 'node:test';
import assert from 'node:assert/strict';
import { salesPeriod } from '../src/finance.ts';

test('calcula os períodos mensais por calendário, incluindo virada de ano e ano bissexto', () => {
  assert.deepEqual(salesPeriod('all', '2026-01-01'), { from: '', until: '' });
  assert.deepEqual(salesPeriod('previous-month', '2026-01-01'), { from: '2025-12-01', until: '2025-12-31' });
  assert.deepEqual(salesPeriod('current-month', '2024-02-29'), { from: '2024-02-01', until: '2024-02-29' });
  assert.deepEqual(salesPeriod('current-month', '2026-11-29'), { from: '2026-11-01', until: '2026-11-30' });
});
