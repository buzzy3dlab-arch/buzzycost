import { fitImage, loadPdfBrand, pdfText } from './catalog-publication';
import type { Proposal } from './data';
import { displayDate, money } from './format';
import type { ReadCatalogPhotos } from './photos';
import { proposalNumber, proposalSubtotal, proposalTotal } from './proposals';

export async function createProposalPdf(proposal: Proposal, readPhotos: ReadCatalogPhotos, signal: AbortSignal) {
  const { productId } = proposal;
  const photoRequest = productId
    ? readPhotos([productId], signal).then(photos => photos.get(productId)).catch(() => undefined)
    : undefined;
  const [{ jsPDF }, logo, photo] = await Promise.all([import('jspdf'), loadPdfBrand(), photoRequest]);
  signal.throwIfAborted();
  const doc = new jsPDF({ format: 'a4', unit: 'mm', compress: true });
  const number = proposalNumber(proposal);
  doc.setProperties({ title: `Orçamento ${number} · Buzzy 3D Lab`, author: 'Buzzy 3D Lab' });

  doc.setFillColor('#151515');
  doc.rect(0, 0, 210, 45, 'F');
  doc.setFillColor('#ff7a24');
  doc.rect(0, 44, 210, 1.3, 'F');
  doc.addImage(logo.data, 'PNG', ...fitImage(logo.width, logo.height, 16, 8, 63, 28), 'brand', 'FAST');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(25);
  doc.setTextColor('#ffffff');
  doc.text('Orçamento', 194, 23, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor('#ffb584');
  doc.text(number, 194, 32, { align: 'right' });

  function label(text: string, x: number, y: number) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor('#555555');
    doc.text(text, x, y);
  }

  function value(text: string, x: number, y: number, size = 12) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(size);
    doc.setTextColor('#151515');
    doc.text(pdfText(text), x, y);
  }

  label('CLIENTE', 16, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor('#151515');
  const customer: string[] = doc.splitTextToSize(pdfText(proposal.customer) || 'Cliente', 178);
  doc.text(customer, 16, 66);
  const itemTop = 80 + (customer.length - 1) * 5;
  let photoIncluded = false;
  if (photo && !proposal.items?.length) {
    try {
      const image = doc.getImageProperties(photo);
      doc.addImage(photo, 'JPEG', ...fitImage(image.width, image.height, 133, itemTop, 61, 53), 'product', 'FAST');
      photoIncluded = true;
    } catch {
      // A catalog photo that cannot be decoded should leave the proposal text exportable.
    }
  }

  let bottom: number;
  if (proposal.items?.length) {
    label('PEÇAS SOB ENCOMENDA', 16, itemTop + 5);
    label('QTD.', 150, itemTop + 5);
    doc.text('VALOR', 194, itemTop + 5, { align: 'right' });
    let y = itemTop + 13;
    for (const item of proposal.items) {
      if (y > 215) {
        label(`+ ${proposal.items.length - proposal.items.indexOf(item)} peça(s) no total abaixo`, 16, y);
        y += 7;
        break;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor('#151515');
      const lines: string[] = doc.splitTextToSize(pdfText(item.name) || 'Peça', 128);
      doc.text(lines.slice(0, 2), 16, y);
      doc.setFont('helvetica', 'normal');
      doc.text(`${item.units}`, 150, y);
      doc.text(pdfText(money(Math.round(item.unitPrice * 100) * item.units / 100)), 194, y, { align: 'right' });
      const rule = y + (Math.min(lines.length, 2) - 1) * 5 + 2.5;
      doc.setDrawColor('#ece9e6');
      doc.line(16, rule, 194, rule);
      y = rule + 6.5;
    }
    const subtotal = proposalSubtotal(proposal);
    const discount = Math.round((subtotal - proposalTotal(proposal)) * 100) / 100;
    if (discount > 0) {
      label('SUBTOTAL', 16, y + 2);
      doc.text(pdfText(money(subtotal)), 194, y + 2, { align: 'right' });
      label('DESCONTO', 16, y + 8);
      doc.text(pdfText(`− ${money(discount)}`), 194, y + 8, { align: 'right' });
      y += 12;
    }
    bottom = y + 2;
  } else bottom = singleItem();

  function singleItem() {
  label('PEÇA SOB ENCOMENDA', 16, itemTop + 5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor('#151515');
  const name = pdfText(proposal.name) || 'Peça impressa em 3D';
  const nameWidth = photoIncluded ? 108 : 178;
  let nameSize = 17;
  doc.setFontSize(nameSize);
  let itemName: string[] = doc.splitTextToSize(name, nameWidth);
  while (itemName.length > 4 && nameSize > 10) {
    doc.setFontSize(--nameSize);
    itemName = doc.splitTextToSize(name, nameWidth);
  }
  doc.text(itemName, 16, itemTop + 14);
  const detailsTop = Math.max(itemTop + 29, itemTop + 20 + itemName.length * nameSize * 0.4);
  label('QUANTIDADE', 16, detailsTop);
  value(`${proposal.units} un.`, 16, detailsTop + 7);

  return Math.max(detailsTop + 15, photoIncluded ? itemTop + 58 : 0);
  }
  if (proposal.description) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor('#404040');
    const description: string[] = doc.splitTextToSize(pdfText(proposal.description), 178);
    doc.text(description, 16, bottom + 3, { lineHeightFactor: 1.2 });
    bottom += description.length * 4.3 + 5;
  }

  const totalTop = bottom + 4;
  doc.setFillColor('#fff0e4');
  doc.roundedRect(16, totalTop, 178, 22, 2, 2, 'F');
  label('VALOR TOTAL', 22, totalTop + 13);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor('#151515');
  doc.setFontSize(19);
  doc.text(pdfText(money(proposalTotal(proposal))), 188, totalTop + 14, { align: 'right' });

  const dates = [
    { label: 'EMITIDO EM', date: proposal.issuedOn },
    { label: 'VÁLIDO ATÉ', date: proposal.validUntil },
    { label: 'ENTREGA PREVISTA', date: proposal.dueDate }
  ];
  dates.forEach((entry, index) => {
    const x = 16 + index * 61;
    label(entry.label, x, totalTop + 34);
    value(displayDate(entry.date), x, totalTop + 41);
  });
  doc.setDrawColor('#dedbd8');
  doc.line(16, 270, 194, 270);
  label('Para aprovar, responda à mensagem de envio deste orçamento.', 16, 278);
  label('Buzzy 3D Lab · Ideas in Motion', 16, 284);
  return { file: doc.output('blob'), photoIncluded };
}
