/** Can proportions in world units (no three.js import, so the UI can read them without loading the 3D chunk). */

export const CAN = {
  radius: 0.795,
  shellHeight: 3.88,
  /** Highest point of the rolled rim above the label's top edge: the painted neck, then the rim (canGeometry.ts). */
  topHeight: 0.248,
  /** Lowest point of the stand ring below the label's bottom edge: the painted heel, then the ring. */
  bottomHeight: 0.166,
} as const;
