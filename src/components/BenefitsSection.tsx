import React from 'react';
import { BENEFITS } from '../data/benefits';
import { publicText } from '../data/brand';
import { audioManager } from '../audio/audioManager';
import { BenefitIcon } from './BenefitIcons';
import { RevealText } from './RevealText';
import { HalalSeal } from './HalalSeal';

interface BenefitsSectionProps {
  activeChapter: number;
  showRail: boolean;
  /** Under the loader every chapter is drawn once, unseen (App.tsx). */
  isRehearsing: boolean;
  onNavigateChapter: (chapterIndex: number) => void;
}

/**
 * Four benefit chapters, in label order. Each shows a spec tag, the benefit title
 * and copy; the WebGL can turns dark and lights only the matching block of its
 * label's right panel. The icon rail on the right navigates between chapters.
 */
export const BenefitsSection: React.FC<BenefitsSectionProps> = ({ activeChapter, showRail, isRehearsing, onNavigateChapter }) => (
  <>
    <nav
      className={`benefit-rail ${showRail ? 'is-visible' : ''}`}
      aria-label="Benefits"
      aria-hidden={!showRail}
      style={{ '--rail-progress': activeChapter < 0 ? 0 : activeChapter / (BENEFITS.length - 1) } as React.CSSProperties}
    >
      <ol className="benefit-rail__list">
        {BENEFITS.map((benefit, index) => (
          <li key={benefit.id}>
            <button
              type="button"
              className={`benefit-rail__button ${activeChapter === index || isRehearsing ? 'is-active' : ''}`}
              tabIndex={showRail ? 0 : -1}
              onClick={() => {
                audioManager.play('benefits');
                onNavigateChapter(index);
              }}
              aria-label={benefit.title}
              aria-current={activeChapter === index ? 'step' : undefined}
            >
              <BenefitIcon type={benefit.iconType} />
            </button>
          </li>
        ))}
      </ol>
    </nav>

    {BENEFITS.map((benefit, index) => (
      <section
        key={benefit.id}
        id={benefit.id}
        className={`home-section benefit benefit--${benefit.iconType} ${activeChapter === index || isRehearsing ? 'is-active' : ''}`}
        aria-labelledby={`${benefit.id}-title`}
      >
        <div className="section-copy">
          {/* Zamzam carries its name in Arabic in place of the spec tag (decorative: the title says it). It fills
              with gold as the water climbs the frame. */}
          {benefit.iconType === 'zamzam' ? (
            <span className="zamzam-script" lang="ar" dir="rtl" aria-hidden="true">
              زمزم
            </span>
          ) : (
            <p className="replaced-tag">
              <span className="replaced-tag__box" aria-hidden="true">
                <BenefitIcon type={benefit.iconType} size={14} />
              </span>
              <span className="replaced-tag__label">{publicText(benefit.spec, 'Source to be confirmed')}</span>
            </p>
          )}
          <RevealText
            id={`${benefit.id}-title`}
            className="section-copy__title display"
            split="lines"
            lines={benefit.titleLine2 ? [benefit.titleLine1, benefit.titleLine2] : [benefit.titleLine1]}
          />
          <p className="section-copy__text">{publicText(benefit.description)}</p>
          {benefit.iconType === 'zamzam' && <HalalSeal inline />}
        </div>
      </section>
    ))}
  </>
);
