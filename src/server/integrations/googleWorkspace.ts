// Real Google Workspace REST helpers (Gmail & Google Calendar).
// Uses only caller-provided OAuth access token passed in X-Workspace-Token header.
// Never stores tokens on disk/DB and never fabricates mock emails or events.

export interface GmailSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export interface CalendarEventSummary {
  id: string;
  summary: string;
  start: string;
  end: string;
  htmlLink?: string;
  location?: string;
}

function getHeaderValue(headers: Array<{ name?: string; value?: string }> | undefined, name: string): string {
  return headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? '';
}

export async function listRecentGmailMessages(accessToken: string, maxResults = 10): Promise<GmailSummary[]> {
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${Math.min(maxResults, 20)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!listRes.ok) {
    const status = listRes.status;
    throw new Error(
      status === 401 || status === 403
        ? 'Gmail access denied or expired. Reconnect Gmail with read permission.'
        : `Gmail API error (${status}).`
    );
  }
  const listJson = (await listRes.json()) as { messages?: Array<{ id: string; threadId: string }> };
  const ids = listJson.messages ?? [];

  const summaries = await Promise.all(
    ids.slice(0, Math.min(maxResults, 20)).map(async (item) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!msgRes.ok) return null;
      const msg = (await msgRes.json()) as {
        id: string;
        threadId: string;
        snippet?: string;
        payload?: { headers?: Array<{ name?: string; value?: string }> };
      };
      return {
        id: msg.id,
        threadId: msg.threadId,
        subject: getHeaderValue(msg.payload?.headers, 'Subject') || '(No subject)',
        from: getHeaderValue(msg.payload?.headers, 'From') || 'Unknown sender',
        date: getHeaderValue(msg.payload?.headers, 'Date'),
        snippet: msg.snippet ?? '',
      } satisfies GmailSummary;
    })
  );

  return summaries.filter((s): s is GmailSummary => Boolean(s));
}

export async function sendGmailMessage(
  accessToken: string,
  params: { to: string; subject: string; body: string }
): Promise<{ id: string }> {
  const safeTo = params.to.replace(/[\r\n]/g, '').trim();
  const safeSubject = params.subject.replace(/[\r\n]/g, '').trim();
  const rawMessage = [`To: ${safeTo}`, `Subject: ${safeSubject}`, 'Content-Type: text/plain; charset="UTF-8"', '', params.body].join('\r\n');
  const encoded = Buffer.from(rawMessage)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: encoded }),
  });
  if (!res.ok) {
    throw new Error(`Failed to send email via Gmail (${res.status}).`);
  }
  const data = (await res.json()) as { id: string };
  return { id: data.id };
}

export async function listUpcomingCalendarEvents(
  accessToken: string,
  maxResults = 10
): Promise<CalendarEventSummary[]> {
  const timeMin = new Date().toISOString();
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
    timeMin
  )}&singleEvents=true&orderBy=startTime&maxResults=${Math.min(maxResults, 20)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const status = res.status;
    throw new Error(
      status === 401 || status === 403
        ? 'Google Calendar access denied or expired. Reconnect Calendar permission.'
        : `Google Calendar API error (${status}).`
    );
  }
  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      htmlLink?: string;
      location?: string;
    }>;
  };

  return (data.items ?? []).map((ev) => ({
    id: ev.id,
    summary: ev.summary || '(Untitled event)',
    start: ev.start?.dateTime || ev.start?.date || '',
    end: ev.end?.dateTime || ev.end?.date || '',
    htmlLink: ev.htmlLink,
    location: ev.location,
  }));
}

export async function createCalendarEvent(
  accessToken: string,
  params: { summary: string; description?: string; startIso: string; endIso: string }
): Promise<CalendarEventSummary> {
  const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      summary: params.summary,
      description: params.description || '',
      start: { dateTime: params.startIso },
      end: { dateTime: params.endIso },
    }),
  });
  if (!res.ok) {
    throw new Error(`Failed to create Google Calendar event (${res.status}).`);
  }
  const ev = (await res.json()) as {
    id: string;
    summary?: string;
    start?: { dateTime?: string };
    end?: { dateTime?: string };
    htmlLink?: string;
  };
  return {
    id: ev.id,
    summary: ev.summary || params.summary,
    start: ev.start?.dateTime || params.startIso,
    end: ev.end?.dateTime || params.endIso,
    htmlLink: ev.htmlLink,
  };
}

