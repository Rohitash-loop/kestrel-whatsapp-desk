import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import { processInboundMessage } from './server/assistantEngine.ts';
import { workspaceStore } from './server/store.ts';
import { FaqCategory, ProductItem } from './src/types/assistant.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabasePublishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY;
const authClient = supabaseUrl && supabasePublishableKey
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
    })
  : null;

function asyncRoute(
  handler: (req: express.Request, res: express.Response) => Promise<void>
): express.RequestHandler {
  return (req, res, next) => {
    void handler(req, res).catch(next);
  };
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function verifyMetaSignature(rawBody: Buffer, signatureHeader: string | undefined, appSecret: string): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const providedHex = signatureHeader.slice('sha256='.length);
  const expectedHex = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');

  const providedBuf = Buffer.from(providedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

async function dispatchWhatsAppOutbound(toPhone: string, bodyText: string): Promise<{
  mode: 'live_api' | 'sandbox';
  statusCode: number;
  detail: string;
}> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!token || !phoneId) {
    return {
      mode: 'sandbox',
      statusCode: 200,
      detail: 'Dispatched via local Test Sandbox (set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID for Meta Graph API)',
    };
  }

  const normalizedPhone = toPhone.replace(/[^\d]/g, '');
  const resp = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: normalizedPhone,
      type: 'text',
      text: { body: bodyText },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    return {
      mode: 'live_api',
      statusCode: resp.status,
      detail: `Meta Graph API returned ${resp.status}: ${errText.slice(0, 180)}`,
    };
  }

  return {
    mode: 'live_api',
    statusCode: 200,
    detail: 'Delivered to Meta WhatsApp Cloud API v21.0',
  };
}

