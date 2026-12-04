import { AsyncLocalStorage } from 'node:async_hooks';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { BusinessProfile, OnboardingProfile, PersonalProfile, WorkspaceState } from '../src/types/assistant.ts';

function minutesAgo(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * 3_600_000).toISOString();
}

export class WorkspacePhoneNumberConflictError extends Error {
  constructor() {
    super('This WhatsApp Phone Number ID is already linked to another business workspace.');
    this.name = 'WorkspacePhoneNumberConflictError';
  }
}

export function createInitialSeedState(): Omit<WorkspaceState, 'capabilities'> {
  return {
    business: {
      name: 'Kestrel Bakehouse & Roastery',
      category: 'Food & beverage',
      description: 'Artisan sourdough, single-origin roasts, and weekend tasting tables',
      logoUrl: '',
      tagline: 'Artisan sourdough, single-origin roasts, and weekend tasting tables',
      address: '418 Alder Street, Portland, OR 97205',
      city: 'Portland',
      country: 'United States',
      businessPhone: '+1 (503) 555-0194',
      businessEmail: '',
      websiteUrl: '',
      offersDelivery: true,
      deliveryInfo: 'Within 6 miles of downtown Portland ($6 flat courier fee)',
      openingHours: 'Tue–Fri 7:00 AM–4:00 PM · Sat–Sun 8:00 AM–3:00 PM (Closed Mondays)',
      deliveryRadius: 'Within 6 miles of downtown Portland ($6 flat courier fee)',
      operatorName: 'Maya Patel',
      operatorRole: 'Bakery Operations Lead',
      operatorAvatarUrl: '/src/assets/images/avatar_bakery_operator_1796119144870.jpg',
      phoneDisplay: '+1 (503) 555-0194',
      whatsappNumber: '+1 (503) 555-0194',
      wabaId: 'WABA_DEMO_94820144',
      phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '109482756392011',
    },
    products: [
      {
        id: 'prod-sourdough-box',
        name: 'Country Sourdough & Croissant Box',
        category: 'bakery',
        price: 28,
        unit: 'box (1 boule + 4 croissants)',
        description:
          '36-hour naturally leavened heritage wheat boule paired with four cultured-butter croissants.',
        leadTime: 'Same-day pickup before 1:00 PM or next-morning delivery',
        allergens: 'Wheat, gluten, cultured dairy',
        available: true,
        imageUrl: '/src/assets/images/product_sourdough_box_1796119143165.jpg',
      },
      {
        id: 'prod-coffee-roast',
        name: 'Guatemala Huehuetenango Roast',
        category: 'roastery',
        price: 19.5,
        unit: '250g whole bean bag',
        description:
          'Light-medium washed roast with floral aroma, caramel sweetness, and stone-fruit finish.',
        leadTime: 'Roasted twice weekly; ready for immediate pickup or courier',
        allergens: 'None',
        available: true,
        imageUrl: '/src/assets/images/product_coffee_roast_1796119143348.jpg',
      },
      {
        id: 'prod-pastry-platter',
        name: 'Seasonal Catering Pastry Platter',
        category: 'catering',
        price: 64,
        unit: 'platter (12 pieces)',
        description:
          'Curated board of pistachio rose tarts, cardamom knots, and toasted almond financiers.',
        leadTime: 'Requires 24-hour advance human confirmation',
        allergens: 'Wheat, dairy, eggs, pistachios, almonds',
        available: true,
        imageUrl: '/src/assets/images/product_pastry_platter_1796119142998.jpg',
      },
      {
        id: 'prod-tasting-table',
        name: 'Weekend Pour-Over & Fermentation Table',
        category: 'experience',
        price: 35,
        unit: 'per guest (60 min)',
        description:
          'Guided weekend tasting flight of two single-origin pour-overs alongside warm hearth loaves.',
        leadTime: 'Sat & Sun seatings at 9:30 AM and 11:30 AM (max 6 guests)',
        allergens: 'Wheat (gluten-free oat scones available on request)',
        available: true,
      },
    ],
    faqs: [
      {
        id: 'faq-hours',
        category: 'hours',
        question: 'What are your opening hours and location?',
        keywords: ['hours', 'open', 'close', 'opening', 'time', 'monday', 'weekend', 'address', 'location', 'where'],
        approvedAnswer:
          'We are open Tue–Fri 7:00 AM–4:00 PM and Sat–Sun 8:00 AM–3:00 PM (closed Mondays) at 418 Alder Street, Portland.',
        approved: true,
        updatedAt: minutesAgo(1440),
      },
      {
        id: 'faq-delivery',
        category: 'delivery',
        question: 'Do you offer local delivery and what is the cutoff time?',
        keywords: ['delivery', 'deliver', 'courier', 'shipping', 'cutoff', 'fee', 'zone', 'radius'],
        approvedAnswer:
          'Yes! Local bike/van courier delivery runs within 6 miles of downtown Portland for a $6 flat fee. Order requests confirmed before 3:00 PM qualify for next-morning delivery (8:30–11:00 AM).',
        approved: true,
        updatedAt: minutesAgo(960),
      },
      {
        id: 'faq-products',
        category: 'products',
        question: 'Which loaves, coffee beans, and catering boxes are available?',
        keywords: ['menu', 'products', 'bread', 'sourdough', 'croissant', 'coffee', 'beans', 'roast', 'platter', 'catering', 'price'],
        approvedAnswer:
          'Our core items are the Country Sourdough & Croissant Box ($28), Guatemala Huehuetenango 250g Roast ($19.50), Seasonal Catering Pastry Platter ($64, 12 pieces), and Weekend Pour-Over Tasting Table ($35/guest).',
        approved: true,
        updatedAt: minutesAgo(720),
      },
      {
        id: 'faq-bookings',
        category: 'bookings',
        question: 'How do weekend tasting table bookings work?',
        keywords: ['book', 'booking', 'table', 'tasting', 'reserve', 'reservation', 'workshop', 'seating', 'sat', 'sun'],
        approvedAnswer:
          'Weekend Pour-Over & Fermentation Table seatings run Saturday and Sunday at 9:30 AM and 11:30 AM ($35/guest, up to 6 guests). We collect your preferred slot via WhatsApp and our team confirms availability within 15 minutes.',
        approved: true,
        updatedAt: minutesAgo(500),
      },
      {
        id: 'faq-allergens',
        category: 'allergens',
        question: 'Do you accommodate nut-free or gluten-free requests?',
        keywords: ['allergy', 'allergen', 'gluten', 'nut', 'nuts', 'vegan', 'dairy', 'celiac'],
        approvedAnswer:
          'Standard loaves contain wheat and pastries contain dairy/tree nuts. While we offer gluten-free oat scones on request, severe allergy orders are always handed directly to our bakery lead for safe kitchen verification.',
        approved: true,
        updatedAt: minutesAgo(380),
      },
      {
        id: 'faq-payment',
        category: 'policies',
        question: 'When do I pay for an order or booking?',
        keywords: ['pay', 'payment', 'invoice', 'card', 'refund', 'cancel', 'confirm'],
        approvedAnswer:
          'No payment is taken by the automated assistant. Once our team confirms stock or table capacity, we send a secure checkout link or let you pay at pickup.',
        approved: true,
        updatedAt: minutesAgo(260),
      },
      {
        id: 'faq-wholesale-draft',
        category: 'policies',
        question: 'What are wholesale cafe minimums?',
        keywords: ['wholesale', 'cafe', 'restaurant', 'bulk', 'b2b'],
        approvedAnswer:
          'Draft: Wholesale accounts start at 15 loaves per delivery, 3x/week. (Pending manager sign-off — escalates to human handoff.)',
        approved: false,
        updatedAt: minutesAgo(90),
      },
    ],
    threads: [
      {
        id: 'thread-sim-live',
        customerPhone: '+1 (503) 555-0148',
        customerName: 'Elena Vance',
        status: 'bot_active',
        optedOut: false,
        priority: 'normal',
        unreadCount: 0,
        internalNotes: [],
        lastCustomerMessageAt: minutesAgo(12),
        windowExpiresAt: hoursFromNow(23.8),
        messages: [
          {
            id: 'msg-sim-1',
            sender: 'assistant',
            text: 'Welcome to Kestrel Bakehouse & Roastery on WhatsApp. I can answer approved FAQs about hours, menu & delivery, or collect an order or tasting table request for human confirmation. Reply STOP anytime to opt out.',
            timestamp: minutesAgo(15),
            intent: 'welcome',
            quickReplies: ['Opening hours', 'Place an order', 'Book tasting table', 'Speak to a person'],
            deliveryStatus: 'read',
          },
        ],
      },
      {
        id: 'thread-handoff-sample',
        customerPhone: '+1 (503) 555-0172',
        customerName: 'Marcus Chen',
        status: 'handoff_requested',
        handoffReason: 'Custom nut-free office catering order (24 guests) requires kitchen check',
        optedOut: false,
        priority: 'high',
        unreadCount: 1,
        internalNotes: [],
        lastCustomerMessageAt: minutesAgo(6),
        windowExpiresAt: hoursFromNow(23.9),
        messages: [
          {
            id: 'msg-mc-1',
            sender: 'customer',
            text: 'Hi! Do you deliver pastry platters to downtown Portland offices?',
            timestamp: minutesAgo(11),
            deliveryStatus: 'read',
          },
          {
            id: 'msg-mc-2',
            sender: 'assistant',
            text: 'Yes! Local bike/van courier delivery runs within 6 miles of downtown Portland for a $6 flat fee. Order requests confirmed before 3:00 PM qualify for next-morning delivery (8:30–11:00 AM).',
            timestamp: minutesAgo(10),
            intent: 'faq_delivery',
            deliveryStatus: 'read',
          },
          {
            id: 'msg-mc-3',
            sender: 'customer',
            text: 'Great — we need 2 Seasonal Catering Pastry Platters for Friday, but two guests have severe tree nut allergies. Can you make a nut-free version?',
            timestamp: minutesAgo(6),
            deliveryStatus: 'read',
          },
          {
            id: 'msg-mc-4',
            sender: 'assistant',
            text: 'Because severe allergy modifications require dedicated prep verification, I am handing this conversation directly to Maya Patel, our Bakery Operations Lead, with your full notes attached.',
            timestamp: minutesAgo(6),
            intent: 'human_handoff',
            deliveryStatus: 'read',
          },
        ],
      },
      {
        id: 'thread-booking-pending',
        customerPhone: '+1 (503) 555-0131',
        customerName: 'Priya Nair',
        status: 'bot_active',
        optedOut: false,
        priority: 'normal',
        unreadCount: 1,
        internalNotes: [],
        lastCustomerMessageAt: minutesAgo(24),
        windowExpiresAt: hoursFromNow(23.6),
        messages: [
          {
            id: 'msg-pn-1',
            sender: 'customer',
            text: 'Can I book the weekend pour-over tasting table for 4 guests this Saturday at 11:30 AM?',
            timestamp: minutesAgo(27),
            deliveryStatus: 'read',
          },
          {
            id: 'msg-pn-2',
            sender: 'assistant',
            text: 'I have logged your booking request (REQ-1041) for Weekend Pour-Over & Fermentation Table — 4 guests on Saturday at 11:30 AM. Our team will confirm seating availability shortly.',
            timestamp: minutesAgo(24),
            intent: 'booking_submitted',
            deliveryStatus: 'read',
          },
        ],
      },
    ],
    requests: [
      {
        id: 'REQ-1041',
        threadId: 'thread-booking-pending',
        type: 'booking',
        customerPhone: '+1 (503) 555-0131',
        customerName: 'Priya Nair',
        summary: 'Weekend Pour-Over & Fermentation Table',
        quantityOrGuests: '4 guests',
        fulfillment: 'dine-in',
        requestedDate: 'This Saturday',
        requestedTime: '11:30 AM',
        notes: 'One guest prefers oat milk / gluten-free scone option',
        estimatedTotal: 140,
        status: 'pending_confirmation',
        createdAt: minutesAgo(24),
      },
      {
        id: 'REQ-1039',
        threadId: 'thread-handoff-sample',
        type: 'enquiry',
        customerPhone: '+1 (503) 555-0172',
        customerName: 'Marcus Chen',
        summary: '2x Seasonal Catering Pastry Platter (Nut-Free Modification)',
        quantityOrGuests: '24 pieces (2 platters)',
        fulfillment: 'delivery',
        requestedDate: 'Friday',
        requestedTime: '9:00 AM',
        notes: 'Severe tree nut allergy for 2 office attendees — awaiting Maya confirmation',
        estimatedTotal: 134,
        status: 'pending_confirmation',
        createdAt: minutesAgo(6),
      },
    ],
    optOuts: [
      {
        phone: '+1 (503) 555-0189',
        customerName: 'Jordan Lee',
        keyword: 'STOP',
        optedOutAt: minutesAgo(420),
        active: true,
      },
    ],
    logs: [
      {
        id: 'log-1',
        timestamp: minutesAgo(24),
        direction: 'inbound',
        endpoint: 'POST /api/whatsapp/webhook',
        statusCode: 200,
        signatureValid: true,
        summary: 'Captured booking request REQ-1041 from +1 (503) 555-0131 (awaiting human confirmation)',
        payloadPreview: '{"object":"whatsapp_business_account","entry":[{"changes":[{"field":"messages"}]}]}',
      },
      {
        id: 'log-2',
        timestamp: minutesAgo(6),
        direction: 'outbound',
        endpoint: 'Human Handoff Trigger',
        statusCode: 200,
        summary: 'Escalated thread +1 (503) 555-0172 to Bakery Operations Lead (severe nut allergy keyword)',
        payloadPreview: '{"threadId":"thread-handoff-sample","handoffReason":"tree nut allergy"}',
      },
    ],
    customerProfiles: [],
  };
}

