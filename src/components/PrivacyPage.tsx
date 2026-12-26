import React from 'react';
import { PRIVACY } from '../data/privacy';

/** Privacy: what the site keeps (only in this browser) and what it does not collect. */
export const PrivacyPage: React.FC = () => (
  <article className="story story--text" aria-labelledby="privacy-title">
    <h1 id="privacy-title" className="display story__title">{PRIVACY.title}</h1>
    <p className="story__lead">{PRIVACY.intro}</p>
    {PRIVACY.sections.map((section) => (
      <section key={section.heading} className="story-row">
        <h2 className="story-block__title display">{section.heading}</h2>
        <ul className="story-block__list">
          {section.items.map((item) => (
            <li key={item} className="story-block__text">{item}</li>
          ))}
        </ul>
      </section>
    ))}
    <p className="story__note">{PRIVACY.note}</p>
  </article>
);
