/** Parts of the bike and rider that get dirty together. */
export const ZONES = ['frontWheel', 'rearWheel', 'under', 'front', 'rear', 'legs', 'back', 'head'] as const;
export type Zone = (typeof ZONES)[number];
