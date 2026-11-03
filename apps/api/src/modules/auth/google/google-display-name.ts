import type { GoogleProfile } from './google-client.js';

const DISPLAY_NAME_MIN = 2;
const DISPLAY_NAME_MAX = 80;

/** Google's name if usable, else the email's local part, else a neutral placeholder. */
export const displayNameFor = (profile: GoogleProfile): string => {
  const candidates = [profile.name ?? '', profile.email.split('@')[0] ?? ''];
  for (const candidate of candidates) {
    const trimmed = candidate.trim().slice(0, DISPLAY_NAME_MAX).trim();
    if (trimmed.length >= DISPLAY_NAME_MIN) return trimmed;
  }
  return 'User';
};
