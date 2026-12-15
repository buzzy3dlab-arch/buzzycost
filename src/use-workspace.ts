'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { BackupPhotos } from './backup';
import { dataBytes, initial, parseData, STORAGE_LIMIT_BYTES, type Data } from './data';
import { today } from './format';
import { syncOrders } from './order-sync';
import { isProductPhoto, type Photos, type ReadCatalogPhotos } from './photos';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const configured = Boolean(url && key);
/** The public address and key of the account server, for the printer bridge. */
export const accountServer = url && key ? { url, key } : null;

type Status = { message: string; error?: boolean };
/** A deletion that can still be undone: the data before it and the save that made it. */
type Undo = { data: Data; message: string; version: number; onExpire?: () => void };
/** Pass to save() for a deletion: the toast offers Desfazer, and `onExpire` runs once it can no longer be undone. */
export type Undoable = { undoable: true; onExpire?: () => void };
/** Weekly copies kept in the account: the list, 'demo' without an account, or 'unavailable' when the table is missing. */
export type AutoBackups = { id: number; createdAt: string }[] | 'loading' | 'demo' | 'unavailable';

/** A new copy is kept when the newest one is at least this old. */
const autoBackupEvery = 7 * 86_400_000;
type Snapshot = { data: Data; revision: number | null };
type Account = { userId: string | null; loading: boolean; snapshot: Snapshot | null; conflict: boolean };

const baseAccount: Account = { userId: null, loading: configured, snapshot: null, conflict: false };

