/**
 * Shared settings for the Claude API calls.
 */
export const AI_MODEL = 'claude-sonnet-5-5';

// max_tokens covers the model's thinking as well as its answer
export const AI_MAX_TOKENS = 8000;

// Both tasks are short and the doctor is waiting on them
export const AI_REQUEST_OPTIONS = { output_config: { effort: 'low' as const } };
