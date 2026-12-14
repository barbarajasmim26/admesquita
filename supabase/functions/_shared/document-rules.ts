export const DOCUMENT_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;
export const DOCUMENT_MAX_PHOTOS = 2;

export function documentSelectionError(files: { type: string; size: number }[], existingCount = 0): string | null {
  if (existingCount + files.length > DOCUMENT_MAX_PHOTOS) return "Envie no máximo duas fotos: frente e verso.";
  if (files.some(file => !DOCUMENT_MIME_TYPES.includes(file.type) || file.size > DOCUMENT_MAX_BYTES)) return "Use JPG, PNG ou WebP com até 5 MB por foto.";
  return null;
}

export function documentCpf(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  return digits.length === 11 ? digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : null;
}