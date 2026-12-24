// 015-emergency (D-041): the limits, shared by the form and the server (no zod, so the phone
// does not download it for this).

export interface EmergencyInfo {
  dob: string;
  allergies: string;
  conditions: string;
  notes: string;
  contacts: { name: string; role: string; phone: string }[];
}

/** FR-1507. */
export const EMERGENCY_LIMITS = { long: 500, dob: 40, name: 60, role: 40, phone: 30, contacts: 8 };

/** FR-1507: digits, spaces and + ( ) - . with at least 3 digits. */
export const isPhone = (v: string) =>
  /^[0-9+()\-.\s]{3,30}$/.test(v.trim()) && (v.match(/\d/g) ?? []).length >= 3;
