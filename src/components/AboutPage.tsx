import React, { useRef } from 'react';
import { ABOUT_PAGE, BRAND, BADGES, HALAL_STATUS, isTodo, publicText } from '../data/brand';
import { BENEFITS } from '../data/benefits';
import { PRODUCTS } from '../data/products';
import { BenefitIcon } from './BenefitIcons';
import { ButtonLabel } from './ButtonLabel';
import { CanRow } from './LitCan';
import { useLamp } from '../hooks/useLamp';

const known = (value: string) => (isTodo(value) ? null : value);

/**
 * Our story: who makes Grizzly, who founded it and what goes into every can. Built from confirmed facts only (the
 * brand data and the founder's name); the founding year, hometown, story, quote and photo appear once they are
 * filled in grizzly.json (aboutPage), and until then one quiet note says so instead of empty boxes.
 */
export const AboutPage: React.FC<{ onNavigate: (url: string) => void }> = ({ onNavigate }) => {
  const pageRef = useRef<HTMLElement>(null);
  useLamp(pageRef);
  const { founder } = ABOUT_PAGE;
  const founded = known(ABOUT_PAGE.founded);
  const hometown = known(ABOUT_PAGE.hometown);
  const story = known(ABOUT_PAGE.story);
  const quote = known(founder.quote);
  const bio = known(founder.bio);
  const photo = known(founder.photo);
  const pending = [ABOUT_PAGE.founded, ABOUT_PAGE.hometown, ABOUT_PAGE.story, founder.quote, founder.bio, founder.photo].some(isTodo);
  const go = (url: string) => (event: React.MouseEvent) => {
    event.preventDefault();
    onNavigate(url);
  };

  const facts = [
    { value: String(PRODUCTS.length), label: 'Flavors' },
    { value: BRAND.volume.replace(/\s+/g, ''), label: 'Every can' },
    { value: String(BENEFITS.length), label: 'Benefits on the label' },
    ...(founded ? [{ value: founded, label: 'Founded' }] : []),
  ];

  return (
    <article ref={pageRef} className="about" aria-labelledby="about-title">
      <header className="about__hero">
        {/* the label's bear in foil, lit by the page's lamp */}
        <span className="about__bear" aria-hidden="true" />
        <div className="about__intro">
          <h1 id="about-title" className="display about__title">
            <span>Made in Pakistan.</span>
            <span>Made wild.</span>
          </h1>
          <p className="about__lead">{ABOUT_PAGE.intro}</p>
          {story && <p className="about__story">{story}</p>}
        </div>
      </header>

      <section className="about-founder" aria-labelledby="founder-title">
        {photo && <img className="about-founder__portrait" src={photo} alt={founder.name} />}
        <div className="about-founder__body">
          <h2 id="founder-title" className="display about-founder__name">{founder.name}</h2>
          <p className="about-founder__role">{founder.role}</p>
          <p className="about-founder__text">
            {founder.name} founded {BRAND.company.name}, the company behind {BRAND.name}
            {hometown ? `, in ${hometown}` : ''}.
          </p>
          {bio && <p className="about-founder__text">{bio}</p>}
          {quote && (
            <blockquote className="about-founder__quote">
              <p>“{quote}”</p>
              <footer>{founder.name}</footer>
            </blockquote>
          )}
        </div>
      </section>

      <ul className="about-facts" aria-label="Grizzly in numbers">
        {facts.map((fact) => (
          <li key={fact.label} className="about-facts__item">
            <span className="about-facts__value">{fact.value}</span>
            <span className="about-facts__label">{fact.label}</span>
          </li>
        ))}
      </ul>

      <section className="about-values" aria-labelledby="values-title">
        <h2 id="values-title" className="about__section-title display">What goes into every can</h2>
        <ul className="about-values__grid">
          {BENEFITS.map((benefit) => (
            <li key={benefit.id} className="about-value">
              <span className="about-value__icon"><BenefitIcon type={benefit.iconType} size={24} /></span>
              <h3 className="about-value__title">{benefit.title}</h3>
              <p className="about-value__text">{publicText(benefit.description)}</p>
            </li>
          ))}
        </ul>
        <p className="about-values__also">{[HALAL_STATUS, ...BADGES].join('. ')}.</p>
      </section>

      <section className="about-range" aria-labelledby="range-title">
        <h2 id="range-title" className="about__section-title display">The range</h2>
        <CanRow onNavigate={onNavigate} />
      </section>

      <section className="about-cta" aria-labelledby="cta-title">
        <h2 id="cta-title" className="display about-cta__title">{BRAND.tagline}</h2>
        <div className="about-cta__actions">
          <a className="button-primary" href="/shop" onClick={go('/shop')}>
            <ButtonLabel>Shop the range</ButtonLabel>
          </a>
          <a className="about-cta__link" href="/halal-zamzam" onClick={go('/halal-zamzam')}>
            Halal and Zamzam
            <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2l4 4-4 4" /></svg>
          </a>
        </div>
      </section>

      {pending && <p className="about__note">More of our story, including when and where Grizzly began, is added here as it is confirmed.</p>}
    </article>
  );
};
