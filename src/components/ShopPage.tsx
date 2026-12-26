import React, { useEffect, useRef, useState } from 'react';
import { PRODUCTS, PLACEHOLDER_PRICING, formatPrice, type Product } from '../data/products';
import { BRAND, BADGES } from '../data/brand';
import { ButtonLabel } from './ButtonLabel';
import { LitCan } from './LitCan';
import { flyToBag, shownShot } from './flyToBag';
import { audioManager } from '../audio/audioManager';
import { useLamp } from '../hooks/useLamp';
import { useCart } from '../store/cart';
import { useLocale } from '../locale';

interface ShopPageProps {
  onNavigate: (url: string) => void;
}

/**
 * The range standing in the studio, two rows of four: each can opens its flavor (a real link), and Add puts one can in
 * the bag without leaving the page. Packs are chosen on the flavor's own page or mixed at /mix.
 */
export const ShopPage: React.FC<ShopPageProps> = ({ onNavigate }) => {
  const { t } = useLocale();
  const { addItem } = useCart();
  const pageRef = useRef<HTMLElement>(null);
  const [result, setResult] = useState<{ slug: string; ok: boolean } | null>(null);
  useLamp(pageRef);

  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setResult(null), 1800);
    return () => window.clearTimeout(timer);
  }, [result]);

  const go = (url: string) => (event: React.MouseEvent) => {
    event.preventDefault();
    onNavigate(url);
  };

  const add = (product: Product, button: HTMLElement) => {
    const { ok } = addItem(product, product.packOptions[0].id, 1);
    setResult({ slug: product.slug, ok });
    if (!ok) return;
    audioManager.play('open');
    flyToBag(shownShot(product.slug), button);
  };

  return (
    <section ref={pageRef} className="shop-page" aria-labelledby="shop-title">
      <header className="shop-page__head">
        <h1 id="shop-title" className="display shop-page__title">{t('shopTitle')}</h1>
        <p className="shop-page__lead">
          Eight flavors of {BRAND.productType.toLowerCase()} in {BRAND.volume} cans. {BADGES.join('. ')}.
          {PLACEHOLDER_PRICING && ' Prices are placeholders.'}
        </p>
      </header>

      <ul className="shop-grid">
        {PRODUCTS.map((product) => {
          const single = product.packOptions[0];
          const state = result?.slug === product.slug ? result : null;
          return (
            <li key={product.slug} className="shop-can" data-accent={product.accentToken}>
              <a className="shop-can__link" href={`/products/${product.slug}`} onClick={go(`/products/${product.slug}`)}>
                <LitCan slug={product.slug} floor />
                <span className="shop-can__name display">{product.name}</span>
                <span className="shop-can__taste">
                  {product.edition && <span className="shop-can__edition">{product.edition}. </span>}
                  {product.tagline}
                </span>
              </a>
              <div className="shop-can__buy">
                <span className="shop-can__price">
                  {formatPrice(single.price)} <span className="shop-can__unit">{single.label}</span>
                </span>
                <button
                  type="button"
                  className={`button-outline shop-can__add ${state?.ok ? 'is-added' : ''}`}
                  aria-label={`Add ${product.name}, ${single.label} to bag`}
                  onClick={(event) => add(product, event.currentTarget)}
                >
                  {state ? (state.ok ? 'Added' : 'Not added') : 'Add'}
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <aside className="shop-page__mix" aria-labelledby="shop-mix-title">
        <div>
          <h2 id="shop-mix-title" className="display shop-page__mix-title">{t('mixOwn')}</h2>
          <p>Fill a pack of 6, 12 or 24 with any flavors you like.</p>
        </div>
        <a className="button-primary" href="/mix" onClick={go('/mix')}>
          <ButtonLabel>Build a pack</ButtonLabel>
        </a>
      </aside>
    </section>
  );
};
