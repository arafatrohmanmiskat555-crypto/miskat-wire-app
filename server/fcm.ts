import crypto from 'crypto';

interface FcmServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export interface FcmNotificationPayload {
  title: string;
  body: string;
  tag: string;
  kind: 'message' | 'call' | 'missed_call';
  peerId?: string;
  groupId?: string;
  callId?: string;
  callType?: 'audio' | 'video';
  iconUrl?: string;
}

export interface FcmSendResult {
  configured: boolean;
  sent: number;
  failed: number;
  invalidTokens: string[];
}

let cachedServiceAccount: FcmServiceAccount | null | undefined;
let cachedAccessToken: { token: string; expiresAt: number } | null = null;

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function loadServiceAccount(): FcmServiceAccount | null {
  if (cachedServiceAccount !== undefined) return cachedServiceAccount;
  const raw = process.env.FCM_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) {
    cachedServiceAccount = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<FcmServiceAccount>;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
      cachedServiceAccount = null;
      return null;
    }
    cachedServiceAccount = {
      project_id: String(parsed.project_id),
      client_email: String(parsed.client_email),
      private_key: String(parsed.private_key).replace(/\\n/g, '\n'),
    };
    return cachedServiceAccount;
  } catch {
    console.warn('FCM_SERVICE_ACCOUNT_JSON is invalid JSON; native Android push disabled.');
    cachedServiceAccount = null;
    return null;
  }
}

export function isFcmConfigured(): boolean {
  return loadServiceAccount() !== null;
}

async function getFcmAccessToken(sa: FcmServiceAccount): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessToken.expiresAt - 60 > nowSec) {
    return cachedAccessToken.token;
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  const jwt = `${signingInput}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => '');
    throw new Error(`FCM OAuth token exchange failed (${tokenRes.status}): ${errText.slice(0, 140)}`);
  }

  const data = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('FCM OAuth token response missing access_token');
  }

  cachedAccessToken = {
    token: data.access_token,
    expiresAt: nowSec + (Number(data.expires_in) || 3600),
  };
  return data.access_token;
}

export async function sendFcmToTokens(
  tokens: string[],
  payload: FcmNotificationPayload,
): Promise<FcmSendResult> {
  const sa = loadServiceAccount();
  if (!sa) {
    return { configured: false, sent: 0, failed: 0, invalidTokens: [] };
  }
  const uniqueTokens = Array.from(new Set(tokens.map((t) => t.trim()).filter(Boolean)));
  if (uniqueTokens.length === 0) {
    return { configured: true, sent: 0, failed: 0, invalidTokens: [] };
  }

  let accessToken: string;
  try {
    accessToken = await getFcmAccessToken(sa);
  } catch (err) {
    console.warn('FCM auth error:', err instanceof Error ? err.message : String(err));
    return { configured: true, sent: 0, failed: uniqueTokens.length, invalidTokens: [] };
  }

  const isCall = payload.kind === 'call';
  const channelId = isCall ? 'mw_calls' : 'mw_messages';
  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`;

  const dataMap: Record<string, string> = {
    kind: payload.kind,
    title: String(payload.title || 'MISKAT WIRE').slice(0, 100),
    body: String(payload.body || 'New message').slice(0, 220),
    tag: String(payload.tag || 'mishkat-wire').slice(0, 120),
    timestamp: String(Date.now()),
  };
  if (payload.peerId) dataMap.peerId = String(payload.peerId);
  if (payload.groupId) dataMap.groupId = String(payload.groupId);
  if (payload.callId) dataMap.callId = String(payload.callId);
  if (payload.callType) dataMap.callType = String(payload.callType);
  if (payload.iconUrl) dataMap.iconUrl = String(payload.iconUrl).slice(0, 300);

  let sent = 0;
  let failed = 0;
  const invalidTokens: string[] = [];

  await Promise.all(
    uniqueTokens.map(async (deviceToken) => {
      const messageBody = {
        message: {
          token: deviceToken,
          notification: {
            title: dataMap.title,
            body: dataMap.body,
          },
          data: dataMap,
          android: {
            priority: 'HIGH',
            ttl: isCall ? '45s' : '86400s',
            collapse_key: isCall && payload.callId ? payload.callId : dataMap.tag,
            notification: {
              channel_id: channelId,
              tag: dataMap.tag,
              sound: 'default',
              visibility: 'PUBLIC',
              notification_priority: isCall ? 'PRIORITY_MAX' : 'PRIORITY_HIGH',
              default_vibrate_timings: true,
              click_action: 'OPEN_MISKAT_WIRE',
            },
          },
        },
      };

      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(messageBody),
        });
        if (res.ok) {
          sent += 1;
        } else {
          failed += 1;
          const errJson = (await res.json().catch(() => ({}))) as {
            error?: { details?: Array<{ errorCode?: string }>; status?: string };
          };
          const code = errJson?.error?.details?.[0]?.errorCode || errJson?.error?.status || '';
          if (code === 'UNREGISTERED' || res.status === 404) {
            invalidTokens.push(deviceToken);
          }
        }
      } catch {
        failed += 1;
      }
    }),
  );

  return { configured: true, sent, failed, invalidTokens };
}
