import type { BotFunnelStageConfig, Lead, MessageLog, TemplateButton } from '../shared/types.js';
import { restartFollowUpForLead } from './followups.js';
import { deliverMessage } from './messaging.js';
import { createCharge, formatCents, reconcilePurchase, sendUpsellOfferToLead } from './purchases.js';
import { newId, store, type StoredBot } from './store.js';
import { contextForLead, renderTemplate } from './templates.js';
import {
  getLocalizedConversationReply,
  getLocalizedHelp,
  normalizeLang,
} from './i18n.js';
import {
  answerCallbackQuery,
  createChatInviteLink,
  getChatMember,
  getChatMemberCount,
  getUpdates,
  normalizeTelegramError,
  sendText,
  TelegramError,
  type TelegramMessage,
  type TelegramUpdate,
} from './telegram.js';

const syncLocks = new Map<string, Promise<unknown>>();

function leadName(message: TelegramMessage): string {
  const from = message.from;
  if (!from) return message.chat.title || 'Contato Telegram';
  return [from.first_name, from.last_name].filter(Boolean).join(' ').trim() || `Usuário ${from.id}`;
}

function messageText(message: TelegramMessage): string {
  if (message.text) return message.text;
  if (message.caption) return message.caption;
  if (message.new_chat_members?.length) return '[entrada de membros]';
  return '[mídia recebida]';
}

function sourceTitle(message: TelegramMessage): string {
  if (message.chat.type === 'private') return 'Conversa privada';
  if (message.chat.type === 'channel') return message.chat.title || 'Canal';
  return message.chat.title || 'Grupo';
}

function renderWelcome(template: string, lead: Lead, bot: StoredBot): string {
  return template
    .replaceAll('{nome}', lead.name.split(' ')[0] || lead.name)
    .replaceAll('{username}', lead.username ? `@${lead.username}` : lead.name)
    .replaceAll('{bot}', bot.firstName);
}

function logOutbound(
  botId: string,
  chatId: string,
  leadId: string | null,
  text: string,
  status: 'enviado' | 'falhou',
  telegramMessageId: string | null,
  error: string | null
): void {
  const message: MessageLog = {
    id: newId('msg'),
    botId,
    leadId,
    chatId,
    direction: 'out',
    text: text.slice(0, 2_000),
    status,
    telegramMessageId,
    error,
    createdAt: new Date().toISOString(),
  };
  store.addMessage(message);
}

async function replyToLead(
  bot: StoredBot,
  _token: string,
  lead: Lead,
  text: string,
  buttons?: Array<{ text: string; url?: string; callbackData?: string; row?: number; order?: number }>,
  media?: {
    imageUrl?: string;
    mediaType?: 'photo' | 'video' | 'animation';
    mediaGrid?: Array<{ url: string; type: 'photo' | 'video' }>;
  }
): Promise<boolean> {
  const res = await deliverMessage(bot.id, lead.telegramUserId, text, {
    leadId: lead.id,
    buttons,
    imageUrl: media?.imageUrl,
    mediaType: media?.mediaType,
    mediaGrid: media?.mediaGrid,
  });
  return res.ok;
}

function getBotStages(bot: StoredBot): BotFunnelStageConfig[] {
  const stages = bot.funnelStages && bot.funnelStages.length > 0 ? bot.funnelStages : store.getDefaultFunnelStages();
  return [...stages].sort((a, b) => a.order - b.order);
}

function getStage(bot: StoredBot, stageId: string): BotFunnelStageConfig | undefined {
  return getBotStages(bot).find((s) => s.id === stageId);
}

function mapTemplateButtons(
  buttons: TemplateButton[] | undefined
): Array<{ text: string; url?: string; callbackData?: string; row?: number; order?: number }> {
  if (!buttons || buttons.length === 0) return [];
  return buttons.map((b, idx) => {
    let callbackData = b.callbackData;
    if (b.actionType === 'buy_plan' && b.planId) callbackData = `buy_plan:${b.planId}`;
    else if (b.actionType === 'view_plans') callbackData = 'menu';
    else if (b.actionType === 'accept_terms') callbackData = 'accept_vip_terms';
    else if (b.actionType === 'accept_upsell' && b.upsellId) callbackData = `accept_upsell:${b.upsellId}`;
    else if (b.actionType === 'decline_upsell' && b.upsellId) callbackData = `decline_upsell:${b.upsellId}`;
    return {
      text: b.text,
      url: b.actionType === 'url' || (!b.actionType && b.url) ? b.url : undefined,
      callbackData: b.actionType === 'url' ? undefined : callbackData,
      row: b.row,
      order: b.order ?? idx,
    };
  });
}

