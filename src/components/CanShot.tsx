import React from 'react';
import { getProductThumbUrl } from '../data/products';
import { versioned } from '../data/assetVersion';

interface CanShotProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet'> {
  slug: string;
  /** How wide the can is drawn, so a small screen takes the small file. */
  sizes?: string;
}

/** A flavor's can picture: AVIF at two widths, WebP where AVIF is not understood (scripts/build-thumbs.mjs). */
export const CanShot: React.FC<CanShotProps> = ({ slug, sizes = '9rem', alt = '', width = 187, height = 491, decoding = 'async', ...rest }) => (
  <picture className="can-shot">
    <source type="image/avif" sizes={sizes} srcSet={`${versioned(`/products/thumbs/${slug}-sm.avif`)} 187w, ${versioned(`/products/thumbs/${slug}.avif`)} 374w`} />
    <img {...rest} src={getProductThumbUrl({ slug })} alt={alt} width={width} height={height} decoding={decoding} />
  </picture>
);
