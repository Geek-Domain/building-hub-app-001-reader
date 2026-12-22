import { expect, it, vi } from 'vitest';
import { rightwardTurn, turnPage } from '@/app/reader/utils/rightwardTurn';
import type { FoliateView } from '@/types/view';

it('advances on a right swipe and reverses on a left swipe, ignoring taps and vertical movement', () => {
  expect(rightwardTurn(90, 3, 750)).toBe('next');
  expect(rightwardTurn(-86, 7, 320)).toBe('prev');
  expect(rightwardTurn(42, 0, 100)).toBe('next');
  expect(rightwardTurn(20, 1, 50)).toBeNull();
  expect(rightwardTurn(75, 100, 100)).toBeNull();
  expect(rightwardTurn(40, 1, 900)).toBeNull();
});
it('prevents overlapping turns and releases its lock after navigation failures', async () => {
  const renderer = document.createElement('div');
  renderer.setAttribute('animated', '');
  const view = Object.assign(document.createElement('div'), {
    renderer,
    next: vi.fn().mockResolvedValue(undefined),
    prev: vi.fn().mockRejectedValueOnce(new Error('offline')),
  }) as unknown as FoliateView;
  await Promise.all([turnPage(view, 'next', true), turnPage(view, 'next', true)]);
  expect(view.next).toHaveBeenCalledTimes(1);
  await expect(turnPage(view, 'prev', true)).rejects.toThrow('offline');
  expect(renderer.hasAttribute('animated')).toBe(true);
  expect(renderer.hasAttribute('data-native-paper-commit')).toBe(false);
  await turnPage(view, 'next', true);
  expect(view.next).toHaveBeenCalledTimes(2);
});
