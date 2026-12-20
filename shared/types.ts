export type BotStatus = 'online' | 'degraded' | 'offline';

export type LeadStatus = 'novo' | 'interessado' | 'qualificado' | 'cliente' | 'arquivado';

export type MessageDirection = 'in' | 'out';

export type DeliveryStatus = 'enviado' | 'entregue' | 'falhou';

export interface BotCommand {
  command: string;
  description: string;
}

export type BotOperatingMode = 'conversational_sales' | 'strict_funnel' | 'broadcast_only';

export interface BotFunnelStageConfig {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  order: number;
  messageText?: string;
  mediaUrl?: string | null;
  mediaType?: 'photo' | 'video' | 'animation' | 'none';
  mediaMode?: 'single' | 'grid' | 'none';
  mediaGrid?: Array<{
    id: string;
    url: string;
    type: 'photo' | 'video';
    position?: 'main-left' | 'top-right' | 'bottom-right' | 'auto';
    order?: number;
  }>;
  buttons?: TemplateButton[];
  delaySeconds?: number;
  templateId?: string | null;
}

export interface VipRequirements {
  requireTerms: boolean;
  requirePayment: boolean;
  singleUseLink: boolean;
}

export interface Bot {
  id: string;
  username: string;
  firstName: string;
  description: string;
  avatarUrl: string | null;
  status: BotStatus;
  canJoinGroups: boolean;
  canReadAllGroupMessages: boolean;
  supportsInlineQueries: boolean;
  webhookUrl: string | null;
  pendingUpdates: number;
  commands: BotCommand[];
  createdAt: string;
  lastSyncAt: string | null;
  lastError: string | null;
  leadsCount: number;
  chatsCount: number;
  groupsCount?: number;
  channelsCount?: number;
  language?: string;
  niche?: string;
  vipChannelId?: string | null;
  vipChannelTitle?: string | null;
  vipInviteLink?: string | null;
  vipRequirements?: VipRequirements;
  operatingMode?: BotOperatingMode;
  funnelStages?: BotFunnelStageConfig[];
  previewGroupId?: string | null;
  previewGroupTitle?: string | null;
  previewGroupInviteLink?: string | null;
  previewScheduleMode?: 'interval' | 'hours' | 'off';
  previewScheduleIntervalHours?: number;
  previewScheduleHours?: string[];
  previewAutoMedia?: boolean;
  previewLastSentAt?: string | null;
}

export interface PreviewTeaserTemplate {
  id: string;
  title: string;
  category: 'provocacao' | 'escassez' | 'enquete' | 'audio';
  body: string;
  ctaText: string;
  suggestedTag: string;
}

export interface Chat {
  id: string;
  botId: string;
  telegramChatId: string;
  title: string;
  type: 'channel' | 'supergroup' | 'group' | 'private';
  username: string | null;
  membersCount: number;
  isAdmin: boolean;
  isActive: boolean;
  createdAt: string;
  lastActivityAt: string;
}

/** Estado do lead dentro da sequência de recuperação. */
export interface LeadFollowUp {
  sequenceId: string | null;
  stepIndex: number;
  nextRunAt: string | null;
  attempts: number;
  lastSentAt: string | null;
  startedAt: string;
  stoppedReason: string | null;
}

export interface Lead {
  id: string;
  botId: string;
  telegramUserId: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  status: LeadStatus;
  sourceChatId: string | null;
  sourceChatTitle: string;
  languageCode: string | null;
  firstContactAt: string;
  lastMessageAt: string;
  lastInboundAt: string;
  lastOutboundAt: string | null;
  lastMessageText: string;
  messagesCount: number;
  notes: string;
  tags: string[];
  followUp: LeadFollowUp | null;
  createdAt: string;
  updatedAt: string;
  vipUnlocked?: boolean;
  vipUnlockedAt?: string | null;
  vipTermsAccepted?: boolean;
  trackingSource?: string | null;
  dmUnlocked?: boolean;
  dmUnlockedAt?: string | null;
}

