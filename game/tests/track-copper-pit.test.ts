import { copperPit } from '../src/maps/places/copper-pit.ts';
import { trackSuite } from './map-suite.ts';

trackSuite('copper-pit', copperPit, { length: [2000, 2800], rise: [60, 85], steep: 1.45 });
