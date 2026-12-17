import type { Express, NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import type {
  FollowUpSequence,
  LeadStatus,
  MessageTemplate,
  PaymentGatewayConfig,
  PaymentGatewayProvider,
  Product,
  Purchase,
  TemplateCategory,
  UpsellOffer,
} from '../shared/types.js';
import { CRON_SECRET, VERSION } from './config.js';
import { buildFollowUp, isWithinWindow, restartFollowUpForLead, runFollowUps, stopFollowUpForLead } from './followups.js';
import { gatewayWebhookUrl, testGatewayConnection } from './gateways.js';
import { runDueCampaigns, runDuePreviewMessages } from './messaging.js';
import {
  applyGenericGatewayWebhook,
  applySyncPayWebhook,
  checkWebhookToken,
  confirmPayment,
  createCharge,
  formatCents,
  reconcilePurchase,
  reconcileRecentPendingPurchases,
  registerManualPurchase,
  resendDelivery,
  runPendingUpsells,
  sendUpsellOfferToLead,
  webhookUrl,
} from './purchases.js';
import { encryptSecret, randomToken, safeEqual, signLeadSession, verifyLeadSession } from './security.js';
import { newId, store } from './store.js';
import { generateVariants, renderTemplate, contextForLead } from './templates.js';
import { getAccessToken, isConfigured, normalizeError } from './syncpay.js';

const templateCategories = [
  'abertura',
  'reengajamento',
  'oferta',
  'prova_social',
  'fechamento',
  'recuperacao',
] as const;
const leadStatuses = ['novo', 'interessado', 'qualificado', 'cliente', 'arquivado'] as const;

const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

function zodMessage(error: z.ZodError): string {
  return error.issues.map((issue) => issue.message).join(' ');
}

function centsFromInput(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return NaN;
  return Math.round(numeric);
}

let smartSyncRunning: Promise<unknown> | null = null;

/**
 * Sincronização inteligente compatível com Vercel Free (Serverless).
 * Executa campanhas vencidas, prévias agendadas, upsells pendentes, follow-ups e reconciliação PIX.
 */
export async function runSmartServerlessSync(options: { force?: boolean; minIntervalMs?: number } = {}) {
  if (smartSyncRunning) return smartSyncRunning;
  const minInterval = options.minIntervalMs ?? 45_000;
  const last = store.lastAutoSyncAt ? new Date(store.lastAutoSyncAt).getTime() : 0;
  if (!options.force && Date.now() - last < minInterval) {
    return { skipped: true };
  }

  smartSyncRunning = (async () => {
    store.touchAutoSync();
    const started = Date.now();
    const [upsells, campaigns, previews, followUps, reconciled] = await Promise.all([
      runPendingUpsells().catch(() => ({ sent: 0, failed: 0 })),
      runDueCampaigns().catch(() => ({ executed: 0, sent: 0, failed: 0, expired: 0 })),
      runDuePreviewMessages().catch(() => ({ checked: 0, sent: 0 })),
      runFollowUps(new Date(), 10).catch(() => ({ sent: 0, failed: 0, stopped: 0, rescheduled: 0, skipped: null })),
      reconcileRecentPendingPurchases(4).catch(() => ({ checked: 0, confirmed: 0 })),
    ]);
    return {
      ok: true,
      upsells,
      campaigns,
      previews,
      followUps,
      reconciled,
      ms: Date.now() - started,
    };
  })().finally(() => {
    smartSyncRunning = null;
  });

  return smartSyncRunning;
}

// ---------- Rotas públicas (sem sessão) ----------

export function registerPublicRoutes(app: Express): void {
  app.post(
    '/api/payments/webhook/syncpay/:token?',
    asyncHandler(async (req, res) => {
      const headerToken = req.headers.authorization;
      const pathToken = typeof req.params.token === 'string' ? req.params.token : '';
      const valid =
        checkWebhookToken(headerToken) || (pathToken ? checkWebhookToken(`Bearer ${pathToken}`) : false);
      if (!valid) {
        return res.status(401).json({ ok: false, error: 'Webhook não autorizado.' });
      }
      try {
        const result = await applySyncPayWebhook(req.body || {});
        return res.json({ ...result, ok: true });
      } catch (error) {
        console.error('[webhook] syncpay:', error);
        // Devolve 200 para a SyncPay não reenfileirar um payload que já falhou aqui.
        return res.json({ ok: false, error: (error as Error).message });
      }
    })
  );

  app.post(
    '/api/payments/webhook/:provider/:gatewayId/:token?',
    asyncHandler(async (req, res) => {
      const provider = String(req.params.provider || '').trim();
      const gatewayId = String(req.params.gatewayId || '').trim();
      const gw = store.findGateway(gatewayId);
      if (!gw || gw.provider !== provider) {
        return res.status(404).json({ ok: false, error: 'Gateway não encontrada.' });
      }
      const pathToken = typeof req.params.token === 'string' ? req.params.token : '';
      const headerToken = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
      const queryToken = String(req.query.token || '').trim();
      const received = pathToken || headerToken || queryToken;
      if (gw.webhookToken && !safeEqual(received, gw.webhookToken)) {
        return res.status(401).json({ ok: false, error: 'Token de webhook inválido.' });
      }
      try {
        const result = await applyGenericGatewayWebhook(provider, (req.body || {}) as Record<string, unknown>);
        return res.json({ ...result, ok: true });
      } catch (error) {
        console.error(`[webhook] ${provider}/${gatewayId}:`, error);
        return res.json({ ok: false, error: (error as Error).message });
      }
    })
  );

  const cronHandler = asyncHandler(async (req, res) => {
    const provided =
      String(req.headers.authorization || '').replace(/^Bearer\s+/i, '') ||
      String(req.query.key || '');
    if (CRON_SECRET && !safeEqual(provided, CRON_SECRET)) {
      return res.status(401).json({ ok: false, error: 'Chave de cron inválida.' });
    }
    const sync = await runSmartServerlessSync({ force: true });
    return res.json({
      ...(typeof sync === 'object' && sync ? sync : {}),
      ok: true,
      version: VERSION,
      next: store.getPublicState().automation.nextRunAt,
    });
  });
  app.get('/api/cron/tick', cronHandler);
  app.post('/api/cron/tick', cronHandler);

  // ---------- Rotas Públicas dos Perfis / Bio Links das Modelos (/p/:slug) ----------
  app.get(
    '/api/public/profiles/:slug',
    asyncHandler(async (req, res) => {
      const slug = String(req.params.slug || '').trim();
      const profile = store.findProfileBySlug(slug);
      if (!profile) {
        return res.status(404).json({ error: 'Perfil não encontrado.' });
      }
      const isUnique = req.query.unique === '1' || req.headers['x-unique-visit'] === '1';
      const updated = store.recordProfileView(slug, isUnique) || profile;
      const publicState = store.getPublicState();
      const linkedBot = publicState.bots.find((b) => b.id === updated.botId) || null;
      const plans = publicState.products
        .filter((p) => p.active && (!p.botIds?.length || p.botIds.includes(updated.botId)))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const chatCfg = updated.whatsappChat;
      const upsell =
        chatCfg?.upsellEnabled && chatCfg.upsellId
          ? publicState.upsells.find((u) => u.id === chatCfg.upsellId && u.active) || null
          : chatCfg?.upsellEnabled
          ? publicState.upsells.find((u) => u.active && u.trigger === 'after_purchase') || null
          : null;
      const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId.trim() : '';
      const leadToken = sessionId ? signLeadSession(updated.slug, sessionId) : undefined;
      return res.json({
        ok: true,
        profile: updated,
        leadToken,
        botInfo: linkedBot
          ? { id: linkedBot.id, firstName: linkedBot.firstName, username: linkedBot.username, avatarUrl: linkedBot.avatarUrl }
          : null,
        plans,
        upsell,
      });
    })
  );

  app.post(
    '/api/public/profiles/:slug/quiz-progress',
    asyncHandler(async (req, res) => {
      const slug = String(req.params.slug || '').trim();
      const profile = store.findProfileBySlug(slug);
      if (!profile) return res.status(404).json({ error: 'Perfil não encontrado.' });
      const body = (req.body || {}) as {
        sessionId?: string;
        leadToken?: string;
        visitorLabel?: string;
        currentStep?: number;
        totalSteps?: number;
        status?: 'em_andamento' | 'concluido' | 'no_chat' | 'comprou';
        answer?: { questionId: string; question: string; optionText: string; isCorrect?: boolean };
      };
      const sessionId = String(body.sessionId || '').trim();
      if (!sessionId) return res.status(400).json({ error: 'sessionId é obrigatório.' });
      const token = String(req.headers['x-lead-token'] || body.leadToken || '').trim();
      if (!verifyLeadSession(token, profile.slug, sessionId)) {
        return res.status(403).json({ error: 'Sessão criptografada inválida ou expirada.' });
      }
      const session = store.upsertQuizSession({
        sessionId,
        profileId: profile.id,
        slug: profile.slug,
        botId: profile.botId,
        visitorLabel: body.visitorLabel,
        currentStep: Number(body.currentStep) || 0,
        totalSteps: Number(body.totalSteps) || Math.max(1, profile.quiz?.questions?.length || 1),
        status: body.status || 'em_andamento',
        answer: body.answer,
      });
      return res.json({ ok: true, session });
    })
  );

  app.post(
    '/api/public/profiles/:slug/chat',
    asyncHandler(async (req, res) => {
      const slug = String(req.params.slug || '').trim();
      const profile = store.findProfileBySlug(slug);
      if (!profile) return res.status(404).json({ error: 'Perfil não encontrado.' });

      const body = (req.body || {}) as { sessionId?: string; leadToken?: string; message?: string; historyCount?: number };
      const sessionId = String(body.sessionId || '').trim();
      const token = String(req.headers['x-lead-token'] || body.leadToken || '').trim();
      if (!sessionId || !verifyLeadSession(token, profile.slug, sessionId)) {
        return res.status(403).json({ error: 'Sessão criptografada inválida ou expirada.' });
      }
      const text = String(body.message || '').trim();
      const lower = text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      const chatCfg = profile.whatsappChat;
      const plans = store.rawProducts
        .filter((p) => p.active && (!p.botIds?.length || p.botIds.includes(profile.botId)))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

      if (body.sessionId) {
        store.upsertQuizSession({
          sessionId: String(body.sessionId),
          profileId: profile.id,
          slug: profile.slug,
          botId: profile.botId,
          currentStep: Math.max(1, profile.quiz?.questions?.length || 1),
          totalSteps: Math.max(1, profile.quiz?.questions?.length || 1),
          status: 'no_chat',
        });
      }

      const replies: Array<{
        type: 'text' | 'audio' | 'plans';
        text?: string;
        audioPreset?: { id: string; title: string; durationSec: number; audioUrl?: string; transcript: string };
        delayMs?: number;
      }> = [];

      // 1. Verifica templates picantes personalizados configurados pelo admin
      const customTemplates = (chatCfg?.spicyTemplates || []).filter((t) => t.active);
      const matchedTpl = customTemplates.find((tpl) =>
        tpl.keywords.some((kw) => {
          const cleanKw = kw
            .trim()
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
          return cleanKw && lower.includes(cleanKw);
        })
      );

      if (matchedTpl) {
        replies.push({ type: 'text', text: matchedTpl.text, delayMs: 1100 });
        if (matchedTpl.audioPresetId && chatCfg?.audioPresets) {
          const audio = chatCfg.audioPresets.find((a) => a.id === matchedTpl.audioPresetId);
          if (audio) replies.push({ type: 'audio', audioPreset: audio, delayMs: 1400 });
        }
        if (matchedTpl.sendPlans || chatCfg?.alwaysProposePlans !== false) {
          replies.push({ type: 'plans', delayMs: 800 });
        }
        return res.json({ ok: true, replies });
      }

      // 1.5 Verifica fluxo de áudio inteligente por palavra-chave
      const wantsAudioDirect = /\b(audio|voz|fala|geme|gemido|ouvir)\b/.test(lower);
      const matchedAudio = (chatCfg?.audioPresets || []).find(
        (aud) =>
          (aud.triggerStage === 'on_keyword' || !aud.triggerStage) &&
          (aud.triggerKeywords || []).some((kw) => {
            const cleanKw = kw
              .trim()
              .toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '');
            return cleanKw && lower.includes(cleanKw);
          })
      );
      if (matchedAudio && !wantsAudioDirect) {
        replies.push({ type: 'audio', audioPreset: matchedAudio, delayMs: matchedAudio.delayMs || 1200 });
        if (matchedAudio.nextMessageText) {
          replies.push({ type: 'text', text: matchedAudio.nextMessageText, delayMs: 900 });
        }
        if (matchedAudio.sendPlansAfter && plans.length > 0) {
          replies.push({ type: 'plans', delayMs: 700 });
        }
        return res.json({ ok: true, replies });
      }

      // 2. Reconhecimento inteligente de intenção do lead (sempre conduzindo para conversão)
      const wantsAudio = /\b(audio|voz|fala|geme|gemido|ouvir)\b/.test(lower);
      const wantsPhotoVideo = /\b(foto|video|pack|nude|pelada|ver|amostra|previa|mostra)\b/.test(lower);
      const wantsPriceOrPlan = /\b(valor|preco|quanto|plano|pix|pagar|assinar|vip|liberar|desbloquear|comprar|quero)\b/.test(lower);
      const isGreeting = /\b(oi|ola|opa|eai|boa|tudo bem|td bem|salve)\b/.test(lower);
      const isCompliment = /\b(gostosa|linda|delicia|tesao|maravilhosa|perfeita|safada|amo|quero voce)\b/.test(lower);

      const defaultAudio = chatCfg?.audioPresets?.[0];
      const unlockPrompt =
        chatCfg?.unlockChatPrompt?.trim() ||
        'Para desbloquear nosso chat completo, receber meus conteúdos sem censura e liberar meu acesso VIP agora, escolha um plano abaixo:';

      if (wantsAudio && defaultAudio) {
        replies.push({
          type: 'text',
          text: 'Mmm amor... gravei esse áudio agora bem pertinho do microfone só pra você ouvir 😈🎧',
          delayMs: 900,
        });
        replies.push({ type: 'audio', audioPreset: defaultAudio, delayMs: 1600 });
        if (chatCfg?.alwaysProposePlans !== false && plans.length > 0) {
          replies.push({ type: 'text', text: unlockPrompt, delayMs: 1000 });
          replies.push({ type: 'plans', delayMs: 600 });
        }
      } else if (wantsPriceOrPlan) {
        replies.push({
          type: 'text',
          text: `Que delícia que você quer desbloquear tudo comigo, amor! 🔥 O acesso é imediato assim que o PIX cair.\n\n${unlockPrompt}`,
          delayMs: 1100,
        });
        replies.push({ type: 'plans', delayMs: 700 });
      } else if (wantsPhotoVideo) {
        replies.push({
          type: 'text',
          text: 'Aqui no chat bloqueado eu não consigo te mandar meus vídeos completos sem tarja... 🙈 Mas assim que você liberar seu acesso VIP, eu te mando tudo na hora sem censura!',
          delayMs: 1200,
        });
        if (defaultAudio) {
          replies.push({ type: 'audio', audioPreset: defaultAudio, delayMs: 1400 });
        }
        replies.push({ type: 'plans', delayMs: 700 });
      } else if (isCompliment) {
        replies.push({
          type: 'text',
          text: 'Amei ouvir isso de você, vida... 😍 Tô ficando com muita vontade de te mostrar tudo o que eu faço no privado 😈🔥',
          delayMs: 1100,
        });
        if (chatCfg?.alwaysProposePlans !== false && plans.length > 0) {
          replies.push({ type: 'text', text: unlockPrompt, delayMs: 1000 });
          replies.push({ type: 'plans', delayMs: 600 });
        }
      } else if (isGreeting) {
        replies.push({
          type: 'text',
          text: `Oie amor! 💋 Que bom que você terminou meu quiz e veio direto pro meu WhatsApp! Tô online aqui agora só pra você...`,
          delayMs: 1000,
        });
        if (defaultAudio) {
          replies.push({ type: 'audio', audioPreset: defaultAudio, delayMs: 1500 });
        }
        if (chatCfg?.alwaysProposePlans !== false && plans.length > 0) {
          replies.push({ type: 'text', text: unlockPrompt, delayMs: 900 });
          replies.push({ type: 'plans', delayMs: 600 });
        }
      } else {
        replies.push({
          type: 'text',
          text: `Adorei o que você escreveu, gatinho... 😈🔥 Tô aqui te esperando no privado pra gente ir muito além.\n\n${unlockPrompt}`,
          delayMs: 1200,
        });
        if (plans.length > 0) {
          replies.push({ type: 'plans', delayMs: 700 });
        }
      }

      return res.json({ ok: true, replies });
    })
  );

  app.post(
    '/api/public/profiles/:slug/charge',
    asyncHandler(async (req, res) => {
      const slug = String(req.params.slug || '').trim();
      const profile = store.findProfileBySlug(slug);
      if (!profile) return res.status(404).json({ error: 'Perfil não encontrado.' });
      const body = (req.body || {}) as {
        productId?: string;
        upsellId?: string | null;
        amountCentsOverride?: number;
        sessionId?: string;
        leadToken?: string;
        customerName?: string;
      };
      if (!body.productId) return res.status(400).json({ error: 'productId é obrigatório.' });
      const sessionId = String(body.sessionId || '').trim();
      const token = String(req.headers['x-lead-token'] || body.leadToken || '').trim();
      if (!sessionId || !verifyLeadSession(token, profile.slug, sessionId)) {
        return res.status(403).json({ error: 'Sessão criptografada inválida ou expirada.' });
      }
      try {
        // Cria ou atualiza um Lead real no CRM vinculado a este Chat WhatsApp
        const { lead } = store.upsertLead({
          botId: profile.botId,
          telegramUserId: `wa_${sessionId}`,
          name: body.customerName || `Lead WhatsApp #${sessionId.slice(-4).toUpperCase()}`,
          username: null,
          sourceChatId: `whatsapp:${sessionId}`,
          sourceChatTitle: `WhatsApp Chat (/p/${profile.slug})`,
          lastMessageText: '[Iniciou pagamento PIX no Chat WhatsApp]',
          trackingSource: `whatsapp_quiz:${profile.slug}`,
        });

        const result = await createCharge({
          botId: profile.botId,
          leadId: lead.id,
          productId: body.productId,
          upsellId: body.upsellId || null,
          amountCentsOverride: body.amountCentsOverride,
          customerName: lead.name,
        });
        store.updatePurchase(result.purchase.id, { notes: `whatsapp_session:${sessionId}` });

        const pixAudio = (profile.whatsappChat?.audioPresets || []).find(
          (a) => a.triggerStage === 'on_pix_generated'
        );

        return res.status(201).json({
          ok: true,
          purchase: result.purchase,
          pixCode: result.pixCode,
          checkoutUrl: result.checkoutUrl,
          gatewayName: result.gatewayName,
          amount: formatCents(result.purchase.amountCents),
          audioPreset: pixAudio || null,
        });
      } catch (error) {
        return res.status(502).json({ error: (error as Error).message });
      }
    })
  );

  app.post(
    '/api/public/profiles/:slug/check-payment',
    asyncHandler(async (req, res) => {
      const slug = String(req.params.slug || '').trim();
      const profile = store.findProfileBySlug(slug);
      if (!profile) return res.status(404).json({ error: 'Perfil não encontrado.' });
      const body = (req.body || {}) as { purchaseId?: string; sessionId?: string; leadToken?: string };
      if (!body.purchaseId) return res.status(400).json({ error: 'purchaseId é obrigatório.' });
      const sessionId = String(body.sessionId || '').trim();
      const token = String(req.headers['x-lead-token'] || body.leadToken || '').trim();
      if (!sessionId || !verifyLeadSession(token, profile.slug, sessionId)) {
        return res.status(403).json({ error: 'Sessão criptografada inválida ou expirada.' });
      }
      try {
        const purchase = await reconcilePurchase(body.purchaseId);
        if (!purchase) return res.status(404).json({ error: 'Cobrança não encontrada.' });
        if (purchase.status === 'pago') {
          store.upsertQuizSession({
            sessionId,
            profileId: profile.id,
            slug: profile.slug,
            botId: profile.botId,
            currentStep: Math.max(1, profile.quiz?.questions?.length || 1),
            totalSteps: Math.max(1, profile.quiz?.questions?.length || 1),
            status: 'comprou',
          });
        }
        const linkedBot = store.findBot(profile.botId);
        const paidAudio = (profile.whatsappChat?.audioPresets || []).find(
          (a) => a.triggerStage === 'after_payment'
        );
        return res.json({
          ok: true,
          purchase,
          vipInviteLink: purchase.status === 'pago' ? linkedBot?.vipInviteLink || null : null,
          audioPreset: purchase.status === 'pago' ? paidAudio || null : null,
        });
      } catch (error) {
        return res.status(502).json({ error: (error as Error).message });
      }
    })
  );

  app.post(
    '/api/public/profiles/:slug/click',
    asyncHandler(async (req, res) => {
      const slug = String(req.params.slug || '').trim();
      const buttonId = String(req.body?.buttonId || '').trim();
      if (!buttonId) {
        return res.status(400).json({ error: 'buttonId é obrigatório.' });
      }
      const result = store.recordProfileClick(slug, buttonId);
      if (!result) {
        return res.status(404).json({ error: 'Perfil ou botão não encontrado.' });
      }
      return res.json({ ok: true, clicks: result.button.clicks });
    })
  );

  app.post(
    '/api/public/profiles/:slug/exit',
    asyncHandler(async (req, res) => {
      const slug = String(req.params.slug || '').trim();
      store.recordProfileExit(slug);
      return res.json({ ok: true });
    })
  );
}