// ---------------- Google Drive ----------------
export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export async function listDriveFiles(accessToken: string, maxResults = 15): Promise<DriveFileSummary[]> {
  const fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,webViewLink)');
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?pageSize=${Math.min(maxResults, 30)}&orderBy=modifiedTime%20desc&fields=${fields}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Google Drive access denied or expired. Reconnect Google Workspace.'
        : `Google Drive API error (${res.status}).`
    );
  }
  const data = (await res.json()) as { files?: DriveFileSummary[] };
  return data.files ?? [];
}

export async function listDriveFilesByMime(
  accessToken: string,
  mimeType: string,
  maxResults = 15
): Promise<DriveFileSummary[]> {
  const q = encodeURIComponent(`mimeType='${mimeType}' and trashed=false`);
  const fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,webViewLink)');
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=${Math.min(maxResults, 30)}&orderBy=modifiedTime%20desc&fields=${fields}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Google Drive access denied or expired. Reconnect Google Workspace.'
        : `Google Drive API error (${res.status}).`
    );
  }
  const data = (await res.json()) as { files?: DriveFileSummary[] };
  return data.files ?? [];
}

// ---------------- Google Meet ----------------
export interface MeetSpaceSummary {
  name: string;
  meetingUri: string;
  meetingCode: string;
}

export interface MeetConferenceSummary {
  name: string;
  startTime?: string;
  endTime?: string;
}

export async function createMeetSpace(accessToken: string): Promise<MeetSpaceSummary> {
  const res = await fetch('https://meet.googleapis.com/v2/spaces', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Google Meet access denied or expired. Reconnect Google Workspace.'
        : `Google Meet API error (${res.status}).`
    );
  }
  const data = (await res.json()) as {
    name?: string;
    meetingUri?: string;
    meetingCode?: string;
  };
  return {
    name: data.name || '',
    meetingUri: data.meetingUri || '',
    meetingCode: data.meetingCode || '',
  };
}

