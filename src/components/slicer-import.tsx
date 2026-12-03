'use client';

import { useEffect, useRef, useState } from 'react';
import { printingMinutes } from '../pricing';
import { readSlicerImage } from '../slicer-ocr';
import { Button } from './ui/button';
import { Numeric, Submit, submitData } from './ui/form';

export const slicerImageTypes = 'image/png,image/jpeg,image/webp';

export function SlicerImport({ file, hasExtraMaterial, onApply, onClose }: {
  file: File; hasExtraMaterial: boolean; onApply: (grams: number, minutes: number) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reading, setReading] = useState(true);
  const [progress, setProgress] = useState<number>();
  const [grams, setGrams] = useState('');
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    const operation = new AbortController();
    void readSlicerImage(file, operation.signal, value => {
      if (!operation.signal.aborted) setProgress(value);
    }).then(values => {
      if (operation.signal.aborted) return;
      if (values.grams !== null) setGrams(String(values.grams));
      if (values.minutes !== null) {
        setHours(String(Math.floor(values.minutes / 60)));
        setMinutes(String(values.minutes % 60));
      }
      setNote(values.grams === null || values.minutes === null
        ? 'Complete os campos que ficaram em branco e confira os valores antes de usar.'
        : 'Confira o peso total e o tempo antes de aplicar à cotação.');
    }).catch(reason => {
      if (!operation.signal.aborted) setNote(reason instanceof Error ? reason.message : 'Não foi possível ler o print.');
    }).finally(() => {
      if (!operation.signal.aborted) setReading(false);
    });
    return () => operation.abort();
  }, [file]);

  function apply() {
    const weight = Number(grams);
    if (!Number.isFinite(weight) || weight <= 0 || weight > 1e9) {
      setError('Informe o peso total em gramas, maior que zero.');
      return;
    }
    let duration: number;
    try {
      duration = printingMinutes(hours, minutes);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Confira o tempo informado.');
      return;
    }
    onApply(weight, duration);
    dialog.current?.close();
  }

  return <dialog ref={dialog} className="slicer-dialog" aria-labelledby="slicer-title" onClose={onClose}>
    <section className="panel">
      <div className="panel-head">
        <h2 id="slicer-title">Importar print do fatiador</h2>
        <Button onClick={() => dialog.current?.close()}>Cancelar</Button>
      </div>
      {reading ? <p role="status" aria-live="polite">{progress === undefined ? 'Preparando a leitura…' : `Lendo a imagem… ${progress}%`}</p>
        : <form className="slicer-review" onSubmit={submitData(apply)} onChange={() => setError('')}>
          <p>{note}</p>
          <Numeric label="Peso total (g)" name="slicer-weight" value={grams} onChange={event => setGrams(event.target.value)} />
          <fieldset className="quote-duration">
            <legend>Tempo estimado do lote</legend>
            <div className="fields">
              <Numeric label="Horas" name="slicer-hours" value={hours} onChange={event => setHours(event.target.value)} step={1} required={false} />
              <Numeric label="Minutos" name="slicer-minutes" value={minutes} onChange={event => setMinutes(event.target.value)} max={59} step={1} required={false} />
            </div>
          </fieldset>
          {hasExtraMaterial && <p>O peso total vai substituir os pesos de cores e purga desta cotação.</p>}
          {error && <p className="status error" role="alert">{error}</p>}
          <Submit>Usar valores</Submit>
        </form>}
    </section>
  </dialog>;
}
