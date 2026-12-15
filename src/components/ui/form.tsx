import { useId, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { Button } from './button';

export function Field({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  return <label>{label}<input {...props} /></label>;
}

export function Numeric({ label, name, value = 0, min = 0, max = 1e9, step = 'any', required = true, onChange }: {
  label: string; name: string; value?: number | string; min?: number; max?: number; step?: number | 'any'; required?: boolean;
  onChange?: ComponentProps<'input'>['onChange'];
}) {
  return <Field label={label} name={name} {...(onChange ? { value, onChange } : { defaultValue: value })}
    type="number" inputMode={step === 1 ? 'numeric' : 'decimal'} required={required} min={min} max={max} step={step} />;
}

export function Select({ label, options, ...props }: ComponentProps<'select'> & {
  label: string; options: { id: string; name: string }[];
}) {
  const labelId = useId();
  return <label><span id={labelId}>{label}</span><select aria-labelledby={labelId} {...props}>
    {options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
  </select></label>;
}

export function Submit({ children, busy }: { children: ReactNode; busy?: boolean }) {
  return <Button type="submit" variant="primary" disabled={busy}>{children}</Button>;
}

export function submitData(handler: (data: FormData, form: HTMLFormElement, submitter: HTMLElement | null) => void | Promise<void>) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handler(new FormData(event.currentTarget), event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
  };
}
