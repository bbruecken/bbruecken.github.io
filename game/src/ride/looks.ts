/** What each look changes on the bike and rider, and the short text that tells the other players. */
import { raceNumber, type Career } from '../progression/career.ts';
import { BIKES } from '../garage/bikes.ts';
import { rideOf, usable } from '../garage/choice.ts';
import type { Livery } from '../render/decals.ts';
import { STOCK, type Style } from '../render/style.ts';
import { packParts, partsSeen, unhiddenParts, unpackParts } from './visible.ts';

interface Look {
  /** Its name between players. Never changes, and is never given to another. */
  code: string;
  /** To show on its card. */
  colors: readonly number[];
  wear: Partial<Livery>;
}
const LOOKS: Readonly<Record<string, Look>> = {
  'gear-classic': { code: 'a1', colors: [0xf2f0ea, 0x2b3a55], wear: { jersey: 0xf2f0ea, trousers: 0x2b3a55 } },
  'gear-desert': { code: 'a2', colors: [0xd0aa70, 0x7d6240], wear: { jersey: 0xd0aa70, trousers: 0x7d6240 } },
  'gear-neon': { code: 'a3', colors: [0xc6f21a, 0x262a2e], wear: { jersey: 0xc6f21a, trousers: 0x262a2e } },
  'gear-midnight': { code: 'a4', colors: [0x17181c], wear: { jersey: 0x17181c, trousers: 0x0f1013 } },
  'livery-red': { code: 'p1', colors: [0xc81e1e, 0xf0eee8], wear: { plastic: 0xc81e1e, trim: 0xf0eee8 } },
  'livery-forest': { code: 'p2', colors: [0x1f5a33, 0xd9d2b0], wear: { plastic: 0x1f5a33, trim: 0xd9d2b0 } },
  'livery-retro': { code: 'p3', colors: [0xe0852b, 0x3a2a68], wear: { plastic: 0xe0852b, trim: 0x3a2a68 } },
  'livery-carbon': { code: 'p4', colors: [0x24272b, 0x8b9198], wear: { plastic: 0x24272b, trim: 0x8b9198 } },
  'livery-gold': { code: 'p5', colors: [0xc9992c, 0x1b1b1b], wear: { plastic: 0xc9992c, trim: 0x1b1b1b } },
  'plate-yellow': { code: 'n1', colors: [0xf2c81f], wear: { plate: 0xf2c81f } },
  'plate-holeshot': { code: 'n2', colors: [0xd8342a], wear: { plate: 0xd8342a } },
  'bars-low': { code: 'b1', colors: [0xc3c8cd], wear: { style: { bars: 'low', bar: 0xc3c8cd } } },
  'bars-high': { code: 'b2', colors: [0xb3b8be, 0x101113], wear: { style: { bars: 'high', bar: 0xb3b8be } } },
  'bars-wide': { code: 'b3', colors: [0x17181b], wear: { style: { bars: 'wide', bar: 0x17181b } } },
  'bars-fat': { code: 'b4', colors: [0xd6a02c], wear: { style: { bars: 'fat', bar: 0xd6a02c } } },
  'bars-blue': { code: 'b5', colors: [0x1f5fd0], wear: { style: { bars: 'high', bar: 0x1f5fd0 } } },
  'grips-gray': { code: 'g1', colors: [0x8b9198, 0x6c7278], wear: { style: { grip: 0x8b9198, gripRib: 0x6c7278 } } },
  'grips-red': { code: 'g2', colors: [0xd0201c, 0xa81512], wear: { style: { grip: 0xd0201c, gripRib: 0xa81512 } } },
  'grips-blue': { code: 'g3', colors: [0x1d55c4, 0xf0eee8], wear: { style: { grip: 0x1d55c4, gripRib: 0xf0eee8 } } },
  'grips-neon': { code: 'g4', colors: [0xc6f21a, 0x1a1c1f], wear: { style: { grip: 0xc6f21a, gripRib: 0x1a1c1f } } },
  'grips-candy': { code: 'g5', colors: [0xff4f9a, 0xfff4f8], wear: { style: { grip: 0xff4f9a, gripRib: 0xfff4f8 } } },
  'tires-letters': { code: 't1', colors: [0x1b1b1b, 0xf0eee6], wear: { style: { wall: 'letters', wallColor: 0xf0eee6 } } },
  'tires-line': { code: 't2', colors: [0x1b1b1b, 0xf2c81f], wear: { style: { wall: 'line', wallColor: 0xf2c81f } } },
  'tires-blocks': { code: 't3', colors: [0x1b1b1b, 0xd8231c], wear: { style: { tread: 'blocks', wall: 'line', wallColor: 0xd8231c } } },
  'tires-gum': { code: 't4', colors: [0x1b1b1b, 0xc08a4e], wear: { style: { wall: 'gum', wallColor: 0xc08a4e } } },
  'tires-paddle': { code: 't5', colors: [0x1b1b1b, 0xf2c81f], wear: { style: { tread: 'paddle', wall: 'letters', wallColor: 0xf2c81f } } },
  'tires-checks': { code: 't6', colors: [0x1b1b1b, 0xf4f2ec], wear: { style: { wall: 'checks', wallColor: 0xf4f2ec } } },
  'rims-silver': { code: 'w1', colors: [0xc9ced3, 0x1b1c1f], wear: { style: { rim: 0xc9ced3, hub: 0x1b1c1f, spokes: 0xd3d7db } } },
  'rims-blue': { code: 'w2', colors: [0x1c55c8, 0xc9ced3], wear: { style: { rim: 0x1c55c8, hub: 0xc9ced3, spokes: 0xd3d7db } } },
  'rims-red': { code: 'w3', colors: [0xcf1f1a, 0x202226], wear: { style: { rim: 0xcf1f1a, hub: 0x1b1c1f, spokes: 0x202226 } } },
  'rims-white': { code: 'w4', colors: [0xf2f1ec, 0xcf1f1a], wear: { style: { rim: 0xf2f1ec, hub: 0xcf1f1a, spokes: 0xf2f1ec } } },
  'rims-gold': { code: 'w5', colors: [0xd9a126, 0x1b1c1f], wear: { style: { rim: 0xd9a126, hub: 0x1b1c1f, spokes: 0x33363b } } },
  'rims-neon': { code: 'w6', colors: [0x101113, 0xc6f21a], wear: { style: { rim: 0x101113, hub: 0xc6f21a, spokes: 0xc6f21a } } },
  'seat-gray': { code: 's1', colors: [0x1b1c1f, 0x878d94], wear: { style: { seat: 'panel', seatColor: 0x1b1c1f, seatMark: 0x878d94 } } },
  'seat-stripe': { code: 's2', colors: [0x1d2024, 0xf0eee8], wear: { style: { seat: 'stripe', seatColor: 0x1d2024, seatMark: 0xf0eee8 } } },
  'seat-red': { code: 's3', colors: [0xb81d19, 0x57100e], wear: { style: { seat: 'pleats', seatColor: 0xb81d19, seatMark: 0x57100e } } },
  'seat-tan': { code: 's4', colors: [0x9a6236, 0xf0dcb8], wear: { style: { seat: 'stitched', seatColor: 0x9a6236, seatMark: 0xf0dcb8 } } },
  'seat-checks': { code: 's5', colors: [0xeeece4, 0x16171a], wear: { style: { seat: 'checks', seatColor: 0xeeece4, seatMark: 0x16171a } } },
  'seat-tiger': { code: 's6', colors: [0xf0861c, 0x141210], wear: { style: { seat: 'tiger', seatColor: 0xf0861c, seatMark: 0x141210 } } },
  'stickers-none': { code: 'k1', colors: [0xd9d6cc], wear: { style: { stickers: 'none' } } },
  'stickers-bolts': { code: 'k2', colors: [0xf2c81f, 0x101113], wear: { style: { stickers: 'bolts' } } },
  'stickers-retro': { code: 'k3', colors: [0x7a2b1c, 0xd9622b, 0xf2b441], wear: { style: { stickers: 'retro' } } },
  'stickers-pixels': { code: 'k4', colors: [0x101113, 0x9aa3ad, 0xf0eee8], wear: { style: { stickers: 'pixels' } } },
  'stickers-flames': { code: 'k5', colors: [0xc8181a, 0xf0661a, 0xf9c22e], wear: { style: { stickers: 'flames' } } },
  'stickers-shark': { code: 'k6', colors: [0x8f1118, 0xfbfaf4], wear: { style: { stickers: 'shark' } } },
  'guards-none': { code: 'h1', colors: [0xd9d6cc], wear: { style: { guards: 'none' } } },
  'guards-black': { code: 'h2', colors: [0x17181b], wear: { style: { guard: 0x17181b } } },
  'guards-full': { code: 'h3', colors: [0xf0eee8, 0xb9bec4], wear: { style: { guards: 'full', guard: 0xf0eee8 } } },
  'guards-neon': { code: 'h4', colors: [0xc6f21a, 0xb9bec4], wear: { style: { guards: 'full', guard: 0xc6f21a } } },
  'chain-black': { code: 'c1', colors: [0x141518], wear: { style: { chain: 0x141518 } } },
  'chain-gold': { code: 'c2', colors: [0xe0a92e], wear: { style: { chain: 0xe0a92e } } },
  'chain-red': { code: 'c3', colors: [0xd8231c], wear: { style: { chain: 0xd8231c } } },
  'pipe-black': { code: 'x1', colors: [0x1c1d20], wear: { style: { pipe: 0x1c1d20, can: 0x1c1d20 } } },
  'pipe-gold': { code: 'x2', colors: [0xb0763a, 0x2a2c30], wear: { style: { pipe: 0xb0763a, can: 0x2a2c30 } } },
  'pipe-blue': { code: 'x3', colors: [0x4a62c8, 0x8f86c4], wear: { style: { pipe: 0x4a62c8, can: 0x8f86c4 } } },
  'pipe-white': { code: 'x4', colors: [0xeeece6, 0xc4201c], wear: { style: { pipe: 0xeeece6, can: 0xc4201c } } },
  'pipe-shorty': { code: 'x5', colors: [0xa9a398, 0x8d8a86], wear: { style: { pipeShape: 'shorty', pipe: 0xa9a398, can: 0x8d8a86 } } },
  'pipe-dual': { code: 'x6', colors: [0xc4c8cc, 0xc4c8cc], wear: { style: { pipeShape: 'dual', pipe: 0xc4c8cc, can: 0xd5d9dc } } },
  'pipe-cone': { code: 'x7', colors: [0xb8a288, 0x6e6a78], wear: { style: { pipeShape: 'cone', pipe: 0xb8a288, can: 0xa79684 } } },
  'fender-sharp': { code: 'd1', colors: [], wear: { style: { fender: 'sharp' } } },
  'fender-stubby': { code: 'd2', colors: [], wear: { style: { fender: 'stubby' } } },
  'fender-retro': { code: 'd3', colors: [], wear: { style: { fender: 'retro' } } },
  'plate-black': { code: 'n3', colors: [0x17181b, 0xffffff], wear: { plate: 0x17181b } },
  'plate-carbon': { code: 'n4', colors: [0x2b2e33, 0x17181b], wear: { plate: 0x2b2e33, style: { plateWeave: true } } },
  'plate-green': { code: 'n5', colors: [0x116b3a, 0xffffff], wear: { plate: 0x116b3a } },
  'num-block': { code: 'N1', colors: [0x121315], wear: { style: { digits: 'block' } } },
  'num-outline': { code: 'N2', colors: [0xf4f2ec, 0x121315], wear: { style: { digits: 'outline' } } },
  'num-stencil': { code: 'N3', colors: [0x121315, 0xf4f2ec], wear: { style: { digits: 'stencil' } } },
  'num-shadow': { code: 'N4', colors: [0x121315, 0xe8491d], wear: { style: { digits: 'shadow' } } },
  'guards-red': { code: 'h5', colors: [0xc81e1e], wear: { style: { guard: 0xc81e1e } } },
  'guards-carbon': { code: 'h6', colors: [0x24272b, 0xb9bec4], wear: { style: { guards: 'full', guard: 0x24272b } } },
  'seat-step': { code: 's7', colors: [0x1b1c1f, 0x3b3e44], wear: { style: { seatShape: 'step', seat: 'pleats', seatColor: 0x1b1c1f, seatMark: 0x3b3e44 } } },
  'seat-camo': { code: 's8', colors: [0x6b6f45, 0x3e4a2c], wear: { style: { seat: 'camo', seatColor: 0x6b6f45, seatMark: 0x3e4a2c } } },
  'seat-splatter': { code: 's9', colors: [0x17181b, 0xc6f21a, 0xff4f9a, 0x18c8ff], wear: { style: { seat: 'splatter', seatColor: 0x17181b, seatMark: 0xffffff } } },
  'frame-black': { code: 'f1', colors: [0x17181b], wear: { style: { frame: 0x17181b } } },
  'frame-red': { code: 'f2', colors: [0xc0201c], wear: { style: { frame: 0xc0201c } } },
  'frame-blue': { code: 'f3', colors: [0x1c4fb8], wear: { style: { frame: 0x1c4fb8 } } },
  'frame-gold': { code: 'f4', colors: [0xd3a02f], wear: { style: { frame: 0xd3a02f } } },
  'frame-lime': { code: 'f5', colors: [0xa6e01c], wear: { style: { frame: 0xa6e01c } } },
  'cover-black': { code: 'e1', colors: [0x1b1c1f], wear: { style: { cover: 0x1b1c1f } } },
  'cover-bronze': { code: 'e2', colors: [0x9a6a34], wear: { style: { cover: 0x9a6a34 } } },
  'cover-red': { code: 'e3', colors: [0xb8201c], wear: { style: { cover: 0xb8201c } } },
  'rims-bronze': { code: 'w7', colors: [0x8a5a2c, 0x1b1c1f], wear: { style: { rim: 0x8a5a2c, hub: 0x1b1c1f, spokes: 0x4a4d52 } } },
  'rims-purple': { code: 'w8', colors: [0x5b2a9a, 0xc9ced3], wear: { style: { rim: 0x5b2a9a, hub: 0xc9ced3, spokes: 0xd3d7db } } },
  'rims-split': { code: 'w9', colors: [0xcf1f1a, 0xf2f1ec], wear: { style: { rim: 0xcf1f1a, rimTwo: 0xf2f1ec, hub: 0x1b1c1f, spokes: 0xd3d7db } } },
  'chain-blue': { code: 'c4', colors: [0x1f62d8], wear: { style: { chain: 0x1f62d8 } } },
  'chain-green': { code: 'c5', colors: [0x5cc81e], wear: { style: { chain: 0x5cc81e } } },
  'chain-oil': { code: 'c6', colors: [0x20c8c0, 0x7a3cd8, 0xd8a030], wear: { style: { oil: true } } },
  'fork-gold': { code: 'o1', colors: [0xb8842c], wear: { style: { fork: 0xb8842c } } },
  'fork-black': { code: 'o2', colors: [0x0c0d0e], wear: { style: { fork: 0x0c0d0e } } },
  'fork-red': { code: 'o3', colors: [0xc0201c], wear: { style: { fork: 0xc0201c } } },
  'fork-blue': { code: 'o4', colors: [0x1c55c8], wear: { style: { fork: 0x1c55c8 } } },
  'stickers-topo': { code: 'k7', colors: [0xf4f2ec, 0x9aa3ad], wear: { style: { stickers: 'topo' } } },
  'stickers-camo': { code: 'k8', colors: [0x4d5a34, 0x2c3324, 0x8a7a52], wear: { style: { stickers: 'camo' } } },
  'stickers-checks': { code: 'k9', colors: [0x101113, 0xf4f2ec], wear: { style: { stickers: 'checks' } } },
  'stickers-shards': { code: 'ka', colors: [0x101113, 0x9aa3ad, 0xf0eee8], wear: { style: { stickers: 'shards' } } },
  'helmet-matte': { code: 'm1', colors: [0x1a1b1e, 0x3b3e44], wear: { style: { helmetColor: 0x1a1b1e, helmetMark: 0x3b3e44, helmetFinish: 'matte' } } },
  'helmet-checks': { code: 'm2', colors: [0xf4f2ec, 0x101113], wear: { style: { helmetColor: 0xf4f2ec, helmetMark: 0x101113, helmetPrint: 'checks' } } },
  'helmet-aero': { code: 'm3', colors: [0xf4f2ec, 0xc81e1e], wear: { style: { helmet: 'aero', helmetColor: 0xf4f2ec, helmetMark: 0xc81e1e, helmetPrint: 'stripe' } } },
  'helmet-retro': { code: 'm4', colors: [0xe0852b, 0xf4f2ec], wear: { style: { helmet: 'retro', helmetColor: 0xe0852b, helmetMark: 0xf4f2ec } } },
  'helmet-gold': { code: 'm5', colors: [0xe0ac3a, 0x17181b], wear: { style: { helmetColor: 0xe0ac3a, helmetMark: 0x17181b, helmetFinish: 'chrome' } } },
  'lens-blue': { code: 'l1', colors: [0x58b8f0], wear: { style: { lens: 0x58b8f0 } } },
  'lens-purple': { code: 'l2', colors: [0x8a3cd0], wear: { style: { lens: 0x8a3cd0 } } },
  'lens-smoke': { code: 'l3', colors: [0x2a2c30], wear: { style: { lens: 0x2a2c30 } } },
  'lens-neon': { code: 'l4', colors: [0x8cf020], wear: { style: { lens: 0x8cf020 } } },
  'gear-flannel': { code: 'a5', colors: [0xb0241c, 0x1a1a1c], wear: { jersey: 0xb0241c, trousers: 0x2b3a55, style: { cloth: 'flannel', clothInk: 0x1a1a1c } } },
  'gear-camo': { code: 'a6', colors: [0x76804e, 0x3a4428], wear: { jersey: 0x76804e, trousers: 0x2e3324, style: { cloth: 'camo', clothInk: 0x3a4428 } } },
  'gear-sailor': { code: 'a8', colors: [0xf4f2ec, 0x18b4c0], wear: { jersey: 0xf4f2ec, trousers: 0x18b4c0, style: { cloth: 'hoops', clothInk: 0x18b4c0 } } },
  'frame-lava': { code: 'f6', colors: [0xff4a12], wear: { style: { frame: 0xff4a12 } } },
  'fork-jade': { code: 'o5', colors: [0x1fa071], wear: { style: { fork: 0x1fa071 } } },
  'rims-copper': { code: 'wa', colors: [0xc06a36, 0x2a1c14], wear: { style: { rim: 0xc06a36, hub: 0x2a1c14, spokes: 0xe0a070 } } },
  'seat-candy': { code: 'sa', colors: [0xff6fae, 0xfff4f8], wear: { style: { seat: 'checks', seatColor: 0xff6fae, seatMark: 0xfff4f8 } } },
  'gear-retro': { code: 'a7', colors: [0xf0e6c8, 0xc8501c], wear: { jersey: 0xf0e6c8, trousers: 0xc8501c, style: { cloth: 'hoops', clothInk: 0xc8501c } } },
  'pants-white': { code: 'j1', colors: [0xf0eee8], wear: { style: { pants: 0xf0eee8 } } },
  'pants-camo': { code: 'j2', colors: [0x76804e, 0x3a4428], wear: { style: { pants: 0x76804e, pantsCloth: 'camo', pantsInk: 0x3a4428 } } },
  'pants-denim': { code: 'j3', colors: [0x35507a], wear: { style: { pants: 0x35507a } } },
  'boots-black': { code: 'u1', colors: [0x1a1b1e], wear: { style: { boots: 0x1a1b1e } } },
  'boots-red': { code: 'u2', colors: [0xc0201c], wear: { style: { boots: 0xc0201c } } },
  'boots-neon': { code: 'u3', colors: [0xc6f21a], wear: { style: { boots: 0xc6f21a } } },
  'gloves-red': { code: 'v1', colors: [0xc0201c], wear: { style: { gloves: 0xc0201c } } },
  'gloves-neon': { code: 'v2', colors: [0xc6f21a], wear: { style: { gloves: 0xc6f21a } } },
  'gloves-white': { code: 'v3', colors: [0xf0eee8], wear: { style: { gloves: 0xf0eee8 } } },
  'wear-wax': { code: 'y1', colors: [0xffffff, 0xc8d8e8], wear: { style: { finish: 'wax' } } },
  'wear-dusty': { code: 'y2', colors: [0xc8a878, 0x9a7a50], wear: { style: { finish: 'dusty' } } },
  'wear-scarred': { code: 'y3', colors: [0x8a8d92, 0x5b5f64], wear: { style: { finish: 'scarred' } } },
  'fx-ember': { code: 'z1', colors: [0xff6a10, 0x3a1408], wear: { style: { effect: 'ember' } } },
  'fx-pop': { code: 'z2', colors: [0xff7a1c, 0x18c8ff], wear: { style: { effect: 'pop' } } },
  'fx-blue': { code: 'z3', colors: [0x3a7cff, 0xa8ff18], wear: { style: { effect: 'blue' } } },
  'fx-plasma': { code: 'z4', colors: [0xffc030, 0x8a3cff, 0x18d8ff], wear: { style: { effect: 'plasma' } } },
  // Every other kind takes two characters: with one of each and a race number the text is full.
  'passenger-baby': { code: 'q', colors: [0x6cc5f0, 0xe8453c, 0xffe08a], wear: { style: { passenger: true } } },
  'plate-compass': { code: 'n6', colors: [0x18385c, 0xd8a838], wear: { plate: 0x18385c, style: { plateWeave: true } } },
  'gloves-checks': { code: 'v4', colors: [0x16171a, 0xf4f2ec, 0x16171a, 0xf4f2ec], wear: { style: { gloves: 0x181a1e } } },
  'lens-mirror': { code: 'l5', colors: [0xe6edf5, 0x9aa8b8, 0xffffff], wear: { style: { lens: 0xe6edf5 } } },
  'boots-gold': { code: 'u4', colors: [0xf7f4eb, 0xd9a428], wear: { style: { boots: 0xf7f4eb } } },
  'livery-prism': {
    code: 'p6',
    colors: [0x4b1d96, 0x2a66a8, 0x16b8b0],
    wear: {
      plastic: 0x4b1d96,
      trim: 0x16b8b0,
      jersey: 0x361b78,
      trousers: 0x132b42,
      style: {
        rim: 0x16b8b0,
        rimTwo: 0x6b28d6,
        hub: 0x5322a8,
        spokes: 0x66e0d8,
        oil: true,
        effect: 'plasma',
        helmetColor: 0x4b1d96,
        helmetMark: 0x18c4b8,
        helmetFinish: 'chrome',
      },
    },
  },
};
const BY_CODE = new Map(Object.values(LOOKS).map((l) => [l.code, l]));
export const codesOf = (): string[] => Object.values(LOOKS).map((l) => l.code);