export interface MessageLog {
  id: string;
  botId: string;
  leadId: string | null;
  chatId: string;
  direction: MessageDirection;
  text: string;
  status: DeliveryStatus;
  telegramMessageId: string | null;
  error: string | null;
  createdAt: string;
}

export type CampaignAudience = 'all' | LeadStatus;

export interface Campaign {
  id: string;
  botId: string;
  title: string;
  content: string;
  audience: CampaignAudience;
  chatIds: string[];
  /** Primeira execução (ou início da janela). */
  scheduledFor: string;
  /** Início da janela de validade (igual a scheduledFor quando não informado). */
  startsAt: string | null;
  /** Fim da janela: depois disso a campanha não roda mais. */
  endsAt: string | null;
  recurrence: 'once' | 'daily' | 'weekly';
  status: 'agendada' | 'pausada' | 'concluida';
  lastRunAt: string | null;
  lastResult: string | null;
  sentCount: number;
  failedCount: number;
  createdAt: string;
  updatedAt: string;
}

export type TemplateCategory =
  | 'abertura'
  | 'reengajamento'
  | 'oferta'
  | 'prova_social'
  | 'fechamento'
  | 'recuperacao';

export type TemplateButtonAction =
  | 'url'
  | 'callback'
  | 'buy_plan'
  | 'accept_terms'
  | 'view_plans'
  | 'accept_upsell'
  | 'decline_upsell';

export interface TemplateButton {
  text: string;
  url?: string;
  callbackData?: string;
  actionType?: TemplateButtonAction;
  planId?: string | null;
  upsellId?: string | null;
  color?: 'default' | 'green' | 'red' | 'purple' | 'amber';
  row?: number;
  order?: number;
}