export async function listMeetConferences(
  accessToken: string,
  maxResults = 10
): Promise<MeetConferenceSummary[]> {
  const res = await fetch(
    `https://meet.googleapis.com/v2/conferenceRecords?pageSize=${Math.min(maxResults, 20)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Google Meet read access denied or expired. Reconnect Google Workspace.'
        : `Google Meet API error (${res.status}).`
    );
  }
  const data = (await res.json()) as { conferenceRecords?: MeetConferenceSummary[] };
  return data.conferenceRecords ?? [];
}

// ---------------- Google Tasks ----------------
export interface GoogleTaskSummary {
  id: string;
  title: string;
  status: string;
  due?: string;
  notes?: string;
}

export async function listGoogleTasks(accessToken: string, maxResults = 15): Promise<GoogleTaskSummary[]> {
  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=false&maxResults=${Math.min(maxResults, 30)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Google Tasks access denied or expired. Reconnect Google Workspace.'
        : `Google Tasks API error (${res.status}).`
    );
  }
  const data = (await res.json()) as { items?: GoogleTaskSummary[] };
  return data.items ?? [];
}

export async function createGoogleTask(
  accessToken: string,
  params: { title: string; notes?: string; due?: string }
): Promise<GoogleTaskSummary> {
  const res = await fetch('https://tasks.googleapis.com/tasks/v1/lists/@default/tasks', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      title: params.title,
      notes: params.notes || undefined,
      due: params.due || undefined,
    }),
  });
  if (!res.ok) {
    throw new Error(`Failed to create Google Task (${res.status}).`);
  }
  return (await res.json()) as GoogleTaskSummary;
}

// ---------------- Single-File Report (Google Sheets / Google Docs via drive.file) ----------------
export interface UpsertedReportFile {
  id: string;
  name: string;
  mimeType: string;
  webViewLink: string;
  createdNew: boolean;
}

function buildMultipartBody(
  boundary: string,
  metadata: Record<string, unknown>,
  contentMime: string,
  content: string
): string {
  return [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    `Content-Type: ${contentMime}; charset=UTF-8`,
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n');
}

export async function upsertDriveReportFile(
  accessToken: string,
  params: {
    existingFileId: string | null;
    fileName: string;
    format: 'sheet' | 'doc';
    content: string;
  }
): Promise<UpsertedReportFile> {
  const targetMime =
    params.format === 'sheet'
      ? 'application/vnd.google-apps.spreadsheet'
      : 'application/vnd.google-apps.document';
  const sourceMime = params.format === 'sheet' ? 'text/csv' : 'text/html';
  const fallbackUrl = (id: string) =>
    params.format === 'sheet'
      ? `https://docs.google.com/spreadsheets/d/${id}/edit`
      : `https://docs.google.com/document/d/${id}/edit`;

  // 1) Try updating the existing single file first so we ALWAYS keep one file
  if (params.existingFileId) {
    const boundary = `creo-upd-${Date.now()}`;
    const patchBody = buildMultipartBody(
      boundary,
      { name: params.fileName },
      sourceMime,
      params.content
    );
    const patchRes = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        params.existingFileId
      )}?uploadType=multipart&fields=id,name,mimeType,webViewLink,trashed`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: patchBody,
      }
    );

    if (patchRes.ok) {
      const updated = (await patchRes.json()) as {
        id: string;
        name: string;
        mimeType: string;
        webViewLink?: string;
        trashed?: boolean;
      };
      if (!updated.trashed && updated.mimeType === targetMime) {
        return {
          id: updated.id,
          name: updated.name,
          mimeType: updated.mimeType,
          webViewLink: updated.webViewLink || fallbackUrl(updated.id),
          createdNew: false,
        };
      }
    } else if (patchRes.status === 401 || patchRes.status === 403) {
      throw new Error(
        'Google Drive permission expired or denied. Reconnect Google Workspace to update your report file.'
      );
    }
    // If 404 or trashed or format changed (sheet <-> doc), create a fresh single file below.
  }

  // 2) Create the single Google Sheet or Google Doc file
  const boundary = `creo-new-${Date.now()}`;
  const createBody = buildMultipartBody(
    boundary,
    { name: params.fileName, mimeType: targetMime },
    sourceMime,
    params.content
  );
  const createRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: createBody,
    }
  );
  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw new Error(
      createRes.status === 401 || createRes.status === 403
        ? 'Google Drive access denied. Reconnect Google Workspace to create your report file.'
        : `Failed to create Google ${params.format === 'sheet' ? 'Sheet' : 'Doc'} (${createRes.status}): ${errText.slice(0, 140)}`
    );
  }
  const created = (await createRes.json()) as {
    id: string;
    name: string;
    mimeType: string;
    webViewLink?: string;
  };
  return {
    id: created.id,
    name: created.name,
    mimeType: created.mimeType,
    webViewLink: created.webViewLink || fallbackUrl(created.id),
    createdNew: true,
  };
}

export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Google Drive permission expired or denied.'
        : `Failed to delete Drive file (${res.status}).`
    );
  }
}

// ---------------- Google Docs (docs.googleapis.com) ----------------
export interface GoogleDocDetail {
  documentId: string;
  title: string;
  text: string;
  url: string;
}

function extractDocText(content: Array<Record<string, unknown>> | undefined): string {
  if (!Array.isArray(content)) return '';
  const chunks: string[] = [];
  for (const el of content) {
    const paragraph = el['paragraph'] as { elements?: Array<{ textRun?: { content?: string } }> } | undefined;
    if (paragraph?.elements) {
      const line = paragraph.elements.map((pe) => pe.textRun?.content ?? '').join('');
      if (line) chunks.push(line);
    }
    const table = el['table'] as { tableRows?: Array<{ tableCells?: Array<{ content?: Array<Record<string, unknown>> }> }> } | undefined;
    if (table?.tableRows) {
      for (const row of table.tableRows) {
        const cellTexts = (row.tableCells ?? []).map((cell) => extractDocText(cell.content).trim());
        chunks.push(cellTexts.join(' | ') + '\n');
      }
    }
  }
  return chunks.join('');
}

export async function readGoogleDoc(accessToken: string, documentId: string): Promise<GoogleDocDetail> {
  const safeId = encodeURIComponent(documentId.trim());
  const res = await fetch(`https://docs.googleapis.com/v1/documents/${safeId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Google Docs access denied or expired. Reconnect Google Workspace.'
        : `Google Docs API error (${res.status}).`
    );
  }
  const doc = (await res.json()) as {
    documentId: string;
    title?: string;
    body?: { content?: Array<Record<string, unknown>> };
  };
  return {
    documentId: doc.documentId,
    title: doc.title || '(Untitled Doc)',
    text: extractDocText(doc.body?.content).trim().slice(0, 12000),
    url: `https://docs.google.com/document/d/${encodeURIComponent(doc.documentId)}/edit`,
  };
}