function emptyBusinessProfile(): BusinessProfile {
  return {
    name: '',
    category: '',
    description: '',
    logoUrl: '',
    tagline: '',
    address: '',
    city: '',
    country: '',
    businessPhone: '',
    businessEmail: '',
    websiteUrl: '',
    offersDelivery: false,
    deliveryInfo: '',
    openingHours: '',
    deliveryRadius: '',
    operatorName: '',
    operatorRole: '',
    operatorAvatarUrl: '',
    phoneDisplay: '',
    whatsappNumber: '',
    wabaId: '',
    phoneNumberId: '',
  };
}

function emptyWorkspaceState(): Omit<WorkspaceState, 'capabilities'> {
  return {
    business: emptyBusinessProfile(),
    products: [],
    faqs: [],
    threads: [],
    requests: [],
    optOuts: [],
    logs: [],
    customerProfiles: [],
  };
}

function normalizeStoredState(
  value: Partial<Omit<WorkspaceState, 'capabilities'>>
): Omit<WorkspaceState, 'capabilities'> {
  const empty = emptyWorkspaceState();
  return {
    ...empty,
    ...value,
    business: { ...empty.business, ...value.business },
    products: Array.isArray(value.products) ? value.products : [],
    faqs: Array.isArray(value.faqs) ? value.faqs : [],
    threads: (Array.isArray(value.threads) ? value.threads : []).map((thread) => ({
      ...thread,
      priority: thread.priority || 'normal',
      unreadCount: Number.isInteger(thread.unreadCount) ? thread.unreadCount : 0,
      internalNotes: Array.isArray(thread.internalNotes) ? thread.internalNotes : [],
    })),
    requests: Array.isArray(value.requests) ? value.requests : [],
    optOuts: Array.isArray(value.optOuts) ? value.optOuts : [],
    logs: Array.isArray(value.logs) ? value.logs : [],
    customerProfiles: Array.isArray(value.customerProfiles) ? value.customerProfiles : [],
  };
}

