import type { AppContext } from '../context.js';
import { notFound } from '../lib/errors.js';
import { afterChange } from './activity.js';
import { award } from './ledger.js';
import { profileExists } from './profiles.js';

export function grantCoins(ctx: AppContext, profileId: string, amount: number, note?: string): void {
  if (!profileExists(ctx, profileId)) throw notFound('profile_not_found');
  award(ctx, profileId, 'coin', amount, note ? `grant:${note}` : 'grant');
  afterChange(ctx, profileId, 'ledger');
}
