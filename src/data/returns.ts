import { BRAND, isTodo } from './brand';

/** A plain policy page: a heading beside its sentences (PrivacyPage.tsx draws it, staticPage.ts prints it). */
export interface PolicyDoc {
  title: string;
  intro: string;
  sections: ReadonlyArray<{ heading: string; items: readonly string[] }>;
  note: string;
}

/**
 * Returns policy, as chosen by the owner on 2026-12-26: 7 days, unopened; damaged or wrong items replaced or refunded.
 * Not decided yet, so not stated: who pays for sending a pack back, and how and when refunds are paid.
 */
export const RETURNS: PolicyDoc = {
  title: 'Returns',
  intro: 'Return unopened packs within 7 days of delivery. Damaged or wrong items are replaced or refunded.',
  sections: [
    {
      heading: 'Changed your mind',
      items: [
        'You can return a pack within 7 days of the day it was delivered.',
        'The pack and its cans must be unopened and undamaged.',
        'Opened cans and packs can’t be returned, because this is a drink.',
      ],
    },
    {
      heading: 'Damaged or wrong items',
      items: [
        'If a can arrives damaged, or you receive the wrong flavor or pack, we replace it or refund it.',
        'Keep the cans and take a photo of the damage or the wrong item, so we can put it right quickly.',
      ],
    },
    {
      heading: 'How to start a return',
      items: [
        'Have your order reference ready. It starts with GE- and is shown when you place your order.',
        isTodo(BRAND.contactEmail) ? 'Our customer service contact will be published here.' : `Write to ${BRAND.contactEmail} with your reference and what went wrong.`,
      ],
    },
  ],
  note: 'This policy does not limit any rights you have by law.',
};
