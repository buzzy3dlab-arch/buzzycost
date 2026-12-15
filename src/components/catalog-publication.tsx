'use client';

import { useEffect, useRef, useState } from 'react';
import { Copy, Download, FileDown } from 'lucide-react';
import { createCatalogPdf, createSocialImage, publicationPrice, socialCaption, socialFilename } from '../catalog-publication';
import type { Product } from '../data';
import { download, today } from '../format';
import type { ReadCatalogPhotos } from '../photos';
import { Button } from './ui/button';
import { CatalogDialog } from './catalog-dialog';

export function CatalogPdf({ products, readPhotos, onClose }: {
  products: Product[]; readPhotos: ReadCatalogPhotos; onClose: () => void;
}) {
  const [includePrice, setIncludePrice] = useState(false);
  const [selected, setSelected] = useState(() => new Set(products.map(product => product.id)));
  const [visibleCount, setVisibleCount] = useState(25);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<Blob>();
  const [error, setError] = useState('');
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);
  const chosen = products.filter(product => selected.has(product.id));

  function setSelection(ids: Iterable<string>) {
    setSelected(new Set(ids));
    setFile(undefined);
    setError('');
  }

  async function generate() {
    if (request.current || !chosen.length) return;
    const operation = new AbortController();
    request.current = operation;
    setBusy(true);
    setError('');
    try {
      const pdf = await createCatalogPdf(chosen, includePrice, readPhotos, operation.signal);
      if (!operation.signal.aborted) setFile(pdf);
    } catch {
      if (!operation.signal.aborted) setError('Não foi possível gerar o PDF. Tente novamente.');
    } finally {
      request.current = null;
      if (!operation.signal.aborted) setBusy(false);
    }
  }

  return <CatalogDialog title="Catálogo em PDF" onClose={onClose}>
    <details className="quote-options publication-selection">
      <summary>Escolher peças · {chosen.length} de {products.length} selecionadas</summary>
      <div className="row">
        <Button size="small" disabled={busy || chosen.length === products.length} onClick={() => setSelection(products.map(product => product.id))}>Marcar todas</Button>
        <Button size="small" disabled={busy || !chosen.length} onClick={() => setSelection([])}>Desmarcar todas</Button>
      </div>
      <ul className="publication-items">
        {products.slice(0, visibleCount).map(product => <li key={product.id}>
          <label className="check">
            <input type="checkbox" checked={selected.has(product.id)} disabled={busy} onChange={event => {
              const next = new Set(selected);
              if (event.target.checked) next.add(product.id);
              else next.delete(product.id);
              setSelection(next);
            }} />
            <span>{product.name}<small>{product.channel} · {product.units} un.</small></span>
          </label>
        </li>)}
      </ul>
      {visibleCount < products.length && <Button size="small" onClick={() => setVisibleCount(count => count + 25)}>Mostrar mais peças</Button>}
    </details>
    <label className="check"><input type="checkbox" checked={includePrice} disabled={busy} onChange={event => {
      setIncludePrice(event.target.checked);
      setFile(undefined);
    }} /> Incluir preço salvo por peça</label>
    {error && <p role="alert" className="status error">{error}</p>}
    <div className="row publication-actions">
      {file ? <Button variant="primary" onClick={() => void download(`catalogo-buzzy-3d-lab-${today()}.pdf`, file, 'application/pdf')}>
        <Download aria-hidden="true" /> Baixar PDF
      </Button> : <Button variant="primary" disabled={busy || !chosen.length} onClick={() => void generate()}>
        <FileDown aria-hidden="true" /> {busy ? 'Gerando PDF…' : 'Gerar PDF'}
      </Button>}
      {(busy || file) && <span role="status">{busy ? 'Preparando fotos e páginas.' : 'PDF pronto para baixar.'}</span>}
    </div>
  </CatalogDialog>;
}

type Preview = { image: Blob; url: string; includePrice: boolean };

export function SocialPost({ product, readPhotos, onClose }: {
  product: Product; readPhotos: ReadCatalogPhotos; onClose: () => void;
}) {
  const [includePrice, setIncludePrice] = useState(false);
  const [editedCaption, setCaption] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>();
  const [photoError, setPhotoError] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [artError, setArtError] = useState(false);
  const [feedback, setFeedback] = useState('');
  const captionInput = useRef<HTMLTextAreaElement>(null);
  const caption = editedCaption ?? socialCaption(product, includePrice);
  const art = preview?.includePrice === includePrice ? preview : undefined;

  useEffect(() => {
    const request = new AbortController();
    void readPhotos([product.id], request.signal).then(photos => {
      if (!request.signal.aborted) setPhoto(photos.get(product.id) ?? null);
    }).catch(() => {
      if (!request.signal.aborted) {
        setPhotoError(true);
        setPhoto(null);
      }
    });
    return () => request.abort();
  }, [product.id, readPhotos]);

  useEffect(() => {
    if (photo === undefined) return;
    let canceled = false;
    let url: string | undefined;
    void createSocialImage(product, photo, includePrice).then(image => {
      if (canceled) return;
      url = URL.createObjectURL(image);
      setPreview({ image, url, includePrice });
      setArtError(false);
    }).catch(() => {
      if (!canceled) setArtError(true);
    });
    return () => {
      canceled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [product, photo, includePrice]);

  function changePrice(enabled: boolean) {
    setIncludePrice(enabled);
    setPreview(undefined);
    setArtError(false);
    setFeedback('');
    setCaption(current => {
      if (current === null) return null;
      const price = `\n\n${publicationPrice(product)}`;
      const withoutPrice = current.replace(price, '');
      return enabled ? withoutPrice.trimEnd() + price : withoutPrice;
    });
  }

  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(caption.trim());
      setFeedback('Legenda copiada.');
    } catch {
      captionInput.current?.focus();
      captionInput.current?.select();
      setFeedback('Use a opção de copiar do seu dispositivo.');
    }
  }

  return <CatalogDialog title="Criar post" onClose={onClose}>
    <p>{product.name}</p>
    <label className="check"><input type="checkbox" checked={includePrice} onChange={event => changePrice(event.target.checked)} />
      Incluir preço salvo por peça</label>
    {photoError && <p role="status">A foto não carregou. A arte usa um espaço reservado.</p>}
    {artError ? <p role="alert" className="status error">Não foi possível gerar a arte.</p>
      : art ? <img className="publication-preview" src={art.url} width={1080} height={1350} alt={`Prévia da postagem de ${product.name}`} />
        : <p role="status">Preparando a arte…</p>}
    <label className="publication-caption">Legenda
      <textarea ref={captionInput} rows={6} value={caption} onChange={event => {
        setCaption(event.target.value);
        setFeedback('');
      }} />
    </label>
    <div className="row publication-actions">
      <Button variant="primary" disabled={!art} onClick={() => {
        if (art) void download(socialFilename(product), art.image, 'image/png');
      }}><Download aria-hidden="true" /> Baixar imagem</Button>
      <Button disabled={!caption.trim()} onClick={() => void copyCaption()}><Copy aria-hidden="true" /> Copiar legenda</Button>
    </div>
    <p className="publication-feedback" role="status">{feedback}</p>
  </CatalogDialog>;
}