export class WorkspaceStore {
  private readonly workspaceContext = new AsyncLocalStorage<string>();
  private readonly states = new Map<string, Omit<WorkspaceState, 'capabilities'>>();
  private databaseClient: SupabaseClient | null = null;

  public async connectSupabase(url: string, secretKey: string): Promise<void> {
    this.databaseClient = createClient(url, secretKey, {
      auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
    });
  }

  public async getOrCreateWorkspace(userId: string): Promise<string> {
    const client = this.getDatabaseClient();
    const { data, error } = await client
      .from('workspaces')
      .select('id')
      .eq('owner_id', userId)
      .maybeSingle();
    if (error) throw new Error(`Failed to load account workspace: ${error.message}`);
    if (data?.id) return data.id;

    const { data: created, error: createError } = await client
      .from('workspaces')
      .insert({ owner_id: userId })
      .select('id')
      .single();
    if (!createError && created?.id) return created.id;

    if (createError?.code === '23505') {
      const { data: existing, error: retryError } = await client
        .from('workspaces')
        .select('id')
        .eq('owner_id', userId)
        .single();
      if (!retryError && existing?.id) return existing.id;
    }
    throw new Error(`Failed to create account workspace: ${createError?.message || 'Unknown database error'}`);
  }

  public async findWorkspaceByPhoneNumberId(phoneNumberId: string): Promise<string | null> {
    const { data, error } = await this.getDatabaseClient()
      .from('business_profiles')
      .select('workspace_id')
      .eq('phone_number_id', phoneNumberId)
      .eq('onboarding_complete', true)
      .maybeSingle();
    if (error) throw new Error(`Failed to locate WhatsApp business workspace: ${error.message}`);
    return typeof data?.workspace_id === 'string' ? data.workspace_id : null;
  }