// ---------- Rotas administrativas ----------

export function registerAdminRoutes(app: Express): void {
  // Integrações
  const integrationSchema = z.object({
    clientId: z.string().trim().max(100).optional(),
    clientSecret: z.string().trim().max(200).optional(),
    enabled: z.boolean().optional(),
  });

  app.post(
    '/api/integrations/syncpay',
    asyncHandler(async (req, res) => {
      const parsed = integrationSchema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
      const patch: Parameters<typeof store.updateIntegrations>[0] = {};
      if (parsed.data.clientId !== undefined) {
        const id = parsed.data.clientId;
        if (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
          return res.status(400).json({ error: 'Client ID da SyncPay deve ser um UUID válido.' });
        }
        patch.clientId = id;
      }
      if (parsed.data.clientSecret !== undefined && parsed.data.clientSecret !== '') {
        patch.clientSecretEnc = encryptSecret(parsed.data.clientSecret);
      }
      if (parsed.data.enabled !== undefined) patch.enabled = parsed.data.enabled;
      store.updateIntegrations(patch);
      return res.json({ ok: true, integrations: store.getPublicState().integrations });
    })
  );

  app.post(
    '/api/integrations/syncpay/test',
    asyncHandler(async (_req, res) => {
      if (!isConfigured()) {
        return res.status(400).json({ error: 'Informe Client ID e Client Secret da SyncPay primeiro.' });
      }
      const started = Date.now();
      try {
        await getAccessToken();
        return res.json({ ok: true, latencyMs: Date.now() - started });
      } catch (error) {
        const normalized = normalizeError(error);
        return res.status(502).json({ error: normalized.message, details: normalized.details });
      }
    })
  );

  app.post('/api/integrations/syncpay/rotate-webhook', (_req, res) => {
    const token = randomToken(24);
    store.updateIntegrations({ webhookToken: token });
    return res.json({ ok: true, webhookUrl: webhookUrl(), integrations: store.getPublicState().integrations });
  });

  // Gateways Multi-Provedor (Principal, Secundária, Terciária, etc.)
  const gatewayProviders = ['syncpay', 'mercadopago', 'pushinpay', 'asaas', 'custom_pix'] as const;
  const createGatewaySchema = z.object({
    provider: z.enum(gatewayProviders),
    name: z.string().trim().min(1, 'Informe um nome para a gateway.').max(80),
    enabled: z.boolean().optional(),
    priority: z.number().int().min(1).max(50).optional(),
    publicKey: z.string().trim().max(200).optional(),
    secretKey: z.string().trim().max(400).optional(),
    pixKey: z.string().trim().max(500).optional(),
    checkoutUrl: z.string().trim().max(500).optional(),
    sandbox: z.boolean().optional(),
  });

  app.post('/api/gateways', (req, res) => {
    const parsed = createGatewaySchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
    const now = new Date().toISOString();
    const gw: PaymentGatewayConfig = {
      id: newId('gw'),
      provider: parsed.data.provider as PaymentGatewayProvider,
      name: parsed.data.name,
      enabled: parsed.data.enabled ?? true,
      priority: parsed.data.priority ?? store.integrations.gateways.length + 1,
      publicKey: parsed.data.publicKey || '',
      secretEnc: parsed.data.secretKey ? encryptSecret(parsed.data.secretKey) : '',
      webhookToken: randomToken(24),
      pixKey: parsed.data.pixKey || undefined,
      checkoutUrl: parsed.data.checkoutUrl || undefined,
      sandbox: parsed.data.sandbox ?? false,
      lastStatus: 'untested',
      createdAt: now,
      updatedAt: now,
    };
    store.addGateway(gw);
    return res.status(201).json({ ok: true, integrations: store.getPublicState().integrations });
  });

  app.patch('/api/gateways/:id', (req, res) => {
    const parsed = createGatewaySchema.partial().safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
    const existing = store.findGateway(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Gateway não encontrada.' });
    const patch: Partial<PaymentGatewayConfig> = {};
    if (parsed.data.name !== undefined) patch.name = parsed.data.name;
    if (parsed.data.enabled !== undefined) patch.enabled = parsed.data.enabled;
    if (parsed.data.priority !== undefined) patch.priority = parsed.data.priority;
    if (parsed.data.publicKey !== undefined) patch.publicKey = parsed.data.publicKey;
    if (parsed.data.secretKey !== undefined && parsed.data.secretKey !== '') {
      patch.secretEnc = encryptSecret(parsed.data.secretKey);
    }
    if (parsed.data.pixKey !== undefined) patch.pixKey = parsed.data.pixKey;
    if (parsed.data.checkoutUrl !== undefined) patch.checkoutUrl = parsed.data.checkoutUrl;
    if (parsed.data.sandbox !== undefined) patch.sandbox = parsed.data.sandbox;
    store.updateGateway(req.params.id, patch);
    return res.json({ ok: true, integrations: store.getPublicState().integrations });
  });

  app.post('/api/gateways/reorder', (req, res) => {
    const schema = z.object({ orderedIds: z.array(z.string().min(1)).min(1) });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
    store.reorderGateways(parsed.data.orderedIds);
    return res.json({ ok: true, integrations: store.getPublicState().integrations });
  });

  app.post(
    '/api/gateways/:id/test',
    asyncHandler(async (req, res) => {
      try {
        const result = await testGatewayConnection(req.params.id);
        return res.json({
          ...result,
          integrations: store.getPublicState().integrations,
        });
      } catch (error) {
        return res.status(502).json({
          error: (error as Error).message,
          integrations: store.getPublicState().integrations,
        });
      }
    })
  );

  app.post('/api/gateways/:id/rotate-webhook', (req, res) => {
    const gw = store.findGateway(req.params.id);
    if (!gw) return res.status(404).json({ error: 'Gateway não encontrada.' });
    const updated = store.updateGateway(req.params.id, { webhookToken: randomToken(24) });
    return res.json({
      ok: true,
      webhookUrl: updated ? gatewayWebhookUrl(updated) : '',
      integrations: store.getPublicState().integrations,
    });
  });

  app.delete('/api/gateways/:id', (req, res) => {
    if (!store.removeGateway(req.params.id)) {
      return res.status(404).json({ error: 'Gateway não encontrada.' });
    }
    return res.json({ ok: true, integrations: store.getPublicState().integrations });
  });

  // Templates
  const buttonSchema = z.object({
    text: z.string().trim().min(1).max(64),
    url: z.string().trim().optional(),
    callbackData: z.string().trim().max(64).optional(),
    actionType: z
      .enum(['url', 'callback', 'buy_plan', 'accept_terms', 'view_plans', 'accept_upsell', 'decline_upsell'])
      .optional(),
    planId: z.string().nullable().optional(),
    upsellId: z.string().nullable().optional(),
    color: z.enum(['default', 'green', 'red', 'purple', 'amber']).optional(),
    row: z.number().int().min(0).max(10).optional(),
    order: z.number().int().min(0).max(50).optional(),
  });

  const mediaGridItemSchema = z.object({
    id: z.string(),
    url: z.string().trim(),
    type: z.enum(['photo', 'video']),
    position: z.enum(['main-left', 'top-right', 'bottom-right', 'auto']).optional(),
  });

  const templateSchema = z.object({
    name: z.string().trim().min(1, 'Informe um nome.').max(80),
    category: z.enum(templateCategories),
    body: z.string().trim().min(1, 'Escreva a mensagem.').max(4_096),
    buttons: z.array(buttonSchema).max(10).optional(),
    mediaUrl: z.string().trim().nullable().optional(),
    mediaType: z.enum(['photo', 'video', 'animation', 'none']).optional(),
    mediaMode: z.enum(['single', 'grid', 'none']).optional(),
    mediaGrid: z.array(mediaGridItemSchema).max(10).optional(),
    weight: z.number().int().min(1).max(50).optional(),
    active: z.boolean().optional(),
    tags: z.array(z.string().trim().max(30)).max(10).optional(),
  });

  app.post('/api/templates', (req, res) => {
    const parsed = templateSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
    const now = new Date().toISOString();
    const template: MessageTemplate = {
      id: newId('tpl'),
      name: parsed.data.name,
      category: parsed.data.category,
      body: parsed.data.body,
      buttons: parsed.data.buttons || [],
      mediaUrl: parsed.data.mediaUrl || null,
      mediaType: parsed.data.mediaType || 'none',
      mediaMode: parsed.data.mediaMode || 'single',
      mediaGrid: parsed.data.mediaGrid || [],
      active: parsed.data.active !== false,
      weight: parsed.data.weight || 1,
      variantOf: null,
      tags: parsed.data.tags || [],
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    store.addTemplate(template);
    return res.status(201).json({ ok: true, template });
  });

  app.patch('/api/templates/:id', (req, res) => {
    const parsed = templateSchema.partial().safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
    const template = store.updateTemplate(req.params.id, parsed.data as Partial<MessageTemplate>);
    if (!template) return res.status(404).json({ error: 'Template não encontrado.' });
    return res.json({ ok: true, template });
  });

  app.delete('/api/templates/:id', (req, res) => {
    if (!store.removeTemplate(req.params.id)) {
      return res.status(404).json({ error: 'Template não encontrado.' });
    }
    return res.json({ ok: true });
  });

  app.post(
    '/api/templates/preview',
    asyncHandler(async (req, res) => {
      const schema = z.object({
        body: z.string().min(1).max(4_096),
        leadId: z.string().optional().nullable(),
        productId: z.string().optional().nullable(),
        botId: z.string().optional().nullable(),
      });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
      const lead = parsed.data.leadId ? store.findLeadById(parsed.data.leadId) : null;
      const product = parsed.data.productId ? store.findProduct(parsed.data.productId) : null;
      const bot = parsed.data.botId ? store.findBot(parsed.data.botId) : store.rawBots[0];
      const context = contextForLead(
        lead || { name: 'Cliente Exemplo', username: null },
        bot,
        product
      );
      return res.json({ ok: true, text: renderTemplate(parsed.data.body, context) });
    })
  );

  const generateSchema = z.object({
    brief: z.string().trim().min(3, 'Descreva a oferta em poucas palavras.').max(400),
    category: z.enum(templateCategories),
    count: z.number().int().min(1).max(20).default(5),
    productId: z.string().nullable().optional(),
    save: z.boolean().default(true),
  });

  app.post('/api/templates/generate', (req, res) => {
    const parsed = generateSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
    const product = parsed.data.productId ? store.findProduct(parsed.data.productId) : null;
    const variants = generateVariants({
      brief: parsed.data.brief,
      category: parsed.data.category as TemplateCategory,
      count: parsed.data.count,
      product: product || null,
    });
    const now = new Date().toISOString();
    const created: MessageTemplate[] = [];
    if (parsed.data.save) {
      for (const variant of variants) {
        const template: MessageTemplate = {
          id: newId('tpl'),
          name: variant.name,
          category: variant.category,
          body: variant.body,
          buttons: variant.buttons,
          mediaUrl: null,
          active: true,
          weight: 1,
          variantOf: null,
          tags: ['gerado'],
          usageCount: 0,
          createdAt: now,
          updatedAt: now,
        };
        store.addTemplate(template);
        created.push(template);
      }
    }
    return res.json({ ok: true, variants, created, saved: parsed.data.save });
  });

  // Sequências
  const stepSchema = z.object({
    delayMinutes: z.number().int().min(0).max(60 * 24 * 30),
    templateId: z.string().trim().min(1),
  });

  const sequenceSchema = z.object({
    botId: z.string().min(1),
    name: z.string().trim().min(1, 'Informe um nome.').max(80),
    productId: z.string().nullable().optional(),
    active: z.boolean().optional(),
    steps: z.array(stepSchema).min(1, 'Adicione pelo menos um passo.').max(10),
    startsAt: z.string().datetime({ offset: true }).nullable().optional(),
    endsAt: z.string().datetime({ offset: true }).nullable().optional(),
    quietHoursStart: z.number().int().min(0).max(23).optional(),
    quietHoursEnd: z.number().int().min(0).max(23).optional(),
    maxMessagesPerLead: z.number().int().min(1).max(20).optional(),
    stopOnStatus: z.array(z.enum(leadStatuses)).max(5).optional(),
  });

  function validateSequence(input: z.infer<typeof sequenceSchema>): string | null {
    if (!store.findBot(input.botId)) return 'Bot não encontrado.';
    for (const step of input.steps) {
      if (!store.findTemplate(step.templateId)) return 'Um dos passos aponta para um template inexistente.';
    }
    if (input.startsAt && input.endsAt && input.endsAt < input.startsAt) {
      return 'A data de término precisa ser depois da data de início.';
    }
    return null;
  }

  app.post('/api/sequences', (req, res) => {
    const parsed = sequenceSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
    const invalid = validateSequence(parsed.data);
    if (invalid) return res.status(400).json({ error: invalid });
    const now = new Date().toISOString();
    const sequence: FollowUpSequence = {
      id: newId('seq'),
      botId: parsed.data.botId,
      name: parsed.data.name,
      steps: parsed.data.steps,
      active: parsed.data.active !== false,
      productId: parsed.data.productId || null,
      startsAt: parsed.data.startsAt || null,
      endsAt: parsed.data.endsAt || null,
      quietHoursStart: parsed.data.quietHoursStart ?? 8,
      quietHoursEnd: parsed.data.quietHoursEnd ?? 22,
      maxMessagesPerLead: parsed.data.maxMessagesPerLead ?? 3,
      stopOnStatus: parsed.data.stopOnStatus || ['cliente', 'arquivado'],
      createdAt: now,
      updatedAt: now,
    };
    store.addSequence(sequence);
    return res.status(201).json({ ok: true, sequence });
  });

  app.patch('/api/sequences/:id', (req, res) => {
    const parsed = sequenceSchema.partial().safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
    const existing = store.findSequence(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Sequência não encontrada.' });
    const merged = { ...existing, ...parsed.data } as z.infer<typeof sequenceSchema>;
    const invalid = validateSequence(merged);
    if (invalid) return res.status(400).json({ error: invalid });
    const sequence = store.updateSequence(req.params.id, parsed.data as Partial<FollowUpSequence>);
    return res.json({ ok: true, sequence });
  });

  app.delete('/api/sequences/:id', (req, res) => {
    if (!store.removeSequence(req.params.id)) {
      return res.status(404).json({ error: 'Sequência não encontrada.' });
    }
    return res.json({ ok: true });
  });

  app.post(
    '/api/sequences/:id/preview',
    asyncHandler(async (req, res) => {
      const sequence = store.findSequence(req.params.id);
      if (!sequence) return res.status(404).json({ error: 'Sequência não encontrada.' });
      const product = sequence.productId ? store.findProduct(sequence.productId) : null;
      const bot = store.findBot(sequence.botId);
      const previews = sequence.steps.map((step) => {
        const template = store.findTemplate(step.templateId);
        return {
          delayMinutes: step.delayMinutes,
          templateId: step.templateId,
          templateName: template?.name || 'Template removido',
          text: template
            ? renderTemplate(
                template.body,
                contextForLead({ name: 'Cliente Exemplo', username: 'cliente' }, bot, product)
              )
            : '',
        };
      });
      return res.json({ ok: true, previews });
    })
  );

  // Produtos / Planos Avançados
  const productSchema = z.object({
    name: z.string().trim().min(1, 'Informe o nome do plano/produto.').max(80),
    description: z.string().trim().max(500).optional(),
    priceCents: z.number().int().min(100, 'Preço mínimo de R$ 1,00.').max(100_000_000),
    compareAtPriceCents: z.number().int().min(0).max(100_000_000).nullable().optional(),
    badge: z.string().trim().max(40).nullable().optional(),
    durationDays: z.number().int().min(0).max(3650).nullable().optional(),
    benefits: z.array(z.string().trim().max(120)).max(15).optional(),
    vipAccess: z.boolean().optional(),
    order: z.number().int().min(0).max(100).optional(),
    botIds: z.array(z.string()).optional(),
    pixCode: z.string().trim().max(1_500).nullable().optional(),
    checkoutUrl: z.string().trim().url().nullable().optional().or(z.literal('')),
    deliveryText: z.string().trim().max(4_096).optional(),
    active: z.boolean().optional(),
  });

  app.post('/api/products', (req, res) => {
    const parsed = productSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
    const now = new Date().toISOString();
    const product: Product = {
      id: newId('prod'),
      name: parsed.data.name,
      description: parsed.data.description || '',
      priceCents: parsed.data.priceCents,
      compareAtPriceCents: parsed.data.compareAtPriceCents ?? null,
      currency: 'BRL',
      badge: parsed.data.badge || null,
      durationDays: parsed.data.durationDays ?? null,
      benefits: parsed.data.benefits || [],
      vipAccess: parsed.data.vipAccess ?? true,
      order: parsed.data.order ?? store.rawProducts.length + 1,
      botIds: parsed.data.botIds || [],
      pixCode: parsed.data.pixCode || null,
      checkoutUrl: parsed.data.checkoutUrl || null,
      deliveryText: parsed.data.deliveryText || '',
      active: parsed.data.active !== false,
      createdAt: now,
      updatedAt: now,
    };
    store.addProduct(product);
    return res.status(201).json({ ok: true, product });
  });

  app.patch('/api/products/:id', (req, res) => {
    const parsed = productSchema.partial().safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
    const patch = { ...parsed.data };
    if (patch.checkoutUrl === '') patch.checkoutUrl = null;
    const product = store.updateProduct(req.params.id, patch as Partial<Product>);
    if (!product) return res.status(404).json({ error: 'Produto não encontrado.' });
    return res.json({ ok: true, product });
  });

  app.delete('/api/products/:id', (req, res) => {
    if (!store.removeProduct(req.params.id)) {
      return res.status(404).json({ error: 'Produto não encontrado.' });
    }
    return res.json({ ok: true });
  });

  // Upsells & Fluxos de Upsell / Downsell
  const upsellSchema = z.object({
    name: z.string().trim().min(1, 'Informe um nome interno para o upsell.').max(80),
    title: z.string().trim().min(1, 'Informe o título da oferta.').max(120),
    description: z.string().trim().max(500).optional(),
    trigger: z.enum(['after_purchase', 'on_plan_select', 'on_decline', 'manual']),
    triggerPlanIds: z.array(z.string()).optional(),
    offerPlanId: z.string().nullable().optional(),
    priceCents: z.number().int().min(100, 'Preço mínimo de R$ 1,00.').max(100_000_000),
    discountPercent: z.number().int().min(0).max(95).optional(),
    delaySeconds: z.number().int().min(0).max(300).optional(),
    messageText: z.string().trim().min(1, 'Escreva a mensagem da oferta.').max(4_096),
    mediaUrl: z.string().trim().nullable().optional(),
    mediaType: z.enum(['photo', 'video', 'animation', 'none']).optional(),
    mediaMode: z.enum(['single', 'grid', 'none']).optional(),
    mediaGrid: z.array(mediaGridItemSchema).max(10).optional(),
    buttons: z.array(buttonSchema).max(12).optional(),
    nextUpsellOnAcceptId: z.string().nullable().optional(),
    nextUpsellOnDeclineId: z.string().nullable().optional(),
    deliveryText: z.string().trim().max(4_096).optional(),
    active: z.boolean().optional(),
    order: z.number().int().min(0).max(100).optional(),
  });

  app.post('/api/upsells', (req, res) => {
    const parsed = upsellSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
    const now = new Date().toISOString();
    const upsell: UpsellOffer = {
      id: newId('ups'),
      name: parsed.data.name,
      title: parsed.data.title,
      description: parsed.data.description || '',
      trigger: parsed.data.trigger,
      triggerPlanIds: parsed.data.triggerPlanIds || [],
      offerPlanId: parsed.data.offerPlanId || null,
      priceCents: parsed.data.priceCents,
      discountPercent: parsed.data.discountPercent ?? 0,
      delaySeconds: parsed.data.delaySeconds ?? 2,
      messageText: parsed.data.messageText,
      mediaUrl: parsed.data.mediaUrl || null,
      mediaType: parsed.data.mediaType || 'none',
      mediaMode: parsed.data.mediaMode || 'none',
      mediaGrid: parsed.data.mediaGrid || [],
      buttons: parsed.data.buttons || [],
      nextUpsellOnAcceptId: parsed.data.nextUpsellOnAcceptId || null,
      nextUpsellOnDeclineId: parsed.data.nextUpsellOnDeclineId || null,
      deliveryText: parsed.data.deliveryText || '',
      active: parsed.data.active !== false,
      order: parsed.data.order ?? store.rawUpsells.length + 1,
      impressions: 0,
      acceptedCount: 0,
      declinedCount: 0,
      revenueCents: 0,
      createdAt: now,
      updatedAt: now,
    };
    store.addUpsell(upsell);
    return res.status(201).json({ ok: true, upsell });
  });

  app.patch('/api/upsells/:id', (req, res) => {
    const parsed = upsellSchema.partial().safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
    const upsell = store.updateUpsell(req.params.id, parsed.data as Partial<UpsellOffer>);
    if (!upsell) return res.status(404).json({ error: 'Upsell não encontrado.' });
    return res.json({ ok: true, upsell });
  });

  app.delete('/api/upsells/:id', (req, res) => {
    if (!store.removeUpsell(req.params.id)) {
      return res.status(404).json({ error: 'Upsell não encontrado.' });
    }
    return res.json({ ok: true });
  });

  app.post(
    '/api/upsells/:id/send',
    asyncHandler(async (req, res) => {
      const schema = z.object({ botId: z.string().min(1), leadId: z.string().min(1) });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
      const upsell = store.findUpsell(req.params.id);
      if (!upsell) return res.status(404).json({ error: 'Upsell não encontrado.' });
      const result = await sendUpsellOfferToLead(upsell, parsed.data.botId, parsed.data.leadId);
      if (!result.ok) return res.status(502).json({ error: result.error || 'Falha ao enviar upsell.' });
      return res.json({ ok: true });
    })
  );

  // Cobranças Pix (Multi-Gateway com Failover)
  const chargeSchema = z.object({
    botId: z.string().min(1),
    leadId: z.string().nullable().optional(),
    productId: z.string().min(1),
    gatewayId: z.string().nullable().optional(),
    upsellId: z.string().nullable().optional(),
    amountCentsOverride: z.number().int().min(100).max(100_000_000).optional(),
    customerName: z.string().trim().max(120).optional(),
    customerEmail: z.string().trim().max(160).optional(),
    customerDocument: z.string().trim().max(20).optional(),
    customerPhone: z.string().trim().max(20).optional(),
  });

  app.post(
    '/api/charges',
    asyncHandler(async (req, res) => {
      const parsed = chargeSchema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
      const activeGateways = store.getPublicState().integrations.gateways.filter((g) => g.enabled && g.configured);
      if (activeGateways.length === 0) {
        return res.status(400).json({
          error: 'Nenhuma gateway de pagamento ativa e configurada. Configure uma gateway em Vendas & Gateways.',
        });
      }
      try {
        const result = await createCharge(parsed.data);
        return res.status(201).json({
          ok: true,
          purchase: result.purchase,
          pixCode: result.pixCode,
          checkoutUrl: result.checkoutUrl,
          gatewayName: result.gatewayName,
          amount: formatCents(result.purchase.amountCents),
          warning: result.warning,
        });
      } catch (error) {
        return res.status(502).json({ error: (error as Error).message });
      }
    })
  );

  // Compras
  const purchaseSchema = z.object({
    botId: z.string().min(1),
    leadId: z.string().nullable().optional(),
    productId: z.string().nullable().optional(),
    amountCents: z.number().int().min(0).max(100_000_000),
    status: z.enum(['pendente', 'pago', 'cancelado', 'reembolsado']).optional(),
    method: z.enum(['pix', 'cartao', 'outro']).optional(),
    customerName: z.string().trim().max(120).optional(),
    customerEmail: z.string().trim().max(160).optional(),
    customerDocument: z.string().trim().max(20).optional(),
    notes: z.string().trim().max(1_000).optional(),
    externalId: z.string().trim().max(120).nullable().optional(),
  });

  app.post(
    '/api/purchases',
    asyncHandler(async (req, res) => {
      const parsed = purchaseSchema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
      if (!store.findBot(parsed.data.botId)) {
        return res.status(404).json({ error: 'Bot não encontrado.' });
      }
      try {
        const purchase = registerManualPurchase(parsed.data);
        if (purchase.status === 'pago') {
          await confirmPayment(purchase.id, { deliver: true });
        }
        const fresh = store.rawPurchases.find((item) => item.id === purchase.id) || purchase;
        return res.status(201).json({ ok: true, purchase: fresh });
      } catch (error) {
        return res.status(400).json({ error: (error as Error).message });
      }
    })
  );

  app.patch(
    '/api/purchases/:id',
    asyncHandler(async (req, res) => {
      const schema = z.object({
        status: z.enum(['pendente', 'pago', 'cancelado', 'reembolsado']).optional(),
        notes: z.string().trim().max(1_000).optional(),
      });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
      const existing = store.rawPurchases.find((item) => item.id === req.params.id);
      if (!existing) return res.status(404).json({ error: 'Compra não encontrada.' });
      if (parsed.data.notes !== undefined) {
        store.updatePurchase(existing.id, { notes: parsed.data.notes });
      }
      if (parsed.data.status === 'pago') {
        const result = await confirmPayment(existing.id, { deliver: true });
        return res.json({
          ok: true,
          purchase: result.purchase,
          delivered: result.delivered,
          deliveryError: result.deliveryError,
        });
      }
      if (parsed.data.status) {
        const purchase = store.updatePurchase(existing.id, {
          status: parsed.data.status,
          ...(parsed.data.status === 'reembolsado'
            ? { refundedAt: new Date().toISOString() }
            : {}),
        });
        return res.json({ ok: true, purchase });
      }
      return res.json({ ok: true, purchase: store.rawPurchases.find((item) => item.id === existing.id) });
    })
  );

  app.post(
    '/api/purchases/:id/reconcile',
    asyncHandler(async (req, res) => {
      try {
        const purchase = await reconcilePurchase(req.params.id);
        if (!purchase) return res.status(404).json({ error: 'Compra não encontrada.' });
        return res.json({ ok: true, purchase });
      } catch (error) {
        return res.status(502).json({ error: (error as Error).message });
      }
    })
  );

  app.post(
    '/api/purchases/:id/deliver',
    asyncHandler(async (req, res) => {
      const result = await resendDelivery(req.params.id);
      if (!result.ok) return res.status(502).json({ error: result.error || 'Falha ao entregar.' });
      return res.json({ ok: true });
    })
  );

  // Controle manual do follow-up de um lead
  app.patch('/api/leads/:id/followup', (req, res) => {
    const schema = z.object({
      action: z.enum(['start', 'stop']),
      sequenceId: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
    const lead = store.findLeadById(req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead não encontrado.' });
    if (parsed.data.action === 'stop') {
      stopFollowUpForLead(lead.id, 'Interrompido manualmente pelo operador.');
      return res.json({ ok: true, lead: store.findLeadById(lead.id) });
    }
    const sequence = parsed.data.sequenceId
      ? store.findSequence(parsed.data.sequenceId)
      : store.rawSequences.find(
          (item) => item.botId === lead.botId && item.active && isWithinWindow(item, new Date())
        );
    if (!sequence) return res.status(400).json({ error: 'Nenhuma sequência ativa para este bot.' });
    store.setLeadFollowUp(lead.id, buildFollowUp(sequence, new Date()));
    return res.json({ ok: true, lead: store.findLeadById(lead.id) });
  });

  // Executa o ciclo de automação agora (útil para testar sem esperar o cron)
  app.post(
    '/api/automation/run',
    asyncHandler(async (_req, res) => {
      const started = Date.now();
      const campaigns = await runDueCampaigns();
      const followUps = await runFollowUps(new Date(), 20);
      return res.json({
        ok: true,
        campaigns,
        followUps,
        ms: Date.now() - started,
        automation: store.getPublicState().automation,
      });
    })
  );

  app.post(
    '/api/leads/:id/followup',
    asyncHandler(async (req, res) => {
      const lead = store.findLeadById(req.params.id);
      if (!lead) return res.status(404).json({ error: 'Lead não encontrado.' });
      restartFollowUpForLead(lead.id);
      return res.json({ ok: true, lead: store.findLeadById(lead.id) });
    })
  );

  // ---------- Gerenciamento dos Perfis / Bio Links das Modelos ----------
  const profileButtonSchema = z.object({
    id: z.string().optional(),
    title: z.string().trim().min(1, 'Título do botão é obrigatório.').max(100),
    subtitle: z.string().trim().max(150).optional(),
    url: z.string().trim().min(1, 'URL é obrigatória.'),
    imageUrl: z.string().trim().optional(),
    badge: z.string().trim().max(40).optional(),
    clicks: z.number().int().nonnegative().optional(),
    order: z.number().int().optional(),
    active: z.boolean().optional(),
  });

  const createProfileSchema = z.object({
    botId: z.string().min(1, 'Selecione o bot Telegram vinculado.'),
    slug: z.string().trim().min(2, 'Slug precisa ter pelo menos 2 caracteres.').max(60),
    name: z.string().trim().min(1, 'Nome da modelo é obrigatório.').max(100),
    verified: z.boolean().optional(),
    handle: z.string().trim().min(1, 'Handle/Instagram/TikTok é obrigatório.').max(50),
    bio: z.string().trim().max(500).optional(),
    followersCount: z.string().trim().max(30).optional(),
    bannerUrl: z.string().trim().min(1, 'Foto de capa (banner) é obrigatória.'),
    avatarUrl: z.string().trim().optional(),
    overlayGradient: z.enum(['dark-fade', 'smooth-black', 'violet-glow', 'rose-glow']).optional(),
    socialLinks: z
      .object({
        instagram: z.string().trim().optional(),
        tiktok: z.string().trim().optional(),
        telegram: z.string().trim().optional(),
        twitter: z.string().trim().optional(),
        whatsapp: z.string().trim().optional(),
      })
      .optional(),
    buttons: z.array(profileButtonSchema).optional(),
    extraAction: z
      .object({
        enabled: z.boolean(),
        text: z.string().trim().max(120),
        badge: z.string().trim().max(40).optional(),
        target: z.enum(['quiz', 'whatsapp_chat', 'url']),
        redirectUrl: z.string().trim().max(500).optional(),
      })
      .optional(),
    quiz: z.any().optional(),
    whatsappChat: z.any().optional(),
    active: z.boolean().optional(),
  });

  app.post(
    '/api/profiles',
    asyncHandler(async (req, res) => {
      const parsed = createProfileSchema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
      const profile = store.upsertProfile(parsed.data);
      return res.json({ ok: true, profile });
    })
  );

  app.patch(
    '/api/profiles/:id',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const existing = store.findProfile(id);
      if (!existing) return res.status(404).json({ error: 'Perfil não encontrado.' });
      const parsed = createProfileSchema.partial().safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ error: zodMessage(parsed.error) });
      const profile = store.upsertProfile({
        botId: parsed.data.botId || existing.botId,
        slug: parsed.data.slug || existing.slug,
        name: parsed.data.name || existing.name,
        handle: parsed.data.handle || existing.handle,
        bannerUrl: parsed.data.bannerUrl || existing.bannerUrl,
        verified: parsed.data.verified ?? existing.verified,
        bio: parsed.data.bio ?? existing.bio,
        followersCount: parsed.data.followersCount || existing.followersCount,
        avatarUrl: parsed.data.avatarUrl ?? existing.avatarUrl,
        overlayGradient: parsed.data.overlayGradient || existing.overlayGradient,
        socialLinks: parsed.data.socialLinks || existing.socialLinks,
        buttons: parsed.data.buttons || existing.buttons,
        extraAction: parsed.data.extraAction !== undefined ? parsed.data.extraAction : existing.extraAction,
        quiz: parsed.data.quiz !== undefined ? parsed.data.quiz : existing.quiz,
        whatsappChat: parsed.data.whatsappChat !== undefined ? parsed.data.whatsappChat : existing.whatsappChat,
        active: parsed.data.active ?? existing.active,
        id,
      });
      return res.json({ ok: true, profile });
    })
  );

  app.delete(
    '/api/profiles/:id',
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      const ok = store.removeProfile(id);
      return res.json({ ok });
    })
  );
}

export function purchaseTotals(purchases: Purchase[]) {
  return purchases.reduce((total, purchase) => total + purchase.amountCents, 0);
}
