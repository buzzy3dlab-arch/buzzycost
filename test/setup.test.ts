import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, parseData } from '../src/data.ts';
import { setupSteps, showSetup } from '../src/setup.ts';

test('primeiros passos acompanham os cadastros e somem quando concluídos ou ocultos', () => {
  const data = initial();
  assert.deepEqual(setupSteps(data).map(step => step.done), [false, false, false, false]);
  assert.equal(showSetup(data), true);
  const ready = {
    ...data,
    printers: data.printers.map(printer => ({ ...printer, estimated: false })),
    channels: data.channels.map(channel => ({ ...channel, confirmed: true })),
    settings: { ...data.settings, pixKey: 'pix@buzzy.com' },
    proposals: [{ id: 'p', name: 'Vaso', customer: 'Ana', units: 1, unitPrice: 10, issuedOn: '2026-12-07',
      validUntil: '2026-12-10', dueDate: '2026-12-14' }]
  };
  assert.ok(setupSteps(ready).every(step => step.done));
  assert.equal(showSetup(ready), false);
  const hidden = parseData(JSON.parse(JSON.stringify({ ...data, settings: { ...data.settings, setupDismissed: true } })));
  assert.equal(showSetup(hidden), false);
});
