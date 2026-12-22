// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import BetaDesk, { shelfSummary } from '@/app/library/components/BetaDesk';
import type { Book } from '@/types/book';

vi.mock('@/hooks/useTranslation', () => ({ useTranslation: () => (s: string) => s }));
vi.mock('@/utils/book', () => ({ formatAuthors: (s: string) => s }));
vi.mock('@/components/BookCover', () => ({ default: () => null }));
vi.mock('next/dynamic', () => ({ default: () => () => <div>Diagnostics</div> }));

const book = (title: string, updatedAt: number, readingStatus: Book['readingStatus']) =>
  ({
    hash: title,
    title,
    author: 'A',
    updatedAt,
    readingStatus,
    progress: readingStatus === 'reading' ? [2, 10] : null,
  }) as Book;

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it('shows health with no books and leaves the shelf empty', () => {
  render(<BetaDesk books={[]} open={vi.fn()} />);
  fireEvent.click(screen.getByText('Health check'));
  expect(screen.getByText('Diagnostics')).toBeTruthy();
  expect(screen.queryByText('Open book')).toBeNull();
});
it('excludes finished and abandoned books from resume', () => {
  const books = [
    book('one', 4, 'finished'),
    book('two', 5, 'abandoned'),
    book('three', 2, 'reading'),
    book('four', 1, 'reading'),
  ];
  expect(shelfSummary(books)).toEqual({ finished: 1, reading: 2, current: books[2] });
});
it('can discover an unread book, return and resume without changing progress', () => {
  const books = [book('one', 1, 'reading'), book('two', 2, 'unread'), book('three', 3, 'finished')];
  const open = vi.fn();
  render(<BetaDesk books={books} open={open} />);
  expect(screen.getByText('20%')).toBeTruthy();
  fireEvent.click(screen.getByText('Surprise me'));
  expect(screen.getByText('two')).toBeTruthy();
  fireEvent.click(screen.getByText('Back to current'));
  fireEvent.click(screen.getByText('Resume'));
  expect(open).toHaveBeenCalledWith(books[0]);
  expect(books[0]?.progress).toEqual([2, 10]);
});
it('remembers a collapsed shelf across visits', () => {
  const props = { books: [book('one', 1, 'reading')], open: vi.fn() };
  const view = render(<BetaDesk {...props} />);
  fireEvent.click(screen.getByRole('button', { expanded: true }));
  view.unmount();
  render(<BetaDesk {...props} />);
  expect(screen.queryByText('Resume')).toBeNull();
});
