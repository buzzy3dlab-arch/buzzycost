'use client';

import { Check, ChevronRight, Rocket } from 'lucide-react';
import type { Data } from '../data';
import { setupSteps, showSetup, type SetupPage } from '../setup';
import type { Save } from '../use-workspace';

/** First-week checklist on the home screen; disappears when every step is done or the user hides it. */
export function SetupGuide({ data, busy, save, open }: { data: Data; busy: boolean; save: Save; open: (page: SetupPage) => void }) {
  if (!showSetup(data)) return null;
  const steps = setupSteps(data);
  const done = steps.filter(step => step.done).length;
  const next = steps.find(step => !step.done);
  return <section className="panel setup-guide" aria-labelledby="setup-title">
    <div className="panel-head">
      <h2 id="setup-title"><Rocket aria-hidden="true" /> Primeiros passos · {done} de {steps.length}</h2>
      <button type="button" className="link-button" disabled={busy}
        onClick={() => void save({ ...data, settings: { ...data.settings, setupDismissed: true } }, 'Primeiros passos ocultos.')}>
        Ocultar</button>
    </div>
    <ol>{steps.map(step => <li key={step.id} data-done={step.done} aria-current={step === next ? 'step' : undefined}>
      <span className="setup-mark" aria-hidden="true">{step.done ? <Check /> : steps.indexOf(step) + 1}</span>
      <div>
        <strong>{step.title}{step.done && <span className="sr-only"> (feito)</span>}</strong>
        {step === next && <small>{step.detail}</small>}
      </div>
      {step === next && step.page && <button type="button" className="button small primary" onClick={() => open(step.page!)}>
        {step.action}<ChevronRight aria-hidden="true" /></button>}
    </li>)}</ol>
  </section>;
}
