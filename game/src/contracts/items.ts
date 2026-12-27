export type Powertrain = 'gas' | 'electric';
export type Rarity = 'common' | 'rare' | 'epic';

interface ItemBase {
  id: string;
  name: string;
  blurb: string;
  rarity: Rarity;
  /** Lowest rider level at which this can be offered. */
  minLevel: number;
}

export interface BikeItem extends ItemBase {
  type: 'bike';
  powertrain: Powertrain;
}
export interface CosmeticItem extends ItemBase {
  type: 'cosmetic';
}
export type Item = BikeItem | CosmeticItem;
