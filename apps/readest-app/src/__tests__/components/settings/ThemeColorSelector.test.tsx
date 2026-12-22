// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import tinycolor from 'tinycolor2';
import { themes } from '@/styles/themes';
import ThemeColorSelector from '@/components/settings/theme/ThemeColorSelector';

vi.mock('@/hooks/useTranslation', () => ({ useTranslation: () => (s: string) => s }));
vi.mock('@/hooks/useResponsiveSize', () => ({ useResponsiveSize: (size: number) => size }));

afterEach(cleanup);

describe('reading palettes', () => {
  it.each([
    'paper',
    'midnight',
    'sepia',
    'focus',
    'ocean',
  ])('keeps readable text and links in both %s schemes', (name) => {
    const matches = themes.filter((theme) => theme.name === name);
    expect(matches).toHaveLength(1);
    for (const palette of Object.values(matches[0]!.colors)) {
      expect(
        tinycolor.readability(palette['base-100'], palette['base-content']),
      ).toBeGreaterThanOrEqual(7);
      expect(tinycolor.readability(palette['base-100'], palette.primary)).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });

  it('selects a palette once and edits a custom palette separately', () => {
    const change = vi.fn();
    const edit = vi.fn();
    render(
      <ThemeColorSelector
        themes={[...themes, { ...themes[0]!, name: 'mine', label: 'Mine', isCustomizable: true }]}
        themeColor='mine'
        isDarkMode
        onEditTheme={edit}
        onThemeColorChange={change}
        onCreateTheme={vi.fn()}
      />,
    );
    expect((screen.getByRole('radio', { name: 'Mine' }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Theme' }));
    expect(edit).toHaveBeenCalledWith('mine');
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: 'Ocean' }));
    expect(change).toHaveBeenCalledExactlyOnceWith('ocean');
  });
});
