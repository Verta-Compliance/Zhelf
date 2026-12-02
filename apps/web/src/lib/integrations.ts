type PushTicketResponse = {
  data?: Array<{ status?: string; message?: string }>;
  errors?: Array<{ message?: string }>;
};

export async function sendResendEmail(input: {
  to: string;
  subject: string;
  text: string;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) return;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: input.subject,
      text: input.text,
    }),
  });
  if (!response.ok) {
    throw new Error(`Resend returned ${response.status}`);
  }
}

export async function sendExpoPush(input: {
  token: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}): Promise<void> {
  if (!/^ExponentPushToken\[[^\]]+\]$/.test(input.token) && !/^ExpoPushToken\[[^\]]+\]$/.test(input.token)) {
    return;
  }

  const response = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      to: input.token,
      title: input.title,
      body: input.body,
      data: input.data,
    }),
  });
  if (!response.ok) {
    throw new Error(`Expo Push returned ${response.status}`);
  }

  const result = (await response.json().catch(() => null)) as PushTicketResponse | null;
  const failed = result?.data?.find((ticket) => ticket.status === 'error');
  if (failed) throw new Error(failed.message || 'Expo Push rejected the notification');
}
