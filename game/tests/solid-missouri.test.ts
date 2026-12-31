import { missouri } from '../src/maps/places/missouri.ts';
import { brokenSuite, jumpSuite, solidSuite } from './map-suite.ts';

jumpSuite('missouri', missouri);
solidSuite('missouri', missouri);
brokenSuite('missouri', missouri);
