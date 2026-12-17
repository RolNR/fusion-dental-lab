import type { ToothData } from '@/types/tooth';

// FDI numbers in the order they sit in the mouth, one list per arch
const ARCHES = [
  [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
  [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
];

function position(toothNumber: string): { arch: number; index: number } {
  const value = Number(toothNumber);
  const arch = ARCHES.findIndex((teeth) => teeth.includes(value));
  return arch === -1
    ? { arch: ARCHES.length, index: value }
    : { arch, index: ARCHES[arch].indexOf(value) };
}

function compareTeeth(a: string, b: string): number {
  const left = position(a);
  const right = position(b);
  return left.arch - right.arch || left.index - right.index;
}

/** "21-23" for three or more neighbouring teeth, otherwise a comma list. */
export function formatToothNumbers(toothNumbers: string[]): string {
  const runs: string[][] = [];
  for (const tooth of [...toothNumbers].sort(compareTeeth)) {
    const run = runs[runs.length - 1];
    const previous = run && position(run[run.length - 1]);
    const current = position(tooth);
    if (previous && previous.arch === current.arch && current.index === previous.index + 1) {
      run.push(tooth);
    } else {
      runs.push([tooth]);
    }
  }
  return runs
    .map((run) => {
      // Within one quadrant read upwards (15-17); across the midline keep mouth order (12-22)
      const sameQuadrant = run.every((tooth) => tooth[0] === run[0][0]);
      return sameQuadrant ? [...run].sort((a, b) => Number(a) - Number(b)) : run;
    })
    .map((run) => (run.length > 2 ? `${run[0]}-${run[run.length - 1]}` : run.join(', ')))
    .join(', ');
}

/** Stable text for a value, ignoring key order and empty entries. */
function fingerprint(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? '';
  return Object.entries(value)
    .filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => `${key}:${fingerprint(v)}`)
    .join('|');
}

/**
 * Puts together the teeth that ask for exactly the same work, so it is listed once.
 * Any difference (material, shade, implant data, extras) keeps them apart.
 */
export function groupIdenticalTeeth(teeth: ToothData[]): { label: string; teeth: ToothData[] }[] {
  const groups = new Map<string, ToothData[]>();
  for (const tooth of [...teeth].sort((a, b) => compareTeeth(a.toothNumber, b.toothNumber))) {
    const key = fingerprint({
      tipoRestauracion: tooth.tipoRestauracion,
      material: tooth.material,
      colorInfo: tooth.colorInfo,
      trabajoSobreImplante: tooth.trabajoSobreImplante,
      informacionImplante: tooth.informacionImplante,
      solicitarProvisional: tooth.solicitarProvisional,
      materialProvisional: tooth.materialProvisional,
      solicitarJig: tooth.solicitarJig,
    });
    groups.set(key, [...(groups.get(key) ?? []), tooth]);
  }
  return Array.from(groups.values(), (group) => ({
    label: formatToothNumbers(group.map((tooth) => tooth.toothNumber)),
    teeth: group,
  }));
}
