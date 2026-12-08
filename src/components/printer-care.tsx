'use client';

import { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import type { Data, MaintenanceTask, Printer } from '../data';
import { decimal, displayDate, number, text, today } from '../format';
import { maintenanceStatus, maintenanceSuggestions, printedHours } from '../maintenance';
import type { Save, Undoable } from '../use-workspace';
import { CatalogDialog } from './catalog-dialog';
import { Button } from './ui/button';
import { Tag } from './ui/display';
import { Field, Numeric, Submit, submitData } from './ui/form';

export function PrinterCare({ printer, data, busy, save, onClose }: {
  printer: Printer; data: Data; busy: boolean; save: Save; onClose: () => void;
}) {
  const [error, setError] = useState('');
  const hours = printedHours(data, printer);
  const tasks = printer.maintenance ?? [];
  const missing = maintenanceSuggestions.filter(item => !tasks.some(task => task.name === item.name));

  const update = (next: Printer, message: string, options?: Undoable) =>
    save({ ...data, printers: data.printers.map(item => item.id === printer.id ? next : item) }, message, undefined, options);
  const addTask = (name: string, everyHours: number) => {
    if (tasks.length >= 20) return Promise.resolve(false);
    const task: MaintenanceTask = { id: crypto.randomUUID(), name, everyHours, doneAtHours: hours, doneOn: today() };
    return update({ ...printer, maintenance: [...tasks, task] }, 'Manutenção adicionada.');
  };

  return <CatalogDialog title={`Manutenção · ${printer.name}`} onClose={onClose}>
    <p><strong>{decimal(hours)} h impressas</strong>. As horas vêm das encomendas que entraram em produção e das vendas de peças do
      Catálogo, pelo tempo da cotação.</p>
    {tasks.length ? <ul className="care-list">{tasks.map(task => {
      const status = maintenanceStatus(task, hours);
      return <li key={task.id}>
        <span><strong>{task.name}</strong>
          <small>A cada {decimal(task.everyHours)} h · {decimal(status.since)} h desde a última
            {task.doneOn ? ` (${displayDate(task.doneOn)})` : ''}</small></span>
        {status.due ? <Tag>Fazer agora</Tag> : status.soon ? <Tag>Em breve</Tag> : <Tag neutral>Faltam {decimal(status.left)} h</Tag>}
        <span className="row">
          <Button size="small" variant={status.due ? 'primary' : undefined} disabled={busy}
            onClick={() => void update({ ...printer, maintenance: tasks.map(item => item.id === task.id
              ? { ...item, doneAtHours: hours, doneOn: today() } : item) }, `${task.name}: registrado como feito.`)}>
            <Check aria-hidden="true" /> Feito</Button>
          <Button size="small" disabled={busy} aria-label={`Tirar ${task.name}`}
            onClick={() => void update({ ...printer, maintenance: tasks.filter(item => item.id !== task.id) },
              `${task.name}: tirada da manutenção.`, { undoable: true })}><Trash2 aria-hidden="true" /></Button>
        </span>
      </li>;
    })}</ul> : <p className="empty">Nenhuma manutenção cadastrada. Use as sugestões abaixo ou crie a sua.</p>}
    {missing.length > 0 && <div className="row care-suggestions">
      {missing.map(item => <Button key={item.name} size="small" disabled={busy} onClick={() => void addTask(item.name, item.everyHours)}>
        <Plus aria-hidden="true" /> {item.name} · {item.everyHours} h</Button>)}
    </div>}
    <form className="care-form" onSubmit={submitData(async (values, form) => {
      if (busy) return;
      const name = text(values, 'name');
      const every = number(values, 'everyHours');
      if (!name || !(every > 0)) return setError('Informe a tarefa e a cada quantas horas.');
      setError('');
      if (await addTask(name, every)) form.reset();
    })}>
      <div className="fields">
        <Field label="Outra tarefa" name="name" maxLength={160} placeholder="Ex.: trocar PTFE" />
        <Numeric label="A cada (horas)" name="everyHours" value="" min={1} max={100000} step={1} required={false} />
      </div>
      {error && <p className="status error" role="alert">{error}</p>}
      <Submit busy={busy}>Adicionar tarefa</Submit>
    </form>
    <form className="care-form" onSubmit={submitData(async values => {
      if (busy) return;
      await update({ ...printer, hourOffset: number(values, 'hourOffset') || undefined }, 'Horas anteriores salvas.');
    })}>
      <Numeric label="Horas impressas antes de usar o app (opcional)" name="hourOffset" value={printer.hourOffset ?? 0}
        max={1000000} step={1} required={false} />
      <p>Veja no menu da impressora ou no fatiador quantas horas ela já tem, para a contagem começar certa.</p>
      <Submit busy={busy}>Salvar horas anteriores</Submit>
    </form>
  </CatalogDialog>;
}
