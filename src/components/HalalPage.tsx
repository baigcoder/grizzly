import React from 'react';
import { HALAL_PAGE } from '../data/brand';
import { proofSections } from '../data/proof';
import { HalalSeal } from './HalalSeal';
import { CanRow } from './LitCan';

/**
 * Halal and Zamzam: each claim with the details from its paper and a link to the paper itself. What has not been supplied
 * says so (grizzly.json → proof); nothing is claimed as certified before the certificate is published.
 */
export const HalalPage: React.FC<{ onNavigate: (url: string) => void }> = ({ onNavigate }) => (
  <article className="story story--halal is-active" aria-labelledby="story-title">
    <header className="story__hero">
      <div className="story__heading">
        <h1 id="story-title" className="display story__title">{HALAL_PAGE.title}</h1>
        <p className="story__lead">{HALAL_PAGE.intro}</p>
      </div>
      <div className="story__seal"><HalalSeal /></div>
    </header>

    <div className="story__grid">
      {proofSections().map((section) => (
        <section key={section.title} className="story-block">
          <h2 className="story-block__title display">{section.title}</h2>
          <p className="story-block__text">{section.text}</p>
          <dl className="proof">
            {section.rows.map(({ label, value }) => (
              <div key={label} className="proof__row">
                <dt>{label}</dt>
                <dd className={value ? undefined : 'is-pending'}>{value ?? 'Not published yet'}</dd>
              </div>
            ))}
          </dl>
          {section.document && (
            <a className="button-outline" href={section.document.href} target="_blank" rel="noopener noreferrer">{section.document.label}</a>
          )}
        </section>
      ))}
    </div>

    <CanRow onNavigate={onNavigate} label="Every flavor" />
  </article>
);
