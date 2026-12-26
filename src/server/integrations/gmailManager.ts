import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { profiles, tasks } from '../../db/schema.ts';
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
  type GmailReportFormat,
  type GmailReportRow,
} from '../../shared/gmailManager.ts';

function csvCell(value: string): string {
  const s = (value ?? '').replace(/\r?\n/g, ' ').trim();
  // Guard against spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(safeLead(s)) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function safeLead(s: string): string {
  return s;
}

function escapeHtml(value: string): string {
  return (value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildSheetCsv(rows: GmailReportRow[], config: GmailManagerConfig): string {
  const header = [
    'Status',
    'Category',
    'Priority',
    'From',
    'Subject',
    'Received',
    'Summary',
    'Action Required',
    'Last Updated',
    'Message ID',
  ];
  const lines = [header.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.status,
        r.category,
        r.priority,
        r.from,
        r.subject,
        r.date,
        r.summary,
        r.actionRequired,
        r.lastUpdated,
        r.id,
      ]
        .map(csvCell)
        .join(',')
    );
  }
  lines.push(
    [
      'META',
      'Report Info',
      '-',
      'CREO Gmail Manager',
      config.fileName,
      config.scheduleTimes.join(' & '),
      `Updated ${new Date().toISOString()}`,
      `Rows: ${rows.length}`,
      new Date().toLocaleString(),
      'creo-meta',
    ]
      .map(csvCell)
      .join(',')
  );
  return lines.join('\r\n');
}