export function useWorkspace() {
  const [account, setAccount] = useState(baseAccount);
  const [status, setStatus] = useState<Status>({ message: '' });
  const [busy, setBusy] = useState(false);
  const client = useRef<SupabaseClient | null>(null);
  const generation = useRef(0);
  const user = useRef<string | null | undefined>(undefined);
  const inFlight = useRef(false);
  const demoPhotos = useRef(new Map<string, string>());
  /** Photos already read from the account, so going back to the catalog or saving does not download them again. Null: no photo. */
  const photoCache = useRef(new Map<string, string | null>());
  const [undo, setUndo] = useState<Undo | null>(null);
  const [autoBackups, setAutoBackups] = useState<AutoBackups>('demo');
  const pendingUndo = useRef<Undo | null>(null);
  const backingUp = useRef(false);
  /** When a weekly copy was last attempted after a save; a failing table is not retried on every click. */
  const backupTried = useRef(0);
  const version = useRef(0);
  const pendingRestore = useRef<{ data: Data; message: string } | null>(null);

  /** Ends the undo window: the deletion stays, and its follow-up (like removing a photo) runs. */
  const settleUndo = useCallback(() => {
    const pending = pendingUndo.current;
    pendingUndo.current = null;
    setUndo(null);
    pending?.onExpire?.();
  }, []);

  const load = useCallback(async (userId: string | null, preserveWorkspace = false) => {
    const current = ++generation.current;
    settleUndo(); // before switching user, so a pending photo removal still runs for the account it belongs to
    user.current = userId;
    photoCache.current = new Map();
    if (!userId) demoPhotos.current.clear();
    setAccount(previous => preserveWorkspace && previous.userId === userId
      ? { ...previous, loading: Boolean(userId) }
      : { ...baseAccount, userId, loading: Boolean(userId) });
    setStatus({ message: '' });
    setAutoBackups(userId ? 'loading' : 'demo');
    if (!userId || !client.current) return;
    try {
      const { data: row, error } = await client.current.from('buzzy_data').select('data,revision')
        .eq('user_id', userId).maybeSingle();
      if (current !== generation.current) return;
      if (error) throw error;
      const snapshot = row ? { data: parseData(row.data), revision: Number(row.revision) } : { data: initial(), revision: null };
      setAccount({ userId, loading: false, snapshot, conflict: false });
      if (row) void keepAutoBackup(userId, snapshot.data, current);
      else setAutoBackups([]);
      if (preserveWorkspace) setStatus({ message: 'Dados recarregados. Você pode tentar salvar novamente.' });
    } catch {
      if (current !== generation.current) return;
      setAccount(previous => ({ ...previous, loading: false, conflict: Boolean(previous.snapshot) }));
      setAutoBackups('unavailable');
      setStatus({ message: 'Não foi possível carregar os dados da conta. Tente novamente.', error: true });
    }
  }, [settleUndo]);

  useEffect(() => {
    if (!url || !key) return;
    const instance = createClient(url, key);
    client.current = instance;
    let timeout: ReturnType<typeof setTimeout>;
    const { data: { subscription } } = instance.auth.onAuthStateChange((_event, session) => {
      const userId = session?.user.id ?? null;
      // Handle only account changes and leave the auth callback before querying Supabase.
      clearTimeout(timeout);
      timeout = setTimeout(() => { if (user.current !== userId) void load(userId); }, 0);
    });
    return () => {
      subscription.unsubscribe();
      clearTimeout(timeout);
      generation.current++;
      user.current = undefined;
      client.current = null;
    };
  }, [load]);

  /** Lists the account's weekly copies and keeps a new one when the newest is a week old. Never blocks or fails the app. */
  async function keepAutoBackup(userId: string, data: Data, current: number) {
    const instance = client.current;
    if (!instance || backingUp.current) return;
    backingUp.current = true;
    const list = async () => {
      const { data: rows, error } = await instance.from('buzzy_backups').select('id,created_at')
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(8);
      if (error) return null;
      return rows.map(row => ({ id: Number(row.id), createdAt: String(row.created_at) }));
    };
    try {
      let copies = await list();
      if (copies && (!copies.length || Date.now() - Date.parse(copies[0].createdAt) >= autoBackupEvery)) {
        const { error } = await instance.from('buzzy_backups').insert({ user_id: userId, data });
        if (!error) copies = await list();
      }
      if (current === generation.current) setAutoBackups(copies ?? 'unavailable');
    } catch {
      if (current === generation.current) setAutoBackups('unavailable');
    } finally {
      backingUp.current = false;
    }
  }

  /** Puts back one of the account's weekly copies; Desfazer brings the current data back. */
  function restoreAutoBackup(id: number, label: string) {
    return run(async () => {
      const instance = client.current;
      const userId = user.current;
      if (!instance || !userId) throw new Error('Entre na sua conta para restaurar a cópia.');
      const { data: row, error } = await instance.from('buzzy_backups').select('data').eq('user_id', userId).eq('id', id).maybeSingle();
      if (error || !row) throw new Error('Não foi possível ler a cópia. Tente novamente.');
      let restored: Data;
      try { restored = parseData(row.data); } catch { throw new Error('A cópia está em um formato que esta versão não reconhece.'); }
      pendingRestore.current = { data: restored, message: `Cópia de ${label} restaurada.` };
    }).then(async read => {
      const pending = pendingRestore.current;
      pendingRestore.current = null;
      return read && pending ? write(pending.data, pending.message, undefined, { undoable: true }, true) : false;
    });
  }

  async function run(operation: () => Promise<void>) {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    const current = generation.current;
    setStatus({ message: '' });
    try {
      await operation();
      return true;
    } catch (err) {
      if (generation.current === current) setStatus({ message: err instanceof Error ? err.message : 'Não foi possível concluir a operação.', error: true });
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function save(value: Data, message: string, photos?: BackupPhotos, options?: Undoable) {
    return write(value, message, photos, options);
  }

  /** Puts back the data from before the last deletion, if nothing was saved since. */
  function undoLast() {
    const pending = pendingUndo.current;
    if (!pending || pending.version !== version.current) return Promise.resolve(false);
    pendingUndo.current = null;
    setUndo(null);
    return write(pending.data, 'Exclusão desfeita.', undefined, undefined, true);
  }

  function write(value: Data, message: string, photos?: BackupPhotos, options?: Undoable, restore = false) {
    return run(async () => {
      const { snapshot, userId, conflict, loading } = account;
      if (!snapshot || conflict || loading) throw new Error('Recarregue os dados da conta antes de continuar.');
      // A restored backup or undone deletion is saved as it is; every other change keeps sales, stock and customers in step with orders.
      const synced = photos === undefined && !restore ? syncOrders(snapshot.data, value, today()) : { data: value, notes: [] };
      const data = parseData(synced.data);
      if (synced.notes.length) message = [message, ...synced.notes].join(' ');
      if (dataBytes(data) > STORAGE_LIMIT_BYTES) throw new Error('Os dados chegaram ao limite de armazenamento. Em Configurações, compacte o histórico ou exclua orçamentos antigos.');
      const current = generation.current;
      let revision = snapshot.revision;
      if (userId && client.current) {
        const instance = client.current;
        const query = instance.from('buzzy_data');
        const result = photos !== undefined
          ? await instance.rpc('buzzy_restore_backup', { expected_revision: revision, backup_data: data, backup_photos: photos })
          : revision === null
            ? await query.insert({ user_id: userId, data }).select('revision').single()
            : await query.update({ data, revision: revision + 1 })
              .eq('user_id', userId).eq('revision', revision).select('revision').maybeSingle();
        if (current !== generation.current) throw new Error('A sessão foi alterada durante a operação.');
        if (result.error?.code === '23505' || result.error?.code === '40001' || (!result.error && result.data == null)) {
          setAccount(previous => ({ ...previous, conflict: true }));
          throw new Error('Os dados mudaram em outra sessão. Recarregue os dados antes de salvar.');
        }
        if (result.error) throw new Error(photos === undefined
          ? 'Não foi possível gravar os dados. Tente novamente.'
          : 'Não foi possível restaurar o backup. Os dados atuais foram preservados.');
        revision = Number(photos === undefined ? result.data.revision : result.data);
      }
      if (photos !== undefined) photoCache.current = new Map();
      if ((!userId || !client.current) && photos !== undefined) {
        for (const { id } of data.products) demoPhotos.current.delete(id);
        for (const [id, image] of Object.entries(photos)) demoPhotos.current.set(id, image);
      }
      setAccount(previous => ({ ...previous, snapshot: { data, revision } }));
      version.current++;
      // An app left open for weeks still keeps its weekly copy.
      if (userId && Array.isArray(autoBackups) && Date.now() - backupTried.current >= 3_600_000 &&
          (!autoBackups.length || Date.now() - Date.parse(autoBackups[0].createdAt) >= autoBackupEvery)) {
        backupTried.current = Date.now();
        void keepAutoBackup(userId, data, current);
      }
      // Any other save closes the previous undo window: undoing it would drop the newer change.
      if (pendingUndo.current) settleUndo();
      if (options?.undoable) {
        pendingUndo.current = { data: snapshot.data, message, version: version.current, onExpire: options.onExpire };
        setUndo(pendingUndo.current);
        setStatus({ message: '' });
      } else setStatus({ message: userId ? message : message + ' Dados temporários nesta sessão.' });
    });
  }

  const getClient = useCallback(() => client.current, []);

  const readPhoto = useCallback<Photos['read']>(async productId => {
    if (!configured) return demoPhotos.current.get(productId) ?? null;
    const userId = user.current;
    const instance = client.current;
    if (!userId || !instance) throw new Error('Entre na sua conta para acessar a foto.');
    const cache = photoCache.current;
    const cached = cache.get(productId);
    if (cached !== undefined) return cached;
    const { data, error } = await instance.from('buzzy_product_photos').select('image')
      .eq('user_id', userId).eq('product_id', productId).maybeSingle();
    if (user.current !== userId || error) throw new Error('Não foi possível carregar a foto.');
    const image = isProductPhoto(data?.image) ? data.image : null;
    cache.set(productId, image);
    return image;
  }, []);

  const readCatalogPhotos = useCallback<ReadCatalogPhotos>(async (productIds, signal) => {
    const images = new Map<string, string>();
    if (!configured) {
      for (const id of productIds) {
        const image = demoPhotos.current.get(id);
        if (image) images.set(id, image);
      }
      return images;
    }
    const userId = user.current;
    const instance = client.current;
    if (!userId || !instance) throw new Error('Entre na sua conta para acessar as fotos.');
    const cache = photoCache.current;
    const missing = productIds.filter(id => !cache.has(id));
    if (missing.length) {
      const { data, error } = await instance.from('buzzy_product_photos').select('product_id,image')
        .eq('user_id', userId).in('product_id', missing).abortSignal(signal);
      if (user.current !== userId || error) throw new Error('Não foi possível carregar as fotos.');
      if (cache !== photoCache.current) throw new Error('Não foi possível carregar as fotos.');
      for (const id of missing) cache.set(id, null);
      for (const { product_id, image } of data) {
        if (typeof product_id === 'string' && isProductPhoto(image)) cache.set(product_id, image);
      }
    }
    for (const id of productIds) {
      const image = cache.get(id);
      if (image) images.set(id, image);
    }
    return images;
  }, []);

  const writePhoto = useCallback<Photos['write']>(async (productId, image) => {
    if (image !== null && !isProductPhoto(image)) throw new Error('O arquivo de foto é inválido.');
    if (!configured) {
      if (image === null) demoPhotos.current.delete(productId);
      else demoPhotos.current.set(productId, image);
      return;
    }
    const userId = user.current;
    const instance = client.current;
    if (!userId || !instance) throw new Error('Entre na sua conta para alterar a foto.');
    const photos = instance.from('buzzy_product_photos');
    const { error } = image === null
      ? await photos.delete().eq('user_id', userId).eq('product_id', productId)
      : await photos.upsert({ user_id: userId, product_id: productId, image }, { onConflict: 'user_id,product_id' });
    if (user.current !== userId || error) {
      photoCache.current.delete(productId);
      throw new Error('Não foi possível salvar a alteração da foto. Tente novamente.');
    }
    photoCache.current.set(productId, image);
  }, []);

  const login = (email: string, password: string) => run(async () => {
    if (!client.current) return;
    const { error } = await client.current.auth.signInWithPassword({ email, password });
    if (error) throw new Error('Falha no login. Confira o e-mail e a senha e tente novamente.');
  });

  const logout = () => run(async () => {
    if (!client.current) {
      await load(null);
      return;
    }
    const { error } = await client.current.auth.signOut({ scope: 'local' });
    if (error) throw new Error('Não foi possível encerrar a sessão.');
  });

  return {
    data: account.snapshot?.data, userId: account.userId, loading: account.loading, conflict: account.conflict,
    busy, configured, status, setStatus, login, logout, save, getClient, undo, undoLast, settleUndo, autoBackups, restoreAutoBackup, readPhoto, readCatalogPhotos, writePhoto,
    reload: () => {
      if (!account.loading && !inFlight.current && account.userId) void load(account.userId, Boolean(account.snapshot));
    },
    startDemo: () => {
      if (!configured) setAccount({ ...baseAccount, snapshot: { data: initial(), revision: null } });
    }
  };
}

export type Save = ReturnType<typeof useWorkspace>['save'];
export type Notify = ReturnType<typeof useWorkspace>['setStatus'];
