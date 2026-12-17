import type { OcclusionInfo } from '@/types/order';

/** Same words the doctor sees in the order form. */
const TYPE_LABELS: Record<NonNullable<OcclusionInfo['tipoOclusion']>, string> = {
  normal: 'Normal',
  clase_i: 'Clase I',
  clase_ii: 'Mordida Profunda',
  clase_iii: 'Mordida Abierta',
  borde_a_borde: 'Borde a Borde',
  mordida_cruzada: 'Mordida Cruzada',
  bruxismo: 'Bruxismo',
};

export function getOcclusionTypeLabel(tipo?: string): string | undefined {
  return tipo ? (TYPE_LABELS[tipo as keyof typeof TYPE_LABELS] ?? tipo) : undefined;
}

/**
 * Proximal contact. Older orders stored it in solucionEspacioInsuficiente.
 */
export function getProximalContactLabel(occlusion: OcclusionInfo): string | undefined {
  if (occlusion.contactoProximal) {
    return occlusion.contactoProximal === 'ajustado' ? 'Ajustado' : 'Amplio';
  }
  switch (occlusion.solucionEspacioInsuficiente) {
    case 'reduccion_oclusal':
      return 'Ajustado';
    case 'aumento_vertical':
      return 'Amplio';
    default:
      return undefined;
  }
}

export function getOcclusalContactLabel(occlusion: OcclusionInfo): string | undefined {
  if (!occlusion.contactoOclusal) return undefined;
  return occlusion.contactoOclusal === 'fuerte' ? 'Fuerte' : 'Ligero';
}
