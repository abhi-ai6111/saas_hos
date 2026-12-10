import { db } from '../db/firebaseClient.js';

export interface NotificationPayload {
  tenantId: string;
  channel: 'WHATSAPP' | 'OTP_SMS';
  recipientPhone: string;
  template: string;
  message: string;
  metadata?: Record<string, unknown>;
}

function isSafeOutboundHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === 'metadata.google.internal'
    ) {
      return false;
    }
    // Block private/link-local IPv4 ranges (127/8, 10/8, 169.254/16, 172.16-31/12, 192.168/16, 100.64-127/10)
    const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4Match) {
      const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127)
      ) {
        return false;
      }
    }
    // Block IPv6 link-local / unique-local
    if (host.includes(':') && /^(fe80:|fc|fd|::ffff:127\.|::ffff:10\.|::ffff:169\.254\.)/i.test(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Dispatches WhatsApp 1-Hour Queue Alerts and 6-digit Patient Vault OTPs.
 * Uses WHATSAPP_API_URL + WHATSAPP_API_TOKEN in production, and falls back
 * cleanly to structured console logging + Firestore notification log in Zero-Config Local Dev.
 */
export async function sendNotification(payload: NotificationPayload): Promise<{
  delivered: boolean;
  provider: 'whatsapp-api' | 'local-console-emulator';
  notificationId: string;
}> {
  const notificationId = `notif-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const apiUrl = process.env.WHATSAPP_API_URL?.trim();
  const apiToken = process.env.WHATSAPP_API_TOKEN?.trim();

  let provider: 'whatsapp-api' | 'local-console-emulator' = 'local-console-emulator';

  if (apiUrl && apiToken && isSafeOutboundHttpsUrl(apiUrl)) {
    try {
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiToken}`,
        },
        body: JSON.stringify({
          to: payload.recipientPhone,
          template: payload.template,
          message: payload.message,
        }),
      });
      if (res.ok) {
        provider = 'whatsapp-api';
      }
    } catch (err) {
      console.warn('[MedOS Notify] Upstream WhatsApp API unreachable, falling back to local log:', err);
    }
  }

  if (provider === 'local-console-emulator') {
    console.log(
      `[MedOS ${payload.channel} -> ${payload.recipientPhone}] (${payload.template}): ${payload.message}`
    );
  }

  await db.setDoc(`tenants/${payload.tenantId}/notifications`, notificationId, {
    id: notificationId,
    channel: payload.channel,
    template: payload.template,
    message: payload.message,
    provider,
    createdAt: new Date().toISOString(),
    ...(payload.metadata || {}),
  });

  return { delivered: true, provider, notificationId };
}
