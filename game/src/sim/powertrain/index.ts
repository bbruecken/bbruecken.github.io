import type { ElectricSpec, GasSpec, PowertrainModel } from '../../contracts/bike.ts';
import { ElectricPowertrain } from './electric.ts';
import { GasPowertrain } from './gas.ts';

export { torqueAt } from './util.ts';

export function createPowertrain(spec: GasSpec | ElectricSpec): PowertrainModel {
  return spec.kind === 'gas' ? new GasPowertrain(spec) : new ElectricPowertrain(spec);
}
