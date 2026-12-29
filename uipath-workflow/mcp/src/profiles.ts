import { isAbsolute } from 'node:path';
import { requireOk } from './files.js';
import { nuget } from './nuget.js';

export const SYSTEM = 'UiPath.System.Activities',
  AUTOMATION = 'UiPath.UIAutomation.Activities',
  EXCEL = 'UiPath.Excel.Activities',
  MAIL = 'UiPath.Mail.Activities',
  TEST = 'UiPath.Testing.Activities';
function reference(studio: string, system: string, ui: string, excel: string, mail: string, testing: string) {
  return {
    studio,
    packages: { [SYSTEM]: system, [AUTOMATION]: ui, [EXCEL]: excel, [MAIL]: mail, [TEST]: testing } as Record<
      string,
      string
    >,
  };
}
// Installer examples, never silently injected as project dependencies.
export const references = {
  '2021.10': reference('2021.10.10', '21.10.6', '21.10.8', '2.11.4', '1.12.3', '1.4.6'),
  '2022.10': reference('2022.10.18', '22.10.8', '22.10.11', '2.16.4', '1.20.3', '22.10.4'),
  '2023.10': reference('2023.10.15', '23.10.6', '23.10.17', '2.22.4', '1.21.1', '23.10.1'),
  '2024.10': reference('2024.10.10', '24.10.7', '24.10.12', '2.24.4', '1.24.2', '24.10.4'),
};
export type Release = keyof typeof references;
export type Profile = {
  release: Release;
  targetFramework: 'Legacy' | 'Windows';
  studioVersion: string;
  minPatch: number;
};
export function profileOf(meta: any): Profile | undefined {
  if (typeof meta?.studioVersion !== 'string' || meta.expressionLanguage !== 'VisualBasic') return;
  const m = /^(?:20)?(2[1234]\.10)\.(\d{1,9})(?:\.\d+)?$/.exec(meta.studioVersion);
  if (!m) return;
  const release = ('20' + m[1]) as Release,
    targetFramework = meta.targetFramework;
  if (targetFramework !== 'Windows' && (targetFramework !== 'Legacy' || !['2021.10', '2022.10'].includes(release))) return;
  const minPatch = release === '2021.10' && targetFramework === 'Windows' ? 6 : 0;
  if (+m[2] < minPatch) return;
  return { release, targetFramework, studioVersion: meta.studioVersion, minPatch };
}
export function profileFor(meta: any) {
  const profile = profileOf(meta);
  requireOk(profile, 'PROFILE_MISMATCH', 'manifest');
  return profile;
}
export function validTool(profile: Profile, version: unknown) {
  const m = typeof version === 'string' && /^(202[1234]\.10)\.(\d{1,9})(?:\.\d+)?$/.exec(version);
  return !!m && m[1] === profile.release && +m[2] >= profile.minPatch;
}
export function studioDir(profile: Profile) {
  const dir =
    process.env['UIPATH_STUDIO_DIR_' + profile.release.replace('.', '_')] ||
    process.env.SELECTORPROBE_STUDIO_DIR;
  if (dir)
    requireOk(isAbsolute(dir) && !dir.startsWith('\\\\') && !/["\r\n]/.test(dir), 'BLOCKED', 'host_config');
  return dir;
}
export const legacyRefs = [
  'System.Activities',
  'mscorlib',
  'System',
  'System.Core',
  'Microsoft.VisualBasic',
  'System.Xaml',
  'WindowsBase',
];
export const legacySettings =
  'xmlns:sco="clr-namespace:System.Collections.ObjectModel;assembly=mscorlib" xmlns:mva="clr-namespace:Microsoft.VisualBasic.Activities;assembly=System.Activities" mva:VisualBasic.Settings="{x:Null}"';
export function futurePackage(profile: Profile, id: string, version: string) {
  if (![SYSTEM.toLowerCase(), AUTOMATION.toLowerCase()].includes(id.toLowerCase())) return false;
  const match = /^(?:20)?(\d{2})\.(\d+)\./.exec(version);
  const series = Number(profile.release.slice(2, 4));
  return !!match && (+match[1] > series || (+match[1] === series && +match[2] > 10));
}

function cmp(a: string, b: string) {
  const left = a.split('.'),
    right = b.split('.');
  for (let i = 0; i < 4; i++) {
    const diff = Number(left[i] || 0) - Number(right[i] || 0);
    if (diff) return diff;
  }
  return 0;
}
export function dependencyCheck(profile: Profile, declared: Record<string, string>) {
  const direct = new Map<string, string>(),
    conflicts: string[] = [],
    unknown: string[] = [];
  const groups: { id: string; version: string; tfm: string; requires: Record<string, string> }[] = [];
  for (const [id, range] of Object.entries(declared)) {
    const version = typeof range === 'string' && /^\[(\d+(?:\.\d+){2,3})\]$/.exec(range);
    if (!version) {
      unknown.push(id);
      continue;
    }
    direct.set(id.toLowerCase(), version[1]);
    if (futurePackage(profile, id, version[1])) conflicts.push('FUTURE_ACTIVITY_LINE:' + id);
    const meta = nuget[id + '/' + version[1]];
    if (!meta) {
      unknown.push(id);
      continue;
    }
    const group = meta[profile.targetFramework];
    if (!group) {
      conflicts.push('TARGET_GROUP_MISSING:' + id);
      continue;
    }
    groups.push({ id, version: version[1], ...group });
  }
  // Only test explicit pins against exact or minimum one-hop requirements.
  // Unpinned transitive packages must be resolved by Studio/NuGet, never copied to project.json.
  for (const group of groups)
    for (const [name, v] of Object.entries(group.requires)) {
      const pin = direct.get(name.toLowerCase());
      if (!pin) continue;
      const exact = /^\[(\d+(?:\.\d+){1,3})\]$/.exec(v);
      const minimum = /^(\d+(?:\.\d+){1,3})(?:-[\w.-]+)?$/.exec(v);
      if ((exact && cmp(pin, exact[1]) !== 0) || (minimum && cmp(pin, minimum[1]) < 0))
        conflicts.push('DIRECT_PIN_CONFLICT:' + group.id + '>' + name);
    }
  return { groups, conflicts, unknown };
}

const owners = new Map<string, string>();
function activities(id: string, names: string) {
  for (const n of names.split(' ')) owners.set(n, id);
}
activities(
  SYSTEM,
  'InvokeWorkflowFile WriteTextFile ReadTextFile LogMessage InvokeCode ShouldStop GetQueueItem AddQueueItem AddTransactionItem BulkAddQueueItems SetTransactionStatus SetTransactionProgress GetQueueItems GetRobotAsset GetRobotCredential GetCredential SetAsset SetCredential RetryScope AddLogFields RemoveLogFields ForEachRow ForEach ForEachRowInDataTable BuildDataTable FilterDataTable AddDataRow OutputDataTable KillProcess StartProcess CreateDirectory PathExists DeleteFile CopyFile MoveFile Comment CommentOut',
);
activities(
  AUTOMATION,
  'RefreshBrowser InjectJsScript NInjectJsScript Click TypeInto TypeSecureText GetAttribute GetValue GetText FindChildren BrowserScope OpenBrowser NClick NTypeInto UiElementExists WaitUiElementAppear TakeScreenshot SaveImage AttachBrowser CloseTab OpenApplication WindowScope CloseWindow AttachWindow FindElement SendHotkey ElementScope GetFullText GetVisibleText SelectItem NApplicationCard NCheckState NGetText',
);
activities(
  EXCEL,
  'ReadRange WriteRange AppendRange ReadCell WriteCell ReadRow WriteRow ReadColumn WriteColumn ExcelApplicationScope ExcelReadRange ExcelWriteRange ExcelAppendRange ExcelReadCell ExcelWriteCell ExcelForEachRow UseExcelFile ExcelProcessScope',
);
activities(
  MAIL,
  'SendSMTPMailMessage SendOutlookMail GetOutlookMailMessages SendMail GetImapMailMessages GetPOP3MailMessages SendExchangeMail GetExchangeMailMessages SaveMailAttachments SendSmtpMailMessage SendOutlookMailMessage',
);
activities(
  TEST,
  'VerifyExpression VerifyExpressionWithOperator VerifyControlAttribute VerifyControlAttributeWithOperator VerifyRange VerifyExpressionWithinRange VerifyContains VerifyAreEqual',
);
export function packageFor(uri: string, name: string) {
  if (/^clr-namespace:UiPath\.Testing\.|\/testing($|\/)/i.test(uri)) return TEST;
  if (/^clr-namespace:UiPath\.Excel\.|\/excel($|\/)/i.test(uri)) return EXCEL;
  if (/^clr-namespace:UiPath\.Mail\.|\/mail($|\/)/i.test(uri)) return MAIL;
  if (/^clr-namespace:UiPath\.UIAutomation\.|\/uix($|\/)/i.test(uri)) return AUTOMATION;
  return owners.get(name);
}
