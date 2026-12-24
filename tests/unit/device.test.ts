import { describe, expect, it } from 'vitest';
import { deviceLabel } from '../../src/shared/device';

describe('FR-069: the kind of phone, from its browser', () => {
  it.each([
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15', 'iPhone'],
    ['Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15', 'iPad'],
    ['Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0.0.0 Mobile Safari/537.36', 'Android phone'],
    ['Mozilla/5.0 (Linux; Android 14; SM-X200) Chrome/143.0.0.0 Safari/537.36', 'Android tablet'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 'Computer'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0', 'Computer'],
    ['curl/8.7.1', null],
    ['', null],
    [undefined, null],
  ])('%s → %s', (ua, label) => expect(deviceLabel(ua)).toBe(label));
});