function resolveStagePayload(
  bot: StoredBot,
  lead: Lead,
  stageId: string,
  fallbackText: string,
  fallbackButtons: Array<{ text: string; url?: string; callbackData?: string; row?: number }> = []
) {
  const stage = getStage(bot, stageId);
  const tpl = stage?.templateId ? store.findTemplate(stage.templateId) : undefined;
  const ctx = contextForLead(lead, bot, null);
  const rawText = tpl?.body || stage?.messageText || fallbackText;
  const text = renderTemplate(rawText, ctx);
  const rawButtons = tpl?.buttons?.length ? tpl.buttons : stage?.buttons;
  const buttons = rawButtons && rawButtons.length > 0 ? mapTemplateButtons(rawButtons) : fallbackButtons;

  const mediaUrl = tpl ? tpl.mediaUrl : stage?.mediaUrl;
  const mediaType = tpl ? tpl.mediaType : stage?.mediaType;
  const mediaGrid = (tpl ? tpl.mediaGrid : stage?.mediaGrid)?.filter((m) => m.url).map((m) => ({
    url: m.url,
    type: m.type,
  }));

  return {
    stage,
    text,
    buttons,
    media: {
      imageUrl: mediaUrl || undefined,
      mediaType: mediaType && mediaType !== 'none' ? mediaType : undefined,
      mediaGrid: mediaGrid && mediaGrid.length >= 2 ? mediaGrid : undefined,
    },
  };
}

async function sendPlansMenu(bot: StoredBot, token: string, lead: Lead): Promise<void> {
  const plans = store.rawProducts
    .filter((p) => p.active && (!p.botIds || p.botIds.length === 0 || p.botIds.includes(bot.id)))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const stagePayload = resolveStagePayload(
    bot,
    lead,
    'plans_checkout',
    `🔥 **PLANOS VIP EXCLUSIVOS — ${bot.firstName}**\n\nEscolha o seu plano abaixo para gerar o **PIX Copia e Cola** na hora:`
  );

  if (plans.length === 0) {
    await replyToLead(
      bot,
      token,
      lead,
      `⚠️ Nenhum plano VIP ativo configurado no momento. Fale com o suporte ou tente novamente em instantes.`,
      [{ text: '🔄 ATUALIZAR PLANOS', callbackData: 'menu' }]
    );
    return;
  }

  const planLines = plans.map((p, idx) => {
    const price = formatCents(p.priceCents);
    const compare = p.compareAtPriceCents && p.compareAtPriceCents > p.priceCents
      ? ` (de ${formatCents(p.compareAtPriceCents)})`
      : '';
    const badge = p.badge ? ` [${p.badge}]` : '';
    const benefits = p.benefits?.length ? `\n   • ${p.benefits.slice(0, 3).join('\n   • ')}` : '';
    return `${idx + 1}️⃣ **${p.name}**${badge} — **${price}**${compare}${benefits}`;
  });

  const fullText = `${stagePayload.text}\n\n${planLines.join('\n\n')}`;
  const planButtons = plans.map((p, idx) => ({
    text: `${p.badge ? '🔥 ' : '💎 '}${p.name} — ${formatCents(p.priceCents)}`,
    callbackData: `buy_plan:${p.id}`,
    row: idx,
  }));

  await replyToLead(bot, token, lead, fullText, [...planButtons, ...stagePayload.buttons], stagePayload.media);
}

