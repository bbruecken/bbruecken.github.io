import { emberPeak } from '../src/maps/places/ember-peak.ts';
import { trackSuite } from './map-suite.ts';

// Two volcanoes: the road is cut into the mountain: the drops beside it are as steep as the city's ramps, and as smooth.
trackSuite('ember-peak', emberPeak, { length: [2000, 2800], rise: [90, 120], steep: 2.15 });
