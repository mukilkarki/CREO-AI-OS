export type GmailReportFormat = 'sheet' | 'doc';

export type GmailRowStatus = 'Added' | 'Modified' | 'Active' | 'Removed';
export type GmailPriority = 'High' | 'Medium' | 'Low';
export type GmailCategory =
  | 'Urgent'
  | 'Client'
  | 'College'
  | 'Finance'
  | 'Dev'
  | 'Newsletter'
  | 'General';

export interface GmailReportRow {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  category: GmailCategory;
  priority: GmailPriority;
  summary: string;
  actionRequired: string;
  status: GmailRowStatus;
  lastUpdated: string;
  manual?: boolean;
}

export interface GmailManagerDiffSummary {
  added: number;
  modified: number;
  removed: number;
  active: number;
  total: number;
}

export interface GmailManagerConfig {
  enabled: boolean;
  format: GmailReportFormat;
  fileName: string;
  scheduleTimes: string[]; // e.g. ['12:00', '18:00']
  timezone: string;
  createGoogleTaskReminder: boolean;
  fileId: string | null;
  fileUrl: string | null;
  lastRunAt: string | null;
  lastRunSlot: string | null; // e.g. '2026-12-25@12:00'
  lastRunStatus: 'idle' | 'success' | 'error';
  lastRunSummary: GmailManagerDiffSummary | null;
  lastRunError: string | null;
  lastReminderText: string | null;
  rows: GmailReportRow[];
}

export const DEFAULT_GMAIL_MANAGER_CONFIG: GmailManagerConfig = {
  enabled: true,
  format: 'sheet',
  fileName: 'CREO Gmail Manager Report',
  scheduleTimes: ['12:00', '18:00'],
  timezone: 'UTC',
  createGoogleTaskReminder: true,
  fileId: null,
  fileUrl: null,
  lastRunAt: null,
  lastRunSlot: null,
  lastRunStatus: 'idle',
  lastRunSummary: null,
  lastRunError: null,
  lastReminderText: null,
  rows: [],
};

export function normalizeGmailManagerConfig(raw: unknown): GmailManagerConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_GMAIL_MANAGER_CONFIG, scheduleTimes: ['12:00', '18:00'], rows: [] };
  }
  const obj = raw as Partial<GmailManagerConfig>;
  const format: GmailReportFormat = obj.format === 'doc' ? 'doc' : 'sheet';
  const scheduleTimes =
    Array.isArray(obj.scheduleTimes) && obj.scheduleTimes.length > 0
      ? obj.scheduleTimes
          .filter((t): t is string => typeof t === 'string' && /^\d{2}:\d{2}$/.test(t))
          .slice(0, 6)
      : ['12:00', '18:00'];

  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
    format,
    fileName:
      typeof obj.fileName === 'string' && obj.fileName.trim()
        ? obj.fileName.trim().slice(0, 120)
        : DEFAULT_GMAIL_MANAGER_CONFIG.fileName,
    scheduleTimes: scheduleTimes.length > 0 ? scheduleTimes : ['12:00', '18:00'],
    timezone: typeof obj.timezone === 'string' && obj.timezone.trim() ? obj.timezone : 'UTC',
    createGoogleTaskReminder:
      typeof obj.createGoogleTaskReminder === 'boolean' ? obj.createGoogleTaskReminder : true,
    fileId: typeof obj.fileId === 'string' && obj.fileId ? obj.fileId : null,
    fileUrl: typeof obj.fileUrl === 'string' && obj.fileUrl ? obj.fileUrl : null,
    lastRunAt: typeof obj.lastRunAt === 'string' ? obj.lastRunAt : null,
    lastRunSlot: typeof obj.lastRunSlot === 'string' ? obj.lastRunSlot : null,
    lastRunStatus:
      obj.lastRunStatus === 'success' || obj.lastRunStatus === 'error' ? obj.lastRunStatus : 'idle',
    lastRunSummary: obj.lastRunSummary ?? null,
    lastRunError: typeof obj.lastRunError === 'string' ? obj.lastRunError : null,
    lastReminderText: typeof obj.lastReminderText === 'string' ? obj.lastReminderText : null,
    rows: Array.isArray(obj.rows) ? (obj.rows as GmailReportRow[]) : [],
  };
}
