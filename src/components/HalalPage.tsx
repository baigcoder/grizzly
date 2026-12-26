import React, { useRef } from 'react';
import { HALAL_PAGE, BRAND, isTodo } from '../data/brand';
import { HalalSeal } from './HalalSeal';
import { CanRow } from './LitCan';
import { useLamp } from '../hooks/useLamp';

/**
 * Halal and Zamzam: the seal and the facts first, then the range standing in the same light. Only confirmed facts are
 * shown: the brand's verified details (certificate, sourcing, production) join each fact once they are supplied; until
 * then one quiet note says so.
 */
export const HalalPage: React.FC<{ onNavigate: (url: string) => void }> = ({ onNavigate }) => {
  const pageRef = useRef<HTMLElement>(null);
  useLamp(pageRef);
  const facts = [
    { title: 'Halal certified', text: `Every can of ${BRAND.name} is halal certified.`, detail: HALAL_PAGE.certificate },
    { title: 'Zamzam water', text: 'Every can is made with added Zamzam water.', detail: HALAL_PAGE.zamzam },
    { title: 'Made in Pakistan', text: `Made by ${BRAND.company.name}.`, detail: HALAL_PAGE.process },
  ];

  return (
    <article ref={pageRef} className="story story--halal is-active" aria-labelledby="story-title">
      <header className="story__hero">
        <div className="story__heading">
          <h1 id="story-title" className="display story__title">{HALAL_PAGE.title}</h1>
          <p className="story__lead">{HALAL_PAGE.intro}</p>
        </div>
        <div className="story__seal"><HalalSeal /></div>
      </header>

      <div className="story__grid">
        {facts.map((fact) => (
          <section key={fact.title} className="story-block">
            <h2 className="story-block__title display">{fact.title}</h2>
            <p className="story-block__text">{fact.text}</p>
            {!isTodo(fact.detail) && <p className="story-block__text">{fact.detail}</p>}
          </section>
        ))}
      </div>
      {facts.some((fact) => isTodo(fact.detail)) && (
        <p className="story__note">The certificate, sourcing and production details are published here once verified.</p>
      )}

      <CanRow onNavigate={onNavigate} label="Every flavor is halal" />
    </article>
  );
};
