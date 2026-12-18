import { BridgeDefinition, ToothData } from '@/types/tooth';
import { InitialToothStatesMap } from '@/types/initial-tooth-state';

// Order in which teeth sit in each arch, from the patient's right to left
const ARCHES = [
  [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
  [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
].map((arch) => arch.map(String));

/** All teeth from start to end. Empty when they are not in the same arch. */
export function getTeethInRange(start: string, end: string): string[] {
  const arch = ARCHES.find((teeth) => teeth.includes(start) && teeth.includes(end));
  if (!arch) return [];
  const [from, to] = [arch.indexOf(start), arch.indexOf(end)].sort((a, b) => a - b);
  return arch.slice(from, to + 1);
}

export function findBridge(toothNumber: string, bridges: BridgeDefinition[]) {
  return bridges.find((b) => getTeethInRange(b.startTooth, b.endTooth).includes(toothNumber));
}

/** Rebuilds the bridges of a saved order: each run of neighbouring bridge teeth is one bridge */
export function bridgesFromTeeth(
  teeth: ToothData[],
  initialStates: InitialToothStatesMap = {}
): BridgeDefinition[] {
  const byNumber = new Map(
    teeth.filter((t) => t.tipoRestauracion === 'puente').map((t) => [t.toothNumber, t])
  );
  const bridges: BridgeDefinition[] = [];

  for (const arch of ARCHES) {
    let run: string[] = [];
    for (const toothNumber of [...arch, '']) {
      if (byNumber.has(toothNumber)) {
        run.push(toothNumber);
        continue;
      }
      if (run.length > 1) {
        const first = byNumber.get(run[0])!;
        bridges.push({
          id: `bridge_${run[0]}_${run[run.length - 1]}`,
          startTooth: run[0],
          endTooth: run[run.length - 1],
          pontics: run.slice(1, -1).filter((t) => initialStates[t] === 'AUSENTE'),
          material: first.material,
          colorInfo: first.colorInfo ?? undefined,
        });
      }
      run = [];
    }
  }

  return bridges;
}
