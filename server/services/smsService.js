function getConfiguredSmsProvider() {
  const explicitProvider = String(process.env.SMS_PROVIDER || '').trim().toLowerCase();

  if (explicitProvider === 'local') {
    return 'LOCAL';
  }

  if (
    process.env.ANDROID_SMS_GATEWAY_URL &&
    process.env.ANDROID_SMS_GATEWAY_USER &&
    process.env.ANDROID_SMS_GATEWAY_PASSWORD
  ) {
    return 'ANDROID_SMS_GATEWAY';
  }

  if (
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    (process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_MESSAGING_SERVICE_SID)
  ) {
    return 'TWILIO';
  }

  if (process.env.FAST2SMS_API_KEY) {
    return 'FAST2SMS';
  }

  if (process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID) {
    return 'MSG91';
  }

  if (process.env.SMS_WEBHOOK_URL) {
    return 'WEBHOOK';
  }

  return null;
}

async function sendViaAndroidSmsGateway({ to, message }) {
  const rawUrl = String(process.env.ANDROID_SMS_GATEWAY_URL || '').trim().replace(/\/+$/, '');
  const endpoint = rawUrl.endsWith('/message') ? rawUrl : `${rawUrl}/message`;
  const user = String(process.env.ANDROID_SMS_GATEWAY_USER || '').trim();
  const password = String(process.env.ANDROID_SMS_GATEWAY_PASSWORD || '');

  const credentials = Buffer.from(`${user}:${password}`).toString('base64');

  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message,
        phoneNumbers: [to],
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    throw new Error(
      `Unable to reach Android SMS Gateway at ${endpoint}. Ensure both devices are on the same network and Local Server is running. (${err.message})`
    );
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || `Android SMS Gateway failed (${response.status}).`);
  }

  return {
    provider: 'ANDROID_SMS_GATEWAY',
    id: data.id || null,
    state: data.state || null,
  };
}

async function sendViaTwilio({ to, message }) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID;

  const body = new URLSearchParams({
    To: to,
    Body: message,
  });

  if (messagingServiceSid) {
    body.set('MessagingServiceSid', messagingServiceSid);
  } else {
    body.set('From', from);
  }

  const credentials = Buffer.from(`${accountSid}:${authToken}`).toString('base64');

  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    }
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || `Twilio SMS failed (${response.status}).`);
  }

  return { provider: 'TWILIO', sid: data.sid || null };
}

async function sendViaFast2Sms({ to, otp }) {
  const digits = String(to || '').replace(/\D/g, '').slice(-10);

  const response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
    method: 'POST',
    headers: {
      authorization: process.env.FAST2SMS_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      route: 'otp',
      variables_values: String(otp),
      numbers: digits,
    }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok || data.return === false) {
    throw new Error(data.message?.[0] || data.message || `Fast2SMS failed (${response.status}).`);
  }

  return { provider: 'FAST2SMS', requestId: data.request_id || null };
}

async function sendViaMsg91({ to, otp }) {
  const mobile = String(to || '').replace(/^\+/, '');

  const response = await fetch('https://control.msg91.com/api/v5/otp', {
    method: 'POST',
    headers: {
      authkey: process.env.MSG91_AUTH_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      template_id: process.env.MSG91_TEMPLATE_ID,
      mobile,
      otp: String(otp),
    }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok || data.type === 'error') {
    throw new Error(data.message || `MSG91 SMS failed (${response.status}).`);
  }

  return { provider: 'MSG91', requestId: data.request_id || null };
}

async function sendViaWebhook({ to, otp, message }) {
  const headers = {
    'Content-Type': 'application/json',
  };

  if (process.env.SMS_WEBHOOK_SECRET) {
    headers['X-SMS-Webhook-Secret'] = process.env.SMS_WEBHOOK_SECRET;
  }

  const response = await fetch(process.env.SMS_WEBHOOK_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({ to, otp, message }),
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.message || `SMS webhook failed (${response.status}).`);
  }

  return { provider: 'WEBHOOK' };
}

export async function sendRegistrationSmsOtp({ to, otp }) {
  const provider = getConfiguredSmsProvider();

  if (!provider) {
    throw new Error(
      'SMS provider is not configured. Set ANDROID_SMS_GATEWAY_URL/USER/PASSWORD, Twilio, FAST2SMS_API_KEY, MSG91, SMS_WEBHOOK_URL, or SMS_PROVIDER=local in server/.env.'
    );
  }

  const message = `Your NextGen Vault verification OTP is ${otp}. Valid for 5 minutes. Do not share this code.`;

  if (provider === 'ANDROID_SMS_GATEWAY') {
    return sendViaAndroidSmsGateway({ to, message });
  }

  if (provider === 'TWILIO') {
    return sendViaTwilio({ to, message });
  }

  if (provider === 'FAST2SMS') {
    return sendViaFast2Sms({ to, otp });
  }

  if (provider === 'MSG91') {
    return sendViaMsg91({ to, otp });
  }

  if (provider === 'LOCAL') {
    console.log('\n===============================================');
    console.log('NEXT GEN VAULT - MOBILE SMS OTP (LOCAL GATEWAY)');
    console.log(`Mobile: ${to}`);
    console.log(`OTP: ${otp}`);
    console.log('Valid for: 5 minutes');
    console.log('===============================================\n');
    return { provider: 'LOCAL' };
  }

  return sendViaWebhook({ to, otp, message });
}
