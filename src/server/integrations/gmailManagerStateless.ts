import { getProvider } from '../providers/registry.ts';
import {
  createGoogleTask,
  deleteDriveFile,
  listRecentGmailMessages,
  upsertDriveReportFile,
  type GmailSummary,
} from './googleWorkspace.ts';
import {
  normalizeGmailManagerConfig,
  type GmailCategory,
  type GmailManagerConfig,
  type GmailManagerDiffSummary,
  type GmailPriority,
  type GmailReportRow,
} from '../../shared/gmailManager.ts';

function csvCell(value: string): string {
  const s = (value ?? '').replace(/\r?\n/g, ' ').trim();
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function escapeHtml(value: string): string {
  return (value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildSheetCsv(rows: GmailReportRow[], config: GmailManagerConfig): string {
  const header = ['Status', 'Category', 'Priority', 'From', 'Subject', 'Received', 'Summary', 'Action Required', 'Last Updated', 'Message ID'];
  const lines = [header.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push([r.status, r.category, r.priority, r.from, r.subject, r.date, r.summary, r.actionRequired, r.lastUpdated, r.id].map(csvCell).join(','));
  }
  lines.push(['META', 'Report Info', '-', 'CREO Gmail Manager', config.fileName, config.scheduleTimes.join(' & '), `Updated ${new Date().toISOString()}`, `Rows: ${rows.length}`, new Date().toLocaleString(), 'creo-meta'].map(csvCell).join(','));
  return lines.join('\r\n');
}

function buildDocHtml(rows: GmailReportRow[], config: GmailManagerConfig, summary: GmailManagerDiffSummary): string {
  const tableRows = rows
    .map(
      (r) => `<tr><td style="padding:8px;border:1px solid #d1d5db;">${escapeHtml(r.status)}</td><td style="padding:8px;border:1px solid #d1d5db;">${escapeHtml(r.category)}</td><td style="padding:8px;border:1px solid #d1d5db;">${escapeHtml(r.priority)}</td><td style="padding:8px;border:1px solid #d1d5db;">${escapeHtml(r.from)}</td><td style="padding:8px;border:1px solid #d1d5db;">${escapeHtml(r.subject)}</td><td style="padding:8px;border:1px solid #d1d5db;">${escapeHtml(r.summary)}</td><td style="padding:8px;border:1px solid #d1d5db;">${escapeHtml(r.actionRequired)}</td><td style="padding:8px;border:1px solid #d1d5db;">${escapeHtml(r.date)}</td></tr>`
    )
    .join('');
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${escapeHtml(config.fileName)}</title></head><body style="font-family:Arial,sans-serif;"><h1>${escapeHtml(config.fileName)}</h1><p>Added: ${summary.added} · Modified: ${summary.modified} · Removed: ${summary.removed} · Active: ${summary.active} · Total: ${summary.total}</p><table style="border-collapse:collapse;width:100%;font-size:12px;"><tbody>${tableRows}</tbody></table></body></html>`;
}

function heuristicClassify(mail: GmailSummary): { category: GmailCategory; priority: GmailPriority; summary: string; actionRequired: string } {
  const hay = `${mail.subject} ${mail.from} ${mail.snippet}`.toLowerCase();
  if (/(urgent|asap|action required|verify|security alert|password|deadline|overdue)/.test(hay)) {
    return { category: 'Urgent', priority: 'High', summary: (mail.snippet || mail.subject).slice(0, 140), actionRequired: 'Review and respond promptly' };
  }
  if (/(invoice|payment|receipt|bank|billing|upi|statement|subscription)/.test(hay)) {
    return { category: 'Finance', priority: 'High', summary: (mail.snippet || mail.subject).slice(0, 140), actionRequired: 'Verify amount and record' };
  }
  if (/(client|proposal|project|meeting|creovisia|contract|quote)/.test(hay)) {
    return { category: 'Client', priority: 'High', summary: (mail.snippet || mail.subject).slice(0, 140), actionRequired: 'Reply or schedule follow-up' };
  }
  return { category: 'General', priority: 'Medium', summary: (mail.snippet || mail.subject).slice(0, 140), actionRequired: 'Review if relevant' };
}

export function computeDiffSummary(rows: GmailReportRow[]): GmailManagerDiffSummary {
  const counts = { added: 0, modified: 0, removed: 0, active: 0, total: rows.length };
  for (const r of rows) {
    if (r.status === 'Added') counts.added += 1;
    else if (r.status === 'Modified') counts.modified += 1;
    else if (r.status === 'Removed') counts.removed += 1;
    else counts.active += 1;
  }
  return counts;
}

export async function runGmailManagerSyncStateless(params: {
  rawConfig: unknown;
  workspaceId: number;
  wsToken: string;
  slot?: string | null;
}) {
  const config = normalizeGmailManagerConfig(params.rawConfig);
  const nowIso = new Date().toISOString();
  const nowDisplay = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const freshMails = await listRecentGmailMessages(params.wsToken, 20);

  let classMap = new Map<string, { category: GmailCategory; priority: GmailPriority; summary: string; actionRequired: string }>();
  try {
    const provider = getProvider('gemini');
    if (provider.isConfigured() && freshMails.length > 0) {
      const res = await provider.generateJson<{ items?: Array<{ id: string; category: GmailCategory; priority: GmailPriority; summary: string; actionRequired: string }> }>({
        modelId: 'gemini-3.5-flash-lite',
        thinkingLevel: 'minimal',
        systemInstruction: 'Classify each email into category, priority, summary, and actionRequired.',
        input: JSON.stringify(freshMails.map((m) => ({ id: m.id, from: m.from.slice(0, 80), subject: m.subject.slice(0, 120), snippet: m.snippet.slice(0, 220) }))),
        schema: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  category: { type: 'string', enum: ['Urgent', 'Client', 'College', 'Finance', 'Dev', 'Newsletter', 'General'] },
                  priority: { type: 'string', enum: ['High', 'Medium', 'Low'] },
                  summary: { type: 'string' },
                  actionRequired: { type: 'string' },
                },
                required: ['id', 'category', 'priority', 'summary', 'actionRequired'],
              },
            },
          },
          required: ['items'],
        },
      });
      classMap = new Map((res.data.items ?? []).map((x) => [x.id, x]));
    }
  } catch {
    // heuristic fallback
  }

  const prevById = new Map(config.rows.map((r) => [r.id, r]));
  const freshIds = new Set(freshMails.map((m) => m.id));
  const nextRows: GmailReportRow[] = [];

  for (const mail of freshMails) {
    const cls = classMap.get(mail.id) ?? heuristicClassify(mail);
    const prev = prevById.get(mail.id);
    if (!prev) {
      nextRows.push({ id: mail.id, subject: mail.subject, from: mail.from, date: mail.date, snippet: mail.snippet, ...cls, status: 'Added', lastUpdated: nowIso });
    } else {
      const changed = prev.subject !== mail.subject || prev.snippet !== mail.snippet || prev.status === 'Removed';
      nextRows.push({
        ...prev,
        subject: mail.subject,
        from: mail.from,
        date: mail.date,
        snippet: mail.snippet,
        category: changed ? cls.category : prev.category,
        priority: changed ? cls.priority : prev.priority,
        summary: changed ? cls.summary : prev.summary,
        actionRequired: changed ? cls.actionRequired : prev.actionRequired,
        status: changed ? 'Modified' : 'Active',
        lastUpdated: changed ? nowIso : prev.lastUpdated,
      });
    }
  }

  for (const old of config.rows) {
    if (old.manual) nextRows.push(old);
    else if (!freshIds.has(old.id) && old.status !== 'Removed') {
      nextRows.push({ ...old, status: 'Removed', lastUpdated: nowIso });
    }
  }

  const summary = computeDiffSummary(nextRows);
  const content = config.format === 'doc' ? buildDocHtml(nextRows, config, summary) : buildSheetCsv(nextRows, config);
  const upserted = await upsertDriveReportFile(params.wsToken, {
    existingFileId: config.fileId,
    fileName: config.fileName,
    format: config.format,
    content,
  });

  const reminderText = `Check your Gmail Manager ${config.format === 'doc' ? 'Google Doc' : 'Google Sheet'} report (${upserted.createdNew ? 'created' : 'updated'} at ${nowDisplay}): ${summary.added} added, ${summary.modified} modified, ${summary.removed} removed, ${summary.total} total.`;
  let googleTaskCreated = false;
  if (config.createGoogleTaskReminder) {
    try {
      await createGoogleTask(params.wsToken, { title: `Check Gmail Manager Report (${nowDisplay})`, notes: `${reminderText}\nReport link: ${upserted.webViewLink}`, due: new Date().toISOString() });
      googleTaskCreated = true;
    } catch {
      // non-fatal
    }
  }

  const nextConfig: GmailManagerConfig = {
    ...config,
    fileId: upserted.id,
    fileUrl: upserted.webViewLink,
    lastRunAt: nowIso,
    lastRunSlot: params.slot ?? config.lastRunSlot,
    lastRunStatus: 'success',
    lastRunSummary: summary,
    lastRunError: null,
    lastReminderText: reminderText,
    rows: nextRows,
  };

  return {
    config: nextConfig,
    summary,
    fileUrl: upserted.webViewLink,
    createdNewFile: upserted.createdNew,
    reminderText,
    googleTaskCreated,
    reminderTask: {
      workspaceId: params.workspaceId,
      title: `Check Gmail Manager Report (${nowDisplay})`,
      description: `${reminderText}\n\nOpen report: ${upserted.webViewLink}`,
      status: 'todo',
      priority: nextRows.some((r) => r.priority === 'High' && r.status === 'Added') ? 'high' : 'medium',
      dueDate: new Date().toISOString().slice(0, 10),
      tags: ['gmail-manager', 'reminder'],
    },
  };
}

export async function syncRowsStateless(params: { rawConfig: unknown; wsToken: string; nextRows: GmailReportRow[] }) {
  const config = normalizeGmailManagerConfig(params.rawConfig);
  const summary = computeDiffSummary(params.nextRows);
  const updatedConfig: GmailManagerConfig = { ...config, rows: params.nextRows, lastRunSummary: summary };
  const content = config.format === 'doc' ? buildDocHtml(params.nextRows, updatedConfig, summary) : buildSheetCsv(params.nextRows, updatedConfig);
  const upserted = await upsertDriveReportFile(params.wsToken, {
    existingFileId: config.fileId,
    fileName: updatedConfig.fileName,
    format: config.format,
    content,
  });
  return {
    ...updatedConfig,
    fileId: upserted.id,
    fileUrl: upserted.webViewLink,
    lastRunAt: new Date().toISOString(),
    lastRunStatus: 'success' as const,
    lastRunError: null,
  };
}

export async function deleteReportFileStateless(rawConfig: unknown, wsToken: string) {
  const config = normalizeGmailManagerConfig(rawConfig);
  if (config.fileId) await deleteDriveFile(wsToken, config.fileId);
  return { ...config, fileId: null, fileUrl: null, rows: [], lastRunSummary: null, lastReminderText: null };
}
