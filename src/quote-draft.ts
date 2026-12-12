import * as z from 'zod/mini';
import { filamentTypes } from './catalog';
import { supplyUsageDraftSchema } from './data';
import { nuvemshopPlans } from './nuvemshop';
import { maxSuppliesPerQuote } from './supplies';

const shortText = z.string().check(z.maxLength(180));
const schema = z.object({
  productId: z.nullable(shortText),
  name: shortText,
  channel: shortText,
  filamentType: z.enum(filamentTypes),
  rows: z.array(shortText).check(z.minLength(1), z.maxLength(32)),
  fields: z.record(shortText, shortText),
  payment: z.enum(['card', 'pix', 'boleto', 'external']),
  shopProfile: z.nullable(z.object({
    plan: z.enum(nuvemshopPlans), days: z.union([z.literal(30), z.literal(14), z.literal(2)]), confirmed: z.boolean()
  })),
  externalConfirmed: z.boolean(),
  supplies: z.optional(z.array(supplyUsageDraftSchema).check(z.maxLength(maxSuppliesPerQuote)))
});

export type QuoteDraft = z.infer<typeof schema>;

const draftKey = (userId: string) => `buzzycost:quote-draft:v1:${userId}`;

export function readQuoteDraft(userId: string | null): QuoteDraft | null {
  if (!userId) return null;
  try {
    const raw = window.localStorage.getItem(draftKey(userId));
    return raw ? schema.parse(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function writeQuoteDraft(userId: string | null, draft: QuoteDraft | null) {
  if (!userId) return;
  try {
    if (draft) window.localStorage.setItem(draftKey(userId), JSON.stringify(draft));
    else window.localStorage.removeItem(draftKey(userId));
  } catch {
    // The quote stays editable if the browser restricts local storage.
  }
}
