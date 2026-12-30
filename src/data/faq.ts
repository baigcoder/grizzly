import { FAQItem } from '../types';
import { GRIZZLY_FAQ, HALAL_CERTIFIED, PROOF, isTodo } from './brand';

/** Shown while a figure (caffeine, sugar) is not yet confirmed: honest, and never a made-up number. */
export const PENDING_ANSWER = 'We are confirming this figure and will publish it here as soon as it is verified.';

const HALAL_QUESTION = 'Is Grizzly Energy halal?';
const certifiedAnswer = `Yes, Grizzly Energy is halal certified by ${PROOF.halal.certifier} (${PROOF.halal.licence}).`;

export const FAQ_ITEMS: FAQItem[] = GRIZZLY_FAQ.map((item, index) => ({
  id: `faq-${index + 1}`,
  question: item.q,
  answer: HALAL_CERTIFIED && item.q === HALAL_QUESTION ? certifiedAnswer : isTodo(item.a) ? PENDING_ANSWER : item.a,
  pending: isTodo(item.a),
}));