async function handleBuyPlan(
  bot: StoredBot,
  token: string,
  lead: Lead,
  productId: string,
  upsellId?: string,
  amountCentsOverride?: number
): Promise<void> {
  const product = store.findProduct(productId);
  if (!product || !product.active) {
    await replyToLead(bot, token, lead, '⚠️ Este plano não está mais disponível. Veja os planos ativos:', [
      { text: '💎 VER PLANOS ATIVOS', callbackData: 'menu' },
    ]);
    return;
  }

  try {
    const result = await createCharge({
      botId: bot.id,
      leadId: lead.id,
      productId: product.id,
      upsellId: upsellId || null,
      amountCentsOverride,
      customerName: lead.name,
    });

    const priceLabel = formatCents(result.purchase.amountCents);
    const pixText = [
      `💳 **PIX GERADO COM SUCESSO!**`,
      `📦 Plano: **${product.name}**`,
      `💰 Valor: **${priceLabel}**`,
      `🏦 Gateway: ${result.gatewayName}`,
      ``,
      `Copie o código **PIX Copia e Cola** abaixo e pague no app do seu banco:`,
      ``,
      result.pixCode ? `\`${result.pixCode}\`` : 'Clique no link de pagamento abaixo:',
      ``,
      `Assim que pagar, clique em **Verificar Pagamento** para liberar seu acesso na hora!`,
    ].join('\n');

    const buttons: Array<{ text: string; url?: string; callbackData?: string; row?: number }> = [];
    if (result.checkoutUrl && /^https?:\/\//i.test(result.checkoutUrl)) {
      buttons.push({ text: '🌐 ABRIR LINK DE PAGAMENTO', url: result.checkoutUrl, row: 0 });
    }
    buttons.push({
      text: '🔄 JÁ PAGUEI, VERIFICAR AGORA',
      callbackData: `check_payment:${result.purchase.id}`,
      row: 1,
    });
    await replyToLead(bot, token, lead, pixText, buttons);
  } catch (err) {
    // Fallback para chave PIX manual ou link de checkout cadastrado no plano
    if (product.pixCode || product.checkoutUrl) {
      const fallbackText = [
        `💳 **PAGAMENTO — ${product.name}**`,
        `💰 Valor: **${formatCents(amountCentsOverride || product.priceCents)}**`,
        ``,
        product.pixCode ? `PIX Copia e Cola:\n\`${product.pixCode}\`` : '',
      ]
        .filter(Boolean)
        .join('\n');
      const btns: Array<{ text: string; url?: string; callbackData?: string; row?: number }> = [];
      if (product.checkoutUrl) btns.push({ text: '💳 PAGAR AGORA', url: product.checkoutUrl, row: 0 });
      btns.push({ text: '🔄 JÁ PAGUEI, LIBERAR VIP', callbackData: 'check_vip_access', row: 1 });
      await replyToLead(bot, token, lead, fallbackText, btns);
    } else {
      await replyToLead(
        bot,
        token,
        lead,
        `⚠️ Não foi possível gerar o PIX agora (${err instanceof Error ? err.message : 'erro na gateway'}). Tente novamente em instantes.`,
        [{ text: '🔄 TENTAR NOVAMENTE', callbackData: `buy_plan:${product.id}` }]
      );
    }
  }
}

async function notifyAdmin(bot: StoredBot, token: string, lead: Lead): Promise<void> {
  const settings = store.settings;
  if (!settings.notifyNewLeads || !settings.adminChatId) return;
  if (settings.adminChatId === lead.telegramUserId) return;
  const username = lead.username ? `@${lead.username}` : 'sem username';
  const text = [
    'Novo lead captado',
    `Bot: ${bot.firstName} (@${bot.username})`,
    `Nome: ${lead.name}`,
    `Telegram: ${username} · ID ${lead.telegramUserId}`,
    `Origem: ${lead.sourceChatTitle}`,
  ].join('\n');
  try {
    await sendText(token, settings.adminChatId, text);
  } catch {
    // Admin notifications must never break update processing.
  }
}

