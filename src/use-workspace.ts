'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { BackupPhotos } from './backup';
import { initial, parseData, type Data } from './data';
import { today } from './format';
import { syncOrders } from './order-sync';
import { isProductPhoto, type Photos, type ReadCatalogPhotos } from './photos';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const configured = Boolean(url && key);

type Status = { message: string; error?: boolean };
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

  const load = useCallback(async (userId: string | null, preserveWorkspace = false) => {
    const current = ++generation.current;
    user.current = userId;
    if (!userId) demoPhotos.current.clear();
    setAccount(previous => preserveWorkspace && previous.userId === userId
      ? { ...previous, loading: Boolean(userId) }
      : { ...baseAccount, userId, loading: Boolean(userId) });
    setStatus({ message: '' });
    if (!userId || !client.current) return;
    try {
      const { data: row, error } = await client.current.from('buzzy_data').select('data,revision')
        .eq('user_id', userId).maybeSingle();
      if (current !== generation.current) return;
      if (error) throw error;
      const snapshot = row ? { data: parseData(row.data), revision: Number(row.revision) } : { data: initial(), revision: null };
      setAccount({ userId, loading: false, snapshot, conflict: false });
      if (preserveWorkspace) setStatus({ message: 'Dados recarregados. Você pode tentar salvar novamente.' });
    } catch {
      if (current !== generation.current) return;
      setAccount(previous => ({ ...previous, loading: false, conflict: Boolean(previous.snapshot) }));
      setStatus({ message: 'Não foi possível carregar os dados da conta. Tente novamente.', error: true });
    }
  }, []);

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

  function save(value: Data, message: string, photos?: BackupPhotos) {
    return run(async () => {
      const { snapshot, userId, conflict, loading } = account;
      if (!snapshot || conflict || loading) throw new Error('Recarregue os dados da conta antes de continuar.');
      // A restored backup is saved as it is; every other change keeps sales, stock and customers in step with orders.
      const synced = photos === undefined ? syncOrders(snapshot.data, value, today()) : { data: value, notes: [] };
      const data = parseData(synced.data);
      if (synced.notes.length) message = [message, ...synced.notes].join(' ');
      if (new TextEncoder().encode(JSON.stringify(data)).length > 1_800_000) throw new Error('A base excede o limite de armazenamento.');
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
      } else if (photos !== undefined) {
        for (const { id } of data.products) demoPhotos.current.delete(id);
        for (const [id, image] of Object.entries(photos)) demoPhotos.current.set(id, image);
      }
      setAccount(previous => ({ ...previous, snapshot: { data, revision } }));
      setStatus({ message: userId ? message : message + ' Dados temporários nesta sessão.' });
    });
  }

  const readPhoto = useCallback<Photos['read']>(async productId => {
    if (!configured) return demoPhotos.current.get(productId) ?? null;
    const userId = user.current;
    const instance = client.current;
    if (!userId || !instance) throw new Error('Entre na sua conta para acessar a foto.');
    const { data, error } = await instance.from('buzzy_product_photos').select('image')
      .eq('user_id', userId).eq('product_id', productId).maybeSingle();
    if (user.current !== userId || error) throw new Error('Não foi possível carregar a foto.');
    return isProductPhoto(data?.image) ? data.image : null;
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
    const { data, error } = await instance.from('buzzy_product_photos').select('product_id,image')
      .eq('user_id', userId).in('product_id', productIds).abortSignal(signal);
    if (user.current !== userId || error) throw new Error('Não foi possível carregar as fotos.');
    for (const { product_id, image } of data) {
      if (typeof product_id === 'string' && isProductPhoto(image)) images.set(product_id, image);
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
    if (user.current !== userId || error) throw new Error('Não foi possível salvar a alteração da foto. Tente novamente.');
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
    busy, configured, status, setStatus, login, logout, save, readPhoto, readCatalogPhotos, writePhoto,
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
