'use client';

import { useEffect, useRef, useState } from 'react';
import type { Product } from '../data';
import { prepareProductPhoto, type Photos } from '../photos';
import { Button } from './ui/button';
import { Field } from './ui/form';

export function ProductPhoto({ product, read, write, onClose }: Photos & { product: Product; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const updating = useRef(false);
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [load, setLoad] = useState(0);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    let active = true;
    void read(product.id).then(photo => {
      if (active) setImage(photo);
    }).catch(() => {
      if (active) {
        setError(true);
        setMessage('Não foi possível carregar a foto.');
      }
    }).finally(() => {
      if (active) setBusy(false);
    });
    return () => { active = false; };
  }, [load, product.id, read]);

  async function change(file: File | null) {
    if (updating.current) return;
    updating.current = true;
    setBusy(true);
    setMessage('');
    setError(false);
    try {
      const next = file === null ? null : await prepareProductPhoto(file);
      await write(product.id, next);
      setImage(next);
      setMessage(next ? 'Foto salva.' : 'Foto removida.');
    } catch (error) {
      setError(true);
      setMessage(error instanceof Error ? error.message : 'Não foi possível alterar a foto.');
    } finally {
      updating.current = false;
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="photo-dialog" aria-labelledby="photo-title" onClose={onClose}>
    <section className="panel">
      <div className="panel-head"><h2 id="photo-title">Foto de {product.name}</h2>
        <Button onClick={() => dialog.current?.close()}>Fechar</Button>
      </div>
      {image
        ? <img className="product-photo" src={image} alt={`Foto de ${product.name}`} />
        : <p>{busy ? 'Carregando…' : 'Nenhuma foto carregada.'}</p>}
      <div className={error ? 'status error' : 'status'} role="status">{message}</div>
      <Field label={image ? 'Trocar foto' : 'Escolher foto'} type="file" accept="image/*" disabled={busy} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void change(file);
      }} />
      <div className="row">
        {image && <Button disabled={busy} onClick={() => {
          if (window.confirm('Remover a foto deste produto?')) void change(null);
        }}>Remover foto</Button>}
        {error && <Button disabled={busy} onClick={() => {
          setBusy(true);
          setMessage('');
          setError(false);
          setLoad(load + 1);
        }}>Recarregar foto</Button>}
      </div>
    </section>
  </dialog>;
}
