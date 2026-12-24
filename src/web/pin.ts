import { api } from './api';
import { currentEndpoint } from './push';

/** 001 FR-017: said wherever a new PIN is set, before it is saved. */
export const NEW_PIN_EFFECT =
  'A new PIN signs out everyone else and your other phones. They get no alerts until they open the invite link and enter the new PIN. This phone stays signed in.';

/** FR-017: names this phone's alert subscription, so its alerts go on. */
export async function setFamilyPin(newPin: string): Promise<void> {
  const endpoint = await currentEndpoint().catch(() => null);
  await api('POST', '/api/circle/pin', endpoint ? { newPin, endpoint } : { newPin });
}
