import type {
  AddChatInput,
  AppState,
  BroadcastInput,
  Campaign,
  CreateCampaignInput,
  CreateChargeInput,
  CreateGatewayInput,
  CreateProductInput,
  CreateSequenceInput,
  CreateTemplateInput,
  CreateUpsellInput,
  FollowUpSequence,
  GenerateTemplatesInput,
  Lead,
  MessageTemplate,
  ModelProfile,
  CreateModelProfileInput,
  ProfileButton,
  Product,
  PublicIntegrations,
  Purchase,
  RegisterPurchaseInput,
  SendMessageInput,
  Settings,
  UpdateLeadInput,
  UpdateSettingsInput,
  UpsellOffer,
} from '@shared/types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Falha na requisição (${response.status}).`;
    throw new ApiError(message, response.status);
  }
  return data as T;
}

function post<T>(url: string, body?: unknown): Promise<T> {
  return request<T>(url, { method: 'POST', body: JSON.stringify(body || {}) });
}

function patch<T>(url: string, body: unknown): Promise<T> {
  return request<T>(url, { method: 'PATCH', body: JSON.stringify(body) });
}

function remove<T>(url: string): Promise<T> {
  return request<T>(url, { method: 'DELETE' });
}

export const api = {
  authStatus: () =>
    request<{ passwordProtected: boolean; authenticated: boolean }>('/api/auth/status'),
  login: (password: string) => post<{ ok: boolean }>('/api/auth/login', { password }),
  logout: () => post<{ ok: boolean }>('/api/auth/logout'),
  state: () => request<AppState>('/api/state'),
  connectBot: (token: string, options?: { language?: string; niche?: string }) =>
    post<{ ok: boolean; bot: AppState['bots'][number] }>('/api/bots', { token, ...options }),
  updateBot: (
    id: string,
    data: {
      language?: string;
      niche?: string;
      vipChannelId?: string | null;
      vipChannelTitle?: string | null;
      vipInviteLink?: string | null;
      vipRequirements?: {
        requireTerms: boolean;
        requirePayment: boolean;
        singleUseLink: boolean;
      };
      operatingMode?: import('@shared/types').BotOperatingMode;
      funnelStages?: import('@shared/types').BotFunnelStageConfig[];
      previewGroupId?: string | null;
      previewGroupTitle?: string | null;
      previewGroupInviteLink?: string | null;
      previewScheduleMode?: 'interval' | 'hours' | 'off';
      previewScheduleIntervalHours?: number;
      previewScheduleHours?: string[];
      previewAutoMedia?: boolean;
    }
  ) =>
    request<{ ok: boolean; bot?: AppState['bots'][number] }>(`/api/bots/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
      headers: { 'Content-Type': 'application/json' },
    }),
  validateVipChannel: (id: string, channelId: string) =>
    post<{
      ok: boolean;
      channel: {
        id: string;
        title: string;
        username: string | null;
        type: string;
        membersCount: number;
        isAdmin: boolean;
        inviteLink: string | null;
      };
    }>(`/api/bots/${id}/vip-channel/validate`, { channelId }),
  validatePreviewGroup: (id: string, groupId: string) =>
    post<{
      ok: boolean;
      group: {
        id: string;
        title: string;
        username: string | null;
        type: string;
        membersCount: number;
        isAdmin: boolean;
        inviteLink: string | null;
      };
    }>(`/api/bots/${id}/preview-group/validate`, { groupId }),
  sendPreviewTeaserNow: (id: string, templateId?: string) =>
    post<{ ok: boolean; messageId?: string }>(`/api/bots/${id}/preview-group/send-now`, { templateId }),
  getPreviewTemplates: () =>
    request<{ ok: boolean; templates: import('@shared/types').PreviewTeaserTemplate[] }>('/api/preview-templates'),
  refreshBot: (id: string) => post<{ ok: boolean; latencyMs: number }>(`/api/bots/${id}/refresh`),
  deleteBot: (id: string) => request<{ ok: boolean }>(`/api/bots/${id}`, { method: 'DELETE' }),
  syncBot: (id: string) =>
    post<{ ok: boolean; processed: number; leads: number; state: AppState }>(`/api/bots/${id}/sync`),
  syncAll: () =>
    post<{ ok: boolean; results: Array<{ botId: string; username: string; processed: number; leads: number; error?: string }>; state: AppState }>(
      '/api/bots/sync-all'
    ),
  setWebhook: (id: string, publicBaseUrl?: string) =>
    post<{ ok: boolean; webhookUrl: string }>(`/api/bots/${id}/webhook`, { publicBaseUrl }),
  removeWebhook: (id: string) =>
    request<{ ok: boolean }>(`/api/bots/${id}/webhook`, { method: 'DELETE' }),
  installCommands: (id: string) =>
    post<{ ok: boolean; commands: Array<{ command: string; description: string }> }>(
      `/api/bots/${id}/commands`,
      {}
    ),
  addChat: (input: AddChatInput) =>
    post<{ ok: boolean; chat: AppState['chats'][number]; warning: string | null }>('/api/chats', input),
  deleteChat: (id: string) => request<{ ok: boolean }>(`/api/chats/${id}`, { method: 'DELETE' }),
  updateLead: (id: string, input: UpdateLeadInput) =>
    patch<{ ok: boolean; lead: Lead }>(`/api/leads/${id}`, input),
  deleteLead: (id: string) => request<{ ok: boolean }>(`/api/leads/${id}`, { method: 'DELETE' }),
  startLeadFollowUp: (id: string, sequenceId?: string) =>
    patch<{ ok: boolean; lead: Lead }>(`/api/leads/${id}/followup`, {
      action: 'start',
      sequenceId,
    }),
  stopLeadFollowUp: (id: string) =>
    patch<{ ok: boolean; lead: Lead }>(`/api/leads/${id}/followup`, { action: 'stop' }),
  uploadMedia: (input: { filename: string; dataUrl: string; mediaType?: 'photo' | 'video' | 'animation' | 'audio' }) =>
    post<{ ok: boolean; url: string; fullUrl: string; dataUrl?: string; filename: string; size: number; mediaType: 'photo' | 'video' | 'animation' | 'audio' }>(
      '/api/upload',
      input
    ),
  sendMessage: (input: SendMessageInput) =>
    post<{ ok: boolean; messageId?: string; error?: string }>('/api/messages/send', input),
  broadcast: (input: BroadcastInput) =>
    post<{ ok: boolean; total: number; sent: number; failed: number; errors: string[] }>(
      '/api/messages/broadcast',
      input
    ),
  createCampaign: (input: CreateCampaignInput) =>
    post<{ ok: boolean; campaign: Campaign }>('/api/campaigns', input),
  updateCampaign: (
    id: string,
    input: { status?: 'agendada' | 'pausada'; scheduledFor?: string; endsAt?: string | null }
  ) => patch<{ ok: boolean; campaign: Campaign }>(`/api/campaigns/${id}`, input),
  deleteCampaign: (id: string) =>
    request<{ ok: boolean }>(`/api/campaigns/${id}`, { method: 'DELETE' }),
  runCampaign: (id: string) =>
    post<{ ok: boolean; sent: number; failed: number; state: AppState }>(
      `/api/campaigns/${id}/run`
    ),
  updateSettings: (input: UpdateSettingsInput) =>
    patch<{ ok: boolean; settings: Settings }>('/api/settings', input),

  // ---------- Templates ----------
  createTemplate: (input: CreateTemplateInput) =>
    post<{ ok: boolean; template: MessageTemplate }>('/api/templates', input),
  updateTemplate: (id: string, input: Partial<CreateTemplateInput>) =>
    patch<{ ok: boolean; template: MessageTemplate }>(`/api/templates/${id}`, input),
  deleteTemplate: (id: string) => remove<{ ok: boolean }>(`/api/templates/${id}`),
  previewTemplate: (input: {
    body: string;
    leadId?: string | null;
    productId?: string | null;
    botId?: string | null;
  }) => post<{ ok: boolean; text: string }>('/api/templates/preview', input),
  generateTemplates: (input: GenerateTemplatesInput) =>
    post<{
      ok: boolean;
      variants: Array<{ name: string; body: string; category: string }>;
      created: MessageTemplate[];
      saved: boolean;
    }>('/api/templates/generate', input),

  // ---------- Sequências ----------
  createSequence: (input: CreateSequenceInput) =>
    post<{ ok: boolean; sequence: FollowUpSequence }>('/api/sequences', input),
  updateSequence: (id: string, input: Partial<CreateSequenceInput>) =>
    patch<{ ok: boolean; sequence: FollowUpSequence }>(`/api/sequences/${id}`, input),
  deleteSequence: (id: string) => remove<{ ok: boolean }>(`/api/sequences/${id}`),
  previewSequence: (id: string) =>
    post<{ ok: boolean; previews: Array<{ delayMinutes: number; templateName: string; text: string }> }>(
      `/api/sequences/${id}/preview`,
      {}
    ),

  // ---------- Produtos ----------
  createProduct: (input: CreateProductInput) =>
    post<{ ok: boolean; product: Product }>('/api/products', input),
  updateProduct: (id: string, input: Partial<CreateProductInput>) =>
    patch<{ ok: boolean; product: Product }>(`/api/products/${id}`, input),
  deleteProduct: (id: string) => remove<{ ok: boolean }>(`/api/products/${id}`),

  // ---------- Vendas ----------
  createCharge: (input: CreateChargeInput) =>
    post<{
      ok: boolean;
      purchase: Purchase;
      pixCode: string;
      checkoutUrl?: string | null;
      gatewayName?: string;
      amount: string;
      warning?: string;
    }>('/api/charges', input),
  createPurchase: (input: RegisterPurchaseInput) =>
    post<{ ok: boolean; purchase: Purchase }>('/api/purchases', input),
  updatePurchase: (id: string, input: { status?: Purchase['status']; notes?: string }) =>
    patch<{ ok: boolean; purchase: Purchase; delivered?: boolean; deliveryError?: string }>(
      `/api/purchases/${id}`,
      input
    ),
  reconcilePurchase: (id: string) =>
    post<{ ok: boolean; purchase: Purchase }>(`/api/purchases/${id}/reconcile`, {}),
  deliverPurchase: (id: string) =>
    post<{ ok: boolean }>(`/api/purchases/${id}/deliver`, {}),

  // ---------- Gateways Multi-Provedor ----------
  createGateway: (input: CreateGatewayInput) =>
    post<{ ok: boolean; integrations: PublicIntegrations }>('/api/gateways', input),
  updateGateway: (id: string, input: Partial<CreateGatewayInput>) =>
    patch<{ ok: boolean; integrations: PublicIntegrations }>(`/api/gateways/${id}`, input),
  reorderGateways: (orderedIds: string[]) =>
    post<{ ok: boolean; integrations: PublicIntegrations }>('/api/gateways/reorder', { orderedIds }),
  testGateway: (id: string) =>
    post<{ ok: boolean; latencyMs: number; message: string; integrations: PublicIntegrations }>(
      `/api/gateways/${id}/test`,
      {}
    ),
  rotateGatewayWebhook: (id: string) =>
    post<{ ok: boolean; webhookUrl: string; integrations: PublicIntegrations }>(
      `/api/gateways/${id}/rotate-webhook`,
      {}
    ),
  deleteGateway: (id: string) =>
    remove<{ ok: boolean; integrations: PublicIntegrations }>(`/api/gateways/${id}`),

  // ---------- Upsells & Fluxos ----------
  createUpsell: (input: CreateUpsellInput) =>
    post<{ ok: boolean; upsell: UpsellOffer }>('/api/upsells', input),
  updateUpsell: (id: string, input: Partial<CreateUpsellInput>) =>
    patch<{ ok: boolean; upsell: UpsellOffer }>(`/api/upsells/${id}`, input),
  deleteUpsell: (id: string) => remove<{ ok: boolean }>(`/api/upsells/${id}`),
  sendUpsell: (id: string, botId: string, leadId: string) =>
    post<{ ok: boolean }>(`/api/upsells/${id}/send`, { botId, leadId }),

  // ---------- Integrações ----------
  saveSyncPay: (input: { clientId?: string; clientSecret?: string; enabled?: boolean }) =>
    post<{ ok: boolean; integrations: PublicIntegrations }>('/api/integrations/syncpay', input),
  testSyncPay: () => post<{ ok: boolean; latencyMs: number }>('/api/integrations/syncpay/test', {}),
  rotateSyncPayWebhook: () =>
    post<{ ok: boolean; webhookUrl: string; integrations: PublicIntegrations }>(
      '/api/integrations/syncpay/rotate-webhook',
      {}
    ),

  runAutomation: () =>
    post<{
      ok: boolean;
      campaigns: { executed: number; sent: number; failed: number; expired: number };
      followUps: { sent: number; failed: number; stopped: number; rescheduled: number; skipped: string | null };
      ms: number;
      automation: AppState['automation'];
    }>('/api/automation/run', {}),

  clearData: (confirm: string) => post<{ ok: boolean }>('/api/data/clear', { confirm }),

  // ---------- Perfis e Bio Links das Modelos (/p/:slug) ----------
  createProfile: (input: CreateModelProfileInput) =>
    post<{ ok: boolean; profile: ModelProfile }>('/api/profiles', input),
  updateProfile: (id: string, input: Partial<CreateModelProfileInput>) =>
    patch<{ ok: boolean; profile: ModelProfile }>(`/api/profiles/${id}`, input),
  deleteProfile: (id: string) => remove<{ ok: boolean }>(`/api/profiles/${id}`),
  getPublicProfile: (slug: string, isUnique?: boolean, sessionId?: string) => {
    const params = new URLSearchParams();
    if (isUnique) params.set('unique', '1');
    if (sessionId) params.set('sessionId', sessionId);
    const qs = params.toString();
    return request<{
      ok: boolean;
      profile: ModelProfile;
      leadToken?: string;
      botInfo?: { id: string; firstName: string; username: string; avatarUrl: string | null } | null;
      plans?: Product[];
      upsell?: UpsellOffer | null;
    }>(`/api/public/profiles/${slug}${qs ? `?${qs}` : ''}`);
  },
  trackQuizProgress: (
    slug: string,
    input: {
      sessionId: string;
      leadToken?: string;
      visitorLabel?: string;
      currentStep: number;
      totalSteps: number;
      status: 'em_andamento' | 'concluido' | 'no_chat' | 'comprou';
      answer?: { questionId: string; question: string; optionText: string; isCorrect?: boolean };
    }
  ) => post<{ ok: boolean }>(`/api/public/profiles/${slug}/quiz-progress`, input),
  sendProfileChat: (
    slug: string,
    input: { sessionId: string; leadToken?: string; message: string; historyCount?: number }
  ) =>
    post<{
      ok: boolean;
      replies: Array<{
        type: 'text' | 'audio' | 'plans';
        text?: string;
        audioPreset?: { id: string; title: string; durationSec: number; audioUrl?: string; transcript: string };
        delayMs?: number;
      }>;
    }>(`/api/public/profiles/${slug}/chat`, input),
  createProfileCharge: (
    slug: string,
    input: {
      productId: string;
      upsellId?: string | null;
      amountCentsOverride?: number;
      sessionId?: string;
      leadToken?: string;
      customerName?: string;
    }
  ) =>
    post<{
      ok: boolean;
      purchase: Purchase;
      pixCode: string;
      checkoutUrl?: string | null;
      gatewayName: string;
      amount: string;
      audioPreset?: { id: string; title: string; durationSec: number; audioUrl?: string; transcript: string } | null;
    }>(`/api/public/profiles/${slug}/charge`, input),
  checkProfilePayment: (slug: string, input: { purchaseId: string; sessionId?: string; leadToken?: string }) =>
    post<{
      ok: boolean;
      purchase: Purchase;
      vipInviteLink?: string | null;
      audioPreset?: { id: string; title: string; durationSec: number; audioUrl?: string; transcript: string } | null;
    }>(`/api/public/profiles/${slug}/check-payment`, input),
  recordProfileClick: (slug: string, buttonId: string) =>
    post<{ ok: boolean; clicks: number }>(`/api/public/profiles/${slug}/click`, { buttonId }),
  recordProfileExit: (slug: string) =>
    post<{ ok: boolean }>(`/api/public/profiles/${slug}/exit`, {}),
};
