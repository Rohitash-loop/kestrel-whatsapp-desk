import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  ConversationMessage,
  ConversationThread,
  CustomerRequest,
  DraftFlowState,
  FaqEntry,
  ProductItem,
} from '../src/types/assistant.ts';
import { workspaceStore } from './store.ts';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function futureWindowIso(): string {
  return new Date(Date.now() + 24 * 3_600_000).toISOString();
}

const OPT_OUT_KEYWORDS = ['stop', 'unsubscribe', 'opt out', 'opt-out', 'cancel messages'];
const OPT_IN_KEYWORDS = ['start', 'subscribe', 'resume', 'opt in', 'opt-in'];
const HANDOFF_EXACT_KEYWORDS = [
  'human',
  'person',
  'agent',
  'representative',
  'manager',
  'speak to someone',
  'talk to someone',
  'operator',
  'staff',
  'allergy',
  'nut-free',
  'nut free',
  'severe',
  'wholesale',
  'custom cake',
];

function matchProduct(text: string, products: ProductItem[]): ProductItem | undefined {
  const lower = text.toLowerCase();
  if (lower.includes('sourdough') || lower.includes('croissant') || lower.includes('bread')) {
    return products.find((p) => p.id === 'prod-sourdough-box');
  }
  if (lower.includes('coffee') || lower.includes('bean') || lower.includes('roast') || lower.includes('guatemala')) {
    return products.find((p) => p.id === 'prod-coffee-roast');
  }
  if (lower.includes('platter') || lower.includes('catering') || lower.includes('pastry')) {
    return products.find((p) => p.id === 'prod-pastry-platter');
  }
  if (lower.includes('tasting') || lower.includes('table') || lower.includes('pour-over') || lower.includes('workshop')) {
    return products.find((p) => p.id === 'prod-tasting-table');
  }
  return products.find((p) => lower.includes(p.name.toLowerCase()));
}

