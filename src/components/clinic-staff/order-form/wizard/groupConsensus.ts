import { ColorInfo } from '@/types/order';

export interface GroupState {
  material: string;
  shadeType: string;
  shadeCode: string;
  useZoneShading: boolean;
  cervicalShade: string;
  medioShade: string;
  incisalShade: string;
  hasMixedValues: boolean;
}

/**
 * Returns the common value only if every item has it, otherwise null.
 * A piece with no value counts as a disagreement, so the card shows the "mixed" warning
 * instead of presenting a value that some pieces of the group don't have.
 */
function consensus(values: (string | null | undefined)[]): string | null {
  const first = values[0];
  if (!first) return null;
  return values.every((v) => v === first) ? first : null;
}

/** Material and color a newly added piece takes from its group, when the whole group agrees */
export function inheritGroupConfig<T extends { material?: string; colorInfo?: unknown }>(
  peers: T[]
): Partial<Pick<T, 'material' | 'colorInfo'>> {
  const shared: Partial<Pick<T, 'material' | 'colorInfo'>> = {};
  for (const key of ['material', 'colorInfo'] as const) {
    const first = peers[0]?.[key];
    if (first && peers.every((p) => JSON.stringify(p[key]) === JSON.stringify(first))) {
      Object.assign(shared, { [key]: first });
    }
  }
  return shared;
}

/**
 * Derives a consensus GroupState from parallel arrays of material and colorInfo.
 * Used by both RestorationGroupCard (teeth) and BridgeGroupCard (bridges).
 */
export function deriveGroupState(
  materials: (string | undefined)[],
  colorInfos: (ColorInfo | undefined)[]
): GroupState {
  const shadeTypes = colorInfos.map((c) => c?.shadeType);
  const shadeCodes = colorInfos.map((c) => c?.shadeCode);
  const useZoneShadings = colorInfos.map((c) => c?.useZoneShading);
  const cervicals = colorInfos.map((c) => c?.cervicalShade);
  const medios = colorInfos.map((c) => c?.medioShade);
  const incisals = colorInfos.map((c) => c?.incisalShade);

  const materialConsensus = consensus(materials);
  const shadeTypeConsensus = consensus(shadeTypes);
  const shadeCodeConsensus = consensus(shadeCodes);
  const cervicalConsensus = consensus(cervicals);
  const medioConsensus = consensus(medios);
  const incisalConsensus = consensus(incisals);

  // Zone shading consensus: all must agree
  const nonNullZones = useZoneShadings.filter((v) => v != null);
  const zoneConsensus =
    nonNullZones.length > 0 && nonNullZones.every((v) => v === nonNullZones[0])
      ? nonNullZones[0]!
      : false;

  // Has mixed values if any field that has values doesn't reach consensus
  const anyFieldMixed =
    (materials.some((m) => m) && materialConsensus === null) ||
    (shadeTypes.some((s) => s) && shadeTypeConsensus === null) ||
    (shadeCodes.some((s) => s) && shadeCodeConsensus === null) ||
    (cervicals.some((s) => s) && cervicalConsensus === null) ||
    (medios.some((s) => s) && medioConsensus === null) ||
    (incisals.some((s) => s) && incisalConsensus === null);

  return {
    material: materialConsensus || '',
    shadeType: shadeTypeConsensus || '',
    shadeCode: shadeCodeConsensus || '',
    useZoneShading: zoneConsensus,
    cervicalShade: cervicalConsensus || '',
    medioShade: medioConsensus || '',
    incisalShade: incisalConsensus || '',
    hasMixedValues: !!anyFieldMixed,
  };
}
