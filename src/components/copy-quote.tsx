'use client';

import { useState } from 'react';
import { Copy } from 'lucide-react';
import { formatQuoteMessage } from '../format';
import type { QuoteCopySafety } from '../pricing';
import { Button } from './ui/button';

export function allowQuoteCopy(safety: QuoteCopySafety) {
  return safety === 'eligible' || (safety === 'below-margin' &&
    window.confirm('O preço está abaixo da sua margem mínima. Copiar mesmo assim?'));
}

export function CopyQuote({ name, units, unitPrice, safety, onMissingName, size, label = 'Copiar orçamento' }: {
  name: string; units: number; unitPrice: number; safety: QuoteCopySafety;
  onMissingName?: () => void; size?: 'small'; label?: string;
}) {
  const [feedback, setFeedback] = useState<{ content: string; copied: boolean } | null>(null);
  const message = formatQuoteMessage(name, units, unitPrice);
  const current = feedback?.content === message ? feedback : null;

  async function copy() {
    if (!name.trim()) {
      onMissingName?.();
      return;
    }
    if (!allowQuoteCopy(safety)) return;
    try {
      await navigator.clipboard.writeText(message);
      setFeedback({ content: message, copied: true });
    } catch {
      setFeedback({ content: message, copied: false });
    }
  }

  return <>
    <Button size={size} disabled={safety === 'loss'} onClick={() => void copy()}><Copy aria-hidden="true" /> {label}</Button>
    {safety === 'loss' && <p className="quote-below-margin">Cópia indisponível para preços com prejuízo.</p>}
    <QuoteCopyFeedback result={safety === 'loss' ? null : current} />
  </>;
}

export function QuoteCopyFeedback({ result }: { result: { content: string; copied: boolean } | null }) {
  return <>
    <span className="copy-quote-status" role="status">{result?.copied ? 'Orçamento copiado.' : ''}</span>
    {result && !result.copied && <label className="copy-quote-fallback">
      Orçamento para copiar
      <textarea rows={5} readOnly value={result.content} onFocus={event => event.currentTarget.select()} />
    </label>}
  </>;
}
