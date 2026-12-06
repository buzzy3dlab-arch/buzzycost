'use client';

import { useState } from 'react';
import { Copy, MessageCircle } from 'lucide-react';
import { findCustomer, whatsappLink } from '../customers';
import type { Data, Order } from '../data';
import { orderMessages } from '../messages';
import { CatalogDialog } from './catalog-dialog';
import { Button } from './ui/button';

export function MessagesDialog({ order, data, onClose }: { order: Order; data: Data; onClose: () => void }) {
  const messages = orderMessages(order, data.settings);
  const [chosen, setChosen] = useState(messages[0].id);
  const [copied, setCopied] = useState('');
  const message = messages.find(item => item.id === chosen) ?? messages[0];
  const [text, setText] = useState(message.text);
  const phone = findCustomer(data.customers, order.customer)?.phone;

  return <CatalogDialog title={`Mensagem para ${order.customer ?? 'o cliente'}`} onClose={onClose}>
    <div className="message-choices" role="group" aria-label="Modelos de mensagem">
      {messages.map(item => <button key={item.id} type="button" className="chip" aria-pressed={item.id === chosen}
        onClick={() => { setChosen(item.id); setText(item.text); setCopied(''); }}>{item.name}</button>)}
    </div>
    <label className="publication-caption">Texto (pode editar antes de enviar)
      <textarea value={text} onChange={event => setText(event.target.value)} rows={8} maxLength={2000} />
    </label>
    {!phone && <p>{order.customer ? 'Cadastre o WhatsApp do cliente em Clientes para abrir a conversa direto.'
      : 'Sem cliente na encomenda: o WhatsApp vai pedir para escolher o contato.'}</p>}
    {!data.settings.pixKey && <p>Cadastre sua chave Pix em Configurações para incluí-la nas cobranças.</p>}
    <div className="row">
      <a className="button primary" target="_blank" rel="noopener noreferrer" href={whatsappLink(text, phone)}>
        <MessageCircle aria-hidden="true" /> Enviar no WhatsApp</a>
      <Button onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => setCopied('Mensagem copiada.'), () => setCopied('Não foi possível copiar.'));
      }}><Copy aria-hidden="true" /> Copiar</Button>
    </div>
    {copied && <p className="status" role="status">{copied}</p>}
  </CatalogDialog>;
}