export async function createApiApp() {
  if (!supabaseUrl || !supabasePublishableKey || !supabaseSecretKey) {
    throw new Error('Set VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, and SUPABASE_SECRET_KEY before starting the server.');
  }
  await workspaceStore.connectSupabase(supabaseUrl, supabaseSecretKey);

  const app = express();

  // Capture raw body for HMAC-SHA256 webhook signature verification
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'kestrel-whatsapp-desk' });
  });

  app.use('/api', async (req, res, next) => {
    const requestPath = req.originalUrl.split('?')[0];
    if (requestPath === '/api/health' || requestPath === '/api/whatsapp/webhook') {
      next();
      return;
    }

    if (!authClient) {
      res.status(503).json({ error: 'Supabase authentication is not configured on the server.' });
      return;
    }

    const authorization = req.get('authorization');
    const accessToken = authorization?.startsWith('Bearer ')
      ? authorization.slice('Bearer '.length)
      : '';
    if (!accessToken) {
      res.status(401).json({ error: 'A valid signed-in session is required.' });
      return;
    }

    try {
      const { data, error } = await authClient.auth.getUser(accessToken);
      if (error || !data.user) {
        res.status(401).json({ error: 'Your sign-in session is invalid or expired.' });
        return;
      }
      next();
    } catch (error) {
      console.error('Supabase access-token validation failed:', error);
      res.status(503).json({ error: 'Unable to validate your sign-in session right now.' });
    }
  });

  // Get full workspace state
  app.get('/api/state', (_req, res) => {
    res.json(workspaceStore.getState());
  });

  // Reset simulator thread
  app.post('/api/simulator/reset', asyncRoute(async (_req, res) => {
    const state = await workspaceStore.resetSimulatorThread();
    res.json(state);
  }));

  // Simulator inbound message
  app.post('/api/simulator/message', asyncRoute(async (req, res) => {
    try {
      const { threadId, text, useAi } = req.body as {
        threadId?: string;
        text?: string;
        useAi?: boolean;
      };

      if (typeof text !== 'string' || text.trim().length === 0 || text.length > 1000) {
        res.status(400).json({ error: 'Message text must be between 1 and 1000 characters.' });
        return;
      }

      const result = await processInboundMessage({
        threadId: threadId || 'thread-sim-live',
        text,
        source: 'simulator',
        useAi: Boolean(useAi),
      });

      res.json({
        state: workspaceStore.getState(),
        result,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Assistant processing error';
      const raw = workspaceStore.getRawState();
      raw.logs.unshift({
        id: makeId('log'),
        timestamp: new Date().toISOString(),
        direction: 'error',
        endpoint: 'POST /api/simulator/message',
        statusCode: 500,
        summary: message,
        payloadPreview: JSON.stringify({ error: message }),
      });
      try {
        await workspaceStore.commit();
      } catch (persistError) {
        console.error('Failed to persist simulator error state:', persistError);
      }
      res.status(500).json({ error: message, state: workspaceStore.getState() });
    }
  }));

  // Human handoff takeover, return to bot, or human agent reply
  app.post('/api/threads/:id/handoff', asyncRoute(async (req, res) => {
    const { id } = req.params;
    const { action, messageText } = req.body as {
      action?: 'takeover' | 'return_to_bot' | 'reply';
      messageText?: string;
    };

    const raw = workspaceStore.getRawState();
    const thread = raw.threads.find((t) => t.id === id);
    if (!thread) {
      res.status(404).json({ error: 'Conversation thread not found.' });
      return;
    }

    if (thread.optedOut) {
      raw.logs.unshift({
        id: makeId('log'),
        timestamp: new Date().toISOString(),
        direction: 'security',
        endpoint: `POST /api/threads/${id}/handoff`,
        statusCode: 403,
        summary: `Blocked human reply to opted-out contact ${thread.customerPhone}`,
        payloadPreview: JSON.stringify({ threadId: id, reason: 'OPTED_OUT' }),
      });
      await workspaceStore.commit();
      res.status(403).json({
        error: 'Contact has opted out (STOP). Sending outbound messages is blocked by WhatsApp consent policy.',
        state: workspaceStore.getState(),
      });
      return;
    }

    if (action === 'takeover') {
      thread.status = 'human_active';
      thread.messages.push({
        id: makeId('msg'),
        sender: 'system',
        text: `${raw.business.operatorName} (${raw.business.operatorRole}) joined the conversation.`,
        timestamp: new Date().toISOString(),
        deliveryStatus: 'delivered',
      });
    } else if (action === 'return_to_bot') {
      thread.status = 'bot_active';
      thread.handoffReason = undefined;
      thread.messages.push({
        id: makeId('msg'),
        sender: 'system',
        text: `${raw.business.operatorName} handed the conversation back to the automated FAQ assistant.`,
        timestamp: new Date().toISOString(),
        deliveryStatus: 'delivered',
      });
    } else if (action === 'reply') {
      if (typeof messageText !== 'string' || messageText.trim().length === 0 || messageText.length > 1200) {
        res.status(400).json({ error: 'Reply text must be between 1 and 1200 characters.' });
        return;
      }

      // Enforce 24-hour customer service window
      if (Date.now() > new Date(thread.windowExpiresAt).getTime()) {
        res.status(403).json({
          error: '24-hour WhatsApp customer service window has expired. Only an approved utility template may be sent.',
        });
        return;
      }

      thread.status = 'human_active';
      const dispatch = await dispatchWhatsAppOutbound(thread.customerPhone, messageText.trim());
      thread.messages.push({
        id: makeId('msg'),
        sender: 'human_agent',
        text: messageText.trim(),
        timestamp: new Date().toISOString(),
        deliveryStatus: 'read',
      });

      raw.logs.unshift({
        id: makeId('log'),
        timestamp: new Date().toISOString(),
        direction: 'outbound',
        endpoint: dispatch.mode === 'live_api' ? 'Meta Graph API v21.0' : 'Test Sandbox Dispatch',
        statusCode: dispatch.statusCode,
        summary: `Human agent reply to ${thread.customerPhone}: ${dispatch.detail}`,
        payloadPreview: JSON.stringify({ to: thread.customerPhone, sender: raw.business.operatorName }),
      });
    } else {
      res.status(400).json({ error: 'Invalid handoff action.' });
      return;
    }

    await workspaceStore.commit();
    res.json({ state: workspaceStore.getState() });
  }));

  // Confirm or decline an order/booking/enquiry request
  app.post('/api/requests/:id/decision', asyncRoute(async (req, res) => {
    const { id } = req.params;
    const { decision, note } = req.body as {
      decision?: 'confirmed' | 'declined';
      note?: string;
    };

    if (decision !== 'confirmed' && decision !== 'declined') {
      res.status(400).json({ error: 'Decision must be confirmed or declined.' });
      return;
    }

    const raw = workspaceStore.getRawState();
    const request = raw.requests.find((r) => r.id === id);
    if (!request) {
      res.status(404).json({ error: 'Customer request not found.' });
      return;
    }

    const thread = raw.threads.find((t) => t.id === request.threadId);
    if (thread?.optedOut) {
      res.status(403).json({ error: 'Cannot send confirmation message: customer opted out.' });
      return;
    }

    request.status = decision;
    request.confirmedBy = raw.business.operatorName;
    request.confirmationNote = note?.trim() || undefined;

    if (thread) {
      const confirmationText =
        decision === 'confirmed'
          ? `Hi ${request.customerName}, ${raw.business.operatorName} here from Kestrel Bakehouse! Your ${request.type} (${request.id}: ${request.summary} for ${request.requestedDate} at ${request.requestedTime}) is CONFIRMED.${request.confirmationNote ? ` Note: ${request.confirmationNote}` : ''}`
          : `Hi ${request.customerName}, ${raw.business.operatorName} here from Kestrel Bakehouse. Unfortunately we cannot fulfill ${request.id} (${request.summary}) for ${request.requestedDate} at ${request.requestedTime}.${request.confirmationNote ? ` Reason: ${request.confirmationNote}` : ' Reply here if you would like to choose another slot.'}`;

      await dispatchWhatsAppOutbound(thread.customerPhone, confirmationText);

      thread.messages.push({
        id: makeId('msg'),
        sender: 'human_agent',
        text: confirmationText,
        timestamp: new Date().toISOString(),
        intent: `request_${decision}`,
        deliveryStatus: 'read',
      });
    }

    raw.logs.unshift({
      id: makeId('log'),
      timestamp: new Date().toISOString(),
      direction: 'outbound',
      endpoint: 'Human Request Confirmation',
      statusCode: 200,
      summary: `${raw.business.operatorName} marked ${request.id} as ${decision.toUpperCase()}`,
      payloadPreview: JSON.stringify({ requestId: request.id, decision, note: request.confirmationNote }),
    });

    await workspaceStore.commit();
    res.json({ state: workspaceStore.getState() });
  }));

  // Create or update FAQs
  app.post('/api/faqs', asyncRoute(async (req, res) => {
    const { category, question, keywords, approvedAnswer, approved } = req.body as {
      category?: FaqCategory;
      question?: string;
      keywords?: string[];
      approvedAnswer?: string;
      approved?: boolean;
    };

    if (!question?.trim() || !approvedAnswer?.trim()) {
      res.status(400).json({ error: 'Question and approved answer are required.' });
      return;
    }

    const raw = workspaceStore.getRawState();
    raw.faqs.unshift({
      id: makeId('faq'),
      category: category || 'policies',
      question: question.trim(),
      keywords: Array.isArray(keywords) && keywords.length > 0 ? keywords : question.toLowerCase().split(/\s+/).filter((w) => w.length > 3),
      approvedAnswer: approvedAnswer.trim(),
      approved: Boolean(approved),
      updatedAt: new Date().toISOString(),
    });

    await workspaceStore.commit();
    res.status(201).json({ state: workspaceStore.getState() });
  }));

  app.patch('/api/faqs/:id', asyncRoute(async (req, res) => {
    const { id } = req.params;
    const { approved, approvedAnswer, question } = req.body as {
      approved?: boolean;
      approvedAnswer?: string;
      question?: string;
    };

    const raw = workspaceStore.getRawState();
    const faq = raw.faqs.find((f) => f.id === id);
    if (!faq) {
      res.status(404).json({ error: 'FAQ not found.' });
      return;
    }

    if (typeof approved === 'boolean') faq.approved = approved;
    if (typeof approvedAnswer === 'string' && approvedAnswer.trim()) faq.approvedAnswer = approvedAnswer.trim();
    if (typeof question === 'string' && question.trim()) faq.question = question.trim();
    faq.updatedAt = new Date().toISOString();

    await workspaceStore.commit();
    res.json({ state: workspaceStore.getState() });
  }));

  // Add or toggle product availability
  app.post('/api/products', asyncRoute(async (req, res) => {
    const { name, category, price, unit, description, leadTime, allergens } = req.body as Partial<ProductItem>;
    if (!name?.trim() || typeof price !== 'number' || price <= 0) {
      res.status(400).json({ error: 'Valid product name and positive price are required.' });
      return;
    }
    const raw = workspaceStore.getRawState();
    raw.products.push({
      id: makeId('prod'),
      name: name.trim(),
      category: category || 'bakery',
      price,
      unit: unit?.trim() || 'each',
      description: description?.trim() || 'Freshly prepared to order.',
      leadTime: leadTime?.trim() || 'Same-day pickup',
      allergens: allergens?.trim() || 'Ask staff for allergen details',
      available: true,
    });
    await workspaceStore.commit();
    res.status(201).json({ state: workspaceStore.getState() });
  }));

  app.patch('/api/products/:id', asyncRoute(async (req, res) => {
    const { id } = req.params;
    const { available } = req.body as { available?: boolean };
    const raw = workspaceStore.getRawState();
    const prod = raw.products.find((p) => p.id === id);
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    if (typeof available === 'boolean') prod.available = available;
    await workspaceStore.commit();
    res.json({ state: workspaceStore.getState() });
  }));

  // Meta WhatsApp Cloud API Webhook Verification (GET)
  app.get('/api/whatsapp/webhook', asyncRoute(async (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN || 'kestrel-sandbox-verify';
    const raw = workspaceStore.getRawState();

    if (mode === 'subscribe' && token === expectedToken && typeof challenge === 'string') {
      raw.logs.unshift({
        id: makeId('log'),
        timestamp: new Date().toISOString(),
        direction: 'security',
        endpoint: 'GET /api/whatsapp/webhook',
        statusCode: 200,
        signatureValid: true,
        summary: 'Meta WhatsApp Cloud API webhook verification challenge succeeded',
        payloadPreview: JSON.stringify({ mode, challengeLength: challenge.length }),
      });
      await workspaceStore.commit();
      res.status(200).send(challenge);
      return;
    }

    raw.logs.unshift({
      id: makeId('log'),
      timestamp: new Date().toISOString(),
      direction: 'error',
      endpoint: 'GET /api/whatsapp/webhook',
      statusCode: 403,
      signatureValid: false,
      summary: 'Rejected webhook verification challenge (invalid verify_token or hub.mode)',
      payloadPreview: JSON.stringify({ mode }),
    });
    await workspaceStore.commit();
    res.status(403).json({ error: 'Forbidden: verify token mismatch.' });
  }));

  // Meta WhatsApp Cloud API Inbound Webhook (POST)
  app.post('/api/whatsapp/webhook', asyncRoute(async (req, res) => {
    const raw = workspaceStore.getRawState();
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    const sigHeader = req.header('X-Hub-Signature-256');
    const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody || Buffer.from(JSON.stringify(req.body || {}));

    // Verify HMAC-SHA256 signature if WHATSAPP_APP_SECRET is configured, or if a signature header is explicitly sent in sandbox test
    if (appSecret) {
      const valid = verifyMetaSignature(rawBody, sigHeader, appSecret);
      if (!valid) {
        raw.logs.unshift({
          id: makeId('log'),
          timestamp: new Date().toISOString(),
          direction: 'error',
          endpoint: 'POST /api/whatsapp/webhook',
          statusCode: 401,
          signatureValid: false,
          summary: 'Rejected inbound webhook: X-Hub-Signature-256 HMAC verification failed',
          payloadPreview: JSON.stringify({ hasSignatureHeader: Boolean(sigHeader) }),
        });
        await workspaceStore.commit();
        res.status(401).json({ error: 'Invalid X-Hub-Signature-256 header.' });
        return;
      }
    } else if (sigHeader === 'sha256=invalid_test_signature') {
      raw.logs.unshift({
        id: makeId('log'),
        timestamp: new Date().toISOString(),
        direction: 'error',
        endpoint: 'POST /api/whatsapp/webhook',
        statusCode: 401,
        signatureValid: false,
        summary: 'Sandbox test: Rejected malformed X-Hub-Signature-256 HMAC header',
        payloadPreview: JSON.stringify({ signatureHeader: sigHeader }),
      });
      await workspaceStore.commit();
      res.status(401).json({ error: 'Invalid X-Hub-Signature-256 header.' });
      return;
    }

    const body = req.body as {
      object?: string;
      entry?: Array<{
        changes?: Array<{
          value?: {
            contacts?: Array<{ profile?: { name?: string }; wa_id?: string }>;
            messages?: Array<{ from?: string; type?: string; text?: { body?: string } }>;
          };
        }>;
      }>;
    };

    if (body?.object !== 'whatsapp_business_account' || !Array.isArray(body.entry)) {
      raw.logs.unshift({
        id: makeId('log'),
        timestamp: new Date().toISOString(),
        direction: 'error',
        endpoint: 'POST /api/whatsapp/webhook',
        statusCode: 400,
        summary: 'Malformed Meta WhatsApp Cloud API payload (expected whatsapp_business_account object)',
        payloadPreview: JSON.stringify(body).slice(0, 200),
      });
      await workspaceStore.commit();
      res.status(400).json({ error: 'Expected Meta whatsapp_business_account webhook payload.' });
      return;
    }

    const processed: Array<{ phone: string; reply?: string; blockedByOptOut?: boolean }> = [];

    for (const entry of body.entry) {
      for (const change of entry.changes || []) {
        const value = change.value;
        const contactName = value?.contacts?.[0]?.profile?.name || 'WhatsApp Webhook User';
        for (const msg of value?.messages || []) {
          if (msg.type === 'text' && msg.text?.body && msg.from) {
            const formattedPhone = msg.from.startsWith('+') ? msg.from : `+${msg.from}`;
            const outcome = await processInboundMessage({
              customerPhone: formattedPhone,
              customerName: contactName,
              text: msg.text.body,
              source: 'webhook',
            });

            if (outcome.outboundMessage && !outcome.blockedByOptOut) {
              await dispatchWhatsAppOutbound(formattedPhone, outcome.outboundMessage.text);
            }

            raw.logs.unshift({
              id: makeId('log'),
              timestamp: new Date().toISOString(),
              direction: 'inbound',
              endpoint: 'POST /api/whatsapp/webhook',
              statusCode: 200,
              signatureValid: true,
              summary: `Processed Cloud API message from ${formattedPhone} (${outcome.thread.status})`,
              payloadPreview: JSON.stringify({ from: formattedPhone, body: msg.text.body.slice(0, 80) }),
            });

            processed.push({
              phone: formattedPhone,
              reply: outcome.outboundMessage?.text,
              blockedByOptOut: outcome.blockedByOptOut,
            });
          }
        }
      }
    }

    await workspaceStore.commit();
    res.status(200).json({ received: true, processed });
  }));

  // Sandbox Webhook Tester helper (signs payload server-side if WHATSAPP_APP_SECRET exists)
  app.post('/api/whatsapp/sandbox-test', asyncRoute(async (req, res) => {
    const { fromPhone, contactName, messageBody, simulateInvalidSignature } = req.body as {
      fromPhone?: string;
      contactName?: string;
      messageBody?: string;
      simulateInvalidSignature?: boolean;
    };

    const payload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: workspaceStore.getRawState().business.wabaId,
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                metadata: {
                  display_phone_number: workspaceStore.getRawState().business.phoneDisplay,
                  phone_number_id: workspaceStore.getRawState().business.phoneNumberId,
                },
                contacts: [
                  {
                    profile: { name: contactName?.trim() || 'Sandbox Tester' },
                    wa_id: (fromPhone || '15035550164').replace(/[^\d]/g, ''),
                  },
                ],
                messages: [
                  {
                    from: (fromPhone || '15035550164').replace(/[^\d]/g, ''),
                    id: makeId('wamid'),
                    timestamp: Math.floor(Date.now() / 1000).toString(),
                    text: { body: messageBody?.trim() || 'What are your opening hours?' },
                    type: 'text',
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const payloadStr = JSON.stringify(payload);
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    let sigHeader = 'sha256=sandbox_unsigned';
    if (simulateInvalidSignature) {
      sigHeader = 'sha256=invalid_test_signature';
    } else if (appSecret) {
      sigHeader = `sha256=${crypto.createHmac('sha256', appSecret).update(payloadStr).digest('hex')}`;
    }

    const internalResp = await fetch(`http://127.0.0.1:${PORT}/api/whatsapp/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': sigHeader,
      },
      body: payloadStr,
    });

    const data = await internalResp.json();
    res.status(internalResp.status).json({
      httpStatus: internalResp.status,
      signatureHeaderSent: sigHeader,
      requestPayload: payload,
      responseBody: data,
      state: workspaceStore.getState(),
    });
  }));

  app.use('/api', (error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled API request error:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'The request could not be completed.' });
    }
  });

  return app;
}

async function startServer() {
  const app = await createApiApp();

  // Vite middleware in development, static dist in production
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist/index.html'));
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve('dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve('dist/index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kestrel WhatsApp Desk listening on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.VERCEL !== '1') {
  startServer().catch((error: unknown) => {
    console.error('Failed to start Kestrel WhatsApp Desk:', error);
    process.exitCode = 1;
  });
}
