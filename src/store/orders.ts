import type { CartItem } from './cart';

declare const process: { env: { ORDERS_URL?: string; ORDERS_KEY?: string } };

/**
 * Sends an order to the shop's database (supabase/migrations: place_order), which works out the prices itself.
 *
 * Set at build time (vite.config.ts): ORDERS_URL is the Supabase project address, ORDERS_KEY its publishable key, which
 * is meant to be public and can only call that one function. Without both, ordering is closed and checkout says so.
 * The address must also be allowed by connect-src in public/_headers and vercel.json.
 */
const ORDERS_URL = (process.env.ORDERS_URL ?? '').replace(/\/+$/, '');
const ORDERS_KEY = process.env.ORDERS_KEY ?? '';
export const ORDERS_OPEN = ORDERS_URL !== '' && ORDERS_KEY !== '';
const TIMEOUT_MS = 20_000;

export type OrderFailure = 'offline' | 'price-changed' | 'too-many-orders' | 'already-placed' | 'rejected';
export type OrderResult = { ok: true; reference: string } | { ok: false; reason: OrderFailure };

interface OrderInput {
  /** The same for every try of one checkout, so a retry never makes a second order. */
  requestId: string;
  values: { name: string; phone: string; email: string; address: string; city: string; province: string; notes: string };
  items: CartItem[];
  total: number;
  promo?: string;
}

export function orderPayload({ requestId, values, items, total, promo }: OrderInput) {
  const { name, phone, email, address, city, province, notes } = values;
  return {
    requestId, name, phone, email, address, city, province, notes, total, promo,
    site: typeof window === 'undefined' ? '' : window.location.host,
    lines: items.map((item) => ({ slug: item.productSlug, pack: item.packOptionId, quantity: item.quantity, mix: item.mix })),
  };
}

export async function placeOrder(input: OrderInput): Promise<OrderResult> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${ORDERS_URL}/rest/v1/rpc/place_order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: ORDERS_KEY },
      body: JSON.stringify({ p_order: orderPayload(input) }),
      signal: abort.signal,
    });
    const body = (await response.json()) as { reference?: string; message?: string };
    if (response.ok && body.reference) return { ok: true, reference: body.reference };
    if (body.message === 'price-changed' || body.message === 'too-many-orders' || body.message === 'already-placed') return { ok: false, reason: body.message };
    return { ok: false, reason: response.status >= 500 || response.ok ? 'offline' : 'rejected' };
  } catch {
    return { ok: false, reason: 'offline' };
  } finally {
    clearTimeout(timer);
  }
}