export const colorsOf = (id: string): readonly number[] => LOOKS[id]?.colors ?? [];
/** What a stock part shows on its card. */
export const stockColors = (slot: string): readonly number[] => ({
  bars: [STOCK.bar], grips: [STOCK.grip], tires: [STOCK.wallColor], rims: [STOCK.rim, STOCK.hub], seat: [STOCK.seatColor],
  chain: [STOCK.chain], plate: [0xf4f2ec], pipe: [STOCK.pipe, STOCK.can], frame: [STOCK.frame], cover: [0xb9bec4], fork: [0x101113, 0xc9983a],
  num: [0x121315], lens: [STOCK.lens], boots: [STOCK.boots], gloves: [STOCK.gloves],
} as Record<string, readonly number[]>)[slot] ?? [];

function wearAll(looks: readonly (Look | undefined)[], number: number | undefined, seen: Partial<Style> = {}): Partial<Livery> {
  const chosen: Partial<Style> = {}, out: Partial<Livery> = {};
  for (const look of looks) {
    if (!look) continue;
    const { style: more, ...rest } = look.wear;
    Object.assign(out, rest);
    Object.assign(chosen, more);
  }
  const style: Partial<Style> = { ...unhiddenParts(seen, chosen), ...chosen };
  if (Object.keys(style).length > 0) out.style = style;
  if (number !== undefined) out.number = number;
  return out;
}

