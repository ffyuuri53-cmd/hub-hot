import type {
  PaymentGatewayAttempt,
  PaymentGatewayConfig,
  PaymentGatewayProvider,
  PurchaseStatus,
} from '../shared/types.js';
import { DEPLOY_URL, SYNCPAY_API_BASE } from './config.js';
import { store } from './store.js';

export interface GatewayCustomer {
  name: string;
  cpf: string;
  email: string;
  phone: string;
}

export interface GatewayChargeResult {
  externalId: string;
  pixCode: string;
  checkoutUrl?: string | null;
  gatewayId: string;
  gatewayName: string;
  provider: PaymentGatewayProvider;
  attempts: PaymentGatewayAttempt[];
}

export interface GatewayTestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
}

const syncpayTokenCache = new Map<string, { token: string; expiresAt: number }>();

async function readJson(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { message: text.slice(0, 300) };
  }
}

export function gatewayWebhookUrl(gw: PaymentGatewayConfig): string {
  const base = (store.settings.publicBaseUrl || DEPLOY_URL || '').replace(/\/$/, '');
  if (!base) return '';
  return `${base}/api/payments/webhook/${gw.provider}/${gw.id}${gw.webhookToken ? `/${gw.webhookToken}` : ''}`;
}

export function isGatewayReady(gw: PaymentGatewayConfig, secret: string): boolean {
  if (!gw.enabled) return false;
  if (gw.provider === 'syncpay') return Boolean(gw.publicKey && secret);
  if (gw.provider === 'custom_pix') return Boolean(gw.pixKey || gw.checkoutUrl);
  return Boolean(secret);
}

// ---------- SyncPay Adapter ----------

async function syncpayToken(gw: PaymentGatewayConfig, secret: string): Promise<string> {
  const cacheKey = `${gw.id}:${gw.publicKey}`;
  const cached = syncpayTokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

  const res = await fetch(`${SYNCPAY_API_BASE}/api/partner/v1/auth-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_id: gw.publicKey, client_secret: secret }),
  });
  const data = await readJson(res);
  if (!res.ok || !data.access_token) {
    throw new Error(String(data.error_description || data.message || data.error || `SyncPay HTTP ${res.status}`));
  }
  const token = String(data.access_token);
  syncpayTokenCache.set(cacheKey, {
    token,
    expiresAt: Date.now() + Math.max(60, Number(data.expires_in) || 3600) * 1000,
  });
  return token;
}

async function syncpayCreatePix(
  gw: PaymentGatewayConfig,
  secret: string,
  amountCents: number,
  description: string,
  customer: GatewayCustomer | null,
  webhookUrl: string
): Promise<{ externalId: string; pixCode: string }> {
  const token = await syncpayToken(gw, secret);
  const body: Record<string, unknown> = {
    amount: Number((amountCents / 100).toFixed(2)),
    description: description.slice(0, 140),
  };
  if (customer) body.client = customer;
  if (webhookUrl) body.webhook_url = webhookUrl;

  const res = await fetch(`${SYNCPAY_API_BASE}/api/partner/v1/cash-in`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });
  const data = await readJson(res);
  if (!res.ok || !data.identifier || !data.pix_code) {
    throw new Error(String(data.message || data.error || `SyncPay cash-in HTTP ${res.status}`));
  }
  return { externalId: String(data.identifier), pixCode: String(data.pix_code) };
}

async function syncpayGetStatus(
  gw: PaymentGatewayConfig,
  secret: string,
  externalId: string
): Promise<{ status: PurchaseStatus; amountCents?: number }> {
  const token = await syncpayToken(gw, secret);
  const res = await fetch(`${SYNCPAY_API_BASE}/api/partner/v1/transaction/${encodeURIComponent(externalId)}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  const json = await readJson(res);
  const tx = (json.data || {}) as { status?: string; amount?: number };
  if (!res.ok || !tx.status) throw new Error(String(json.message || 'Transação não encontrada na SyncPay.'));
  return {
    status: mapProviderStatus(tx.status),
    amountCents: typeof tx.amount === 'number' ? Math.round(tx.amount * 100) : undefined,
  };
}

// ---------- Mercado Pago Adapter ----------

async function mercadopagoCreatePix(
  gw: PaymentGatewayConfig,
  secret: string,
  amountCents: number,
  description: string,
  customer: GatewayCustomer | null,
  webhookUrl: string
): Promise<{ externalId: string; pixCode: string; checkoutUrl?: string | null }> {
  const body: Record<string, unknown> = {
    transaction_amount: Number((amountCents / 100).toFixed(2)),
    description: description.slice(0, 140),
    payment_method_id: 'pix',
    payer: {
      email: customer?.email || 'cliente@telegram.local',
      first_name: customer?.name?.split(' ')[0] || 'Cliente',
      last_name: customer?.name?.split(' ').slice(1).join(' ') || 'VIP',
      ...(customer?.cpf ? { identification: { type: 'CPF', number: customer.cpf } } : {}),
    },
  };
  if (webhookUrl) body.notification_url = webhookUrl;

  const res = await fetch('https://api.mercadopago.com/v1/payments', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': `hubhot-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    },
    body: JSON.stringify(body),
  });
  const data = await readJson(res);
  const poi = (data.point_of_interaction || {}) as {
    transaction_data?: { qr_code?: string; ticket_url?: string };
  };
  const pixCode = poi.transaction_data?.qr_code;
  if (!res.ok || !data.id || !pixCode) {
    throw new Error(String(data.message || data.error || `Mercado Pago HTTP ${res.status}`));
  }
  return {
    externalId: String(data.id),
    pixCode: String(pixCode),
    checkoutUrl: poi.transaction_data?.ticket_url || null,
  };
}

