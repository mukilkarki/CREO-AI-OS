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