  public async isOnboardingComplete(): Promise<boolean> {
    const { data, error } = await this.getDatabaseClient()
      .from('business_profiles')
      .select('onboarding_complete')
      .eq('workspace_id', this.getCurrentWorkspaceId())
      .maybeSingle();
    if (error) throw new Error(`Failed to verify workspace onboarding status: ${error.message}`);
    return data?.onboarding_complete === true;
  }

  public async runInWorkspace<T>(workspaceId: string, callback: () => T | Promise<T>): Promise<T> {
    return this.workspaceContext.run(workspaceId, async () => {
      await this.loadWorkspaceState(workspaceId);
      return callback();
    });
  }

  public async getOnboardingProfile(userId: string, email: string): Promise<OnboardingProfile> {
    const client = this.getDatabaseClient();
    const workspaceId = this.getCurrentWorkspaceId();
    const [{ data: personalData, error: personalError }, { data: businessData, error: businessError }] =
      await Promise.all([
        client.from('profiles').select('full_name,phone').eq('id', userId).maybeSingle(),
        client.from('business_profiles').select('*').eq('workspace_id', workspaceId).maybeSingle(),
      ]);
    if (personalError) throw new Error(`Failed to load personal profile: ${personalError.message}`);
    if (businessError) throw new Error(`Failed to load business profile: ${businessError.message}`);

    return {
      personal: {
        fullName: personalData?.full_name || '',
        email,
        phone: personalData?.phone || '',
      },
      business: businessData ? this.mapBusinessProfile(businessData as Record<string, unknown>) : null,
      completed: Boolean(businessData?.onboarding_complete),
    };
  }

