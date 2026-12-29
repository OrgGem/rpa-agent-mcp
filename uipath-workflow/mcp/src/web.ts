// One lab per server session. A client request cannot change the project or baseline.
export const webProfiles = {
  web23: { folder: 'SelectorProbe', release: '2023.10' },
  web24: { folder: 'SelectorProbe24', release: '2024.10' },
} as const;

export type WebProfile = keyof typeof webProfiles;

export function selectedWebProfile(value = process.env.SELECTORPROBE_PROFILE): WebProfile {
  if (value === undefined || value === 'web23') return 'web23';
  if (value === 'web24') return 'web24';
  throw new Error('Invalid SELECTORPROBE_PROFILE. Expected web23 or web24.');
}
