export async function uploadPhotoToDrive(
  accessToken: string,
  filename: string,
  mimeType: string,
  dataUrl: string,
): Promise<{ id: string; webViewLink: string }> {
  const base64Data = dataUrl.split(',')[1] || '';
  const byteString = atob(base64Data);
  const bytes = new Uint8Array(byteString.length);
  for (let i = 0; i < byteString.length; i++) {
    bytes[i] = byteString.charCodeAt(i);
  }
  const fileBlob = new Blob([bytes], { type: mimeType });

  const metadata = {
    name: filename,
    mimeType,
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' }),
  );
  form.append('file', fileBlob);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    },
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal mengunggah ke Google Drive (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { id: string; webViewLink?: string };
  return {
    id: data.id,
    webViewLink: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}

export async function exportReportToGoogleSheets(
  accessToken: string,
  title: string,
  rows: string[][],
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title },
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Gagal membuat Google Sheet (${createRes.status}): ${errText}`);
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  const firstSheetTitle = created.sheets?.[0]?.properties?.title || 'Sheet1';
  const range = encodeURIComponent(`'${firstSheetTitle}'!A1`);

  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: rows }),
    },
  );

  if (!updateRes.ok) {
    const errText = await updateRes.text();
    throw new Error(`Gagal mengisi data Google Sheet (${updateRes.status}): ${errText}`);
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
  };
}

export async function sendEmailViaGmail(
  accessToken: string,
  to: string,
  subject: string,
  bodyText: string,
): Promise<{ id: string }> {
  const rawEmail = [
    `To: ${to}`,
    `Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(subject)))}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    bodyText,
  ].join('\r\n');

  const encodedMessage = btoa(unescape(encodeURIComponent(rawEmail)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const res = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw: encodedMessage }),
    },
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal mengirim email via Gmail (${res.status}): ${errText}`);
  }

  return (await res.json()) as { id: string };
}

export async function listGmailThreadsForQuery(
  accessToken: string,
  query: string,
): Promise<Array<{ id: string; snippet: string; subject: string; from: string; date: string }>> {
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=5&q=${encodeURIComponent(query)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  if (!listRes.ok) {
    throw new Error(`Gagal membaca pesan Gmail (${listRes.status})`);
  }

  const listData = (await listRes.json()) as { messages?: Array<{ id: string }> };
  const msgs = listData.messages || [];
  const results = [];

  for (const m of msgs) {
    const detailRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!detailRes.ok) continue;
    const detail = (await detailRes.json()) as {
      id: string;
      snippet?: string;
      payload?: { headers?: Array<{ name: string; value: string }> };
    };
    const headers = detail.payload?.headers || [];
    const getHeader = (name: string) =>
      headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

    results.push({
      id: detail.id,
      snippet: detail.snippet || '',
      subject: getHeader('Subject') || '(Tanpa Subjek)',
      from: getHeader('From'),
      date: getHeader('Date'),
    });
  }

  return results;
}

export async function createCalendarEvent(
  accessToken: string,
  event: {
    summary: string;
    description: string;
    location?: string;
    startDateTime: string;
    endDateTime: string;
  },
): Promise<{ id: string; htmlLink: string }> {
  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: event.summary,
        description: event.description,
        location: event.location || undefined,
        start: { dateTime: event.startDateTime },
        end: { dateTime: event.endDateTime },
      }),
    },
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal membuat jadwal Google Calendar (${res.status}): ${errText}`);
  }

  return (await res.json()) as { id: string; htmlLink: string };
}

export async function listUpcomingCalendarEvents(
  accessToken: string,
): Promise<
  Array<{
    id: string;
    summary: string;
    start: string;
    location?: string;
    htmlLink: string;
  }>
> {
  const timeMin = new Date().toISOString();
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=6&singleEvents=true&orderBy=startTime&timeMin=${encodeURIComponent(timeMin)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  if (!res.ok) {
    throw new Error(`Gagal memuat jadwal Google Calendar (${res.status})`);
  }

  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      location?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
    }>;
  };

  return (data.items || []).map((item) => ({
    id: item.id,
    summary: item.summary || 'Jadwal Service',
    start: item.start?.dateTime || item.start?.date || '',
    location: item.location,
    htmlLink: item.htmlLink || '',
  }));
}
