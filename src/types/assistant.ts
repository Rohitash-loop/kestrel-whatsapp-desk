export type RequestType = 'order' | 'booking' | 'enquiry';
export type RequestStatus = 'pending_confirmation' | 'confirmed' | 'declined';
export type ThreadStatus =
  | 'bot_active'
  | 'handoff_requested'
  | 'human_active'
  | 'opted_out'
  | 'closed';

export type MessageSender = 'customer' | 'assistant' | 'human_agent' | 'system';

export type FaqCategory =
  | 'hours'
  | 'products'
  | 'delivery'
  | 'bookings'
  | 'allergens'
  | 'policies';

export type ConversationPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface InternalNote {
  id: string;
  author: string;
  text: string;
  timestamp: string;
}

export interface CustomerProfile {
  phone: string;
  customerName: string;
  note: string;
  tags: string[];
  updatedAt: string;
}

export interface KnowledgeSource {
  id: string;
  label: string;
  type: 'faq' | 'product';
}

export interface BusinessProfile {
  name: string;
  category: string;
  description: string;
  logoUrl: string;
  tagline: string;
  address: string;
  city: string;
  country: string;
  businessPhone: string;
  businessEmail: string;
  websiteUrl: string;
  offersDelivery: boolean;
  deliveryInfo: string;
  openingHours: string;
  deliveryRadius: string;
  operatorName: string;
  operatorRole: string;
  operatorAvatarUrl: string;
  phoneDisplay: string;
  whatsappNumber: string;
  wabaId: string;
  phoneNumberId: string;
}

export interface PersonalProfile {
  fullName: string;
  email: string;
  phone: string;
}

export interface OnboardingProfile {
  personal: PersonalProfile;
  business: BusinessProfile | null;
  completed: boolean;
}

export interface ProductItem {
  id: string;
  name: string;
  category: 'bakery' | 'roastery' | 'catering' | 'experience';
  price: number;
  unit: string;
  description: string;
  leadTime: string;
  allergens: string;
  available: boolean;
  imageUrl?: string;
}

export interface FaqEntry {
  id: string;
  category: FaqCategory;
  question: string;
  keywords: string[];
  approvedAnswer: string;
  approved: boolean;
  updatedAt: string;
}

export interface DraftFlowState {
  journey: RequestType;
  step: 'select_item' | 'select_fulfillment' | 'select_schedule' | 'collect_contact' | 'review';
  selectedProductId?: string;
  selectedProductName?: string;
  quantityOrGuests?: string;
  fulfillment?: 'pickup' | 'delivery' | 'dine-in';
  requestedDate?: string;
  requestedTime?: string;
  customerName?: string;
  notes?: string;
}

export interface ConversationMessage {
  id: string;
  sender: MessageSender;
  text: string;
  timestamp: string;
  intent?: string;
  quickReplies?: string[];
  productCardId?: string;
  deliveryStatus?: 'sent' | 'delivered' | 'read' | 'blocked';
  aiConfidence?: number;
  knowledgeSources?: KnowledgeSource[];
}

export interface ConversationThread {
  id: string;
  customerPhone: string;
  customerName: string;
  status: ThreadStatus;
  handoffReason?: string;
  optedOut: boolean;
  lastCustomerMessageAt: string;
  windowExpiresAt: string;
  messages: ConversationMessage[];
  draftFlow?: DraftFlowState;
  priority?: ConversationPriority;
  assignedAgent?: string;
  unreadCount?: number;
  internalNotes?: InternalNote[];
  summary?: string;
  summaryUpdatedAt?: string;
}

export interface CustomerRequest {
  id: string;
  threadId: string;
  type: RequestType;
  customerPhone: string;
  customerName: string;
  summary: string;
  quantityOrGuests: string;
  fulfillment: 'pickup' | 'delivery' | 'dine-in';
  requestedDate: string;
  requestedTime: string;
  notes: string;
  estimatedTotal?: number;
  status: RequestStatus;
  createdAt: string;
  confirmedBy?: string;
  confirmationNote?: string;
}

export interface OptOutRecord {
  phone: string;
  customerName: string;
  keyword: string;
  optedOutAt: string;
  active: boolean;
}

export interface WebhookLogEntry {
  id: string;
  timestamp: string;
  direction: 'inbound' | 'outbound' | 'security' | 'error';
  endpoint: string;
  statusCode: number;
  signatureValid?: boolean;
  summary: string;
  payloadPreview: string;
}

export interface EnvCapabilities {
  geminiConfigured: boolean;
  whatsappVerifyTokenConfigured: boolean;
  whatsappAppSecretConfigured: boolean;
  whatsappAccessTokenConfigured: boolean;
  whatsappPhoneNumberIdConfigured: boolean;
}

export interface WorkspaceState {
  business: BusinessProfile;
  products: ProductItem[];
  faqs: FaqEntry[];
  threads: ConversationThread[];
  requests: CustomerRequest[];
  optOuts: OptOutRecord[];
  logs: WebhookLogEntry[];
  customerProfiles: CustomerProfile[];
  capabilities: EnvCapabilities;
}