function matchApprovedFaq(text: string, faqs: FaqEntry[]): FaqEntry | undefined {
  const lower = text.toLowerCase();
  let bestMatch: FaqEntry | undefined;
  let bestScore = 0;

  for (const faq of faqs) {
    if (!faq.approved) continue;
    let score = 0;
    for (const kw of faq.keywords) {
      if (lower.includes(kw.toLowerCase())) {
        score += kw.length > 5 ? 2 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestMatch = faq;
    }
  }
  return bestScore > 0 ? bestMatch : undefined;
}

async function generateGeminiFaqReply(
  customerMessage: string,
  thread: ConversationThread
): Promise<{ text: string; intent: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured in Settings > Secrets. Switch to Deterministic Approved FAQs or add a Gemini key.'
    );
  }

  const state = workspaceStore.getRawState();
  const approvedFaqs = state.faqs.filter((f) => f.approved);
  const availableProducts = state.products.filter((p) => p.available);

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const recentHistory = thread.messages
    .slice(-6)
    .map((m) => `${m.sender.toUpperCase()}: ${m.text}`)
    .join('\n');

  const systemInstruction = [
    `You are the WhatsApp Business Assistant for ${state.business.name}.`,
    `Address: ${state.business.address}. Hours: ${state.business.openingHours}. Delivery: ${state.business.deliveryRadius}.`,
    `STRICT RULES:`,
    `1. Answer ONLY using the Approved FAQs and Available Products provided below. Never invent prices, discounts, or policies.`,
    `2. Keep WhatsApp replies concise (2-4 sentences, plain text, no markdown tables).`,
    `3. Never confirm an order or booking yourself; explain that a human team member confirms requests.`,
    `4. If the question is outside approved FAQs (e.g., severe allergies, wholesale, refunds, custom requests), state clearly that you are handing off to ${state.business.operatorName}.`,
    `\nAPPROVED FAQS:\n${approvedFaqs.map((f) => `- [${f.category}] Q: ${f.question} A: ${f.approvedAnswer}`).join('\n')}`,
    `\nAVAILABLE PRODUCTS:\n${availableProducts.map((p) => `- ${p.name} ($${p.price.toFixed(2)} / ${p.unit}): ${p.description} Lead time: ${p.leadTime}. Allergens: ${p.allergens}`).join('\n')}`,
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Recent conversation:\n${recentHistory}\n\nLatest customer message: "${customerMessage}"\n\nWrite the WhatsApp assistant reply:`,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }

  return { text, intent: 'gemini_grounded_faq' };
}

function advanceGuidedJourney(
  thread: ConversationThread,
  text: string
): ConversationMessage | null {
  const state = workspaceStore.getRawState();
  const flow = thread.draftFlow;
  if (!flow) return null;

  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();

  if (lower === 'cancel' || lower === 'nevermind' || lower === 'stop flow') {
    thread.draftFlow = undefined;
    return {
      id: makeId('msg'),
      sender: 'assistant',
      text: 'No problem — I cleared that draft request. Feel free to ask about hours, products, or start an order or booking anytime.',
      timestamp: nowIso(),
      intent: 'flow_cancelled',
      quickReplies: ['Opening hours', 'Place an order', 'Book tasting table'],
      deliveryStatus: 'read',
    };
  }

  if (flow.step === 'select_item') {
    const matched = matchProduct(trimmed, state.products);
    if (!matched) {
      return {
        id: makeId('msg'),
        sender: 'assistant',
        text: 'Please pick an item from our menu to include in your request, or tap one of the options below:',
        timestamp: nowIso(),
        intent: 'journey_select_item',
        quickReplies: state.products.filter((p) => p.available).map((p) => p.name),
        deliveryStatus: 'read',
      };
    }

    flow.selectedProductId = matched.id;
    flow.selectedProductName = matched.name;

    if (flow.journey === 'booking') {
      flow.fulfillment = 'dine-in';
      flow.step = 'select_schedule';
      return {
        id: makeId('msg'),
        sender: 'assistant',
        text: `Great choice — ${matched.name} ($${matched.price.toFixed(2)} ${matched.unit}). How many guests and which seating would you like? (e.g., "2 guests, Saturday 9:30 AM")`,
        timestamp: nowIso(),
        intent: 'booking_schedule',
        productCardId: matched.id,
        quickReplies: ['2 guests · Sat 9:30 AM', '4 guests · Sat 11:30 AM', '2 guests · Sun 9:30 AM'],
        deliveryStatus: 'read',
      };
    }

    flow.step = 'select_fulfillment';
    return {
      id: makeId('msg'),
      sender: 'assistant',
      text: `Got it: ${matched.name} ($${matched.price.toFixed(2)}). Would you like Bakery Pickup (418 Alder St) or Local Courier Delivery ($6)?`,
      timestamp: nowIso(),
      intent: 'order_fulfillment',
      productCardId: matched.id,
      quickReplies: ['Bakery Pickup', 'Local Delivery ($6)'],
      deliveryStatus: 'read',
    };
  }

  if (flow.step === 'select_fulfillment') {
    if (lower.includes('deliver')) {
      flow.fulfillment = 'delivery';
    } else if (lower.includes('pickup') || lower.includes('pick up')) {
      flow.fulfillment = 'pickup';
    } else {
      return {
        id: makeId('msg'),
        sender: 'assistant',
        text: 'Please let me know whether you prefer Bakery Pickup or Local Delivery ($6 within 6 miles).',
        timestamp: nowIso(),
        intent: 'order_fulfillment_retry',
        quickReplies: ['Bakery Pickup', 'Local Delivery ($6)'],
        deliveryStatus: 'read',
      };
    }

    flow.step = 'select_schedule';
    return {
      id: makeId('msg'),
      sender: 'assistant',
      text: `Perfect — ${flow.fulfillment === 'delivery' ? 'Local Delivery' : 'Bakery Pickup'}. What quantity and preferred day/time should I request? (e.g., "1 box, tomorrow 9:00 AM")`,
      timestamp: nowIso(),
      intent: 'order_schedule',
      quickReplies: ['1 unit · Tomorrow 9:00 AM', '2 units · Friday 10:00 AM', '1 unit · Saturday 8:30 AM'],
      deliveryStatus: 'read',
    };
  }

  if (flow.step === 'select_schedule') {
    const qtyMatch = trimmed.match(/(\d+\s*(?:guests?|boxes?|bags?|platters?|units?)?)/i);
    flow.quantityOrGuests = qtyMatch ? qtyMatch[1].trim() : flow.journey === 'booking' ? '2 guests' : '1 unit';

    if (lower.includes('sun')) flow.requestedDate = 'This Sunday';
    else if (lower.includes('sat')) flow.requestedDate = 'This Saturday';
    else if (lower.includes('fri')) flow.requestedDate = 'This Friday';
    else if (lower.includes('tomorrow')) flow.requestedDate = 'Tomorrow';
    else flow.requestedDate = 'Next available day';

    const timeMatch = trimmed.match(/(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i);
    flow.requestedTime = timeMatch ? timeMatch[1].toUpperCase() : flow.journey === 'booking' ? '9:30 AM' : '9:00 AM';

    flow.step = 'collect_contact';
    return {
      id: makeId('msg'),
      sender: 'assistant',
      text: `Almost done! What name should we put on this ${flow.journey} request, and do you have any dietary or delivery notes? (Or reply "Confirm with ${thread.customerName}")`,
      timestamp: nowIso(),
      intent: 'collect_contact',
      quickReplies: [
        `Confirm with ${thread.customerName}, no notes`,
        `${thread.customerName} — leave at front desk`,
      ],
      deliveryStatus: 'read',
    };
  }

  if (flow.step === 'collect_contact') {
    flow.customerName = thread.customerName;
    flow.notes = lower.includes('no notes') ? 'None' : trimmed;

    const product = state.products.find((p) => p.id === flow.selectedProductId);
    const numericQty = parseInt(flow.quantityOrGuests || '1', 10) || 1;
    const baseTotal = product ? product.price * numericQty : undefined;
    const deliveryFee = flow.fulfillment === 'delivery' ? 6 : 0;
    const estimatedTotal = baseTotal !== undefined ? baseTotal + deliveryFee : undefined;

    const requestId = `REQ-${Math.floor(1042 + Math.random() * 8900)}`;
    const newReq: CustomerRequest = {
      id: requestId,
      threadId: thread.id,
      type: flow.journey,
      customerPhone: thread.customerPhone,
      customerName: flow.customerName,
      summary: flow.selectedProductName || 'Custom Request',
      quantityOrGuests: flow.quantityOrGuests || '1 unit',
      fulfillment: flow.fulfillment || 'pickup',
      requestedDate: flow.requestedDate || 'Tomorrow',
      requestedTime: flow.requestedTime || '9:00 AM',
      notes: flow.notes,
      estimatedTotal,
      status: 'pending_confirmation',
      createdAt: nowIso(),
    };

    state.requests.unshift(newReq);
    thread.draftFlow = undefined;

    state.logs.unshift({
      id: makeId('log'),
      timestamp: nowIso(),
      direction: 'inbound',
      endpoint: 'Guided Journey Capture',
      statusCode: 201,
      summary: `Created ${newReq.type} ${requestId} (${newReq.summary}) awaiting human confirmation`,
      payloadPreview: JSON.stringify({
        requestId,
        type: newReq.type,
        status: newReq.status,
        estimatedTotal,
      }),
    });

    return {
      id: makeId('msg'),
      sender: 'assistant',
      text: `Request ${requestId} is logged for human confirmation:\n• ${newReq.summary} (${newReq.quantityOrGuests})\n• ${newReq.fulfillment.toUpperCase()} · ${newReq.requestedDate} at ${newReq.requestedTime}\n• Est. total: ${estimatedTotal ? `$${estimatedTotal.toFixed(2)}` : 'TBD'}\nOur team will verify capacity and message you back shortly.`,
      timestamp: nowIso(),
      intent: `${flow.journey}_submitted`,
      quickReplies: ['Opening hours', 'Speak to a person'],
      deliveryStatus: 'read',
    };
  }

  return null;
}

export async function processInboundMessage(params: {
  threadId?: string;
  customerPhone?: string;
  customerName?: string;
  text: string;
  source: 'simulator' | 'webhook';
  useAi?: boolean;
}): Promise<{
  thread: ConversationThread;
  outboundMessage?: ConversationMessage;
  blockedByOptOut?: boolean;
}> {
  const state = workspaceStore.getRawState();
  const cleanText = params.text.trim();
  const lower = cleanText.toLowerCase();

  let thread: ConversationThread | undefined;
  if (params.threadId) {
    thread = state.threads.find((t) => t.id === params.threadId);
  }
  if (!thread && params.customerPhone) {
    thread = state.threads.find((t) => t.customerPhone === params.customerPhone);
  }
  if (!thread) {
    thread = {
      id: makeId('thread'),
      customerPhone: params.customerPhone || '+1 (503) 555-0199',
      customerName: params.customerName || 'WhatsApp Customer',
      status: 'bot_active',
      optedOut: false,
      lastCustomerMessageAt: nowIso(),
      windowExpiresAt: futureWindowIso(),
      messages: [],
    };
    state.threads.unshift(thread);
  }

  thread.lastCustomerMessageAt = nowIso();
  thread.windowExpiresAt = futureWindowIso();

  const inboundMsg: ConversationMessage = {
    id: makeId('msg'),
    sender: 'customer',
    text: cleanText,
    timestamp: nowIso(),
    deliveryStatus: 'read',
  };
  thread.messages.push(inboundMsg);

  // 1. Check Opt-In if currently opted out
  const existingOptOut = state.optOuts.find((o) => o.phone === thread!.customerPhone && o.active);
  if (thread.optedOut || existingOptOut) {
    if (OPT_IN_KEYWORDS.some((kw) => lower === kw || lower.startsWith(kw + ' '))) {
      thread.optedOut = false;
      thread.status = 'bot_active';
      if (existingOptOut) existingOptOut.active = false;

      const reply: ConversationMessage = {
        id: makeId('msg'),
        sender: 'assistant',
        text: 'Welcome back! You have opted back in to Kestrel Bakehouse & Roastery WhatsApp updates. How can I help you today?',
        timestamp: nowIso(),
        intent: 'opt_in_confirmed',
        quickReplies: ['Opening hours', 'Place an order', 'Book tasting table'],
        deliveryStatus: 'read',
      };
      thread.messages.push(reply);
      state.logs.unshift({
        id: makeId('log'),
        timestamp: nowIso(),
        direction: 'inbound',
        endpoint: params.source === 'webhook' ? 'POST /api/whatsapp/webhook' : 'Simulator',
        statusCode: 200,
        summary: `Customer ${thread.customerPhone} re-opted in via "${cleanText}"`,
        payloadPreview: JSON.stringify({ phone: thread.customerPhone, action: 'OPT_IN' }),
      });
      await workspaceStore.commit();
      return { thread, outboundMessage: reply };
    }

    // Strictly suppress replies to opted-out users
    state.logs.unshift({
      id: makeId('log'),
      timestamp: nowIso(),
      direction: 'security',
      endpoint: params.source === 'webhook' ? 'POST /api/whatsapp/webhook' : 'Simulator',
      statusCode: 204,
      summary: `Suppressed automated reply to opted-out contact ${thread.customerPhone} (WhatsApp consent policy)`,
      payloadPreview: JSON.stringify({ phone: thread.customerPhone, reason: 'OPTED_OUT' }),
    });
    await workspaceStore.commit();
    return { thread, blockedByOptOut: true };
  }

  // 2. Check Opt-Out keywords
  if (OPT_OUT_KEYWORDS.some((kw) => lower === kw || lower === `${kw}.`)) {
    thread.optedOut = true;
    thread.status = 'opted_out';
    thread.draftFlow = undefined;

    state.optOuts.unshift({
      phone: thread.customerPhone,
      customerName: thread.customerName,
      keyword: cleanText.toUpperCase(),
      optedOutAt: nowIso(),
      active: true,
    });

    const reply: ConversationMessage = {
      id: makeId('msg'),
      sender: 'system',
      text: 'You have been unsubscribed from Kestrel Bakehouse WhatsApp messages. No further automated or promotional messages will be sent. Reply START anytime to opt back in.',
      timestamp: nowIso(),
      intent: 'opt_out_confirmed',
      deliveryStatus: 'delivered',
    };
    thread.messages.push(reply);

    state.logs.unshift({
      id: makeId('log'),
      timestamp: nowIso(),
      direction: 'security',
      endpoint: params.source === 'webhook' ? 'POST /api/whatsapp/webhook' : 'Simulator',
      statusCode: 200,
      summary: `Opt-out recorded for ${thread.customerPhone} via keyword "${cleanText}"`,
      payloadPreview: JSON.stringify({ phone: thread.customerPhone, keyword: cleanText }),
    });

    await workspaceStore.commit();
    return { thread, outboundMessage: reply };
  }

  // 3. Check if already in Human Active mode
  if (thread.status === 'human_active' || thread.status === 'handoff_requested') {
    const sysNote: ConversationMessage = {
      id: makeId('msg'),
      sender: 'system',
      text: `${state.business.operatorName} has been notified of your message in the live inbox and will reply shortly.`,
      timestamp: nowIso(),
      intent: 'human_queue_note',
      deliveryStatus: 'delivered',
    };
    thread.messages.push(sysNote);
    await workspaceStore.commit();
    return { thread, outboundMessage: sysNote };
  }

  // 4. Check Human Handoff triggers
  if (HANDOFF_EXACT_KEYWORDS.some((kw) => lower.includes(kw))) {
    thread.status = 'handoff_requested';
    thread.handoffReason = `Customer message triggered handoff: "${cleanText.slice(0, 72)}"`;
    thread.draftFlow = undefined;

    const handoffMsg: ConversationMessage = {
      id: makeId('msg'),
      sender: 'assistant',
      text: `I am connecting you directly with ${state.business.operatorName} (${state.business.operatorRole}) now and passing along your conversation transcript. A team member will respond here shortly.`,
      timestamp: nowIso(),
      intent: 'human_handoff',
      deliveryStatus: 'read',
    };
    thread.messages.push(handoffMsg);

    state.logs.unshift({
      id: makeId('log'),
      timestamp: nowIso(),
      direction: 'outbound',
      endpoint: 'Human Handoff Trigger',
      statusCode: 200,
      summary: `Handed off ${thread.customerPhone} to human inbox (${thread.handoffReason})`,
      payloadPreview: JSON.stringify({ threadId: thread.id, status: thread.status }),
    });

    await workspaceStore.commit();
    return { thread, outboundMessage: handoffMsg };
  }

  // 5. Continue active guided journey if in progress
  if (thread.draftFlow) {
    const stepReply = advanceGuidedJourney(thread, cleanText);
    if (stepReply) {
      thread.messages.push(stepReply);
      await workspaceStore.commit();
      return { thread, outboundMessage: stepReply };
    }
  }

  // 6. Start a new Order, Booking, or Enquiry journey
  if (
    lower.includes('place an order') ||
    lower.includes('order a') ||
    lower.includes('buy ') ||
    lower === 'order' ||
    lower.includes('want to order')
  ) {
    const flow: DraftFlowState = {
      journey: 'order',
      step: 'select_item',
    };
    thread.draftFlow = flow;

    // Check if customer already named a product in the same sentence
    const directProduct = matchProduct(cleanText, state.products);
    if (directProduct) {
      const stepReply = advanceGuidedJourney(thread, cleanText);
      if (stepReply) {
        thread.messages.push(stepReply);
        await workspaceStore.commit();
        return { thread, outboundMessage: stepReply };
      }
    }

    const reply: ConversationMessage = {
      id: makeId('msg'),
      sender: 'assistant',
      text: 'I can collect an order request for human confirmation. Which item would you like to order?',
      timestamp: nowIso(),
      intent: 'order_start',
      quickReplies: state.products
        .filter((p) => p.available && p.category !== 'experience')
        .map((p) => p.name),
      deliveryStatus: 'read',
    };
    thread.messages.push(reply);
    await workspaceStore.commit();
    return { thread, outboundMessage: reply };
  }

  if (
    lower.includes('book') ||
    lower.includes('tasting table') ||
    lower.includes('reserve') ||
    lower.includes('reservation')
  ) {
    thread.draftFlow = {
      journey: 'booking',
      step: 'select_item',
    };
    const stepReply = advanceGuidedJourney(thread, 'Weekend Pour-Over & Fermentation Table');
    if (stepReply) {
      thread.messages.push(stepReply);
      await workspaceStore.commit();
      return { thread, outboundMessage: stepReply };
    }
  }

  // 7. Optional Gemini Grounded AI mode (throws explicitly on missing/failed key per skill rules)
  if (params.useAi) {
    const aiReply = await generateGeminiFaqReply(cleanText, thread);
    const replyMsg: ConversationMessage = {
      id: makeId('msg'),
      sender: 'assistant',
      text: aiReply.text,
      timestamp: nowIso(),
      intent: aiReply.intent,
      quickReplies: ['Place an order', 'Book tasting table', 'Speak to a person'],
      deliveryStatus: 'read',
    };
    thread.messages.push(replyMsg);
    await workspaceStore.commit();
    return { thread, outboundMessage: replyMsg };
  }

  // 8. Deterministic Approved FAQ & Product Info matching
  const matchedProduct = matchProduct(cleanText, state.products);
  if (
    matchedProduct &&
    (lower.includes('how much') ||
      lower.includes('price') ||
      lower.includes('tell me about') ||
      lower.includes('available') ||
      lower.includes('what is'))
  ) {
    const replyMsg: ConversationMessage = {
      id: makeId('msg'),
      sender: 'assistant',
      text: `${matchedProduct.name} is $${matchedProduct.price.toFixed(2)} (${matchedProduct.unit}). ${matchedProduct.description} Lead time: ${matchedProduct.leadTime}. Allergens: ${matchedProduct.allergens}.`,
      timestamp: nowIso(),
      intent: 'product_info',
      productCardId: matchedProduct.id,
      quickReplies: [
        matchedProduct.category === 'experience' ? 'Book tasting table' : `Order ${matchedProduct.name}`,
        'Opening hours',
        'Speak to a person',
      ],
      deliveryStatus: 'read',
    };
    thread.messages.push(replyMsg);
    await workspaceStore.commit();
    return { thread, outboundMessage: replyMsg };
  }

  const matchedFaq = matchApprovedFaq(cleanText, state.faqs);
  if (matchedFaq) {
    const replyMsg: ConversationMessage = {
      id: makeId('msg'),
      sender: 'assistant',
      text: matchedFaq.approvedAnswer,
      timestamp: nowIso(),
      intent: `faq_${matchedFaq.category}`,
      quickReplies: ['Place an order', 'Book tasting table', 'Delivery info', 'Speak to a person'],
      deliveryStatus: 'read',
    };
    thread.messages.push(replyMsg);
    await workspaceStore.commit();
    return { thread, outboundMessage: replyMsg };
  }

  // 9. Unmatched query -> polite fallback offering approved topics or human handoff
  const fallbackMsg: ConversationMessage = {
    id: makeId('msg'),
    sender: 'assistant',
    text: 'I only reply from approved Kestrel Bakehouse FAQs and cannot guess on unapproved questions. Would you like to check our hours, place an order, book a tasting table, or speak directly with Maya Patel?',
    timestamp: nowIso(),
    intent: 'unmatched_offer_handoff',
    quickReplies: ['Opening hours', 'Place an order', 'Book tasting table', 'Speak to a person'],
    deliveryStatus: 'read',
  };
  thread.messages.push(fallbackMsg);
  await workspaceStore.commit();
  return { thread, outboundMessage: fallbackMsg };
}
