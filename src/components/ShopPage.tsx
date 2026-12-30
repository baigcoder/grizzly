import React, { useLayoutEffect, useRef, useState } from 'react';
import { PACK_OPTIONS, PRODUCTS, PLACEHOLDER_PRICING, formatPrice, type PackOption, type Product } from '../data/products';
import { BRAND, BADGES, COMMERCE } from '../data/brand';
import { ButtonLabel } from './ButtonLabel';
import { LitCan } from './LitCan';
import { QuantityStepper } from './QuantityStepper';
import { flyToBag, shownShot } from './flyToBag';
import { audioManager } from '../audio/audioManager';
import { useCart } from '../store/cart';
import { useLocale } from '../locale';

interface ShopPageProps {
  onNavigate: (url: string) => void;
}

/** What a pack saves against the same cans bought one by one, in whole percent, rounded down. */
const saving = (pack: PackOption) => {
  const singly = PACK_OPTIONS[0].price * pack.count;
  return Math.floor(((singly - pack.price) * 100) / singly);
};

/** The size last chosen, so coming back from a flavor's page does not reset it. */
let lastPackId: PackOption['id'] = PACK_OPTIONS[0].id;

/** Add, or once this pack is in the bag, how many of it. */
const BuyControl: React.FC<{ product: Product; pack: PackOption }> = ({ product, pack }) => {
  const { items, addItem, updateQuantity } = useCart();
  const box = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  const lineId = `${product.slug}_${pack.id}`;
  const quantity = items.find((line) => line.id === lineId)?.quantity ?? 0;
  const inBag = quantity > 0;

  // the button that was pressed has just been swapped for the other control: the keyboard stays in the same place
  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    box.current?.querySelector<HTMLElement>('button:last-of-type')?.focus({ preventScroll: true });
  }, [inBag]);

  return (
    <div ref={box} className="shop-can__control">
      {inBag ? (
        <QuantityStepper
          value={quantity}
          min={0}
          label={`${product.name}, ${pack.label}`}
          onChange={(next) => {
            refocus.current = next === 0;
            audioManager.play('click');
            updateQuantity(lineId, next);
          }}
        />
      ) : (
        <button
          type="button"
          className="button-outline shop-can__add"
          aria-label={`Add ${product.name}, ${pack.label} to bag`}
          disabled={!pack.inStock}
          onClick={(event) => {
            if (!addItem(product, pack.id, 1).ok) return;
            refocus.current = true;
            audioManager.play('open');
            flyToBag(shownShot(product.slug), event.currentTarget, `${product.name}, ${pack.label}`);
          }}
        >
          {pack.inStock ? 'Add' : 'Sold out'}
        </button>
      )}
    </div>
  );
};

/**
 * The range standing in the studio, two rows of four. One switch sets the pack size for every can: the prices follow it,
 * and Add puts that pack in the bag without leaving the page. Each can opens its flavor (a real link).
 */
export const ShopPage: React.FC<ShopPageProps> = ({ onNavigate }) => {
  const { t } = useLocale();
  const { items, totals } = useCart();
  const [packId, setPackId] = useState<PackOption['id']>(lastPackId);
  const pack = PACK_OPTIONS.find((option) => option.id === packId) ?? PACK_OPTIONS[0];

  const go = (url: string) => (event: React.MouseEvent) => {
    event.preventDefault();
    onNavigate(url);
  };

  const delivery =
    items.length === 0
      ? `Free delivery from ${formatPrice(COMMERCE.freeDeliveryThreshold)}.`
      : totals.toFreeDelivery > 0
        ? `Add ${formatPrice(totals.toFreeDelivery)} more for free delivery.`
        : 'Your order has free delivery.';

  return (
    <section className="shop-page" aria-labelledby="shop-title">
      <header className="shop-page__head">
        <h1 id="shop-title" className="display shop-page__title">{t('shopTitle')}</h1>
        <p className="shop-page__lead">
          Eight flavors of {BRAND.productType.toLowerCase()} in {BRAND.volume} cans. {BADGES.join('. ')}.
          {PLACEHOLDER_PRICING && ' Prices are placeholders.'}
        </p>
      </header>

      <div className="shop-bar">
        <fieldset className="shop-packs">
          <legend className="sr-only">Pack size</legend>
          {PACK_OPTIONS.map((option) => (
            <label key={option.id} className={`shop-packs__option ${option.id === pack.id ? 'is-selected' : ''}`}>
              <input
                type="radio"
                name="shop-pack"
                value={option.id}
                checked={option.id === pack.id}
                onChange={() => {
                  lastPackId = option.id;
                  setPackId(option.id);
                  audioManager.play('click');
                }}
              />
              <span>{option.label}</span>
              {saving(option) > 0 && <span className="shop-packs__saving">Save {saving(option)}%</span>}
            </label>
          ))}
        </fieldset>
        <div className="shop-bar__notes">
          <p>{delivery}</p>
          <a className="shop-bar__mix" href="/mix" onClick={go('/mix')}>Mix your own pack</a>
        </div>
      </div>

      <ul className="shop-grid">
        {PRODUCTS.map((product) => (
          <li key={product.slug} className="shop-can" data-accent={product.accentToken}>
            <a className="shop-can__link" href={`/products/${product.slug}`} onClick={go(`/products/${product.slug}`)}>
              <LitCan slug={product.slug} floor />
              <span className="shop-can__title">
                {product.edition && <span className="shop-can__edition">{product.edition}</span>}
                <span className="shop-can__name display">{product.name}</span>
              </span>
              <span className="shop-can__taste">{product.tagline}</span>
            </a>
            <div className="shop-can__buy">
              <span className="shop-can__price">
                {formatPrice(pack.price)}
                <span className="shop-can__unit">
                  {pack.label}
                  {pack.count > 1 && `, ${formatPrice(pack.unitPrice)} each`}
                </span>
              </span>
              <BuyControl product={product} pack={pack} />
            </div>
          </li>
        ))}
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
