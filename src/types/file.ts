export enum FileCategory {
  SCAN_UPPER = 'scanUpper',
  SCAN_LOWER = 'scanLower',
  SCAN_BITE = 'scanBite',
  PHOTOGRAPH = 'photograph',
  OTHER = 'other',
}

export const FILE_CATEGORY_LABELS: Record<FileCategory, string> = {
  [FileCategory.SCAN_UPPER]: 'Escaneo Superior (STL/PLY)',
  [FileCategory.SCAN_LOWER]: 'Escaneo Inferior (STL/PLY)',
  [FileCategory.SCAN_BITE]: 'Escaneo de Mordida (STL/PLY)',
  [FileCategory.PHOTOGRAPH]: 'Fotografía',
  [FileCategory.OTHER]: 'Otro',
};

export const ALLOWED_SCAN_TYPES = ['.stl', '.ply'];
export const ALLOWED_IMAGE_TYPES = ['.jpg', '.jpeg', '.png', '.webp'];
export const ALLOWED_OTHER_TYPES = ['.pdf', '.doc', '.docx', '.txt'];
export const MAX_FILE_SIZE_MB = 50; // STL/PLY files
export const MAX_IMAGE_SIZE_MB = 10; // Images
export const MAX_OTHER_SIZE_MB = 20; // Other files
export const MAX_FILES_PER_CATEGORY = 3; // Maximum 3 files per category

const SCAN_FILE_CATEGORIES: readonly FileCategory[] = [
  FileCategory.SCAN_UPPER,
  FileCategory.SCAN_LOWER,
  FileCategory.SCAN_BITE,
];

/** Scan categories (upper, lower, bite) share STL/PLY types and MAX_FILE_SIZE_MB. */
export function isScanCategory(category: FileCategory): boolean {
  return SCAN_FILE_CATEGORIES.includes(category);
}

// Scan category type for drag and drop
export type ScanCategory = 'upper' | 'lower' | 'bite';

// Labels for scan categories (Spanish)
export const SCAN_CATEGORY_LABELS: Record<ScanCategory, string> = {
  upper: 'Arcada Superior',
  lower: 'Arcada Inferior',
  bite: 'Mordida',
};

/**
 * Detect scan category from filename based on common naming patterns.
 * Returns null if no pattern matches.
 */
export function detectScanCategoryFromFilename(filename: string): ScanCategory | null {
  // Drop the extension; keywords match as whole words, so "lower.stl", "Lower-Jaw.stl",
  // "2026_upper.stl" and "MORDIDA.stl" all match but "superior" never matches "sup"
  const name = filename.toLowerCase().replace(/\.[a-z0-9]+$/, '');
  const hasWord = (words: string) => new RegExp(`(?<![a-z])(?:${words})(?![a-z])`).test(name);

  if (hasWord('upper(?:jaw)?|maxil+ary|maxilar|maxila|superior|sup')) return 'upper';
  if (hasWord('lower(?:jaw)?|mandib(?:ular|le)|mandibula|inferior|inf')) return 'lower';
  if (hasWord('bite(?:scan|registration)?|mordida|oclusion|occlusion')) return 'bite';

  return null;
}
