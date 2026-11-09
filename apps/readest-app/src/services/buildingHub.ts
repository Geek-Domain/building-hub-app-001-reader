// Fork capabilities are separate from hosted subscription entitlements.
export const isBuildingHub = (): boolean => process.env['NEXT_PUBLIC_BUILDING_HUB'] === 'true';
