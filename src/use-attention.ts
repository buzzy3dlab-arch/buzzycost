'use client';

import { useEffect, useMemo, useState } from 'react';
import { acknowledgeAttention, retainSeenAttention, unseenAttention, type AttentionItem } from './attention';

function readSeen(key: string | null) {
  try {
    const value: unknown = JSON.parse(key ? window.localStorage.getItem(key) ?? '[]' : '[]');
    return new Set<string>(Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
  } catch {
    return new Set<string>();
  }
}

function writeSeen(key: string | null, seen: ReadonlySet<string>) {
  if (!key) return;
  try {
    window.localStorage.setItem(key, JSON.stringify([...seen]));
  } catch {
    // The current session still tracks which notices were seen.
  }
}

export function useAttention(items: readonly AttentionItem[], userId: string | null) {
  const key = userId ? `buzzycost:attention-seen:${userId}` : null;
  const [seen, setSeen] = useState(() => readSeen(key));
  const unseen = useMemo(() => unseenAttention(items, seen), [items, seen]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === key) setSeen(readSeen(key));
    };
    if (!key) return;
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key]);

  useEffect(() => {
    const active = retainSeenAttention(items, seen);
    if (active.size === seen.size) return;
    setSeen(active);
    writeSeen(key, active);
  }, [items, key, seen]);

  function markSeen(notices: readonly AttentionItem[]) {
    if (!notices.length) return;
    const current = new Set([...seen, ...readSeen(key)]);
    const next = retainSeenAttention(items, acknowledgeAttention(current, notices));
    setSeen(next);
    writeSeen(key, next);
  }

  return { unseen, markSeen };
}
