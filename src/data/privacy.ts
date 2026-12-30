import { ORDERS_OPEN } from '../store/orders';
import type { PolicyDoc } from './returns';

/**
 * Privacy page content: one source for the page, its static HTML and its metadata. Every statement
 * describes what this site's code actually does (checked against src/store/cart.ts, src/i18n.tsx,
 * CookieNotice, NewsletterFooter, CheckoutPage and the WebGL moments). Facts about the company that
 * are not confirmed (address, contact email) are not stated here.
 */
export const PRIVACY: PolicyDoc = {
  title: 'Privacy',
  intro:
    ORDERS_OPEN
      ? 'This site keeps what it needs to work in your own browser, and the details you give us when you place an order. It uses no analytics, no advertising and no tracking cookies.'
      : 'This site keeps only what it needs to work, and only in your own browser. It uses no analytics, no advertising and no tracking cookies.',
  sections: [
    {
      heading: 'What stays in your browser',
      items: [
        'Your bag, items saved for later and any promo code you applied, so they are still there when you come back (browser local storage).',
        'Your language choice (English or Urdu).',
        'That you have dismissed the storage notice.',
        'For the current visit only: whether the opening animation and the bear’s roar have already played (session storage, cleared when you close the tab).',
      ],
    },
    ...(ORDERS_OPEN ? [{
      heading: 'When you place an order',
      items: [
        'We save what you enter at checkout (name, mobile number, email if given, address and delivery notes) with what you ordered.',
        'We use it to confirm, deliver and look after that order, and not for marketing.',
        'Orders are kept in a private database hosted by Supabase, our database provider. The public website cannot read them.',
      ],
    }] : []),
    {
      heading: 'What is not collected',
      items: [
        'No analytics, advertising or social-media trackers are loaded.',
        ORDERS_OPEN ? 'Details typed at checkout are not sent until you press Place order.' : 'Online ordering is not open yet, so the site does not ask for your name, number or address.',
        'Newsletter sign-ups are not open yet: an email address entered in the form is not sent or stored.',
      ],
    },
    {
      heading: 'Your choices',
      items: [
        'You can clear everything kept in your browser at any time by clearing this site’s data in your browser settings.',
        'If your browser blocks storage, the bag still works for the current visit.',
      ],
    },
  ],
  note: ORDERS_OPEN ? 'When newsletter sign-ups open, this page will be updated before any address is collected.' : 'When online ordering and the newsletter open, this page will be updated before any personal data is collected.',
};
