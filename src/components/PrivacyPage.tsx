import React from 'react';
import { PRIVACY } from '../data/privacy';
import { RETURNS, type PolicyDoc } from '../data/returns';

/** A policy as a document: each heading beside its sentences. */
const PolicyPage: React.FC<{ doc: PolicyDoc }> = ({ doc }) => (
  <article className="story story--text" aria-labelledby="policy-title">
    <h1 id="policy-title" className="display story__title">{doc.title}</h1>
    <p className="story__lead">{doc.intro}</p>
    {doc.sections.map((section) => (
      <section key={section.heading} className="story-row">
        <h2 className="story-block__title display">{section.heading}</h2>
        <ul className="story-block__list">
          {section.items.map((item) => (
            <li key={item} className="story-block__text">{item}</li>
          ))}
        </ul>
      </section>
    ))}
    <p className="story__note">{doc.note}</p>
  </article>
);

/** Privacy: what the site keeps in the browser, what an order saves, and what is not collected. */
export const PrivacyPage: React.FC = () => <PolicyPage doc={PRIVACY} />;

/** Returns: 7 days unopened, damaged or wrong items replaced or refunded (data/returns.ts). */
export const ReturnsPage: React.FC = () => <PolicyPage doc={RETURNS} />;