export async function checkAndDeliverVipAccess(
  bot: StoredBot,
  token: string,
  lead: Lead,
  manualTrigger = false
): Promise<{ success: boolean; message?: string }> {
  const reqs = bot.vipRequirements || {
    requireTerms: true,
    requirePayment: true,
    singleUseLink: true,
  };

  const botLang = normalizeLang(bot.language || lead.languageCode);

  if (!bot.vipChannelId) {
    if (manualTrigger) {
      await replyToLead(
        bot,
        token,
        lead,
        botLang === 'en'
          ? '⚠️ VIP Channel is currently being configured by the model. Check back in a few minutes!'
          : botLang === 'es'
          ? '⚠️ El Canal VIP está siendo preparado por la modelo. ¡Vuelve a consultar en unos minutos!'
          : '⚠️ O Canal VIP está sendo configurado pela modelo. Tente novamente em alguns instantes!'
      );
    }
    return { success: false, message: 'Canal VIP não configurado.' };
  }

  // ETAPA 1: Confirmação de Idade (+18) e Termos de Acesso
  const ageStage = getStage(bot, 'age_gate');
  if (reqs.requireTerms && (ageStage?.enabled !== false) && !lead.vipTermsAccepted) {
    const fallbackTerms =
      botLang === 'en'
        ? `🔞 **AGE & ACCESS VERIFICATION (+18)**\n\nTo access ${bot.firstName}'s exclusive VIP vault, you must confirm you are at least 18 years old and agree to private rules.`
        : botLang === 'es'
        ? `🔞 **VERIFICACIÓN DE EDAD Y TÉRMINOS (+18)**\n\nPara acceder al canal VIP exclusivo de ${bot.firstName}, confirma que tienes 18 años o más y aceptas los términos privados.`
        : `🔞 **VERIFICAÇÃO DE IDADE & TERMOS (+18)**\n\nPara acessar o Canal VIP exclusivo de ${bot.firstName}, confirme que você tem 18 anos ou mais e aceita as diretrizes de acesso privado.`;

    const payload = resolveStagePayload(bot, lead, 'age_gate', fallbackTerms, [
      { text: '🔞 SOU MAIOR DE 18 ANOS E ACEITO', callbackData: 'accept_vip_terms', row: 0 },
      { text: '❌ RECUSAR', callbackData: 'reject_vip_terms', row: 1 },
    ]);
    await replyToLead(bot, token, lead, payload.text, payload.buttons, payload.media);
    return { success: false, message: 'Aguardando termos (+18).' };
  }

  // ETAPA 2: Pagamento Aprovado (PIX ou Cartão)
  if (reqs.requirePayment) {
    const hasApprovedPurchase = store.rawPurchases.some(
      (p) => (p.leadId === lead.id || (lead.username && p.customerEmail.toLowerCase().includes(lead.username.toLowerCase()))) && p.status === 'pago'
    );
    const isClient = lead.status === 'cliente' || hasApprovedPurchase;

    if (!isClient) {
      const fallbackPay =
        botLang === 'en'
          ? `🔒 **RESTRICTED VIP ACCESS**\n\nYour payment has not been confirmed yet. Choose a plan to generate your PIX and unlock instant VIP access.`
          : botLang === 'es'
          ? `🔒 **ACCESO VIP RESTRINGIDO**\n\nTu pago aún no ha sido confirmado. Elige un plan para generar tu pago y desbloquear tu enlace VIP.`
          : `🔒 **ACESSO VIP RESTRITO**\n\nIdentificamos que seu pagamento ainda não foi confirmado. Escolha um plano para gerar seu PIX na hora ou clique em verificar se já pagou:`;

      const payload = resolveStagePayload(bot, lead, 'payment_validation', fallbackPay, [
        { text: '💳 ESCOLHER PLANO E PAGAR PIX', callbackData: 'menu', row: 0 },
        { text: '🔄 JÁ PAGUEI, VERIFICAR', callbackData: 'check_vip_access', row: 1 },
      ]);
      await replyToLead(bot, token, lead, payload.text, payload.buttons, payload.media);
      return { success: false, message: 'Pagamento pendente.' };
    }
  }

  // ETAPA 3: Todas as etapas validadas! Gera o link seguro (anti-vazamento)
  let inviteLink = bot.vipInviteLink;
  if (reqs.singleUseLink && bot.vipChannelId) {
    try {
      const linkRes = await createChatInviteLink(token, bot.vipChannelId, {
        name: `VIP-${lead.telegramUserId}-${Date.now().toString().slice(-4)}`,
        memberLimit: 1, // Anti-vazamento: expira após 1 entrada!
      });
      inviteLink = linkRes.invite_link;
    } catch {
      inviteLink = bot.vipInviteLink || 'https://t.me';
    }
  }

  store.updateLead(lead.id, {
    vipUnlocked: true,
    vipUnlockedAt: new Date().toISOString(),
  });

  const fallbackSuccess =
    botLang === 'en'
      ? `🎉 **CONGRATULATIONS! VIP ACCESS GRANTED!**\n\nAll security and purchase verification steps have been approved. Tap below to enter the VIP channel immediately:`
      : botLang === 'es'
      ? `🎉 **¡FELICITACIONES! ACCESO VIP CONCEDIDO!**\n\nTodas las etapas de verificación y pago han sido aprobadas. Toca el botón para entrar:`
      : `🎉 **PARABÉNS! ACESSO VIP LIBERADO COM SUCESSO!**\n\nTodas as etapas exigidas foram 100% validadas e aprovadas! Seu link único e seguro de entrada está pronto abaixo:`;

  const successPayload = resolveStagePayload(bot, lead, 'vip_delivery', fallbackSuccess);
  const successButtons = [
    { text: '💎 ENTRAR NO CANAL VIP AGORA', url: inviteLink || 'https://t.me', row: 0 },
    ...successPayload.buttons,
  ];

  await replyToLead(bot, token, lead, successPayload.text, successButtons, successPayload.media);
  return { success: true };
}

async function upsertChatFromUpdate(bot: StoredBot, token: string, message: TelegramMessage): Promise<void> {
  if (message.chat.type === 'private') return;
  const existing = store.rawChats.find(
    (chat) => chat.botId === bot.id && chat.telegramChatId === String(message.chat.id)
  );
  const membersCount = existing
    ? existing.membersCount
    : await getChatMemberCount(token, String(message.chat.id));
  const member = existing
    ? null
    : await getChatMember(token, String(message.chat.id), bot.id);
  store.upsertChat({
    botId: bot.id,
    telegramChatId: String(message.chat.id),
    title: message.chat.title || 'Chat Telegram',
    type: message.chat.type === 'channel' ? 'channel' : message.chat.type,
    username: message.chat.username || null,
    membersCount,
    isAdmin: existing
      ? existing.isAdmin
      : Boolean(member && ['administrator', 'creator'].includes(member.status)),
    isActive: true,
  });
}

