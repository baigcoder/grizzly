import { BRAND, HALAL_CERTIFIED, PROOF, isTodo } from './brand';

export interface ProofSection {
  title: string;
  text: string;
  /** value null: not published yet. */
  rows: Array<{ label: string; value: string | null }>;
  document: { href: string; label: string } | null;
}

const row = (label: string, value: string) => ({ label, value: isTodo(value) ? null : value });
const file = (href: string, label: string) => (isTodo(href) ? null : { href, label });

/** What the Halal and Zamzam page shows: each claim, the details from its paper, and the paper itself. */
export function proofSections(): ProofSection[] {
  const { halal, zamzam, lab } = PROOF;
  return [
    {
      title: HALAL_CERTIFIED ? 'Halal certified' : 'Halal',
      text: HALAL_CERTIFIED
        ? `${BRAND.name} is certified halal by ${halal.certifier}.`
        : `${BRAND.name} is made as a halal drink. That is our own statement: no independent certificate has been published yet.`,
      rows: [row('Certified by', halal.certifier), row('Certificate number', halal.licence), row('Issued', halal.issued), row('Valid until', halal.expires)],
      document: file(halal.document, 'View the halal certificate'),
    },
    {
      title: 'Zamzam water',
      text: 'Every can is made with added Zamzam water.',
      rows: [row('Source', zamzam.source), row('Amount per can', zamzam.amount), row('Supplied by', zamzam.supplier)],
      document: file(zamzam.document, 'View the source papers'),
    },
    {
      title: 'Lab report',
      text: 'The test behind the nutrition, sugar and caffeine figures.',
      rows: [row('Issued by', lab.name), row('Report number', lab.report), row('Tested', lab.tested)],
      document: file(lab.document, 'View the lab report'),
    },
  ];
}
