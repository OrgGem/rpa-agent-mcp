// One lab per server session. A client request cannot change the project or baseline.
export const webProfiles = {
  web23: { folder: 'SelectorProbe', release: '2023.10', browser: 'Edge', app: 'msedge.exe' },
  web24: { folder: 'SelectorProbe24', release: '2024.10', browser: 'Edge', app: 'msedge.exe' },
  chrome23: { folder: 'SelectorProbeChrome23', release: '2023.10', browser: 'Chrome', app: 'chrome.exe' },
} as const;

export type WebProfile = keyof typeof webProfiles;

export function selectedWebProfile(value = process.env.SELECTORPROBE_PROFILE): WebProfile {
  if (value === undefined || value === 'web23') return 'web23';
  if (value === 'web24') return 'web24';
  if (value === 'chrome23') return 'chrome23';
  throw new Error('Invalid SELECTORPROBE_PROFILE. Expected web23, web24 or chrome23.');
}
