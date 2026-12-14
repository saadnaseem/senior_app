// 003 FR-277: swipe between the bottom tabs.
import { describe, expect, it } from 'vitest';
import { lockDirection, neighbour, swipeTarget } from '../../src/web/swipe';

const W = 390;

describe('FR-277 swipe between tabs', () => {
  it('FR-277: left goes to the next tab, right to the previous, in tab bar order', () => {
    expect(swipeTarget('/', -100, 300, W)).toBe('/history');
    expect(swipeTarget('/history', -100, 300, W)).toBe('/schedule');
    expect(swipeTarget('/schedule', -100, 300, W)).toBe('/family');
    expect(swipeTarget('/family', 100, 300, W)).toBe('/schedule');
    expect(swipeTarget('/history', 100, 300, W)).toBe('/');
  });

  it('FR-277: nothing past the first or last tab, or off the four main pages', () => {
    expect(neighbour('/', 100)).toBeNull();
    expect(neighbour('/family', -100)).toBeNull();
    expect(swipeTarget('/', 300, 200, W)).toBeNull();
    expect(swipeTarget('/family', -300, 200, W)).toBeNull();
    expect(swipeTarget('/schedule/new', -100, 300, W)).toBeNull();
    expect(swipeTarget('/history/2026-12-06', -100, 300, W)).toBeNull();
  });

  it('FR-277: the direction is decided after 10px; mostly vertical is a scroll', () => {
    expect(lockDirection(6, 6)).toBeNull();
    expect(lockDirection(-20, 5)).toBe('x');
    expect(lockDirection(-20, 10)).toBe('x');
    expect(lockDirection(-20, 11)).toBe('y');
    expect(lockDirection(2, 30)).toBe('y');
  });

  it('FR-277: far enough at any speed, 70px within 0.8 s, or a quick flick; else slide back', () => {
    // 35% of 390 is 136.5px.
    expect(swipeTarget('/', -137, 3000, W)).toBe('/history');
    expect(swipeTarget('/', -136, 3000, W)).toBeNull();
    expect(swipeTarget('/', -70, 800, W)).toBe('/history');
    expect(swipeTarget('/', -69, 300, W)).toBeNull();
    expect(swipeTarget('/', -70, 801, W)).toBeNull();
    // A flick: 30px at 0.5px/ms in the same direction.
    expect(swipeTarget('/', -30, 1500, W, -0.5)).toBe('/history');
    expect(swipeTarget('/', -29, 1500, W, -2)).toBeNull();
    expect(swipeTarget('/', -40, 1500, W, -0.4)).toBeNull();
    // Dragged left, then flicked back right: not a swipe left.
    expect(swipeTarget('/', -40, 1500, W, 1)).toBeNull();
  });
});
