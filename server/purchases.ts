import type { CreateChargeInput, Product, Purchase, RegisterPurchaseInput, UpsellOffer } from '../shared/types.js';
import { DEPLOY_URL, IS_SERVERLESS, SYNCPAY_WEBHOOK_TOKEN } from './config.js';
import { stopFollowUpForLead } from './followups.js';
import { createChargeWithFailover, mapProviderStatus, reconcileWithGateway } from './gateways.js';
import { deliverMessage } from './messaging.js';
import { newId, store } from './store.js';
import { contextForLead, renderTemplate } from './templates.js';
import { getTransaction, mapStatus } from './syncpay.js';

export function formatCents(cents: number): string {
  return (Math.max(0, Math.round(cents)) / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function webhookUrl(): string {
  const base = (store.settings.publicBaseUrl || DEPLOY_URL || '').replace(/\/$/, '');
  const token = store.integrations.syncpay.webhookToken;
  if (!base) return '';
  return `${base}/api/payments/webhook/syncpay${token ? `/${token}` : ''}`;
}

export function isValidCpf(value: string): boolean {
  return /^\d{11}$/.test(value.replace(/\D/g, ''));
}

function buildCustomer(input: CreateChargeInput, leadName: string): { name: string; cpf: string; email: string; phone: string } | null {
  const name = (input.customerName || leadName || '').trim();
  const cpf = (input.customerDocument || '').replace(/\D/g, '');
  const email = (input.customerEmail || '').trim();
  const phone = (input.customerPhone || '').replace(/\D/g, '');
  if (!cpf && !email && !phone) return null;
  if (!name || !isValidCpf(cpf) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !/^\d{10,11}$/.test(phone)) {
    throw new Error(
      'Para enviar os dados do cliente à SyncPay, informe nome, CPF (11 dígitos), e-mail válido e telefone com DDD.'
    );
  }
  return { name, cpf, email, phone };
}

export function deliveryTemplate(product: Product | null): string {
  const custom = product?.deliveryText?.trim();
  if (custom) return custom;
  return [
    '✅ Pagamento aprovado, {nome}!',
    '',
    'Seu acesso ao *{produto}* está liberado.',
    '',
    '{link}',
    '',
    'Qualquer dúvida, me chama aqui. 🔓',
  ].join('\n');
}

async function deliverAccess(purchase: Purchase): Promise<{ ok: boolean; error?: string }> {
  const lead = purchase.leadId ? store.findLeadById(purchase.leadId) : null;
  if (!lead) return { ok: false, error: 'Compra sem lead vinculado: entrega manual necessária.' };

  // Leads do Chat WhatsApp Interno recebem a liberação diretamente na conversa web
  if (lead.telegramUserId.startsWith('wa_')) {
    store.updatePurchase(purchase.id, { deliverySentAt: new Date().toISOString() });
    return { ok: true };
  }

  const product = purchase.productId ? store.findProduct(purchase.productId) : null;
  const upsell = purchase.upsellId ? store.findUpsell(purchase.upsellId) : null;
  const bot = store.findBot(purchase.botId);

  const customTemplate = upsell?.deliveryText?.trim() || deliveryTemplate(product || null);
  const text = renderTemplate(customTemplate, contextForLead(lead, bot, product || null));

  const buttons: Array<{ text: string; url?: string; callbackData?: string }> = [];
  if (product?.vipAccess !== false && bot?.vipChannelId) {
    buttons.push({ text: '💎 ENTRAR NO CANAL VIP AGORA', callbackData: 'check_vip_access' });
  }

  const result = await deliverMessage(purchase.botId, lead.telegramUserId, text, {
    leadId: lead.id,
    buttons: buttons.length > 0 ? buttons : undefined,
  });
  if (result.ok) {
    store.updatePurchase(purchase.id, { deliverySentAt: new Date().toISOString() });
    return { ok: true };
  }
  return { ok: false, error: result.error };
}

export async function sendUpsellOfferToLead(
  upsell: UpsellOffer,
  botId: string,
  leadId: string
): Promise<{ ok: boolean; error?: string }> {
  const lead = store.findLeadById(leadId);
  const bot = store.findBot(botId);
  if (!lead || !bot) return { ok: false, error: 'Lead ou bot não encontrado.' };

  const offerProduct = upsell.offerPlanId ? store.findProduct(upsell.offerPlanId) : null;
  const baseCtx = contextForLead(lead, bot, offerProduct || null);
  const rendered = renderTemplate(upsell.messageText, {
    ...baseCtx,
    preco: formatCents(upsell.priceCents),
    produto: upsell.title || offerProduct?.name || baseCtx.produto,
  });

  const buttons = (upsell.buttons || []).map((b) => ({
    text: b.text,
    url: b.url,
    callbackData:
      b.actionType === 'accept_upsell'
        ? `accept_upsell:${upsell.id}`
        : b.actionType === 'decline_upsell'
        ? `decline_upsell:${upsell.id}`
        : b.actionType === 'buy_plan' && b.planId
        ? `buy_plan:${b.planId}`
        : b.callbackData,
    row: b.row,
  }));

  if (buttons.length === 0) {
    buttons.push(
      { text: `🔥 ACEITAR POR ${formatCents(upsell.priceCents)}`, callbackData: `accept_upsell:${upsell.id}`, url: undefined, row: 0 },
      { text: 'Não, obrigado', callbackData: `decline_upsell:${upsell.id}`, url: undefined, row: 1 }
    );
  }

  const res = await deliverMessage(botId, lead.telegramUserId, rendered, {
    leadId: lead.id,
    imageUrl: upsell.mediaUrl || undefined,
    mediaType: upsell.mediaType && upsell.mediaType !== 'none' ? upsell.mediaType : undefined,
    mediaGrid: upsell.mediaGrid?.filter((m) => m.url).map((m) => ({ url: m.url, type: m.type })),
    buttons,
  });

  if (res.ok) {
    store.recordUpsellMetric(upsell.id, 'impression');
  }
  return res;
}

/** Marca como pago, promove o lead, entrega o acesso e dispara fluxo de Upsell pós-compra. */
export async function confirmPayment(
  purchaseId: string,
  options: { amountCents?: number; deliver?: boolean } = {}
): Promise<{ purchase: Purchase | null; delivered: boolean; deliveryError?: string }> {
  const current = store.rawPurchases.find((item) => item.id === purchaseId);
  if (!current) return { purchase: null, delivered: false };
  const wasPaid = current.status === 'pago';
  const updated = store.updatePurchase(purchaseId, {
    status: 'pago',
    amountCents: options.amountCents && options.amountCents > 0 ? options.amountCents : current.amountCents,
    paidAt: current.paidAt || new Date().toISOString(),
    refundedAt: null,
  });
  if (!updated) return { purchase: null, delivered: false };

  if (!wasPaid && updated.upsellId) {
    store.recordUpsellMetric(updated.upsellId, 'accept', updated.amountCents);
  }

  if (updated.leadId) {
    const lead = store.findLeadById(updated.leadId);
    if (lead && lead.status !== 'cliente') {
      store.updateLead(lead.id, { status: 'cliente', vipUnlocked: true, vipUnlockedAt: new Date().toISOString() });
    }
    stopFollowUpForLead(updated.leadId, 'Compra aprovada.');
  }

  // Sincroniza conversão na sessão ao vivo do Quiz/WhatsApp quando paga via webhook ou reconciliação
  const waMatch = updated.notes?.match(/whatsapp_session:([^\s;]+)/);
  if (waMatch && waMatch[1]) {
    const sessId = waMatch[1];
    const existingSess = store.getPublicState().quizSessions?.find((s) => s.id === sessId);
    if (existingSess) {
      store.upsertQuizSession({
        sessionId: sessId,
        profileId: existingSess.profileId,
        slug: existingSess.slug,
        botId: existingSess.botId,
        currentStep: existingSess.totalSteps,
        totalSteps: existingSess.totalSteps,
        status: 'comprou',
      });
    }
  }

  if (wasPaid || options.deliver === false || updated.deliverySentAt) {
    return { purchase: updated, delivered: Boolean(updated.deliverySentAt) };
  }
  const delivery = await deliverAccess(updated);
  const fresh = store.rawPurchases.find((item) => item.id === purchaseId) || updated;

  // Dispara fluxo de Upsell pós-compra (apenas para compras principais, ou próximo upsell encadeado)
  if (fresh.leadId) {
    const nextUpsell = fresh.upsellId
      ? (() => {
          const prev = store.findUpsell(fresh.upsellId);
          return prev?.nextUpsellOnAcceptId ? store.findUpsell(prev.nextUpsellOnAcceptId) : null;
        })()
      : store.rawUpsells
          .filter(
            (u) =>
              u.active &&
              u.trigger === 'after_purchase' &&
              (u.triggerPlanIds.length === 0 || (fresh.productId && u.triggerPlanIds.includes(fresh.productId)))
          )
          .sort((a, b) => a.order - b.order)[0] || null;

    if (nextUpsell && nextUpsell.active) {
      const delaySeconds = Math.max(0, Math.min(300, nextUpsell.delaySeconds ?? 2));
      if (delaySeconds <= 2 || (IS_SERVERLESS && delaySeconds <= 5)) {
        if (delaySeconds > 0) {
          await new Promise((resolve) => setTimeout(resolve, delaySeconds * 1000));
        }
        await sendUpsellOfferToLead(nextUpsell, fresh.botId, fresh.leadId);
      } else {
        const taskId = newId('upstask');
        const sendAfter = new Date(Date.now() + delaySeconds * 1000).toISOString();
        store.queuePendingUpsell({
          id: taskId,
          upsellId: nextUpsell.id,
          botId: fresh.botId,
          leadId: fresh.leadId,
          sendAfter,
          createdAt: new Date().toISOString(),
        });
        if (!IS_SERVERLESS) {
          setTimeout(() => {
            store.removePendingUpsell(taskId);
            void sendUpsellOfferToLead(nextUpsell, fresh.botId, fresh.leadId!);
          }, delaySeconds * 1000).unref?.();
        }
      }
    }
  }

  return { purchase: { ...fresh }, delivered: delivery.ok, deliveryError: delivery.error };
}

export async function createCharge(input: CreateChargeInput): Promise<{
  purchase: Purchase;
  pixCode: string;
  checkoutUrl?: string | null;
  gatewayName: string;
  warning?: string;
}> {
  const product = store.findProduct(input.productId);
  if (!product) throw new Error('Plano/Produto não encontrado.');
  if (!product.active) throw new Error('Plano/Produto inativo.');
  const amountCents =
    input.amountCentsOverride && input.amountCentsOverride > 0
      ? Math.round(input.amountCentsOverride)
      : product.priceCents;
  if (amountCents <= 0) throw new Error('Valor da cobrança inválido.');
  const bot = store.findBot(input.botId);
  if (!bot) throw new Error('Bot não encontrado.');
  const lead = input.leadId ? store.findLeadById(input.leadId) : null;
  const customer = buildCustomer(input, lead?.name || input.customerName || '');

  const charge = await createChargeWithFailover({
    amountCents,
    description: `${product.name}`.slice(0, 140),
    customer,
    preferredGatewayId: input.gatewayId || null,
  });

  const now = new Date().toISOString();
  const purchase: Purchase = {
    id: newId('buy'),
    botId: input.botId,
    leadId: lead?.id || null,
    productId: product.id,
    upsellId: input.upsellId || null,
    isUpsell: Boolean(input.upsellId),
    provider: charge.provider,
    gatewayId: charge.gatewayId,
    gatewayName: charge.gatewayName,
    externalId: charge.externalId,
    amountCents,
    currency: 'BRL',
    status: 'pendente',
    method: 'pix',
    customerName: customer?.name || lead?.name || '',
    customerEmail: customer?.email || '',
    customerDocument: customer?.cpf || '',
    pixCode: charge.pixCode,
    checkoutUrl: charge.checkoutUrl || null,
    attempts: charge.attempts,
    createdAt: now,
    paidAt: null,
    refundedAt: null,
    deliverySentAt: null,
    notes: '',
  };
  store.addPurchase(purchase);
  return {
    purchase,
    pixCode: charge.pixCode,
    checkoutUrl: charge.checkoutUrl || null,
    gatewayName: charge.gatewayName,
    warning: customer
      ? undefined
      : 'Cobrança criada sem dados completos do cliente (CPF/e-mail/telefone).',
  };
}

export function registerManualPurchase(input: RegisterPurchaseInput): Purchase {
  const bot = store.findBot(input.botId);
  if (!bot) throw new Error('Bot não encontrado.');
  const product = input.productId ? store.findProduct(input.productId) : null;
  const lead = input.leadId ? store.findLeadById(input.leadId) : null;
  const now = new Date().toISOString();
  const status = input.status || 'pago';
  const purchase: Purchase = {
    id: newId('buy'),
    botId: input.botId,
    leadId: lead?.id || null,
    productId: product?.id || null,
    provider: 'manual',
    externalId: input.externalId || null,
    amountCents: Math.max(0, Math.round(input.amountCents)),
    currency: 'BRL',
    status,
    method: input.method || 'pix',
    customerName: input.customerName || lead?.name || '',
    customerEmail: input.customerEmail || '',
    customerDocument: input.customerDocument || '',
    pixCode: product?.pixCode || null,
    createdAt: now,
    paidAt: status === 'pago' ? now : null,
    refundedAt: status === 'reembolsado' ? now : null,
    deliverySentAt: null,
    notes: input.notes || '',
  };
  store.addPurchase(purchase);
  return purchase;
}

export interface SyncPayWebhookBody {
  id?: string;
  amount?: number;
  final_amount?: number;
  status?: string;
  payment_method?: string;
  pix_code?: string | null;
  client?: { name?: string | null; email?: string | null; document?: string | null };
  created_at?: string;
  updated_at?: string;
  data?: SyncPayWebhookBody;
}

export function checkWebhookToken(received: string | undefined): boolean {
  const expected = store.integrations.syncpay.webhookToken || SYNCPAY_WEBHOOK_TOKEN;
  if (!expected) return false;
  const value = String(received || '').replace(/^Bearer\s+/i, '').trim();
  if (value.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < value.length; i += 1) mismatch |= value.charCodeAt(i) ^ expected.charCodeAt(i);
  return mismatch === 0;
}

export async function applySyncPayWebhook(body: SyncPayWebhookBody): Promise<{
  ok: boolean;
  ignored?: boolean;
  reason?: string;
  purchase?: Purchase;
  delivered?: boolean;
}> {
  const payload = body.data && typeof body.data === 'object' ? body.data : body;
  const externalId = String(payload.id || '').trim();
  if (!externalId) return { ok: false, reason: 'Webhook sem id da transação.' };
  const purchase = store.findPurchaseByExternalId('syncpay', externalId);
  if (!purchase) {
    return { ok: true, ignored: true, reason: 'Transação não pertence a este painel.' };
  }
  const status = mapStatus(String(payload.status || ''));
  const amountCents =
    typeof payload.final_amount === 'number' && payload.final_amount > 0
      ? Math.round(payload.final_amount * 100)
      : typeof payload.amount === 'number' && payload.amount > 0
      ? Math.round(payload.amount * 100)
      : purchase.amountCents;

  if (status === 'pago') {
    const result = await confirmPayment(purchase.id, { amountCents });
    return { ok: true, purchase: result.purchase || undefined, delivered: result.delivered };
  }
  if (status === 'reembolsado') {
    const updated = store.updatePurchase(purchase.id, {
      status: 'reembolsado',
      refundedAt: new Date().toISOString(),
    });
    return { ok: true, purchase: updated || undefined };
  }
  if (status === 'cancelado') {
    const updated = store.updatePurchase(purchase.id, { status: 'cancelado' });
    return { ok: true, purchase: updated || undefined };
  }
  if (payload.pix_code && payload.pix_code !== purchase.pixCode) {
    store.updatePurchase(purchase.id, { pixCode: payload.pix_code });
  }
  return { ok: true, purchase };
}

/** Reenvia a entrega do acesso (usado quando o envio automático falhou). */
export async function resendDelivery(purchaseId: string): Promise<{ ok: boolean; error?: string }> {
  const purchase = store.rawPurchases.find((item) => item.id === purchaseId);
  if (!purchase) return { ok: false, error: 'Compra não encontrada.' };
  return deliverAccess(purchase);
}

/** Reconciliação manual: consulta a gateway da cobrança e aplica o status atual. */
export async function reconcilePurchase(purchaseId: string): Promise<Purchase | null> {
  const purchase = store.rawPurchases.find((item) => item.id === purchaseId);
  if (!purchase) return null;
  if (!purchase.externalId) return purchase;

  let status = purchase.status;
  let amountCents: number | undefined;

  if (purchase.gatewayId) {
    const remote = await reconcileWithGateway(purchase.gatewayId, purchase.externalId);
    status = remote.status;
    amountCents = remote.amountCents;
  } else {
    const transaction = await getTransaction(purchase.externalId);
    status = mapStatus(transaction.status);
    amountCents = Math.round(transaction.amount * 100);
  }

  if (status === 'pago') {
    const result = await confirmPayment(purchase.id, { amountCents });
    return result.purchase;
  }
  return store.updatePurchase(purchase.id, { status }) || purchase;
}

export async function applyGenericGatewayWebhook(
  provider: string,
  body: Record<string, unknown>
): Promise<{ ok: boolean; ignored?: boolean; reason?: string; purchase?: Purchase; delivered?: boolean }> {
  const dataObj = (body.data && typeof body.data === 'object' ? body.data : body) as Record<string, unknown>;
  const paymentObj = (body.payment && typeof body.payment === 'object' ? body.payment : dataObj) as Record<string, unknown>;
  const externalId = String(paymentObj.id || dataObj.id || body.id || '').trim();
  if (!externalId) return { ok: false, reason: 'Webhook sem identificador da transação.' };

  const purchase =
    store.findPurchaseByExternalId(provider, externalId) ||
    store.rawPurchases.find((p) => p.externalId === externalId);
  if (!purchase) {
    return { ok: true, ignored: true, reason: 'Transação não pertence a este painel.' };
  }

  const rawStatus = String(
    paymentObj.status || dataObj.status || body.status || body.event || ''
  );
  const status = mapProviderStatus(rawStatus);
  const rawAmount = Number(paymentObj.value || paymentObj.transaction_amount || dataObj.final_amount || dataObj.amount || 0);
  const amountCents = rawAmount > 0 ? Math.round(rawAmount * (provider === 'pushinpay' ? 1 : 100)) : purchase.amountCents;

  if (status === 'pago') {
    const result = await confirmPayment(purchase.id, { amountCents });
    return { ok: true, purchase: result.purchase || undefined, delivered: result.delivered };
  }
  if (status === 'reembolsado') {
    const updated = store.updatePurchase(purchase.id, { status: 'reembolsado', refundedAt: new Date().toISOString() });
    return { ok: true, purchase: updated || undefined };
  }
  if (status === 'cancelado') {
    const updated = store.updatePurchase(purchase.id, { status: 'cancelado' });
    return { ok: true, purchase: updated || undefined };
  }
  return { ok: true, purchase };
}

/** Processa upsells agendados persistidos no banco (essencial para Vercel Serverless). */
export async function runPendingUpsells(now = new Date()): Promise<{ sent: number; failed: number }> {
  const iso = now.toISOString();
  const due = store.rawPendingUpsells.filter((t) => t.sendAfter <= iso);
  let sent = 0;
  let failed = 0;
  for (const task of due.slice(0, 10)) {
    store.removePendingUpsell(task.id);
    const upsell = store.findUpsell(task.upsellId);
    if (!upsell || !upsell.active) continue;
    const res = await sendUpsellOfferToLead(upsell, task.botId, task.leadId);
    if (res.ok) sent += 1;
    else failed += 1;
  }
  return { sent, failed };
}

/** Reconcilia automaticamente PIX pendentes recentes (auto-cura caso webhook falhe na Vercel). */
export async function reconcileRecentPendingPurchases(limit = 4): Promise<{ checked: number; confirmed: number }> {
  const cutoff = new Date(Date.now() - 45 * 60_000).toISOString();
  const recentPending = store.rawPurchases
    .filter((p) => p.status === 'pendente' && p.externalId && p.provider !== 'manual' && p.createdAt >= cutoff)
    .slice(0, limit);
  let checked = 0;
  let confirmed = 0;
  for (const p of recentPending) {
    checked += 1;
    try {
      const updated = await reconcilePurchase(p.id);
      if (updated?.status === 'pago') confirmed += 1;
    } catch {
      // Silencioso: não interrompe o ciclo se uma gateway estiver temporariamente indisponível
    }
  }
  return { checked, confirmed };
}