async function mercadopagoGetStatus(
  secret: string,
  externalId: string
): Promise<{ status: PurchaseStatus; amountCents?: number }> {
  const res = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(externalId)}`, {
    headers: { Authorization: `Bearer ${secret}` },
  });
  const data = await readJson(res);
  if (!res.ok || !data.status) {
    throw new Error(String(data.message || `Mercado Pago HTTP ${res.status}`));
  }
  return {
    status: mapProviderStatus(String(data.status)),
    amountCents:
      typeof data.transaction_amount === 'number' ? Math.round(data.transaction_amount * 100) : undefined,
  };
}

// ---------- PushinPay Adapter ----------

async function pushinpayCreatePix(
  gw: PaymentGatewayConfig,
  secret: string,
  amountCents: number,
  webhookUrl: string
): Promise<{ externalId: string; pixCode: string }> {
  const base = gw.sandbox ? 'https://api-sandbox.pushinpay.com.br' : 'https://api.pushinpay.com.br';
  const body: Record<string, unknown> = { value: Math.round(amountCents) };
  if (webhookUrl) body.webhook_url = webhookUrl;

  const res = await fetch(`${base}/api/pix/cashIn`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });
  const data = await readJson(res);
  if (!res.ok || !data.id || !data.qr_code) {
    throw new Error(String(data.message || data.error || `PushinPay HTTP ${res.status}`));
  }
  return { externalId: String(data.id), pixCode: String(data.qr_code) };
}

async function pushinpayGetStatus(
  gw: PaymentGatewayConfig,
  secret: string,
  externalId: string
): Promise<{ status: PurchaseStatus; amountCents?: number }> {
  const base = gw.sandbox ? 'https://api-sandbox.pushinpay.com.br' : 'https://api.pushinpay.com.br';
  const res = await fetch(`${base}/api/transactions/${encodeURIComponent(externalId)}`, {
    headers: { Authorization: `Bearer ${secret}`, Accept: 'application/json' },
  });
  const data = await readJson(res);
  if (!res.ok || !data.status) throw new Error(String(data.message || `PushinPay HTTP ${res.status}`));
  return {
    status: mapProviderStatus(String(data.status)),
    amountCents: typeof data.value === 'number' ? Math.round(data.value) : undefined,
  };
}

// ---------- Asaas Adapter ----------

async function asaasCreatePix(
  gw: PaymentGatewayConfig,
  secret: string,
  amountCents: number,
  description: string,
  customer: GatewayCustomer | null
): Promise<{ externalId: string; pixCode: string; checkoutUrl?: string | null }> {
  const base = gw.sandbox ? 'https://sandbox.asaas.com/api/v3' : 'https://api.asaas.com/v3';
  const headers = {
    access_token: secret,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  let customerId = gw.publicKey?.startsWith('cus_') ? gw.publicKey : '';
  if (!customerId) {
    const custRes = await fetch(`${base}/customers`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: customer?.name || 'Cliente VIP Telegram',
        cpfCnpj: customer?.cpf || '00000000000',
        email: customer?.email || 'cliente@telegram.local',
      }),
    });
    const custData = await readJson(custRes);
    if (!custRes.ok || !custData.id) {
      throw new Error(String((custData.errors as Array<{ description?: string }>)?.[0]?.description || custData.message || 'Falha ao criar cliente no Asaas.'));
    }
    customerId = String(custData.id);
  }

  const dueDate = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const payRes = await fetch(`${base}/payments`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      customer: customerId,
      billingType: 'PIX',
      value: Number((amountCents / 100).toFixed(2)),
      dueDate,
      description: description.slice(0, 140),
    }),
  });
  const payData = await readJson(payRes);
  if (!payRes.ok || !payData.id) {
    throw new Error(String((payData.errors as Array<{ description?: string }>)?.[0]?.description || payData.message || `Asaas HTTP ${payRes.status}`));
  }

  const qrRes = await fetch(`${base}/payments/${encodeURIComponent(String(payData.id))}/pixQrCode`, { headers });
  const qrData = await readJson(qrRes);
  if (!qrRes.ok || !qrData.payload) {
    throw new Error(String(qrData.message || 'Asaas não retornou o QR Code PIX.'));
  }

  return {
    externalId: String(payData.id),
    pixCode: String(qrData.payload),
    checkoutUrl: payData.invoiceUrl ? String(payData.invoiceUrl) : null,
  };
}

async function asaasGetStatus(
  gw: PaymentGatewayConfig,
  secret: string,
  externalId: string
): Promise<{ status: PurchaseStatus; amountCents?: number }> {
  const base = gw.sandbox ? 'https://sandbox.asaas.com/api/v3' : 'https://api.asaas.com/v3';
  const res = await fetch(`${base}/payments/${encodeURIComponent(externalId)}`, {
    headers: { access_token: secret, Accept: 'application/json' },
  });
  const data = await readJson(res);
  if (!res.ok || !data.status) throw new Error(String(data.message || `Asaas HTTP ${res.status}`));
  return {
    status: mapProviderStatus(String(data.status)),
    amountCents: typeof data.value === 'number' ? Math.round(data.value * 100) : undefined,
  };
}

// ---------- Unified Status Mapper ----------

export function mapProviderStatus(rawStatus: string): PurchaseStatus {
  const s = String(rawStatus || '').toLowerCase().trim();
  if (
    ['completed', 'paid', 'approved', 'confirmed', 'received', 'received_in_cash', 'settled'].includes(s)
  ) {
    return 'pago';
  }
  if (['refunded', 'charged_back', 'refund_requested'].includes(s)) {
    return 'reembolsado';
  }
  if (['failed', 'canceled', 'cancelled', 'expired', 'rejected', 'overdue'].includes(s)) {
    return 'cancelado';
  }
  return 'pendente';
}

// ---------- Test Gateway Connection ----------

export async function testGatewayConnection(gatewayId: string): Promise<GatewayTestResult> {
  const gw = store.findGateway(gatewayId);
  if (!gw) throw new Error('Gateway não encontrada.');
  const secret = store.getGatewaySecret(gatewayId);
  const started = Date.now();

  try {
    if (gw.provider === 'syncpay') {
      if (!gw.publicKey || !secret) throw new Error('Informe Client ID e Client Secret da SyncPay.');
      await syncpayToken(gw, secret);
    } else if (gw.provider === 'mercadopago') {
      if (!secret) throw new Error('Informe o Access Token do Mercado Pago.');
      const res = await fetch('https://api.mercadopago.com/users/me', {
        headers: { Authorization: `Bearer ${secret}` },
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(String(data.message || `Mercado Pago HTTP ${res.status}`));
    } else if (gw.provider === 'pushinpay') {
      if (!secret) throw new Error('Informe o Token Bearer da PushinPay.');
      const base = gw.sandbox ? 'https://api-sandbox.pushinpay.com.br' : 'https://api.pushinpay.com.br';
      const res = await fetch(`${base}/api/transactions/health-check-invalid`, {
        headers: { Authorization: `Bearer ${secret}`, Accept: 'application/json' },
      });
      if (res.status === 401 || res.status === 403) {
        throw new Error('Token PushinPay inválido ou sem permissão.');
      }
    } else if (gw.provider === 'asaas') {
      if (!secret) throw new Error('Informe a API Key do Asaas.');
      const base = gw.sandbox ? 'https://sandbox.asaas.com/api/v3' : 'https://api.asaas.com/v3';
      const res = await fetch(`${base}/myAccount`, {
        headers: { access_token: secret, Accept: 'application/json' },
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(String(data.message || `Asaas HTTP ${res.status}`));
    } else if (gw.provider === 'custom_pix') {
      if (!gw.pixKey && !gw.checkoutUrl) {
        throw new Error('Informe uma Chave PIX ou URL de Checkout.');
      }
    }

    const latencyMs = Date.now() - started;
    store.updateGateway(gw.id, {
      lastTestAt: new Date().toISOString(),
      lastLatencyMs: latencyMs,
      lastStatus: 'healthy',
      lastError: null,
    });
    return { ok: true, latencyMs, message: `${gw.name} respondeu em ${latencyMs} ms.` };
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Falha na validação da gateway.';
    store.updateGateway(gw.id, {
      lastTestAt: new Date().toISOString(),
      lastLatencyMs: Date.now() - started,
      lastStatus: 'error',
      lastError: msg,
    });
    throw new Error(msg);
  }
}

// ---------- Execute Charge with Priority & Automatic Failover ----------

export async function createChargeWithFailover(input: {
  amountCents: number;
  description: string;
  customer: GatewayCustomer | null;
  preferredGatewayId?: string | null;
}): Promise<GatewayChargeResult> {
  const allGateways = [...store.integrations.gateways].sort((a, b) => a.priority - b.priority);
  const candidates = input.preferredGatewayId
    ? allGateways.filter((g) => g.id === input.preferredGatewayId)
    : allGateways.filter((g) => isGatewayReady(g, store.getGatewaySecret(g.id)));

  if (candidates.length === 0) {
    throw new Error(
      'Nenhuma gateway de pagamento ativa e configurada. Configure e ative ao menos uma gateway em Vendas & Gateways.'
    );
  }

  const attempts: PaymentGatewayAttempt[] = [];
  for (const gw of candidates) {
    const secret = store.getGatewaySecret(gw.id);
    if (!isGatewayReady(gw, secret)) {
      attempts.push({
        gatewayId: gw.id,
        gatewayName: gw.name,
        provider: gw.provider,
        ok: false,
        error: 'Gateway desativada ou sem credenciais.',
        at: new Date().toISOString(),
      });
      continue;
    }

    const webhook = gatewayWebhookUrl(gw);
    try {
      let result: { externalId: string; pixCode: string; checkoutUrl?: string | null };
      if (gw.provider === 'syncpay') {
        result = await syncpayCreatePix(gw, secret, input.amountCents, input.description, input.customer, webhook);
      } else if (gw.provider === 'mercadopago') {
        result = await mercadopagoCreatePix(gw, secret, input.amountCents, input.description, input.customer, webhook);
      } else if (gw.provider === 'pushinpay') {
        result = await pushinpayCreatePix(gw, secret, input.amountCents, webhook);
      } else if (gw.provider === 'asaas') {
        result = await asaasCreatePix(gw, secret, input.amountCents, input.description, input.customer);
      } else {
        result = {
          externalId: `custom_${Date.now()}`,
          pixCode: gw.pixKey || '',
          checkoutUrl: gw.checkoutUrl || null,
        };
      }

      attempts.push({
        gatewayId: gw.id,
        gatewayName: gw.name,
        provider: gw.provider,
        ok: true,
        at: new Date().toISOString(),
      });

      store.updateGateway(gw.id, { lastStatus: 'healthy', lastError: null });

      return {
        externalId: result.externalId,
        pixCode: result.pixCode,
        checkoutUrl: result.checkoutUrl || null,
        gatewayId: gw.id,
        gatewayName: gw.name,
        provider: gw.provider,
        attempts,
      };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'Erro desconhecido';
      attempts.push({
        gatewayId: gw.id,
        gatewayName: gw.name,
        provider: gw.provider,
        ok: false,
        error: errMsg,
        at: new Date().toISOString(),
      });
      store.updateGateway(gw.id, { lastStatus: 'error', lastError: errMsg });
      console.warn(`[gateway-failover] ${gw.name} (#${gw.priority}) falhou: ${errMsg}. Tentando próxima...`);
    }
  }

  const summary = attempts.map((a) => `${a.gatewayName}: ${a.error}`).join(' | ');
  throw new Error(`Todas as gateways ativas falharam ao gerar a cobrança. (${summary})`);
}

export async function reconcileWithGateway(
  gatewayId: string,
  externalId: string
): Promise<{ status: PurchaseStatus; amountCents?: number }> {
  const gw = store.findGateway(gatewayId);
  if (!gw) throw new Error('Gateway da cobrança não encontrada.');
  const secret = store.getGatewaySecret(gatewayId);
  if (gw.provider === 'syncpay') return syncpayGetStatus(gw, secret, externalId);
  if (gw.provider === 'mercadopago') return mercadopagoGetStatus(secret, externalId);
  if (gw.provider === 'pushinpay') return pushinpayGetStatus(gw, secret, externalId);
  if (gw.provider === 'asaas') return asaasGetStatus(gw, secret, externalId);
  return { status: 'pendente' };
}
