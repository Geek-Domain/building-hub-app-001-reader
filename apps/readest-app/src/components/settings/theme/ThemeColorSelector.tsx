import React from 'react';
import { PiCheckBold, PiPlus } from 'react-icons/pi';
import { Theme } from '@/styles/themes';
import { useTranslation } from '@/hooks/useTranslation';
import { useResponsiveSize } from '@/hooks/useResponsiveSize';
import { SectionTitle } from '../primitives';
import { BiPencil } from 'react-icons/bi';

interface ThemeColorSelectorProps {
  themes: Theme[];
  themeColor: string;
  isDarkMode: boolean;
  onThemeColorChange: (name: string) => void;
  onEditTheme: (name: string) => void;
  onCreateTheme: () => void;
}

const ThemeColorSelector: React.FC<ThemeColorSelectorProps> = ({
  themes,
  themeColor,
  isDarkMode,
  onThemeColorChange,
  onEditTheme,
  onCreateTheme,
}) => {
  const _ = useTranslation();
  const iconSize16 = useResponsiveSize(16);
  const iconSize24 = useResponsiveSize(24);

  const groupName = React.useId();

  return (
    <div>
      <SectionTitle className='mb-2'>{_('Theme Color')}</SectionTitle>
      <div
        role='radiogroup'
        aria-label={_('Theme Color')}
        className='grid gap-2'
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 5.5rem), 1fr))' }}
      >
        {themes.map(({ name, label, colors, isCustomizable }) => {
          const palette = isDarkMode ? colors.dark : colors.light;
          const selected = themeColor === name;
          return (
            <div
              key={name}
              className='relative flex rounded-xl'
              style={{ backgroundColor: palette['base-100'], color: palette['base-content'] }}
            >
              <label className='relative flex w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-1 py-3'>
                <input
                  type='radio'
                  name={groupName}
                  aria-label={_(label)}
                  value={name}
                  checked={selected}
                  onChange={() => onThemeColorChange(name)}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    if (event.key === 'Enter') event.currentTarget.click();
                  }}
                  className='peer sr-only'
                />
                <span
                  aria-hidden='true'
                  className='pointer-events-none absolute inset-0 rounded-xl border border-current opacity-20 peer-checked:border-2 peer-checked:opacity-100 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2'
                />
                {selected && !isCustomizable && (
                  <PiCheckBold
                    aria-hidden='true'
                    size={iconSize16}
                    className='absolute end-2 top-2'
                  />
                )}
                <span aria-hidden='true' className='font-serif text-2xl leading-tight'>
                  Aa
                </span>
                <span className='max-w-full text-center text-sm font-medium [overflow-wrap:anywhere]'>
                  {_(label)}
                </span>
              </label>
              {isCustomizable && selected && (
                <button
                  type='button'
                  aria-label={_('Edit Theme')}
                  onClick={() => onEditTheme(name)}
                  className='absolute end-0 top-0 flex size-11 justify-end rounded-xl p-2'
                >
                  <BiPencil size={iconSize16} />
                </button>
              )}
            </div>
          );
        })}
        <button
          type='button'
          className='flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-1 py-3'
          onClick={onCreateTheme}
        >
          <PiPlus size={iconSize24} />
          <span className='max-w-full text-sm font-medium [overflow-wrap:anywhere]'>
            {_('Custom')}
          </span>
        </button>
      </div>
    </div>
  );
};

export default ThemeColorSelector;