export function buildDocHtml(
  rows: GmailReportRow[],
  config: GmailManagerConfig,
  summary: GmailManagerDiffSummary
): string {
  const nowStr = new Date().toLocaleString();
  const tableRows = rows
    .map(
      (r) => `
      <tr>
        <td style="padding:8px;border:1px solid #d1d5db;font-weight:600;">${escapeHtml(r.status)}</td>
        <td style="padding:8px;border:1px solid #d1d5db;">${escapeHtml(r.category)}</td>
        <td style="padding:8px;border:1px solid #d1d5db;">${escapeHtml(r.priority)}</td>
        <td style="padding:8px;border:1px solid #d1d5db;">${escapeHtml(r.from)}</td>
        <td style="padding:8px;border:1px solid #d1d5db;">${escapeHtml(r.subject)}</td>
        <td style="padding:8px;border:1px solid #d1d5db;">${escapeHtml(r.summary)}</td>
        <td style="padding:8px;border:1px solid #d1d5db;">${escapeHtml(r.actionRequired)}</td>
        <td style="padding:8px;border:1px solid #d1d5db;font-size:11px;">${escapeHtml(r.date)}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><title>${escapeHtml(config.fileName)}</title></head>
<body style="font-family:Arial,sans-serif;color:#111827;line-height:1.45;">
  <h1 style="margin-bottom:4px;">${escapeHtml(config.fileName)}</h1>
  <p style="margin-top:0;color:#4b5563;font-size:13px;">
    Auto-updated by CREO Gmail Manager · Schedule: ${escapeHtml(config.scheduleTimes.join(' & '))} · Last updated: ${escapeHtml(nowStr)}
  </p>
  <p style="background:#f0fdf4;border:1px solid #86efac;padding:10px 14px;border-radius:6px;font-size:13px;">
    <strong>Run Summary:</strong>
    Added: ${summary.added} · Modified: ${summary.modified} · Removed: ${summary.removed} · Active: ${summary.active} · Total Tracked: ${summary.total}
  </p>
  <table style="border-collapse:collapse;width:100%;font-size:12px;margin-top:14px;">
    <thead>
      <tr style="background:#f3f4f6;">
        <th style="padding:8px;border:1px solid #d1d5db;text-align:left;">Status</th>
        <th style="padding:8px;border:1px solid #d1d5db;text-align:left;">Category</th>
        <th style="padding:8px;border:1px solid #d1d5db;text-align:left;">Priority</th>
        <th style="padding:8px;border:1px solid #d1d5db;text-align:left;">From</th>
        <th style="padding:8px;border:1px solid #d1d5db;text-align:left;">Subject</th>
        <th style="padding:8px;border:1px solid #d1d5db;text-align:left;">Summary</th>
        <th style="padding:8px;border:1px solid #d1d5db;text-align:left;">Action Required</th>
        <th style="padding:8px;border:1px solid #d1d5db;text-align:left;">Received</th>
      </tr>
    </thead>
    <tbody>
      ${tableRows || '<tr><td colspan="8" style="padding:12px;border:1px solid #d1d5db;">No emails tracked yet.</td></tr>'}
    </tbody>
  </table>
</body>
</html>`;
}

function heuristicClassify(mail: GmailSummary): {
  category: GmailCategory;
  priority: GmailPriority;
  summary: string;
  actionRequired: string;
} {
  const hay = `${mail.subject} ${mail.from} ${mail.snippet}`.toLowerCase();
  let category: GmailCategory = 'General';
  let priority: GmailPriority = 'Medium';
  let actionRequired = 'Review if relevant';

  if (/(urgent|asap|action required|verify|security alert|password|deadline|overdue)/.test(hay)) {
    category = 'Urgent';
    priority = 'High';
    actionRequired = 'Review and respond promptly';
  } else if (/(invoice|payment|receipt|bank|billing|upi|statement|subscription)/.test(hay)) {
    category = 'Finance';
    priority = 'High';
    actionRequired = 'Verify amount and record';
  } else if (/(client|proposal|project|meeting|creovisia|contract|quote)/.test(hay)) {
    category = 'Client';
    priority = 'High';
    actionRequired = 'Reply or schedule follow-up';
  } else if (/(assignment|exam|college|university|course|lab|submission|vlsi|ece|hackathon|internship)/.test(hay)) {
    category = 'College';
    priority = 'Medium';
    actionRequired = 'Add deadline to planner';
  } else if (/(github|pull request|commit|deploy|build|vercel|firebase|error|bug|api)/.test(hay)) {
    category = 'Dev';
    priority = 'Medium';
    actionRequired = 'Check repo or build status';
  } else if (/(unsubscribe|newsletter|digest|promo|offer|sale|marketing)/.test(hay)) {
    category = 'Newsletter';
    priority = 'Low';
    actionRequired = 'None';
  }

  return {
    category,
    priority,
    summary: (mail.snippet || mail.subject).slice(0, 140),
    actionRequired,
  };
}

async function classifyEmails(emails: GmailSummary[]): Promise<
  Array<{
    id: string;
    category: GmailCategory;
    priority: GmailPriority;
    summary: string;
    actionRequired: string;
  }>
> {
  if (emails.length === 0) return [];
  const validCats = new Set<GmailCategory>([
    'Urgent',
    'Client',
    'College',
    'Finance',
    'Dev',
    'Newsletter',
    'General',
  ]);
  const validPrio = new Set<GmailPriority>(['High', 'Medium', 'Low']);

  try {
    const provider = getProvider('gemini');
    if (provider.isConfigured()) {
      const inputLines = emails.map((m, i) => ({
        i,
        id: m.id,
        from: m.from.slice(0, 80),
        subject: m.subject.slice(0, 120),
        snippet: m.snippet.slice(0, 220),
      }));
      const res = await provider.generateJson<{
        items?: Array<{
          id: string;
          category?: string;
          priority?: string;
          summary?: string;
          actionRequired?: string;
        }>;
      }>({
        modelId: 'gemini-3.5-flash-lite',
        thinkingLevel: 'minimal',
        systemInstruction:
          'You are CREO Gmail Manager. Classify each email into category (Urgent, Client, College, Finance, Dev, Newsletter, General), priority (High, Medium, Low), concise 1-line summary (max 110 chars), and short actionRequired (max 70 chars or "None"). Return JSON object { "items": [ { id, category, priority, summary, actionRequired } ] } covering every input id.',
        input: JSON.stringify(inputLines),
        schema: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  category: {
                    type: 'string',
                    enum: ['Urgent', 'Client', 'College', 'Finance', 'Dev', 'Newsletter', 'General'],
                  },
                  priority: {
                    type: 'string',
                    enum: ['High', 'Medium', 'Low'],
                  },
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

      const byId = new Map((res.data.items ?? []).map((x) => [x.id, x]));
      return emails.map((m) => {
        const hit = byId.get(m.id);
        const fallback = heuristicClassify(m);
        if (!hit) return { id: m.id, ...fallback };
        const category = validCats.has(hit.category as GmailCategory)
          ? (hit.category as GmailCategory)
          : fallback.category;
        const priority = validPrio.has(hit.priority as GmailPriority)
          ? (hit.priority as GmailPriority)
          : fallback.priority;
        return {
          id: m.id,
          category,
          priority,
          summary: (hit.summary || fallback.summary).slice(0, 160),
          actionRequired: (hit.actionRequired || fallback.actionRequired).slice(0, 100),
        };
      });
    }
  } catch (err) {
    console.warn('Gmail Manager AI classification fallback:', err);
  }

  return emails.map((m) => ({ id: m.id, ...heuristicClassify(m) }));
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

export async function getGmailManagerConfigForProfile(profileId: number): Promise<GmailManagerConfig> {
  const [row] = await db.select({ preferences: profiles.preferences }).from(profiles).where(eq(profiles.id, profileId));
  return normalizeGmailManagerConfig((row?.preferences as Record<string, unknown> | undefined)?.gmailManager);
}

export async function saveGmailManagerConfigForProfile(
  profileId: number,
  nextConfig: GmailManagerConfig
): Promise<GmailManagerConfig> {
  const [row] = await db.select({ preferences: profiles.preferences }).from(profiles).where(eq(profiles.id, profileId));
  const currentPrefs = (row?.preferences as Record<string, unknown> | undefined) ?? {};
  const mergedPrefs = { ...currentPrefs, gmailManager: nextConfig };
  await db
    .update(profiles)
    .set({ preferences: mergedPrefs, updatedAt: new Date() })
    .where(eq(profiles.id, profileId));
  return nextConfig;
}

function buildReportContent(
  rows: GmailReportRow[],
  config: GmailManagerConfig,
  summary: GmailManagerDiffSummary
): string {
  return config.format === 'doc' ? buildDocHtml(rows, config, summary) : buildSheetCsv(rows, config);
}

export async function runGmailManagerSync(params: {
  profileId: number;
  workspaceId: number;
  wsToken: string;
  slot?: string | null;
}): Promise<{
  config: GmailManagerConfig;
  summary: GmailManagerDiffSummary;
  fileUrl: string;
  createdNewFile: boolean;
  reminderText: string;
  googleTaskCreated: boolean;
  inAppTaskId: number | null;
}> {
  const config = await getGmailManagerConfigForProfile(params.profileId);
  const nowIso = new Date().toISOString();
  const nowDisplay = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // 1) Read real Gmail messages (latest 20)
  const freshMails = await listRecentGmailMessages(params.wsToken, 20);
  const classifications = await classifyEmails(freshMails);
  const classMap = new Map(classifications.map((c) => [c.id, c]));

  // 2) Diff against previous snapshot (preserving manual rows!)
  const prevById = new Map(config.rows.map((r) => [r.id, r]));
  const freshIds = new Set(freshMails.map((m) => m.id));
  const nextRows: GmailReportRow[] = [];

  for (const mail of freshMails) {
    const cls = classMap.get(mail.id) ?? heuristicClassify(mail);
    const prev = prevById.get(mail.id);
    if (!prev) {
      nextRows.push({
        id: mail.id,
        subject: mail.subject,
        from: mail.from,
        date: mail.date,
        snippet: mail.snippet,
        category: cls.category,
        priority: cls.priority,
        summary: cls.summary,
        actionRequired: cls.actionRequired,
        status: 'Added',
        lastUpdated: nowIso,
      });
    } else {
      const changed =
        prev.subject !== mail.subject ||
        prev.snippet !== mail.snippet ||
        prev.status === 'Removed';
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

  // Keep custom manual rows AND mark disappeared emails as Removed (for one cycle visibility)
  for (const old of config.rows) {
    if (old.manual) {
      nextRows.push(old);
    } else if (!freshIds.has(old.id) && old.status !== 'Removed') {
      nextRows.push({
        ...old,
        status: 'Removed',
        lastUpdated: nowIso,
      });
    }
  }

  const summary = computeDiffSummary(nextRows);
  const content = buildReportContent(nextRows, config, summary);

  // 3) Create OR update the single Google Sheet or Google Doc file
  const upserted = await upsertDriveReportFile(params.wsToken, {
    existingFileId: config.fileId,
    fileName: config.fileName,
    format: config.format,
    content,
  });

  const actionVerb = upserted.createdNew ? 'created' : 'updated';
  const formatLabel = config.format === 'doc' ? 'Google Doc' : 'Google Sheet';
  const reminderText = `Check your Gmail Manager ${formatLabel} report (${actionVerb} at ${nowDisplay}): ${summary.added} added, ${summary.modified} modified, ${summary.removed} removed, ${summary.total} total.`;

  // 4) Save reminder task inside CREO AI OS database
  let inAppTaskId: number | null = null;
  try {
    const [taskRow] = await db
      .insert(tasks)
      .values({
        ownerId: params.profileId,
        workspaceId: params.workspaceId,
        title: `Check Gmail Manager Report (${nowDisplay})`,
        description: `${reminderText}\n\nOpen report: ${upserted.webViewLink}`,
        status: 'todo',
        priority: nextRows.some((r) => r.priority === 'High' && r.status === 'Added')
          ? 'high'
          : 'medium',
        dueDate: new Date().toISOString().slice(0, 10),
        tags: ['gmail-manager', 'reminder'],
      })
      .returning({ id: tasks.id });
    inAppTaskId = taskRow?.id ?? null;
  } catch (err) {
    console.warn('Could not insert in-app reminder task:', err);
  }

  // 5) Optional Google Tasks reminder
  let googleTaskCreated = false;
  if (config.createGoogleTaskReminder) {
    try {
      await createGoogleTask(params.wsToken, {
        title: `Check Gmail Manager Report (${nowDisplay})`,
        notes: `${reminderText}\nReport link: ${upserted.webViewLink}`,
        due: new Date().toISOString(),
      });
      googleTaskCreated = true;
    } catch {
      // Non-fatal: in-app task + banner + browser notification still fire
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

  await saveGmailManagerConfigForProfile(params.profileId, nextConfig);

  return {
    config: nextConfig,
    summary,
    fileUrl: upserted.webViewLink,
    createdNewFile: upserted.createdNew,
    reminderText,
    googleTaskCreated,
    inAppTaskId,
  };
}

export async function syncRowsToDriveFile(params: {
  profileId: number;
  wsToken: string;
  nextRows: GmailReportRow[];
  formatOverride?: GmailReportFormat;
}): Promise<GmailManagerConfig> {
  const config = await getGmailManagerConfigForProfile(params.profileId);
  const format = params.formatOverride ?? config.format;
  const summary = computeDiffSummary(params.nextRows);
  const updatedConfig: GmailManagerConfig = {
    ...config,
    format,
    rows: params.nextRows,
    lastRunSummary: summary,
  };
  const content = buildReportContent(params.nextRows, updatedConfig, summary);
  const upserted = await upsertDriveReportFile(params.wsToken, {
    existingFileId: config.fileId,
    fileName: updatedConfig.fileName,
    format,
    content,
  });
  const finalConfig: GmailManagerConfig = {
    ...updatedConfig,
    fileId: upserted.id,
    fileUrl: upserted.webViewLink,
    lastRunAt: new Date().toISOString(),
    lastRunStatus: 'success',
    lastRunError: null,
  };
  return saveGmailManagerConfigForProfile(params.profileId, finalConfig);
}

export async function deleteReportFileForProfile(
  profileId: number,
  wsToken: string
): Promise<GmailManagerConfig> {
  const config = await getGmailManagerConfigForProfile(profileId);
  if (config.fileId) {
    await deleteDriveFile(wsToken, config.fileId);
  }
  const cleared: GmailManagerConfig = {
    ...config,
    fileId: null,
    fileUrl: null,
    rows: [],
    lastRunSummary: null,
    lastReminderText: null,
  };
  return saveGmailManagerConfigForProfile(profileId, cleared);
}
