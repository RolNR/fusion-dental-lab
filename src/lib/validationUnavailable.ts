import type { ValidationAlert } from '@/app/api/orders/validate-order/route';

/** Shown when the automatic review could not run. It never blocks the submit. */
export const VALIDATION_UNAVAILABLE_ALERT: ValidationAlert = {
  id: 'validation-unavailable',
  type: 'warning',
  message:
    'No se pudo hacer la revisión automática de la orden. Revisa los datos antes de enviarla.',
};
