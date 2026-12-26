import React from 'react';
import { FLAVORS } from '../data/flavors';
import { CanShot } from './CanShot';

interface FallbackStageProps {
  activeIndex: number;
  /** False on plain pages that skip the 3D scene on phones: the studio backdrop only, no packshot. */
  showCan?: boolean;
}

/** Static packshot shown when WebGL is unavailable; the page stays fully usable. */
export const FallbackStage: React.FC<FallbackStageProps> = ({ activeIndex, showCan = true }) => {
  const flavor = FLAVORS[activeIndex % FLAVORS.length];
  return (
    <div className="fallback-stage" aria-hidden="true">
      <span className="fallback-stage__night" />
      {showCan && <CanShot slug={flavor.id} sizes="20vh" />}
    </div>
  );
};
