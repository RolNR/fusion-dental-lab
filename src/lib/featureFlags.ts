export const featureFlags = {
  /**
   * "Crear Orden con IA": free text / dictation prompt on the doctor dashboard and new order form.
   * Off until the manual order flow is complete.
   */
  enableAIOrderPrompt: process.env.NEXT_PUBLIC_ENABLE_AI_ORDER_PROMPT === 'true',
} as const;
