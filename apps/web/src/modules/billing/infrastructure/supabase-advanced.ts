import 'server-only';
// The advanced level's orders (#620) as the signed-in person reads them, with their own session: Row Level Security and
// two-step verification apply, and `my_advanced_purchases()` refuses a session short of `aal2` rather than say nothing
// was bought. Each answer is read strictly (ADR-0016): anything else is no reading at all.
import type { ServerSupabase } from '@/shared/supabase/server';
import type { AdvancedReading } from '../application/advanced';
import type { AdvancedPurchase } from '../domain/advanced';

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A time the database wrote, or null. */
const time = (value: unknown): Date | null => {
  if (typeof value !== 'string') return null;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : new Date(at);
};

/** One order as `my_advanced_purchases()` lists it, or null when it isn't one. */
function purchaseOf(value: unknown): AdvancedPurchase | null {
  if (!isObject(value)) return null;
  const { order_id: orderId, kind, founding } = value;
  const purchasedAt = time(value.purchased_at);
  const validUntil = time(value.valid_until);
  const refundedAt = value.refunded_at === null ? null : time(value.refunded_at);
  if (
    typeof orderId !== 'string' ||
    (kind !== 'full' && kind !== 'refresh') ||
    typeof founding !== 'boolean' ||
    !purchasedAt ||
    !validUntil ||
    (value.refunded_at !== null && !refundedAt)
  )
    return null;
  return { orderId, kind, founding, purchasedAt, validUntil, refundedAt };
}

/** The person's orders and whether sales are open, or null when the database failed or answered something else. */
export async function readMyAdvancedPurchases(supabase: Pick<ServerSupabase, 'rpc'>): Promise<AdvancedReading | null> {
  const { data, error } = await supabase.rpc('my_advanced_purchases');
  if (error || !isObject(data) || !Array.isArray(data.purchases) || typeof data.billing_live !== 'boolean') return null;
  const purchases = data.purchases.map(purchaseOf);
  if (purchases.some((purchase) => purchase === null)) return null;
  return { purchases: purchases as AdvancedPurchase[], live: data.billing_live };
}

/**
 * Holds a founding seat for the person while they pay (`claim_advanced_founding_seat()`): true when held, false when
 * every seat is taken, null when the database couldn't be asked.
 */
export async function claimFoundingSeat(supabase: Pick<ServerSupabase, 'rpc'>): Promise<boolean | null> {
  const { data, error } = await supabase.rpc('claim_advanced_founding_seat');
  return error || typeof data !== 'boolean' ? null : data;
}

/** Whether a founding seat is left (`advanced_founding_open()`), or null when the database couldn't be asked. */
export async function readFoundingOpen(supabase: Pick<ServerSupabase, 'rpc'>): Promise<boolean | null> {
  const { data, error } = await supabase.rpc('advanced_founding_open');
  return error || typeof data !== 'boolean' ? null : data;
}