const worn = (c: Career): Look[] => Object.values(c.garage.looks).flatMap((id) => (usable(c, id) && LOOKS[id] ? [LOOKS[id]] : []));
const wornOn = (c: Career, electric: boolean): Look[] => worn(c).filter((l) => !electric || l.code[0] !== 'x');

/** What the rider has chosen, over their own colors and fitted parts. `also`: what comes from how they ride, such as training wheels. */
export function lookOf(c: Career, also: Partial<Style> = {}): Partial<Livery> {
  const { bike, parts } = rideOf(c), electric = BIKES.get(bike)?.powertrain.kind === 'electric';
  return wearAll(wornOn(c, electric), c.garage.number, { ...partsSeen(bike, parts), ...also });
}

/** The version of the text below, the code prefix for fitted parts, and the most characters it may have; `host.py` checks the same. */
const VERSION = '1', LONGEST = 80;
export const PARTS_PREFIX = 'U';
/** Followed by the number of the player who sits on the back as the baby. */
const CARRIES = 'C';
/** Which player this rider has on the back, or 0. */
export const carriedBy = (text: unknown): number => Number((typeof text === 'string' && /(?:^|\.)C(\d{1,3})(?:\.|$)/.exec(text)?.[1]) || 0);
/** For the other players: the version, then a code for each look, `U` for fitted parts, and `r` with the race number, as in "1.b2.w5.U01.r27". */
export function lookText(c: Career, also: Partial<Style> = {}, carries = 0): string {
  const { bike, parts } = rideOf(c), electric = BIKES.get(bike)?.powertrain.kind === 'electric';
  const looks = wornOn(c, electric);
  const chosen: Partial<Style> = {};
  for (const l of looks) Object.assign(chosen, l.wear.style);
  const codes = looks.filter((l) => !carries || l.code !== 'q').map((l) => l.code), { number } = c.garage;
  const packed = packParts(unhiddenParts({ ...partsSeen(bike, parts), ...also }, chosen));
  if (packed) codes.push(`${PARTS_PREFIX}${packed}`);
  if (number !== undefined) codes.push(`r${number}`);
  if (carries > 0) codes.push(`${CARRIES}${carries}`);
  let text = codes.length ? [VERSION, ...codes].join('.') : '';
  if (text.length > LONGEST) {
    const without = codes.filter((code) => code[0] !== PARTS_PREFIX);
    // Who sits on the back has to arrive, whatever else there is to tell.
    while (carries > 0 && without.join('.').length > LONGEST - 2) without.shift();
    text = without.length ? [VERSION, ...without].join('.') : '';
  }
  return text;
}

/** Reads it back. Codes that this version does not know are left out; a text that makes no sense is a stock look. */
export function readLook(text: unknown): Partial<Livery> {
  if (typeof text !== 'string' || text.length > LONGEST || !/^[0-9A-Za-z.]+$/.test(text)) return {};
  const [version, ...codes] = text.split('.');
  if (version !== VERSION) return {};
  // One of each kind, the last if there are more.
  const kinds = new Map(codes.map((c) => [c[0], c]));
  const number = raceNumber(Number(/^r(\d{1,3})$/.exec(kinds.get('r') ?? '')?.[1]));
  const partCode = kinds.get(PARTS_PREFIX);
  const seen = partCode ? unpackParts(partCode.slice(1)) : {};
  if (kinds.has(CARRIES)) seen.passenger = true;
  return wearAll([...kinds.values()].map((c) => BY_CODE.get(c)), number, seen);
}