export async function createGoogleDoc(
  accessToken: string,
  params: { title: string; bodyText?: string }
): Promise<GoogleDocDetail> {
  const createRes = await fetch('https://docs.googleapis.com/v1/documents', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: params.title }),
  });
  if (!createRes.ok) {
    throw new Error(
      createRes.status === 401 || createRes.status === 403
        ? 'Google Docs write access denied. Reconnect Google Workspace.'
        : `Failed to create Google Doc (${createRes.status}).`
    );
  }
  const created = (await createRes.json()) as { documentId: string; title?: string };
  const bodyText = params.bodyText?.trim() ?? '';
  if (bodyText) {
    await fetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(created.documentId)}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: bodyText,
              },
            },
          ],
        }),
      }
    );
  }
  return {
    documentId: created.documentId,
    title: created.title || params.title,
    text: bodyText,
    url: `https://docs.google.com/document/d/${encodeURIComponent(created.documentId)}/edit`,
  };
}

// ---------------- Google Sheets (sheets.googleapis.com) ----------------
export interface GoogleSheetDetail {
  spreadsheetId: string;
  title: string;
  sheetNames: string[];
  activeSheet: string;
  values: string[][];
  url: string;
}

export async function readGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  requestedRange?: string
): Promise<GoogleSheetDetail> {
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}?fields=spreadsheetId,properties.title,sheets.properties.title`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!metaRes.ok) {
    throw new Error(
      metaRes.status === 401 || metaRes.status === 403
        ? 'Google Sheets access denied or expired. Reconnect Google Workspace.'
        : `Google Sheets API error (${metaRes.status}).`
    );
  }
  const meta = (await metaRes.json()) as {
    spreadsheetId: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  const sheetNames = (meta.sheets ?? [])
    .map((s) => s.properties?.title)
    .filter((t): t is string => Boolean(t));
  const firstSheet = sheetNames[0] ?? 'Sheet1';
  const range = requestedRange?.trim() || `'${firstSheet.replace(/'/g, "''")}'!A1:J30`;

  const valRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${encodeURIComponent(range)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const valuesJson = valRes.ok
    ? ((await valRes.json()) as { values?: unknown[][] })
    : { values: [] };

  const values = (valuesJson.values ?? []).map((row) => row.map((cell) => String(cell ?? '')));
  return {
    spreadsheetId: meta.spreadsheetId,
    title: meta.properties?.title || '(Untitled Sheet)',
    sheetNames,
    activeSheet: firstSheet,
    values,
    url: `https://docs.google.com/spreadsheets/d/${encodeURIComponent(meta.spreadsheetId)}/edit`,
  };
}

export async function createGoogleSheet(
  accessToken: string,
  params: { title: string }
): Promise<{ spreadsheetId: string; title: string; url: string }> {
  const res = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title: params.title },
    }),
  });
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Google Sheets write access denied. Reconnect Google Workspace.'
        : `Failed to create Google Sheet (${res.status}).`
    );
  }
  const created = (await res.json()) as {
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
  };
  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || params.title,
    url:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${encodeURIComponent(created.spreadsheetId)}/edit`,
  };
}

// ---------------- Google Slides (slides.googleapis.com) ----------------
export interface GoogleSlideSummary {
  objectId: string;
  text: string;
}

export interface GooglePresentationDetail {
  presentationId: string;
  title: string;
  slideCount: number;
  slides: GoogleSlideSummary[];
  url: string;
}

function extractSlideText(pageElements: Array<Record<string, unknown>> | undefined): string {
  if (!Array.isArray(pageElements)) return '';
  const pieces: string[] = [];
  for (const el of pageElements) {
    const shape = el['shape'] as {
      text?: { textElements?: Array<{ textRun?: { content?: string } }> };
    } | undefined;
    if (shape?.text?.textElements) {
      const text = shape.text.textElements.map((te) => te.textRun?.content ?? '').join('').trim();
      if (text) pieces.push(text);
    }
  }
  return pieces.join(' — ');
}

export async function readGooglePresentation(
  accessToken: string,
  presentationId: string
): Promise<GooglePresentationDetail> {
  const safeId = encodeURIComponent(presentationId.trim());
  const res = await fetch(`https://slides.googleapis.com/v1/presentations/${safeId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Google Slides access denied or expired. Reconnect Google Workspace.'
        : `Google Slides API error (${res.status}).`
    );
  }
  const data = (await res.json()) as {
    presentationId: string;
    title?: string;
    slides?: Array<{ objectId?: string; pageElements?: Array<Record<string, unknown>> }>;
  };
  const slides = (data.slides ?? []).map((s, idx) => ({
    objectId: s.objectId || `slide-${idx + 1}`,
    text: extractSlideText(s.pageElements) || '(No text on slide)',
  }));
  return {
    presentationId: data.presentationId,
    title: data.title || '(Untitled Presentation)',
    slideCount: slides.length,
    slides,
    url: `https://docs.google.com/presentation/d/${encodeURIComponent(data.presentationId)}/edit`,
  };
}

