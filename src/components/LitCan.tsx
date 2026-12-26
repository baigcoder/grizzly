import React from 'react';
import { PRODUCTS } from '../data/products';
import { CanShot } from './CanShot';

interface LitCanProps {
  slug: string;
  /** Empty when the name is written beside the can. */
  alt?: string;
  /** Mirrors the can in the studio floor under it. */
  floor?: boolean;
  /** How wide the can is drawn (see CanShot). */
  sizes?: string;
}

/** The streak and the reflection are cut from the very file the browser chose, so nothing is downloaded twice.
 *  (Decoded in the same frame as well, or the streak shows for a moment without its can.) */
const cutToShot = (event: React.SyntheticEvent<HTMLImageElement>) => {
  const image = event.currentTarget;
  image.closest<HTMLElement>('.lit-can')?.style.setProperty('--shot', `url("${image.currentSrc || image.src}")`);
};

/** A can picture (a render of the 3D can) with the studio light moving over its metal: see useLamp. */
export const LitCan: React.FC<LitCanProps> = ({ slug, alt = '', floor = false, sizes }) => (
  <span className={`lit-can ${floor ? 'lit-can--floor' : ''}`}>
    <CanShot slug={slug} alt={alt} sizes={sizes} loading="lazy" decoding="sync" draggable={false} onLoad={cutToShot} />
    <span className="lit-can__light" aria-hidden="true" />
  </span>
);

/** The whole range standing in a row, each can a link to its flavor. Where it does not fit, it is swiped sideways. */
export const CanRow: React.FC<{ onNavigate: (url: string) => void; label?: string }> = ({ onNavigate, label = 'The range' }) => (
  <ul className="can-row" aria-label={label}>
    {PRODUCTS.map((product) => (
      <li key={product.slug}>
        <a
          className="can-row__link"
          href={`/products/${product.slug}`}
          onClick={(event) => {
            event.preventDefault();
            onNavigate(`/products/${product.slug}`);
          }}
        >
          <LitCan slug={product.slug} floor />
          <span className="can-row__name">{product.name}</span>
        </a>
      </li>
    ))}
  </ul>
);
