import { ALLOWED_IMAGE_TYPES, MAX_PHOTO_BYTES } from '@lp/shared';

export const PHOTO_CATEGORIES = [
  { value: 'family', label: 'Family', emoji: '👨‍👩‍👧' },
  { value: 'baby', label: 'Baby memories', emoji: '👶' },
  { value: 'birthdays', label: 'Birthdays', emoji: '🎂' },
  { value: 'travel', label: 'Travel', emoji: '✈️' },
  { value: 'achievements', label: 'Achievements', emoji: '🏆' },
  { value: 'special', label: 'Special moments', emoji: '✨' },
  { value: 'milestones', label: 'Milestones', emoji: '🚩' },
  { value: 'other', label: 'Other', emoji: '📷' },
] as const;

export type PhotoCategoryValue = (typeof PHOTO_CATEGORIES)[number]['value'];

export function categoryMeta(value: string) {
  return PHOTO_CATEGORIES.find((c) => c.value === value) ?? PHOTO_CATEGORIES[PHOTO_CATEGORIES.length - 1]!;
}

/** Server re-validates by decoding the bytes; this is just friendly early feedback. HEIC isn't decodable server-side. */
const CLIENT_TYPES = ALLOWED_IMAGE_TYPES.filter((t) => t !== 'image/heic') as readonly string[];

export function validateImageFile(file: File): string | null {
  if (!CLIENT_TYPES.includes(file.type)) return 'Please choose a JPEG, PNG, WebP or GIF image.';
  if (file.size > MAX_PHOTO_BYTES) return `That image is larger than ${Math.round(MAX_PHOTO_BYTES / 1024 / 1024)} MB.`;
  if (file.size === 0) return 'That file is empty.';
  return null;
}

export const ACCEPT = CLIENT_TYPES.join(',');
