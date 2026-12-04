import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import { generateConversationSummary, processInboundMessage } from './server/assistantEngine.ts';
import { WorkspacePhoneNumberConflictError, workspaceStore } from './server/store.ts';
import {
  BusinessProfile,
  ConversationPriority,
  CustomerProfile,
  FaqCategory,
  InternalNote,
  PersonalProfile,
  ProductItem,
} from './src/types/assistant.ts';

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

function validPhone(value: string): boolean {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, '');
  return /^\+?[0-9\s().-]+$/.test(trimmed) && digits.length >= 7 && digits.length <= 15;
}

function validateProfilePayload(value: unknown, ownerId: string): {
  personal?: PersonalProfile;
  business?: BusinessProfile;
  error?: string;
} {
  if (!value || typeof value !== 'object') return { error: 'Profile details are required.' };
  const payload = value as Record<string, unknown>;
  const personalValue = payload.personal;
  const businessValue = payload.business;
  if (!personalValue || typeof personalValue !== 'object') {
    return { error: 'Personal details are required.' };
  }
  if (!businessValue || typeof businessValue !== 'object') {
    return { error: 'Business details are required.' };
  }

  const personal = personalValue as Record<string, unknown>;
  const business = businessValue as Record<string, unknown>;
  const fullName = typeof personal.fullName === 'string' ? personal.fullName.trim() : '';
  const personalPhone = typeof personal.phone === 'string' ? personal.phone.trim() : '';
  if (fullName.length < 2 || fullName.length > 120) {
    return { error: 'Full name must be between 2 and 120 characters.' };
  }
  if (!validPhone(personalPhone)) return { error: 'Enter a valid personal phone number.' };

  const requiredTextFields: Array<[keyof BusinessProfile, string, number]> = [
    ['name', 'Business name', 120],
    ['category', 'Business category', 80],
    ['description', 'Business description', 3000],
    ['address', 'Business address', 255],
    ['city', 'City', 100],
    ['country', 'Country', 100],
    ['businessPhone', 'Business phone number', 30],
    ['businessEmail', 'Business email', 254],
    ['openingHours', 'Opening hours', 500],
    ['operatorName', 'Business operator name', 120],
    ['operatorRole', 'Operator designation', 120],
    ['whatsappNumber', 'Business WhatsApp number', 30],
  ];
  const values: Record<string, string> = {};
  for (const [key, label, maxLength] of requiredTextFields) {
    const field = business[key];
    if (typeof field !== 'string' || !field.trim() || field.trim().length > maxLength) {
      return { error: `${label} is required and must be no more than ${maxLength} characters.` };
    }
    values[key] = field.trim();
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.businessEmail)) {
    return { error: 'Enter a valid business email address.' };
  }
  if (!validPhone(values.businessPhone) || !validPhone(values.whatsappNumber)) {
    return { error: 'Enter valid business and WhatsApp phone numbers.' };
  }
  if (typeof business.offersDelivery !== 'boolean') {
    return { error: 'Confirm whether your business offers delivery.' };
  }

  const optionalText = (key: string, label: string, maxLength: number): string | undefined => {
    const field = business[key];
    if (field === undefined || field === '') return '';
    if (typeof field !== 'string' || field.trim().length > maxLength) {
      throw new Error(`${label} must be no more than ${maxLength} characters.`);
    }
    return field.trim();
  };
  let websiteUrl: string;
  let deliveryInfo: string;
  let logoUrl: string;
  let wabaId: string;
  let phoneNumberId: string;
  try {
    websiteUrl = optionalText('websiteUrl', 'Website URL', 500) || '';
    deliveryInfo = optionalText('deliveryInfo', 'Delivery information', 1000) || '';
    logoUrl = optionalText('logoUrl', 'Business logo URL', 1000) || '';
    wabaId = optionalText('wabaId', 'WhatsApp Business Account ID', 128) || '';
    phoneNumberId = optionalText('phoneNumberId', 'WhatsApp Phone Number ID', 128) || '';
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Optional business details are invalid.' };
  }
  if (business.offersDelivery && !deliveryInfo) {
    return { error: 'Add delivery information or turn off delivery for this business.' };
  }
  if (websiteUrl) {
    try {
      const url = new URL(websiteUrl);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error();
    } catch {
      return { error: 'Website URL must be a valid HTTP or HTTPS address.' };
    }
  }
  const storageBaseUrl = supabaseUrl?.replace(/\/$/, '');
  if (
    logoUrl &&
    (!storageBaseUrl ||
      !logoUrl.startsWith(`${storageBaseUrl}/storage/v1/object/public/business-logos/${ownerId}/`))
  ) {
    return { error: 'Business logo must be uploaded to this workspace’s logo storage.' };
  }

  return {
    personal: { fullName, phone: personalPhone, email: '' },
    business: {
      name: values.name,
      category: values.category,
      description: values.description,
      address: values.address,
      city: values.city,
      country: values.country,
      businessPhone: values.businessPhone,
      businessEmail: values.businessEmail,
      openingHours: values.openingHours,
      operatorName: values.operatorName,
      operatorRole: values.operatorRole,
      whatsappNumber: values.whatsappNumber,
      wabaId,
      phoneNumberId,
      logoUrl,
      tagline: '',
      websiteUrl,
      offersDelivery: business.offersDelivery,
      deliveryInfo: business.offersDelivery ? deliveryInfo : '',
      deliveryRadius: business.offersDelivery ? deliveryInfo : '',
      operatorAvatarUrl: '',
      phoneDisplay: values.businessPhone,
    },
  };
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
  mode: 'live_api' | 'not_configured';
  statusCode: number;
  detail: string;
}> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneId = workspaceStore.getRawState().business.phoneNumberId;

  if (!token || !phoneId) {
    return {
      mode: 'not_configured',
      statusCode: 503,
      detail: 'Meta WhatsApp credentials are not configured for this business; no message was sent.',
    };
  }

  const normalizedPhone = toPhone.replace(/[^\d]/g, '');
  let resp: Response;
  try {
    resp = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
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
  } catch {
    return {
      mode: 'live_api',
      statusCode: 502,
      detail: 'Could not reach the Meta WhatsApp Cloud API; no message was sent.',
    };
  }

  if (!resp.ok) {
    return {
      mode: 'live_api',
      statusCode: resp.status,
      detail: `Meta Graph API returned HTTP ${resp.status}; no message was sent.`,
    };
  }

  return {
    mode: 'live_api',
    statusCode: 200,
    detail: 'Accepted by Meta WhatsApp Cloud API v21.0.',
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
      const workspaceId = await workspaceStore.getOrCreateWorkspace(data.user.id);
      res.locals.authUser = data.user;
      await workspaceStore.runInWorkspace(workspaceId, async () => {
        const onboardingExempt =
          requestPath === '/api/onboarding' || requestPath === '/api/onboarding/complete';
        if (!onboardingExempt && !(await workspaceStore.isOnboardingComplete())) {
          res.status(403).json({ error: 'Complete your business profile before using workspace features.' });
          return;
        }
        next();
      });
    } catch (error) {
      console.error('Supabase access-token validation failed:', error);
      if (!res.headersSent) {
        const missingPermissions =
          error instanceof Error && /permission denied for (?:table|relation)/i.test(error.message);
        res.status(503).json({
          error: missingPermissions
            ? 'Workspace database permissions are missing. Apply the latest Supabase migration and try again.'
            : 'Unable to initialize your signed-in workspace right now.',
        });
      }
    }
  });

  app.get('/api/onboarding', asyncRoute(async (_req, res) => {
    const user = res.locals.authUser as { id: string; email?: string | null };
    const profile = await workspaceStore.getOnboardingProfile(user.id, user.email || '');
    res.json(profile);
  }));

  app.post('/api/onboarding/complete', asyncRoute(async (req, res) => {
    const user = res.locals.authUser as { id: string; email?: string | null };
    const parsed = validateProfilePayload(req.body, user.id);
    if (parsed.error || !parsed.personal || !parsed.business) {
      res.status(400).json({ error: parsed.error || 'Complete all required profile fields.' });
      return;
    }
    if (!user.email) {
      res.status(400).json({ error: 'A verified account email is required to complete onboarding.' });
      return;
    }

    try {
      await workspaceStore.saveOnboardingProfile(user.id, user.email, parsed.personal, parsed.business);
    } catch (error) {
      if (error instanceof WorkspacePhoneNumberConflictError) {
        res.status(409).json({ error: error.message });
        return;
      }
      throw error;
    }
    const profile = await workspaceStore.getOnboardingProfile(user.id, user.email);
    res.status(200).json({ profile, state: workspaceStore.getState() });
  }));

  app.patch('/api/profile', asyncRoute(async (req, res) => {
    const user = res.locals.authUser as { id: string; email?: string | null };
    const parsed = validateProfilePayload(req.body, user.id);
    if (parsed.error || !parsed.personal || !parsed.business) {
      res.status(400).json({ error: parsed.error || 'Complete all required profile fields.' });
      return;
    }
    if (!user.email) {
      res.status(400).json({ error: 'A verified account email is required to save this profile.' });
      return;
    }

    try {
      await workspaceStore.saveOnboardingProfile(user.id, user.email, parsed.personal, parsed.business);
    } catch (error) {
      if (error instanceof WorkspacePhoneNumberConflictError) {
        res.status(409).json({ error: error.message });
        return;
      }
      throw error;
    }
    const profile = await workspaceStore.getOnboardingProfile(user.id, user.email);
    res.json({ profile, state: workspaceStore.getState() });
  }));

  // Get full workspace state
  app.get('/api/state', (_req, res) => {
    res.json(workspaceStore.getState());
  });

  app.patch('/api/customers/:phone', asyncRoute(async (req, res) => {
    const phone = req.params.phone;
    const { note, tags } = req.body as { note?: unknown; tags?: unknown };
    if (typeof note !== 'string' || note.length > 1000) {
      res.status(400).json({ error: 'Customer notes must be 1000 characters or fewer.' });
      return;
    }
    if (
      !Array.isArray(tags) ||
      tags.length > 8 ||
      tags.some((tag) => typeof tag !== 'string' || tag.trim().length === 0 || tag.length > 32)
    ) {
      res.status(400).json({ error: 'Customer tags must contain up to 8 labels of 32 characters or fewer.' });
      return;
    }

    const raw = workspaceStore.getRawState();
    const thread = raw.threads.find((item) => item.customerPhone === phone);
    if (!thread) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }

    const profile: CustomerProfile = raw.customerProfiles.find((item) => item.phone === phone) || {
      phone,
      customerName: thread.customerName,
      note: '',
      tags: [],
      updatedAt: new Date().toISOString(),
    };
    profile.customerName = thread.customerName;
    profile.note = note.trim();
    profile.tags = [...new Set((tags as string[]).map((tag) => tag.trim()))];
    profile.updatedAt = new Date().toISOString();
    const existingIndex = raw.customerProfiles.findIndex((item) => item.phone === phone);
    if (existingIndex >= 0) raw.customerProfiles[existingIndex] = profile;
    else raw.customerProfiles.push(profile);

    await workspaceStore.commit();
    res.json({ state: workspaceStore.getState(), customer: profile });
  }));

  app.post('/api/simulator/conversations', asyncRoute(async (req, res) => {
    const { customerName, customerPhone } = req.body as {
      customerName?: unknown;
      customerPhone?: unknown;
    };
    if (typeof customerName !== 'string' || customerName.trim().length < 2 || customerName.trim().length > 120) {
      res.status(400).json({ error: 'Enter the customer name for this test conversation (2–120 characters).' });
      return;
    }
    if (typeof customerPhone !== 'string' || !validPhone(customerPhone)) {
      res.status(400).json({ error: 'Enter a valid phone number for this test conversation.' });
      return;
    }

    const raw = workspaceStore.getRawState();
    const now = new Date();
    raw.threads.push({
      id: `simulator-${crypto.randomUUID()}`,
      customerPhone: customerPhone.trim(),
      customerName: customerName.trim(),
      status: 'bot_active',
      optedOut: false,
      priority: 'normal',
      unreadCount: 0,
      internalNotes: [],
      lastCustomerMessageAt: now.toISOString(),
      windowExpiresAt: new Date(now.getTime() + 24 * 3_600_000).toISOString(),
      messages: [],
    });
    await workspaceStore.commit();
    res.status(201).json({ state: workspaceStore.getState() });
  }));

  // Reset the most recently created simulator thread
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
      if (typeof threadId !== 'string' || !threadId.startsWith('simulator-')) {
        res.status(400).json({ error: 'Start a test conversation with a customer name and phone number first.' });
        return;
      }
      if (!workspaceStore.getRawState().threads.some((thread) => thread.id === threadId)) {
        res.status(404).json({ error: 'Test conversation not found. Start a new test conversation first.' });
        return;
      }

      const result = await processInboundMessage({
        threadId,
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

      const dispatch = await dispatchWhatsAppOutbound(thread.customerPhone, messageText.trim());
      if (dispatch.statusCode >= 300) {
        raw.logs.unshift({
          id: makeId('log'),
          timestamp: new Date().toISOString(),
          direction: 'error',
          endpoint: 'Meta WhatsApp Cloud API',
          statusCode: dispatch.statusCode,
          summary: dispatch.detail,
          payloadPreview: JSON.stringify({ to: thread.customerPhone }),
        });
        await workspaceStore.commit();
        res.status(502).json({ error: dispatch.detail, state: workspaceStore.getState() });
        return;
      }

      thread.status = 'human_active';
      thread.messages.push({
        id: makeId('msg'),
        sender: 'human_agent',
        text: messageText.trim(),
        timestamp: new Date().toISOString(),
        deliveryStatus: 'sent',
      });

      raw.logs.unshift({
        id: makeId('log'),
        timestamp: new Date().toISOString(),
        direction: 'outbound',
        endpoint: 'Meta Graph API v21.0',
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

  app.patch('/api/threads/:id/metadata', asyncRoute(async (req, res) => {
    const thread = workspaceStore.getRawState().threads.find((item) => item.id === req.params.id);
    if (!thread) {
      res.status(404).json({ error: 'Conversation thread not found.' });
      return;
    }

    const { priority, assignedAgent } = req.body as {
      priority?: unknown;
      assignedAgent?: unknown;
    };
    const priorities: ConversationPriority[] = ['low', 'normal', 'high', 'urgent'];
    if (priority !== undefined && !priorities.includes(priority as ConversationPriority)) {
      res.status(400).json({ error: 'Priority must be low, normal, high, or urgent.' });
      return;
    }
    if (assignedAgent !== undefined && (typeof assignedAgent !== 'string' || assignedAgent.length > 100)) {
      res.status(400).json({ error: 'Assigned agent must be 100 characters or fewer.' });
      return;
    }

    if (priority !== undefined) thread.priority = priority as ConversationPriority;
    if (assignedAgent !== undefined) thread.assignedAgent = assignedAgent.trim() || undefined;
    await workspaceStore.commit();
    res.json({ state: workspaceStore.getState() });
  }));

  app.post('/api/threads/:id/notes', asyncRoute(async (req, res) => {
    const thread = workspaceStore.getRawState().threads.find((item) => item.id === req.params.id);
    if (!thread) {
      res.status(404).json({ error: 'Conversation thread not found.' });
      return;
    }

    const { text } = req.body as { text?: unknown };
    if (typeof text !== 'string' || !text.trim() || text.length > 2000) {
      res.status(400).json({ error: 'Internal notes must be between 1 and 2000 characters.' });
      return;
    }

    const note: InternalNote = {
      id: makeId('note'),
      author: workspaceStore.getRawState().business.operatorName,
      text: text.trim(),
      timestamp: new Date().toISOString(),
    };
    thread.internalNotes = [...(thread.internalNotes || []), note];
    await workspaceStore.commit();
    res.status(201).json({ state: workspaceStore.getState(), note });
  }));

  app.post('/api/threads/:id/read', asyncRoute(async (req, res) => {
    const thread = workspaceStore.getRawState().threads.find((item) => item.id === req.params.id);
    if (!thread) {
      res.status(404).json({ error: 'Conversation thread not found.' });
      return;
    }
    thread.unreadCount = 0;
    await workspaceStore.commit();
    res.json({ state: workspaceStore.getState() });
  }));

  app.post('/api/threads/:id/summary', asyncRoute(async (req, res) => {
    const thread = workspaceStore.getRawState().threads.find((item) => item.id === req.params.id);
    if (!thread) {
      res.status(404).json({ error: 'Conversation thread not found.' });
      return;
    }
    const summary = await generateConversationSummary(thread.id);
    thread.summary = summary;
    thread.summaryUpdatedAt = new Date().toISOString();
    await workspaceStore.commit();
    res.json({ state: workspaceStore.getState(), summary });
  }));

  // Confirm or decline an order/booking/enquiry request
  app.post('/api/requests/:id/decision', asyncRoute(async (req, res) => {
    const { id } = req.params;
    const { decision, note } = req.body as {
      decision?: 'confirmed' | 'declined';
      note?: unknown;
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
    if (!thread) {
      res.status(404).json({ error: 'Conversation thread for this request was not found.' });
      return;
    }
    if (thread?.optedOut) {
      res.status(403).json({ error: 'Cannot send confirmation message: customer opted out.' });
      return;
    }
    if (Date.now() > new Date(thread.windowExpiresAt).getTime()) {
      res.status(403).json({
        error: 'The 24-hour WhatsApp customer service window has expired. An approved message template is required.',
      });
      return;
    }

    if (note !== undefined && (typeof note !== 'string' || note.length > 1000)) {
      res.status(400).json({ error: 'Confirmation note must be 1000 characters or fewer.' });
      return;
    }
    const confirmationNote = typeof note === 'string' ? note.trim() || undefined : undefined;

    const confirmationText =
      decision === 'confirmed'
        ? `Hi ${request.customerName}, ${raw.business.operatorName} from ${raw.business.name} here. Your ${request.type} (${request.id}: ${request.summary} for ${request.requestedDate} at ${request.requestedTime}) is confirmed.${confirmationNote ? ` Note: ${confirmationNote}` : ''}`
        : `Hi ${request.customerName}, ${raw.business.operatorName} from ${raw.business.name} here. Unfortunately, we cannot fulfill ${request.id} (${request.summary}) for ${request.requestedDate} at ${request.requestedTime}.${confirmationNote ? ` Reason: ${confirmationNote}` : ' Reply here if you would like to choose another slot.'}`;

    const dispatch = await dispatchWhatsAppOutbound(thread.customerPhone, confirmationText);
    if (dispatch.statusCode >= 300) {
      raw.logs.unshift({
        id: makeId('log'),
        timestamp: new Date().toISOString(),
        direction: 'error',
        endpoint: 'Meta WhatsApp Cloud API',
        statusCode: dispatch.statusCode,
        summary: dispatch.detail,
        payloadPreview: JSON.stringify({ requestId: request.id, to: thread.customerPhone }),
      });
      await workspaceStore.commit();
      res.status(502).json({ error: dispatch.detail, state: workspaceStore.getState() });
      return;
    }

    request.status = decision;
    request.confirmedBy = raw.business.operatorName;
    request.confirmationNote = confirmationNote;
    thread.messages.push({
      id: makeId('msg'),
      sender: 'human_agent',
      text: confirmationText,
      timestamp: new Date().toISOString(),
      intent: `request_${decision}`,
      deliveryStatus: 'sent',
    });

    raw.logs.unshift({
      id: makeId('log'),
      timestamp: new Date().toISOString(),
      direction: 'outbound',
      endpoint: 'Human Request Confirmation',
      statusCode: dispatch.statusCode,
      summary: `${raw.business.operatorName} marked ${request.id} as ${decision.toUpperCase()}`,
      payloadPreview: JSON.stringify({ requestId: request.id, decision, note: request.confirmationNote }),
    });

    await workspaceStore.commit();
    res.json({ state: workspaceStore.getState() });
  }));

  // Create or update FAQs
  app.post('/api/faqs', asyncRoute(async (req, res) => {
    const { category, question, keywords, approvedAnswer, approved } = req.body as {
      category?: unknown;
      question?: unknown;
      keywords?: unknown;
      approvedAnswer?: unknown;
      approved?: unknown;
    };

    const faqCategories: FaqCategory[] = ['hours', 'products', 'delivery', 'bookings', 'allergens', 'policies'];
    if (
      typeof category !== 'string' ||
      !faqCategories.includes(category as FaqCategory) ||
      typeof question !== 'string' ||
      !question.trim() ||
      question.length > 500 ||
      typeof approvedAnswer !== 'string' ||
      !approvedAnswer.trim() ||
      approvedAnswer.length > 3000
    ) {
      res.status(400).json({ error: 'Select a FAQ category and enter a question and verified answer.' });
      return;
    }
    if (
      keywords !== undefined &&
      (!Array.isArray(keywords) ||
        keywords.length > 50 ||
        keywords.some((keyword) => typeof keyword !== 'string' || keyword.length > 80))
    ) {
      res.status(400).json({ error: 'FAQ keywords must be a list of up to 50 entries (80 characters each).' });
      return;
    }

    const raw = workspaceStore.getRawState();
    raw.faqs.unshift({
      id: makeId('faq'),
      category: category as FaqCategory,
      question: question.trim(),
      keywords: Array.isArray(keywords) ? keywords.map((keyword) => keyword.trim()).filter(Boolean) : [],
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
    const { name, category, price, unit, description, leadTime, allergens } = req.body as Record<string, unknown>;
    const productCategories: ProductItem['category'][] = ['bakery', 'roastery', 'catering', 'experience'];
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > 150 ||
      typeof category !== 'string' ||
      !productCategories.includes(category as ProductItem['category']) ||
      typeof price !== 'number' ||
      !Number.isFinite(price) ||
      price <= 0 ||
      typeof unit !== 'string' ||
      !unit.trim() ||
      unit.length > 80
    ) {
      res.status(400).json({ error: 'Enter a product name, category, positive price, and unit.' });
      return;
    }
    const optionalProductText = (value: unknown, label: string, maxLength: number): string | null => {
      if (value === undefined || value === '') return '';
      if (typeof value !== 'string' || value.length > maxLength) return null;
      return value.trim();
    };
    const cleanDescription = optionalProductText(description, 'Description', 3000);
    const cleanLeadTime = optionalProductText(leadTime, 'Lead time', 250);
    const cleanAllergens = optionalProductText(allergens, 'Allergen details', 250);
    if (cleanDescription === null || cleanLeadTime === null || cleanAllergens === null) {
      res.status(400).json({ error: 'Optional product details exceed their allowed lengths or have invalid types.' });
      return;
    }
    const raw = workspaceStore.getRawState();
    raw.products.push({
      id: makeId('prod'),
      name: name.trim(),
      category: category as ProductItem['category'],
      price,
      unit: unit.trim(),
      description: cleanDescription,
      leadTime: cleanLeadTime,
      allergens: cleanAllergens,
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

    const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN;
    if (!expectedToken) {
      res.status(503).json({ error: 'WhatsApp webhook verification is not configured.' });
      return;
    }

    if (mode === 'subscribe' && token === expectedToken && typeof challenge === 'string') {
      res.status(200).send(challenge);
      return;
    }

    res.status(403).json({ error: 'Forbidden: verify token mismatch.' });
  }));

  // Meta WhatsApp Cloud API Inbound Webhook (POST)
  app.post('/api/whatsapp/webhook', asyncRoute(async (req, res) => {
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    const sigHeader = req.header('X-Hub-Signature-256');
    const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody || Buffer.from(JSON.stringify(req.body || {}));

    if (!appSecret) {
      res.status(503).json({ error: 'WhatsApp webhook signature verification is not configured.' });
      return;
    }
    if (!verifyMetaSignature(rawBody, sigHeader, appSecret)) {
      res.status(401).json({ error: 'Invalid X-Hub-Signature-256 header.' });
      return;
    }

    const body = req.body as {
      object?: string;
      entry?: Array<{
        changes?: Array<{
          value?: {
            metadata?: { phone_number_id?: string };
            contacts?: Array<{ profile?: { name?: string }; wa_id?: string }>;
            messages?: Array<{ from?: string; type?: string; text?: { body?: string } }>;
          };
        }>;
      }>;
    };

    if (body?.object !== 'whatsapp_business_account' || !Array.isArray(body.entry)) {
      res.status(400).json({ error: 'Expected Meta whatsapp_business_account webhook payload.' });
      return;
    }

    const changes = body.entry.flatMap((entry) => entry.changes || []);
    if (
      changes.length === 0 ||
      changes.some((change) => !change.value?.metadata?.phone_number_id)
    ) {
      res.status(400).json({ error: 'WhatsApp webhook payload is missing metadata.phone_number_id.' });
      return;
    }
    const phoneNumberIds = [...new Set(changes.map((change) => change.value!.metadata!.phone_number_id!))];
    const processed: Array<{
      phone: string;
      reply?: string;
      blockedByOptOut?: boolean;
      outboundStatus?: number;
    }> = [];
    const ignoredPhoneNumberIds: string[] = [];

    for (const phoneNumberId of phoneNumberIds) {
      const workspaceId = await workspaceStore.findWorkspaceByPhoneNumberId(phoneNumberId);
      if (!workspaceId) {
        ignoredPhoneNumberIds.push(phoneNumberId);
        continue;
      }

      const workspaceChanges = changes.filter(
        (change) => change.value?.metadata?.phone_number_id === phoneNumberId
      );
      const results = await workspaceStore.runInWorkspace(workspaceId, async () => {
        const raw = workspaceStore.getRawState();
        const scopedResults: typeof processed = [];
        for (const change of workspaceChanges) {
          const value = change.value;
          const contactName = value?.contacts?.[0]?.profile?.name?.trim() || '';
          for (const msg of value?.messages || []) {
            if (msg.type !== 'text' || !msg.text?.body || !msg.from) continue;

            const formattedPhone = msg.from.startsWith('+') ? msg.from : `+${msg.from}`;
            const outcome = await processInboundMessage({
              customerPhone: formattedPhone,
              customerName: contactName,
              text: msg.text.body,
              source: 'webhook',
            });

            let outboundStatus: number | undefined;
            if (outcome.outboundMessage && !outcome.blockedByOptOut) {
              const dispatch = await dispatchWhatsAppOutbound(formattedPhone, outcome.outboundMessage.text);
              outboundStatus = dispatch.statusCode;
              outcome.outboundMessage.deliveryStatus = dispatch.statusCode < 300 ? 'sent' : 'blocked';
              if (dispatch.statusCode >= 300) {
                raw.logs.unshift({
                  id: makeId('log'),
                  timestamp: new Date().toISOString(),
                  direction: 'error',
                  endpoint: 'Meta WhatsApp Cloud API',
                  statusCode: dispatch.statusCode,
                  summary: dispatch.detail,
                  payloadPreview: JSON.stringify({ to: formattedPhone }),
                });
              }
            }

            scopedResults.push({
              phone: formattedPhone,
              reply: outcome.outboundMessage?.text,
              blockedByOptOut: outcome.blockedByOptOut,
              outboundStatus,
            });
          }
        }
        await workspaceStore.commit();
        return scopedResults;
      });
      processed.push(...results);
    }

    res.status(200).json({ received: true, processed, ignoredPhoneNumberIds });
  }));

  // Authenticated helper for testing the signed Meta webhook route
  app.post('/api/whatsapp/sandbox-test', asyncRoute(async (req, res) => {
    const { fromPhone, contactName, messageBody, simulateInvalidSignature } = req.body as {
      fromPhone?: unknown;
      contactName?: unknown;
      messageBody?: unknown;
      simulateInvalidSignature?: boolean;
    };
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    if (!appSecret) {
      res.status(503).json({ error: 'Set WHATSAPP_APP_SECRET before testing signed webhook delivery.' });
      return;
    }
    if (typeof fromPhone !== 'string' || !validPhone(fromPhone)) {
      res.status(400).json({ error: 'Enter a valid test contact phone number.' });
      return;
    }
    if (typeof contactName !== 'string' || contactName.trim().length < 2 || contactName.trim().length > 120) {
      res.status(400).json({ error: 'Enter a test contact name between 2 and 120 characters.' });
      return;
    }
    if (typeof messageBody !== 'string' || !messageBody.trim() || messageBody.length > 1000) {
      res.status(400).json({ error: 'Enter a test message between 1 and 1000 characters.' });
      return;
    }
    const contactPhone = fromPhone.replace(/[^\d]/g, '');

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
                    profile: { name: contactName.trim() },
                    wa_id: contactPhone,
                  },
                ],
                messages: [
                  {
                    from: contactPhone,
                    id: makeId('wamid'),
                    timestamp: Math.floor(Date.now() / 1000).toString(),
                    text: { body: messageBody.trim() },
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
    const sigHeader = simulateInvalidSignature
      ? 'sha256=invalid_test_signature'
      : `sha256=${crypto.createHmac('sha256', appSecret).update(payloadStr).digest('hex')}`;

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
