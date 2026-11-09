// Fork capabilities are separate from hosted subscription entitlements.
export const isBuildingHub = (): boolean => process.env['NEXT_PUBLIC_BUILDING_HUB'] === 'true';

export const getReaderName = (): string =>
  isBuildingHub() ? 'Building Hub Reader Preview' : 'Readest';

export const getReaderIcon = (): string =>
  isBuildingHub() ? '/building-hub-reader.png' : '/icon.png';

export const getReaderAboutLabel = (): string =>
  isBuildingHub() ? 'About this reader' : 'About Readest';