async function processTelegramUpdateInner(botId: string, update: TelegramUpdate): Promise<void> {
  if (store.hasSeenUpdate(update.update_id)) return;
  const markSeen = () => store.markUpdateSeen(update.update_id);

  const bot = store.findBot(botId);
  if (!bot) {
    markSeen();
    return;
  }
  const token = store.getBotToken(bot.id);
  if (!token) {
    store.updateBot(bot.id, {
      status: 'offline',
      lastError: 'Token ilegível. Reconecte o bot para gerar uma nova chave.',
    });
    markSeen();
    return;
  }

  if (update.callback_query) {
    const query = update.callback_query;
    await answerCallbackQuery(token, query.id, 'Recebido');
    const from = query.from;
    if (from && !from.is_bot) {
      const chat = query.message?.chat;
      const fullName = [from.first_name, from.last_name].filter(Boolean).join(' ').trim();
      const text = `[botão] ${query.data || 'sem dados'}`;
      const { lead, created } = store.upsertLead({
        botId: bot.id,
        telegramUserId: String(from.id),
        name: fullName || `Usuário ${from.id}`,
        username: from.username || null,
        sourceChatId: chat ? String(chat.id) : String(from.id),
        sourceChatTitle: chat && chat.type !== 'private' ? chat.title || 'Grupo' : 'Conversa privada',
        languageCode: from.language_code || null,
        lastMessageText: text,
      });
      store.addMessage({
        id: newId('msg'),
        botId: bot.id,
        leadId: lead.id,
        chatId: chat ? String(chat.id) : String(from.id),
        direction: 'in',
        text,
        status: 'entregue',
        telegramMessageId: query.message ? String(query.message.message_id) : null,
        error: null,
        createdAt: new Date().toISOString(),
      });
      if (created) void notifyAdmin(bot, token, lead);
      restartFollowUpForLead(lead.id);

      const data = String(query.data || '').trim();
      if (data === 'accept_vip_terms') {
        store.updateLead(lead.id, { vipTermsAccepted: true });
        if (bot.operatingMode === 'strict_funnel') {
          await sendPlansMenu(bot, token, { ...lead, vipTermsAccepted: true });
        } else {
          await checkAndDeliverVipAccess(bot, token, { ...lead, vipTermsAccepted: true }, true);
        }
      } else if (data === 'reject_vip_terms') {
        await replyToLead(
          bot,
          token,
          lead,
          '🔞 Entendido! O acesso ao conteúdo VIP é restrito para maiores de 18 anos.'
        );
      } else if (data === 'check_vip_access' || data === 'vip') {
        await checkAndDeliverVipAccess(bot, token, lead, true);
      } else if (data === 'menu' || data === '/menu' || data === 'planos') {
        await sendPlansMenu(bot, token, lead);
      } else if (data.startsWith('buy_plan:')) {
        const planId = data.slice('buy_plan:'.length);
        await handleBuyPlan(bot, token, lead, planId);
      } else if (data.startsWith('check_payment:')) {
        const purchaseId = data.slice('check_payment:'.length);
        try {
          const reconciled = await reconcilePurchase(purchaseId);
          if (reconciled?.status === 'pago') {
            await replyToLead(
              bot,
              token,
              lead,
              '✅ **Pagamento confirmado com sucesso!** Seu acesso já está sendo liberado.',
              bot.vipChannelId ? [{ text: '💎 ENTRAR NO VIP AGORA', callbackData: 'check_vip_access' }] : undefined
            );
          } else {
            await replyToLead(
              bot,
              token,
              lead,
              '⏳ Pagamento ainda está como **pendente** na gateway. Se você acabou de pagar, aguarde alguns segundos e clique novamente:',
              [{ text: '🔄 VERIFICAR NOVAMENTE', callbackData: `check_payment:${purchaseId}` }]
            );
          }
        } catch (err) {
          await replyToLead(
            bot,
            token,
            lead,
            `⚠️ Não foi possível consultar a gateway agora (${err instanceof Error ? err.message : 'erro'}). Tente novamente em instantes.`,
            [{ text: '🔄 TENTAR NOVAMENTE', callbackData: `check_payment:${purchaseId}` }]
          );
        }
      } else if (data.startsWith('accept_upsell:')) {
        const upsellId = data.slice('accept_upsell:'.length);
        const upsell = store.findUpsell(upsellId);
        if (!upsell || !upsell.active) {
          await replyToLead(bot, token, lead, '⚠️ Esta oferta especial não está mais disponível.');
        } else {
          const fallbackPlan = upsell.offerPlanId || store.rawProducts.find((p) => p.active)?.id;
          if (!fallbackPlan) {
            await replyToLead(bot, token, lead, '⚠️ Nenhum plano base configurado para gerar a cobrança.');
          } else {
            await handleBuyPlan(bot, token, lead, fallbackPlan, upsell.id, upsell.priceCents);
          }
        }
      } else if (data.startsWith('decline_upsell:')) {
        const upsellId = data.slice('decline_upsell:'.length);
        const upsell = store.findUpsell(upsellId);
        if (upsell) {
          store.recordUpsellMetric(upsell.id, 'decline');
          if (upsell.nextUpsellOnDeclineId) {
            const nextDownsell = store.findUpsell(upsell.nextUpsellOnDeclineId);
            if (nextDownsell && nextDownsell.active) {
              await sendUpsellOfferToLead(nextDownsell, bot.id, lead.id);
              markSeen();
              return;
            }
          }
        }
        await replyToLead(bot, token, lead, 'Tudo bem, amor! 😊 Seu acesso principal continua ativo e garantido.');
      } else if (data === 'teaser_amostra') {
        const botLang = normalizeLang(bot.language || lead.languageCode);
        const fallbackTeaser =
          botLang === 'en'
            ? `🔥 **UNLOCKED DM TEASER PREVIEW**\n\nHere is a private preview just for opening this chat with me... My full uncensored 4K videos are waiting for you inside my VIP:`
            : botLang === 'es'
            ? `🔥 **ADELANTO EXCLUSIVO EN DM**\n\nAquí tienes un adelanto privado solo por hablarme directamente... Todos mis vídeos completos sin censura en 4K te esperan en mi VIP:`
            : `🔥 **AMOSTRA EXCLUSIVA DESTRAVADA NA DM**\n\nOlha só essa provinha que eu separei só pra você por ter me chamado no privado... Meus vídeos completos em 4K sem tarja nenhuma te esperam no VIP:`;
        const teaserPayload = resolveStagePayload(bot, lead, 'teaser_sample', fallbackTeaser, [
          { text: '💎 VER PLANOS E ENTRAR AGORA', callbackData: 'menu', row: 0 },
          { text: '🔓 DESTRAVAR VIP', callbackData: 'check_vip_access', row: 1 },
        ]);
        await replyToLead(bot, token, lead, teaserPayload.text, teaserPayload.buttons, teaserPayload.media);
      }
    }
    markSeen();
    return;
  }

  if (update.my_chat_member) {
    const chat = update.my_chat_member.chat;
    const status = update.my_chat_member.new_chat_member.status;
    if (chat.type !== 'private') {
      store.upsertChat({
        botId: bot.id,
        telegramChatId: String(chat.id),
        title: chat.title || 'Chat Telegram',
        type: chat.type === 'channel' ? 'channel' : chat.type === 'supergroup' ? 'supergroup' : 'group',
        username: chat.username || null,
        membersCount: await getChatMemberCount(token, String(chat.id)),
        isAdmin: status === 'administrator',
        isActive: status !== 'left' && status !== 'kicked',
      });
    }
    markSeen();
    return;
  }

  if (update.chat_member) {
    const chat = update.chat_member.chat;
    if (chat.type !== 'private') {
      const existing = store.rawChats.find(
        (item) => item.botId === bot.id && item.telegramChatId === String(chat.id)
      );
      if (existing) {
        store.upsertChat({
          ...existing,
          botId: bot.id,
          telegramChatId: String(chat.id),
          title: existing.title,
          type: existing.type,
        });
      }
    }
  }

  const message = update.message || update.edited_message || update.channel_post;
  if (!message) {
    markSeen();
    return;
  }

  await upsertChatFromUpdate(bot, token, message);

  const from = message.from;
  if (!from || from.is_bot) {
    markSeen();
    return;
  }

  const text = messageText(message);
  const rawParts = text.trim().split(/\s+/);
  const normalized = rawParts[0]?.toLowerCase() || '';
  const isStart = normalized === '/start' || normalized.startsWith('/start@');
  const startParam = isStart && rawParts.length > 1 ? rawParts[1].trim() : null;

  const { lead, created } = store.upsertLead({
    botId: bot.id,
    telegramUserId: String(from.id),
    name: leadName(message),
    username: from.username || null,
    sourceChatId: String(message.chat.id),
    sourceChatTitle: sourceTitle(message),
    languageCode: from.language_code || null,
    lastMessageText: text,
    trackingSource: startParam || undefined,
  });

  store.addMessage({
    id: newId('msg'),
    botId: bot.id,
    leadId: lead.id,
    chatId: String(message.chat.id),
    direction: 'in',
    text: text.slice(0, 2_000),
    status: 'entregue',
    telegramMessageId: String(message.message_id),
    error: null,
    createdAt: new Date().toISOString(),
  });

  if (created) {
    void notifyAdmin(bot, token, lead);
  }

  // Qualquer mensagem do lead reancora a sequência de recuperação.
  restartFollowUpForLead(lead.id);

  const settings = store.settings;
  const isMenu = ['/menu', '/planos', '/planes', '/plans'].includes(normalized) || normalized.startsWith('/menu@');
  const isHelp = ['/ajuda', '/help', '/ayuda', '/suporte', '/support'].includes(normalized) || normalized.startsWith('/ajuda@');
  const isVip = ['/vip', '/acesso', '/canal', '/access', '/entrar'].includes(normalized) || normalized.startsWith('/vip@');

  if (message.chat.type === 'private' && settings.autoReplyEnabled) {
    const existingLead = store.rawLeads.find((item) => item.id === lead.id);
    const alreadyReplied = Boolean(existingLead?.tags.includes('boas-vindas-enviada'));
    const botLang = normalizeLang(bot.language || lead.languageCode);
    const mode = bot.operatingMode || 'conversational_sales';

    if (isVip) {
      await checkAndDeliverVipAccess(bot, token, lead, true);
    } else if (isMenu) {
      await sendPlansMenu(bot, token, lead);
    } else if (isHelp) {
      const helpMsg = getLocalizedHelp(botLang, lead.name, bot.firstName);
      await replyToLead(bot, token, lead, helpMsg.text, helpMsg.buttons);
    } else if (mode === 'broadcast_only' && !isStart) {
      // Modo apenas disparo: captura o lead, mas não responde automaticamente no privado.
    } else if (isStart || (!alreadyReplied && created)) {
      const welcomeStage = getStage(bot, 'welcome');
      const ageStage = getStage(bot, 'age_gate');

      // Se estiver em Funil Rígido e o Age Gate estiver ativo e não aceito, envia o Age Gate primeiro!
      if (mode === 'strict_funnel' && ageStage?.enabled && !lead.vipTermsAccepted) {
        await checkAndDeliverVipAccess(bot, token, lead, true);
      } else if (welcomeStage?.enabled !== false) {
        let customText: string | null = null;
        let customButtons: Array<{ text: string; url?: string; callbackData?: string; row?: number }> | null = null;

        if (startParam) {
          const paramLower = startParam.toLowerCase();
          if (paramLower.includes('previa') || paramLower.includes('free')) {
            customText =
              `🔥 **CHAT PRIVADO DESTRAVADO COM SUCESSO!**\n\nOi amor! Vi que você veio do meu **Grupo de Prévias**... que delícia ter você aqui no meu cantinho privado! 🔥\n\nAqui na DM o chat tá 100% liberado pra gente conversar e você ver meus conteúdos sem cortes. Como você quer começar hoje?`;
            customButtons = [
              { text: '💎 VER PLANOS VIP', callbackData: 'menu', row: 0 },
              { text: '📸 VER PRÉVIA NA DM', callbackData: 'teaser_amostra', row: 0 },
              { text: '🔞 DESTRAVAR ACESSO VIP (+18)', callbackData: 'check_vip_access', row: 1 },
            ];
          } else if (paramLower.includes('insta')) {
            customText =
              `💋 **DIRETO DO INSTAGRAM PRA MINHA DM!**\n\nOi vida! Que bom que você clicou no link da minha bio... Aqui no meu VIP não tem limite nem filtro!`;
            customButtons = [
              { text: '💎 CONHECER PLANOS VIP', callbackData: 'menu', row: 0 },
              { text: '🔞 ENTRAR NO VIP AGORA', callbackData: 'check_vip_access', row: 1 },
            ];
          } else if (paramLower.includes('tiktok')) {
            customText =
              `🎬 **DO TIKTOK PRA MINHA DM SECRETA!**\n\nOi gatinho! Você me achou no TikTok e veio até aqui... aqui na minha DM você tem o meu lado sem censura:`;
            customButtons = [
              { text: '💎 VER PLANOS VIP', callbackData: 'menu', row: 0 },
              { text: '🔞 DESTRAVAR MEU VIP (+18)', callbackData: 'check_vip_access', row: 1 },
            ];
          } else if (paramLower.includes('promo') || paramLower.includes('desconto')) {
            customText =
              `🎁 **CONDIÇÃO ESPECIAL ATIVADA!**\n\nVocê destravou o acesso promocional para os meus planos VIP. Escolha abaixo antes que expire:`;
            customButtons = [
              { text: '🎁 VER PLANOS PROMOCIONAIS', callbackData: 'menu', row: 0 },
              { text: '🔞 DESTRAVAR VIP AGORA', callbackData: 'check_vip_access', row: 1 },
            ];
          }
        }

        const fallbackWelcome = settings.welcomeMessage.trim()
          ? renderWelcome(settings.welcomeMessage, lead, bot)
          : `Oie amorzinho, {nome}! 😈 Que delícia te ver por aqui.\n\nEu sou a {bot}, e preparei esse cantinho íntimo e sem censura só pra nós dois.\n\n👇 Escolha abaixo como quer começar:`;
        const stagePayload = resolveStagePayload(bot, lead, 'welcome', fallbackWelcome, [
          { text: '💎 VER PLANOS VIP', callbackData: 'menu', row: 0 },
          { text: '🔥 VER PRÉVIA GRÁTIS', callbackData: 'teaser_amostra', row: 0 },
          { text: '🔞 DESTRAVAR ACESSO VIP (+18)', callbackData: 'check_vip_access', row: 1 },
        ]);

        const textToSend = customText || stagePayload.text;
        const buttonsToSend = customButtons || stagePayload.buttons;
        const sent = await replyToLead(bot, token, lead, textToSend, buttonsToSend, stagePayload.media);
        if (sent) {
          store.updateLead(lead.id, {
            tags: Array.from(new Set([...(existingLead?.tags || []), 'boas-vindas-enviada', 'dm-destravada'])),
            dmUnlocked: true,
            dmUnlockedAt: new Date().toISOString(),
          });
        }
      }
    } else if (existingLead && !text.startsWith('/') && mode === 'conversational_sales') {
      const replyMsg = getLocalizedConversationReply(botLang, lead.name, bot.firstName);
      await replyToLead(bot, token, lead, replyMsg.text, [
        { text: '💎 VER PLANOS VIP', callbackData: 'menu', row: 0 },
        { text: '🔞 DESTRAVAR VIP AGORA', callbackData: 'check_vip_access', row: 1 },
      ]);
    }
  }

  markSeen();
}