  public async saveOnboardingProfile(
    userId: string,
    email: string,
    personal: PersonalProfile,
    business: BusinessProfile
  ): Promise<void> {
    const client = this.getDatabaseClient();
    const workspaceId = this.getCurrentWorkspaceId();
    const { error: personalError } = await client.from('profiles').upsert(
      {
        id: userId,
        email,
        display_name: personal.fullName,
        full_name: personal.fullName,
        phone: personal.phone,
      },
      { onConflict: 'id' }
    );
    if (personalError) throw new Error(`Failed to save personal profile: ${personalError.message}`);

    const { error: businessError } = await client.from('business_profiles').upsert(
      {
        id: workspaceId,
        workspace_id: workspaceId,
        owner_id: userId,
        name: business.name,
        category: business.category,
        description: business.description,
        logo_url: business.logoUrl || null,
        tagline: business.tagline,
        address: business.address,
        city: business.city,
        country: business.country,
        business_phone: business.businessPhone,
        business_email: business.businessEmail,
        website_url: business.websiteUrl,
        offers_delivery: business.offersDelivery,
        delivery_info: business.offersDelivery ? business.deliveryInfo : '',
        opening_hours: business.openingHours,
        delivery_radius: business.offersDelivery ? business.deliveryInfo : '',
        operator_name: business.operatorName,
        operator_role: business.operatorRole,
        operator_avatar_url: null,
        phone_display: business.businessPhone,
        whatsapp_number: business.whatsappNumber,
        waba_id: business.wabaId,
        phone_number_id: business.phoneNumberId,
        onboarding_complete: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    if (businessError?.code === '23505') throw new WorkspacePhoneNumberConflictError();
    if (businessError) throw new Error(`Failed to save business profile: ${businessError.message}`);

    this.state.business = business;
    await this.commit();
  }

  private mapBusinessProfile(row: Record<string, unknown>): BusinessProfile {
    const value = (key: string) => typeof row[key] === 'string' ? row[key] as string : '';
    return {
      name: value('name'),
      category: value('category'),
      description: value('description'),
      logoUrl: value('logo_url'),
      tagline: value('tagline'),
      address: value('address'),
      city: value('city'),
      country: value('country'),
      businessPhone: value('business_phone') || value('phone_display'),
      businessEmail: value('business_email'),
      websiteUrl: value('website_url'),
      offersDelivery: row.offers_delivery === true,
      deliveryInfo: value('delivery_info') || value('delivery_radius'),
      openingHours: value('opening_hours'),
      deliveryRadius: value('delivery_radius'),
      operatorName: value('operator_name'),
      operatorRole: value('operator_role'),
      operatorAvatarUrl: value('operator_avatar_url'),
      phoneDisplay: value('phone_display'),
      whatsappNumber: value('whatsapp_number'),
      wabaId: value('waba_id'),
      phoneNumberId: value('phone_number_id'),
    };
  }

  private async loadWorkspaceState(workspaceId: string): Promise<void> {
    if (this.states.has(workspaceId)) return;
    const client = this.getDatabaseClient();
    const { data, error } = await client
      .from('workspace_state')
      .select('state')
      .eq('workspace_id', workspaceId)
      .maybeSingle();
    if (error) throw new Error(`Failed to load workspace data: ${error.message}`);

    if (data?.state) {
      const state = data.state as Partial<Omit<WorkspaceState, 'capabilities'>>;
      if (!state.business || !Array.isArray(state.products) || !Array.isArray(state.threads)) {
        throw new Error('The saved workspace data is malformed.');
      }
      this.states.set(workspaceId, normalizeStoredState(state));
      return;
    }

    this.states.set(workspaceId, emptyWorkspaceState());
    await this.persistToSupabase();
  }

  private getDatabaseClient(): SupabaseClient {
    if (!this.databaseClient) {
      throw new Error('Supabase workspace persistence has not been initialized.');
    }
    return this.databaseClient;
  }

  private getCurrentWorkspaceId(): string {
    const workspaceId = this.workspaceContext.getStore();
    if (!workspaceId) throw new Error('No authenticated workspace context is active.');
    return workspaceId;
  }

  private get state(): Omit<WorkspaceState, 'capabilities'> {
    const state = this.states.get(this.getCurrentWorkspaceId());
    if (!state) throw new Error('Workspace state has not been initialized.');
    return state;
  }

  public getState(): WorkspaceState {
    return {
      ...this.state,
      capabilities: {
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
        whatsappVerifyTokenConfigured: Boolean(process.env.WHATSAPP_VERIFY_TOKEN),
        whatsappAppSecretConfigured: Boolean(process.env.WHATSAPP_APP_SECRET),
        whatsappAccessTokenConfigured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN),
        whatsappPhoneNumberIdConfigured: Boolean(this.state.business.phoneNumberId),
      },
    };
  }

  public getRawState(): Omit<WorkspaceState, 'capabilities'> {
    return this.state;
  }

  public async commit(): Promise<void> {
    await this.persistToSupabase();
  }

  private async persistToSupabase(): Promise<void> {
    const workspaceId = this.getCurrentWorkspaceId();
    const { error } = await this.getDatabaseClient()
      .from('workspace_state')
      .upsert(
        {
          id: workspaceId,
          workspace_id: workspaceId,
          state: this.state,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
    if (error) throw new Error(`Failed to save workspace data: ${error.message}`);
  }

  public async resetSimulatorThread(): Promise<WorkspaceState> {
    const thread = [...this.state.threads].reverse().find((item) => item.id.startsWith('simulator-'));
    if (!thread) {
      throw new Error('No simulator conversation exists yet. Start a test conversation before resetting it.');
    }
    thread.status = 'bot_active';
    thread.handoffReason = undefined;
    thread.optedOut = false;
    thread.draftFlow = undefined;
    thread.messages = [];
    thread.unreadCount = 0;
    thread.internalNotes = [];
    thread.summary = undefined;
    thread.summaryUpdatedAt = undefined;
    thread.lastCustomerMessageAt = new Date().toISOString();
    thread.windowExpiresAt = new Date(Date.now() + 24 * 3_600_000).toISOString();
    this.state.optOuts = this.state.optOuts.filter((item) => item.phone !== thread.customerPhone);
    await this.commit();
    return this.getState();
  }
}

export const workspaceStore = new WorkspaceStore();