export interface MessageTemplate {
  id: string;
  name: string;
  category: TemplateCategory;
  body: string;
  buttons: TemplateButton[];
  mediaUrl: string | null;
  mediaType?: 'photo' | 'video' | 'animation' | 'none';
  mediaMode?: 'single' | 'grid' | 'none';
  mediaGrid?: Array<{
    id: string;
    url: string;
    type: 'photo' | 'video';
    position?: 'main-left' | 'top-right' | 'bottom-right' | 'auto';
  }>;
  active: boolean;
  weight: number;
  /** Template de origem quando este foi criado pelo gerador de modelos. */
  variantOf: string | null;
  tags: string[];
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface FollowUpStep {
  delayMinutes: number;
  templateId: string;
}

export interface FollowUpSequence {
  id: string;
  botId: string;
  name: string;
  steps: FollowUpStep[];
  active: boolean;
  /** Produto usado para preencher {preco}, {pix} e {link} nos templates. */
  productId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  /** Hora local (0-23) a partir da qual pode enviar. */
  quietHoursStart: number;
  quietHoursEnd: number;
  maxMessagesPerLead: number;
  stopOnStatus: LeadStatus[];
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  compareAtPriceCents?: number | null;
  currency: 'BRL';
  badge?: string | null;
  durationDays?: number | null;
  benefits?: string[];
  vipAccess?: boolean;
  order?: number;
  botIds?: string[];
  pixCode: string | null;
  checkoutUrl: string | null;
  deliveryText: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type UpsellTrigger = 'after_purchase' | 'on_plan_select' | 'on_decline' | 'manual';

export interface UpsellOffer {
  id: string;
  name: string;
  title: string;
  description: string;
  trigger: UpsellTrigger;
  triggerPlanIds: string[];
  offerPlanId: string | null;
  priceCents: number;
  discountPercent: number;
  delaySeconds: number;
  messageText: string;
  mediaUrl: string | null;
  mediaType?: 'photo' | 'video' | 'animation' | 'none';
  mediaMode?: 'single' | 'grid' | 'none';
  mediaGrid?: Array<{
    id: string;
    url: string;
    type: 'photo' | 'video';
    position?: 'main-left' | 'top-right' | 'bottom-right' | 'auto';
    order?: number;
  }>;
  buttons: TemplateButton[];
  nextUpsellOnAcceptId?: string | null;
  nextUpsellOnDeclineId?: string | null;
  deliveryText: string;
  active: boolean;
  order: number;
  impressions: number;
  acceptedCount: number;
  declinedCount: number;
  revenueCents: number;
  createdAt: string;
  updatedAt: string;
}

export type PurchaseStatus = 'pendente' | 'pago' | 'cancelado' | 'reembolsado';

export type PurchaseMethod = 'pix' | 'cartao' | 'outro';

export type PaymentGatewayProvider =
  | 'syncpay'
  | 'mercadopago'
  | 'pushinpay'
  | 'asaas'
  | 'custom_pix';

export interface PaymentGatewayAttempt {
  gatewayId: string;
  gatewayName: string;
  provider: PaymentGatewayProvider;
  ok: boolean;
  error?: string;
  at: string;
}

export interface Purchase {
  id: string;
  botId: string;
  leadId: string | null;
  productId: string | null;
  upsellId?: string | null;
  isUpsell?: boolean;
  provider: PaymentGatewayProvider | 'manual';
  gatewayId?: string | null;
  gatewayName?: string | null;
  externalId: string | null;
  amountCents: number;
  currency: 'BRL';
  status: PurchaseStatus;
  method: PurchaseMethod;
  customerName: string;
  customerEmail: string;
  customerDocument: string;
  pixCode: string | null;
  checkoutUrl?: string | null;
  attempts?: PaymentGatewayAttempt[];
  createdAt: string;
  paidAt: string | null;
  refundedAt: string | null;
  deliverySentAt: string | null;
  notes: string;
}

export interface SyncPaySettings {
  clientId: string;
  /** Segredo cifrado em repouso (nunca sai para o frontend). */
  clientSecretEnc: string;
  webhookToken: string;
  enabled: boolean;
}

export interface PaymentGatewayConfig {
  id: string;
  provider: PaymentGatewayProvider;
  name: string;
  enabled: boolean;
  priority: number;
  publicKey: string;
  secretEnc: string;
  webhookToken: string;
  pixKey?: string;
  checkoutUrl?: string;
  sandbox?: boolean;
  lastTestAt?: string | null;
  lastLatencyMs?: number | null;
  lastStatus?: 'healthy' | 'error' | 'untested';
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Integrations {
  syncpay: SyncPaySettings;
  gateways: PaymentGatewayConfig[];
}

export interface PublicSyncPay {
  configured: boolean;
  enabled: boolean;
  clientId: string;
  webhookUrl: string;
}

export interface PublicPaymentGateway {
  id: string;
  provider: PaymentGatewayProvider;
  name: string;
  enabled: boolean;
  priority: number;
  role: 'primary' | 'secondary' | 'tertiary' | 'fallback';
  configured: boolean;
  publicKey: string;
  pixKey?: string;
  checkoutUrl?: string;
  sandbox?: boolean;
  webhookUrl: string;
  lastTestAt?: string | null;
  lastLatencyMs?: number | null;
  lastStatus?: 'healthy' | 'error' | 'untested';
  lastError?: string | null;
  stats: {
    totalCharges: number;
    paidCount: number;
    paidCents: number;
    conversionRate: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface PublicIntegrations {
  syncpay: PublicSyncPay;
  gateways: PublicPaymentGateway[];
  activePrimaryGatewayId: string | null;
  cron: { protected: boolean; url: string };
}

export interface Settings {
  operatorName: string;
  autoReplyEnabled: boolean;
  welcomeMessage: string;
  followUpEnabled: boolean;
  /** Fuso usado nos horários de silêncio e na exibição (ex.: America/Sao_Paulo). */
  timezone: string;
  notifyNewLeads: boolean;
  adminChatId: string;
  publicBaseUrl: string;
}

export interface SalesMetrics {
  paidCents: number;
  pendingCents: number;
  refundedCents: number;
  paidCount: number;
  pendingCount: number;
  refundedCount: number;
  last7dCents: number;
  ticketCents: number;
  conversionRate: number;
  upsellPaidCents: number;
  upsellPaidCount: number;
  upsellConversionRate: number;
}

export interface AutomationSummary {
  sequencesActive: number;
  sequencesTotal: number;
  leadsInFollowUp: number;
  dueIn24h: number;
  sentToday: number;
  stoppedToday: number;
  templatesActive: number;
  templatesTotal: number;
  nextRunAt: string | null;
}

export interface StatusCount {
  status: LeadStatus;
  count: number;
}

export interface DayCount {
  date: string;
  leads: number;
  messages: number;
}

export interface SourceCount {
  source: string;
  count: number;
}

export interface Metrics {
  totalLeads: number;
  newLeads7d: number;
  activeLeads: number;
  qualifiedLeads: number;
  totalMessages: number;
  sent7d: number;
  received7d: number;
  responseRate: number;
  statusCounts: StatusCount[];
  daily: DayCount[];
  topSources: SourceCount[];
}

export interface ServerInfo {
  now: string;
  version: string;
  storage: string;
  storageKind: 'file' | 'supabase' | 'vercel-kv' | 'memory';
  serverless: boolean;
  pollingEnabled: boolean;
  publicBaseUrl: string;
  passwordProtected: boolean;
  cronProtected: boolean;
}

export interface AppState {
  bots: Bot[];
  chats: Chat[];
  leads: Lead[];
  messages: MessageLog[];
  campaigns: Campaign[];
  templates: MessageTemplate[];
  sequences: FollowUpSequence[];
  products: Product[];
  upsells: UpsellOffer[];
  purchases: Purchase[];
  profiles: ModelProfile[];
  quizSessions?: QuizLiveSession[];
  settings: Settings;
  integrations: PublicIntegrations;
  metrics: Metrics;
  sales: SalesMetrics;
  automation: AutomationSummary;
  server: ServerInfo;
}

export interface ApiError {
  error: string;
  details?: string;
}

export interface ConnectBotInput {
  token: string;
}

export interface MediaGridItem {
  id: string;
  url: string;
  type: 'photo' | 'video';
  position?: 'main-left' | 'top-right' | 'bottom-right' | 'auto';
  order: number;
}

export interface SendMessageInput {
  botId: string;
  chatId: string;
  text: string;
  imageUrl?: string;
  mediaType?: 'photo' | 'video' | 'animation';
  mediaGrid?: MediaGridItem[];
  leadId?: string;
  buttons?: Array<{ text: string; url?: string; callbackData?: string }>;
}

export interface BroadcastInput {
  botId: string;
  text: string;
  imageUrl?: string;
  mediaType?: 'photo' | 'video' | 'animation';
  mediaGrid?: MediaGridItem[];
  audience: CampaignAudience;
  buttons?: Array<{ text: string; url?: string; callbackData?: string }>;
}

export interface CreateCampaignInput {
  botId: string;
  title: string;
  content: string;
  audience: CampaignAudience;
  chatIds?: string[];
  scheduledFor: string;
  startsAt?: string;
  endsAt?: string;
  recurrence: 'once' | 'daily' | 'weekly';
}

export interface AddChatInput {
  botId: string;
  chatId: string;
}

export interface UpdateLeadInput {
  status?: LeadStatus;
  notes?: string;
  tags?: string[];
}

export interface UpdateSettingsInput {
  operatorName?: string;
  autoReplyEnabled?: boolean;
  welcomeMessage?: string;
  followUpEnabled?: boolean;
  notifyNewLeads?: boolean;
  adminChatId?: string;
  publicBaseUrl?: string;
}

export interface CreateTemplateInput {
  name: string;
  category: TemplateCategory;
  body: string;
  buttons?: TemplateButton[];
  mediaUrl?: string | null;
  mediaType?: 'photo' | 'video' | 'animation' | 'none';
  mediaMode?: 'single' | 'grid' | 'none';
  mediaGrid?: Array<{
    id: string;
    url: string;
    type: 'photo' | 'video';
    position?: 'main-left' | 'top-right' | 'bottom-right' | 'auto';
  }>;
  weight?: number;
  active?: boolean;
  tags?: string[];
}

export interface GenerateTemplatesInput {
  brief: string;
  category: TemplateCategory;
  count: number;
  productId?: string | null;
  save?: boolean;
}

export interface CreateSequenceInput {
  botId: string;
  name: string;
  productId?: string | null;
  active?: boolean;
  steps: FollowUpStep[];
  startsAt?: string | null;
  endsAt?: string | null;
  quietHoursStart?: number;
  quietHoursEnd?: number;
  maxMessagesPerLead?: number;
  stopOnStatus?: LeadStatus[];
}

export interface CreateProductInput {
  name: string;
  description?: string;
  priceCents: number;
  compareAtPriceCents?: number | null;
  badge?: string | null;
  durationDays?: number | null;
  benefits?: string[];
  vipAccess?: boolean;
  order?: number;
  botIds?: string[];
  pixCode?: string | null;
  checkoutUrl?: string | null;
  deliveryText?: string;
  active?: boolean;
}

export interface CreateUpsellInput {
  name: string;
  title: string;
  description?: string;
  trigger: UpsellTrigger;
  triggerPlanIds?: string[];
  offerPlanId?: string | null;
  priceCents: number;
  discountPercent?: number;
  delaySeconds?: number;
  messageText: string;
  mediaUrl?: string | null;
  mediaType?: 'photo' | 'video' | 'animation' | 'none';
  mediaMode?: 'single' | 'grid' | 'none';
  mediaGrid?: Array<{
    id: string;
    url: string;
    type: 'photo' | 'video';
    position?: 'main-left' | 'top-right' | 'bottom-right' | 'auto';
    order?: number;
  }>;
  buttons?: TemplateButton[];
  nextUpsellOnAcceptId?: string | null;
  nextUpsellOnDeclineId?: string | null;
  deliveryText?: string;
  active?: boolean;
  order?: number;
}

export interface CreateGatewayInput {
  provider: PaymentGatewayProvider;
  name: string;
  enabled?: boolean;
  priority?: number;
  publicKey?: string;
  secretKey?: string;
  pixKey?: string;
  checkoutUrl?: string;
  sandbox?: boolean;
}

export interface CreateChargeInput {
  botId: string;
  leadId?: string | null;
  productId: string;
  gatewayId?: string | null;
  upsellId?: string | null;
  amountCentsOverride?: number;
  customerName?: string;
  customerEmail?: string;
  customerDocument?: string;
  customerPhone?: string;
}

export interface RegisterPurchaseInput {
  botId: string;
  leadId?: string | null;
  productId?: string | null;
  amountCents: number;
  status?: PurchaseStatus;
  method?: PurchaseMethod;
  customerName?: string;
  customerEmail?: string;
  customerDocument?: string;
  notes?: string;
  externalId?: string | null;
}

export interface ProfileSocialLinks {
  instagram?: string;
  tiktok?: string;
  telegram?: string;
  twitter?: string;
  whatsapp?: string;
}

export interface ProfileButton {
  id: string;
  title: string;
  subtitle?: string;
  url: string;
  imageUrl?: string;
  badge?: string;
  clicks: number;
  order: number;
  active: boolean;
}

export interface ModelProfileMetrics {
  views: number;
  uniqueVisitors: number;
  clicks: number;
  exits: number;
  lastViewedAt?: string | null;
}

export type ProfileGradient = 'dark-fade' | 'smooth-black' | 'violet-glow' | 'rose-glow';

export type ProfileActionTarget = 'quiz' | 'whatsapp_chat' | 'url';

export interface ProfileExtraAction {
  enabled: boolean;
  text: string;
  badge?: string;
  target: ProfileActionTarget;
  redirectUrl?: string;
}

export interface QuizOption {
  id: string;
  text: string;
  isCorrect?: boolean;
  reactionText?: string;
  points?: number;
}

export interface QuizQuestion {
  id: string;
  question: string;
  subtitle?: string;
  imageUrl?: string;
  options: QuizOption[];
  order: number;
}

export interface ModelQuizConfig {
  enabled: boolean;
  title: string;
  subtitle: string;
  coverImageUrl?: string;
  themeColor?: 'rose' | 'violet' | 'lime' | 'amber';
  showProgressBar: boolean;
  requireCorrectAnswers: boolean;
  questions: QuizQuestion[];
  completionTitle: string;
  completionSubtitle: string;
  whatsappButtonText: string;
}

export interface QuizLiveSession {
  id: string;
  profileId: string;
  slug: string;
  botId: string;
  visitorLabel: string;
  currentStep: number;
  totalSteps: number;
  progressPercent: number;
  status: 'em_andamento' | 'concluido' | 'no_chat' | 'comprou';
  answers: Array<{ questionId: string; question: string; optionText: string; isCorrect?: boolean }>;
  startedAt: string;
  updatedAt: string;
  completedAt?: string | null;
}

export type AudioFlowStage =
  | 'on_enter'
  | 'on_keyword'
  | 'after_plan_view'
  | 'on_pix_generated'
  | 'after_payment';

export interface WhatsAppAudioPreset {
  id: string;
  title: string;
  durationSec: number;
  audioUrl?: string;
  transcript: string;
  triggerStage?: AudioFlowStage;
  triggerKeywords?: string[];
  delayMs?: number;
  nextMessageText?: string;
  sendPlansAfter?: boolean;
}

export interface WhatsAppMessageTemplate {
  id: string;
  name: string;
  category: 'saudacao' | 'provocacao' | 'oferta' | 'audio' | 'fechamento';
  text: string;
  keywords: string[];
  audioPresetId?: string | null;
  sendPlans?: boolean;
  active: boolean;
}

export interface WhatsAppChatConfig {
  enabled: boolean;
  syncFromBot: boolean;
  displayName: string;
  phoneNumber: string;
  avatarUrl?: string;
  statusText: string;
  welcomeMessages: string[];
  audioPresets: WhatsAppAudioPreset[];
  spicyTemplates: WhatsAppMessageTemplate[];
  alwaysProposePlans: boolean;
  unlockChatPrompt: string;
  upsellEnabled: boolean;
  upsellId?: string | null;
  upsellHeadline?: string;
  upsellPriceCents?: number;
  upsellDelaySeconds?: number;
}

export interface ModelProfile {
  id: string;
  botId: string;
  slug: string;
  name: string;
  verified: boolean;
  handle: string;
  bio?: string;
  followersCount: string;
  bannerUrl: string;
  avatarUrl?: string;
  overlayGradient: ProfileGradient;
  socialLinks: ProfileSocialLinks;
  buttons: ProfileButton[];
  extraAction?: ProfileExtraAction;
  quiz?: ModelQuizConfig;
  whatsappChat?: WhatsAppChatConfig;
  metrics: ModelProfileMetrics;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateModelProfileInput {
  botId: string;
  slug: string;
  name: string;
  verified?: boolean;
  handle: string;
  bio?: string;
  followersCount?: string;
  bannerUrl: string;
  avatarUrl?: string;
  overlayGradient?: ProfileGradient;
  socialLinks?: ProfileSocialLinks;
  buttons?: Array<{
    id?: string;
    title: string;
    subtitle?: string;
    url: string;
    imageUrl?: string;
    badge?: string;
    clicks?: number;
    order?: number;
    active?: boolean;
  }>;
  extraAction?: ProfileExtraAction;
  quiz?: ModelQuizConfig;
  whatsappChat?: WhatsAppChatConfig;
  active?: boolean;
}