export async function createGooglePresentation(
  accessToken: string,
  params: { title: string }
): Promise<{ presentationId: string; title: string; url: string }> {
  const res = await fetch('https://slides.googleapis.com/v1/presentations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: params.title }),
  });
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Google Slides write access denied. Reconnect Google Workspace.'
        : `Failed to create Google Slides presentation (${res.status}).`
    );
  }
  const created = (await res.json()) as { presentationId: string; title?: string };
  return {
    presentationId: created.presentationId,
    title: created.title || params.title,
    url: `https://docs.google.com/presentation/d/${encodeURIComponent(created.presentationId)}/edit`,
  };
}

// ---------------- Google Forms (forms.googleapis.com) ----------------
export interface GoogleFormDetail {
  formId: string;
  title: string;
  description: string;
  responderUri: string;
  editUrl: string;
  questions: Array<{ id: string; title: string }>;
}

export interface GoogleFormResponseSummary {
  responseId: string;
  lastSubmittedTime?: string;
  answers: Array<{ questionId: string; text: string }>;
}

export async function readGoogleForm(accessToken: string, formId: string): Promise<GoogleFormDetail> {
  const safeId = encodeURIComponent(formId.trim());
  const res = await fetch(`https://forms.googleapis.com/v1/forms/${safeId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Google Forms access denied or expired. Reconnect Google Workspace.'
        : `Google Forms API error (${res.status}).`
    );
  }
  const data = (await res.json()) as {
    formId: string;
    info?: { title?: string; documentTitle?: string; description?: string };
    responderUri?: string;
    items?: Array<{ itemId?: string; title?: string }>;
  };
  return {
    formId: data.formId,
    title: data.info?.title || data.info?.documentTitle || '(Untitled Form)',
    description: data.info?.description || '',
    responderUri: data.responderUri || '',
    editUrl: `https://docs.google.com/forms/d/${encodeURIComponent(data.formId)}/edit`,
    questions: (data.items ?? []).map((item, idx) => ({
      id: item.itemId || `item-${idx + 1}`,
      title: item.title || '(Untitled question)',
    })),
  };
}

export async function listGoogleFormResponses(
  accessToken: string,
  formId: string
): Promise<GoogleFormResponseSummary[]> {
  const safeId = encodeURIComponent(formId.trim());
  const res = await fetch(`https://forms.googleapis.com/v1/forms/${safeId}/responses?pageSize=25`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Google Forms responses access denied or expired. Reconnect Google Workspace.'
        : `Google Forms responses API error (${res.status}).`
    );
  }
  const data = (await res.json()) as {
    responses?: Array<{
      responseId?: string;
      lastSubmittedTime?: string;
      answers?: Record<
        string,
        {
          questionId?: string;
          textAnswers?: { answers?: Array<{ value?: string }> };
        }
      >;
    }>;
  };
  return (data.responses ?? []).map((r, idx) => ({
    responseId: r.responseId || `resp-${idx + 1}`,
    lastSubmittedTime: r.lastSubmittedTime,
    answers: Object.entries(r.answers ?? {}).map(([qId, ans]) => ({
      questionId: ans.questionId || qId,
      text: (ans.textAnswers?.answers ?? []).map((a) => a.value ?? '').filter(Boolean).join(', '),
    })),
  }));
}

export async function createGoogleForm(
  accessToken: string,
  params: { title: string }
): Promise<{ formId: string; title: string; responderUri: string; editUrl: string }> {
  const res = await fetch('https://forms.googleapis.com/v1/forms', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      info: { title: params.title, documentTitle: params.title },
    }),
  });
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Google Forms write access denied. Reconnect Google Workspace.'
        : `Failed to create Google Form (${res.status}).`
    );
  }
  const created = (await res.json()) as {
    formId: string;
    info?: { title?: string };
    responderUri?: string;
  };
  return {
    formId: created.formId,
    title: created.info?.title || params.title,
    responderUri: created.responderUri || '',
    editUrl: `https://docs.google.com/forms/d/${encodeURIComponent(created.formId)}/edit`,
  };
}


