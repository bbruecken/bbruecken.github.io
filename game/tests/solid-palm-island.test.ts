import { palmIsland } from '../src/maps/places/palm-island.ts';
import { brokenSuite, jumpSuite, solidSuite } from './map-suite.ts';

jumpSuite('palm-island', palmIsland);
solidSuite('palm-island', palmIsland);
brokenSuite('palm-island', palmIsland);
