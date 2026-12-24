import type { Page } from '@playwright/test';

/**
 * 005 FR-415: Snooze and End alarm are offered only when someone would be alerted. No phone in these
 * runs can turn alerts on, so this page is told that one has.
 */
export async function onePhoneAlerted(page: Page) {
  await page.route('**/api/alerts/settings', async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    body.coverage = { ...body.coverage, phones: 1, people: 1 };
    await route.fulfill({ response: res, json: body });
  });
}