const updateQueues = new Map<string, Promise<void>>();

async function processAndTouch(botId: string, update: TelegramUpdate): Promise<void> {
  await processTelegramUpdateInner(botId, update);
  const bot = store.findBot(botId);
  if (bot) {
    store.updateBot(botId, {
      lastSyncAt: new Date().toISOString(),
      lastError: null,
      status: 'online',
    });
  }
}

export function processTelegramUpdate(botId: string, update: TelegramUpdate): Promise<void> {
  const previous = updateQueues.get(botId) || Promise.resolve();
  const current = previous.then(
    () => processAndTouch(botId, update),
    () => processAndTouch(botId, update)
  );
  const queued = current.catch(() => undefined);
  updateQueues.set(botId, queued);
  void queued.finally(() => {
    if (updateQueues.get(botId) === queued) updateQueues.delete(botId);
  });
  return current;
}

export async function syncBotUpdates(
  botId: string,
  timeoutSeconds = 0
): Promise<{
  ok: boolean;
  processed: number;
  leads: number;
  error?: string;
  retryAfter?: number;
}> {
  const existing = syncLocks.get(botId);
  if (existing) {
    await existing.catch(() => undefined);
  }
  const run = (async () => {
    const bot = store.findBot(botId);
    if (!bot) return { ok: false, processed: 0, leads: 0, error: 'Bot não encontrado.' };
    if (bot.webhookUrl) {
      return {
        ok: false,
        processed: 0,
        leads: 0,
        error:
          'Este bot está usando webhook. As atualizações chegam automaticamente pela URL configurada; não use polling enquanto o webhook estiver ativo.',
      };
    }
    const token = store.getBotToken(bot.id);
    if (!token) {
      return { ok: false, processed: 0, leads: 0, error: 'Token ilegível. Reconecte o bot.' };
    }
    const beforeLeads = store.rawLeads.length;
    try {
      const updates = await getUpdates(token, bot.offset, 100, timeoutSeconds);
      for (const update of updates) {
        await processTelegramUpdate(bot.id, update);
      }
      const nextOffset =
        updates.length > 0
          ? Math.max(...updates.map((update) => update.update_id)) + 1
          : bot.offset;
      store.updateBot(bot.id, {
        offset: nextOffset,
        lastUpdateId: nextOffset > 0 ? nextOffset - 1 : 0,
        lastSyncAt: new Date().toISOString(),
        lastError: null,
        status: 'online',
        pendingUpdates: 0,
      });
      return {
        ok: true,
        processed: updates.length,
        leads: Math.max(0, store.rawLeads.length - beforeLeads),
      };
    } catch (error) {
      const message = normalizeTelegramError(error);
      const retryAfter = error instanceof TelegramError && error.retryAfter ? error.retryAfter : undefined;
      store.updateBot(bot.id, {
        status: 'degraded',
        lastError: message,
        lastSyncAt: new Date().toISOString(),
      });
      return { ok: false, processed: 0, leads: 0, error: message, retryAfter };
    }
  })();
  syncLocks.set(botId, run);
  try {
    return await run;
  } finally {
    if (syncLocks.get(botId) === run) syncLocks.delete(botId);
  }
}

export async function syncAllBots(): Promise<
  Array<{ botId: string; username: string; ok: boolean; processed: number; leads: number; error?: string }>
> {
  const results = [];
  for (const bot of store.rawBots) {
    if (bot.webhookUrl) {
      results.push({
        botId: bot.id,
        username: bot.username,
        ok: true,
        processed: 0,
        leads: 0,
      });
      continue;
    }
    const result = await syncBotUpdates(bot.id);
    results.push({ botId: bot.id, username: bot.username, ...result });
  }
  return results;
}
