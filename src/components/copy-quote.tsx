'use client';

import { useState } from 'react';
import { Copy } from 'lucide-react';
import { formatQuoteMessage } from '../format';
import { Button } from './ui/button';

export function CopyQuote({ name, units, unitPrice, onMissingName, size, label = 'Copiar orçamento' }: {
  name: string; units: number; unitPrice: number; onMissingName?: () => void; size?: 'small'; label?: string;
}) {
  const [feedback, setFeedback] = useState<{ content: string; copied: boolean } | null>(null);
  const message = formatQuoteMessage(name, units, unitPrice);
  const current = feedback?.content === message ? feedback : null;

  async function copy() {
    if (!name.trim()) {
      onMissingName?.();
      return;
    }
    try {
      await navigator.clipboard.writeText(message);
      setFeedback({ content: message, copied: true });
    } catch {
      setFeedback({ content: message, copied: false });
    }
  }

  return <>
    <Button size={size} onClick={() => void copy()}><Copy aria-hidden="true" /> {label}</Button>
    <span className="copy-quote-status" role="status">{current?.copied ? 'Orçamento copiado.' : ''}</span>
    {current && !current.copied && <label className="copy-quote-fallback">
      Orçamento para copiar
      <textarea rows={5} readOnly value={message} onFocus={event => event.currentTarget.select()} />
    </label>}
  </>;
}
