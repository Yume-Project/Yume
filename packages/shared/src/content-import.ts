export const CONTENT_IMPORT_KINDS = [
  "kanji",
  "vocabulary",
  "grammar",
  "reading",
  "flashcards",
] as const;
export const CONTENT_IMPORT_MANIFEST = "manifest.json";
export const CONTENT_IMPORT_FILE_BYTES = 4 * 1024 * 1024;
export const CONTENT_IMPORT_MANIFEST_BYTES = 64 * 1024;
export const CONTENT_IMPORT_RECORD_LIMIT = 10_000;

export type ContentImportKind = (typeof CONTENT_IMPORT_KINDS)[number];
export type ContentImportDiagnostics = {
  file: string;
  line: number;
  message: string;
};
export type ContentImportPreview = {
  counts: {
    total: number;
    valid: number;
    invalid: number;
    new: number;
    unchanged: number;
    duplicate: number;
    conflict: number;
  };
  diagnostics: ContentImportDiagnostics[];
  omittedDiagnostics: number;
  provenance: Record<string, unknown> | null;
  previewToken: string | null;
};
