import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Camera,
  Check,
  CheckCheck,
  Copy,
  Flame,
  Lock,
  Mic,
  MoreVertical,
  Paperclip,
  Pause,
  Phone,
  Play,
  RefreshCw,
  Send,
  Smile,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import type { ModelProfile, Product, Purchase, UpsellOffer } from '@shared/types';
import { api } from '../lib/api';
import { formatBRL } from '../lib/format';

interface PublicWhatsAppChatProps {
  profile: ModelProfile;
  botInfo?: { id: string; firstName: string; username: string; avatarUrl: string | null } | null;
  plans: Product[];
  upsell?: UpsellOffer | null;
  sessionId: string;
  leadToken?: string;
  previewMode?: boolean;
  onBack: () => void;
}

interface ChatItem {
  id: string;
  sender: 'model' | 'lead' | 'system';
  type: 'text' | 'audio' | 'plans' | 'pix' | 'upsell';
  text?: string;
  audio?: { id: string; title: string; durationSec: number; audioUrl?: string; transcript: string };
  pix?: { purchase: Purchase; pixCode: string; amount: string; gatewayName: string; planName: string };
  time: string;
  reaction?: string;
}

const EMOJI_LIST = ['😈', '🔥', '💋', '❤️', '😍', '👅', '💦', '😏', '🙌', '💎', '🔒', '👀'];
const REACTIONS = ['❤️', '🔥', '😈', '😂', '😮', '👍'];

function nowTime(): string {
  return new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function PublicWhatsAppChat({
  profile,
  botInfo,
  plans,
  upsell,
  sessionId,
  leadToken,
  previewMode = false,
  onBack,
}: PublicWhatsAppChatProps) {
  const cfg = profile.whatsappChat;
  const syncBot = cfg?.syncFromBot !== false;
  const displayName =
    (syncBot && botInfo?.firstName ? botInfo.firstName : cfg?.displayName) ||
    profile.name ||
    cfg?.phoneNumber ||
    '+55 21 99847-3102';
  const avatarUrl =
    (syncBot && botInfo?.avatarUrl ? botInfo.avatarUrl : cfg?.avatarUrl) ||
    profile.avatarUrl ||
    profile.bannerUrl;

  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [contactAdded, setContactAdded] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [reactingMsgId, setReactingMsgId] = useState<string | null>(null);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [copiedPixId, setCopiedPixId] = useState<string | null>(null);
  const [checkingPurchaseId, setCheckingPurchaseId] = useState<string | null>(null);
  const [generatingPlanId, setGeneratingPlanId] = useState<string | null>(null);
  const [unlockedVip, setUnlockedVip] = useState(false);
  const [pendingPurchaseId, setPendingPurchaseId] = useState<string | null>(null);
  const [vipInviteLink, setVipInviteLink] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  // Mensagem inicial automática com digitação real
  useEffect(() => {
    if (!previewMode) {
      void api
        .trackQuizProgress(profile.slug, {
          sessionId,
          leadToken,
          currentStep: Math.max(1, profile.quiz?.questions?.length || 1),
          totalSteps: Math.max(1, profile.quiz?.questions?.length || 1),
          status: 'no_chat',
        })
        .catch(() => undefined);
    }

    const welcomes = cfg?.welcomeMessages?.length
      ? cfg.welcomeMessages
      : [
          `Oie amor! 😈 Que delícia você ter vindo direto pro meu WhatsApp!`,
          `Tô online agora só pra você... Pode me mandar mensagem ou escolher um plano abaixo para desbloquear nosso chat completo sem censura 🔥`,
        ];

    const firstAudio =
      (cfg?.audioPresets || []).find((a) => a.triggerStage === 'on_enter') || cfg?.audioPresets?.[0];
    setIsTyping(true);
    const t1 = setTimeout(() => {
      setMessages([
        { id: 'w1', sender: 'model', type: 'text', text: welcomes[0], time: nowTime() },
      ]);
      const t2 = setTimeout(() => {
        setMessages((prev) => [
          ...prev,
          ...(welcomes[1] ? [{ id: 'w2', sender: 'model' as const, type: 'text' as const, text: welcomes[1], time: nowTime() }] : []),
          ...(firstAudio
            ? [{ id: 'w_aud', sender: 'model' as const, type: 'audio' as const, audio: firstAudio, time: nowTime() }]
            : []),
          ...(plans.length > 0
            ? [{ id: 'w_plans', sender: 'model' as const, type: 'plans' as const, time: nowTime() }]
            : []),
        ]);
        setIsTyping(false);
      }, 1300);
      return () => clearTimeout(t2);
    }, 900);

    return () => clearTimeout(t1);
  }, [profile.slug, sessionId]);

  const toggleAudio = (item: ChatItem) => {
    if (!item.audio) return;
    if (playingAudioId === item.id) {
      audioRef.current?.pause();
      window.speechSynthesis?.cancel();
      setPlayingAudioId(null);
      return;
    }

    audioRef.current?.pause();
    window.speechSynthesis?.cancel();
    setPlayingAudioId(item.id);

    if (item.audio.audioUrl) {
      const audio = new Audio(item.audio.audioUrl);
      audioRef.current = audio;
      audio.onended = () => setPlayingAudioId(null);
      audio.onerror = () => setPlayingAudioId(null);
      void audio.play().catch(() => setPlayingAudioId(null));
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const utter = new SpeechSynthesisUtterance(item.audio.transcript);
      utter.lang = 'pt-BR';
      utter.rate = 1.02;
      utter.pitch = 1.15;
      utter.onend = () => setPlayingAudioId(null);
      utter.onerror = () => setPlayingAudioId(null);
      window.speechSynthesis.speak(utter);
    } else {
      setTimeout(() => setPlayingAudioId(null), (item.audio.durationSec || 10) * 1000);
    }
  };

  const sendMessage = async (customText?: string) => {
    const text = (customText ?? inputText).trim();
    if (!text || blocked) return;
    if (!customText) setInputText('');
    setShowEmojiPicker(false);
    setContactAdded(true);

    const leadMsg: ChatItem = {
      id: `lead_${Date.now()}`,
      sender: 'lead',
      type: 'text',
      text,
      time: nowTime(),
    };
    setMessages((prev) => [...prev, leadMsg]);
    setIsTyping(true);

    try {
      if (previewMode) {
        setTimeout(() => {
          setMessages((prev) => [
            ...prev,
            {
              id: `prev_${Date.now()}`,
              sender: 'model',
              type: 'text',
              text: `Adorei sua mensagem, amor! 😈🔥 (Modo Preview Admin) Escolha um plano abaixo para desbloquear tudo:`,
              time: nowTime(),
            },
            ...(plans.length > 0 ? [{ id: `prev_pl_${Date.now()}`, sender: 'model' as const, type: 'plans' as const, time: nowTime() }] : []),
          ]);
          setIsTyping(false);
        }, 700);
        return;
      }

      const res = await api.sendProfileChat(profile.slug, {
        sessionId,
        leadToken,
        message: text,
        historyCount: messages.length,
      });

      let accDelay = 0;
      res.replies.forEach((reply, idx) => {
        accDelay += reply.delayMs || 900;
        setTimeout(() => {
          setMessages((prev) => [
            ...prev,
            {
              id: `rep_${Date.now()}_${idx}`,
              sender: 'model',
              type: reply.type,
              text: reply.text,
              audio: reply.audioPreset,
              time: nowTime(),
            },
          ]);
          if (idx === res.replies.length - 1) setIsTyping(false);
        }, accDelay);
      });
      if (res.replies.length === 0) setIsTyping(false);
    } catch {
      setIsTyping(false);
    }
  };

  const handleSelectPlan = async (plan: Product, isUpsell = false, upsellOverridePrice?: number) => {
    setGeneratingPlanId(plan.id);
    setContactAdded(true);
    setMessages((prev) => [
      ...prev,
      {
        id: `sel_${Date.now()}`,
        sender: 'lead',
        type: 'text',
        text: isUpsell ? `Quero aproveitar o upsell! 🔥` : `Quero o plano ${plan.name} (${formatBRL(plan.priceCents)}) 💎`,
        time: nowTime(),
      },
    ]);
    setIsTyping(true);

    try {
      if (previewMode) {
        setMessages((prev) => [
          ...prev,
          {
            id: `prev_pix_${Date.now()}`,
            sender: 'model',
            type: 'text',
            text: `💳 [Preview] Aqui seria gerado o PIX real pela Gateway Principal para o plano **${plan.name}** (${formatBRL(upsellOverridePrice || plan.priceCents)}).`,
            time: nowTime(),
          },
        ]);
        return;
      }

      const charge = await api.createProfileCharge(profile.slug, {
        productId: plan.id,
        upsellId: isUpsell && upsell ? upsell.id : null,
        amountCentsOverride: upsellOverridePrice,
        sessionId,
        leadToken,
      });

      setPendingPurchaseId(charge.purchase.id);
      setMessages((prev) => [
        ...prev,
        {
          id: `pix_${Date.now()}`,
          sender: 'model',
          type: 'pix',
          pix: {
            purchase: charge.purchase,
            pixCode: charge.pixCode,
            amount: charge.amount,
            gatewayName: charge.gatewayName,
            planName: isUpsell ? cfg?.upsellHeadline || upsell?.title || plan.name : plan.name,
          },
          time: nowTime(),
        },
        ...(charge.audioPreset
          ? [{ id: `pix_aud_${Date.now()}`, sender: 'model' as const, type: 'audio' as const, audio: charge.audioPreset, time: nowTime() }]
          : []),
      ]);

      // Se Upsell estiver ativo no chat e esta foi a compra principal, oferece o Upsell!
      if (!isUpsell && cfg?.upsellEnabled) {
        const delayMs = Math.max(1, cfg.upsellDelaySeconds || 2) * 1000;
        setTimeout(() => {
          setMessages((prev) => [
            ...prev,
            {
              id: `upsell_${Date.now()}`,
              sender: 'model',
              type: 'upsell',
              time: nowTime(),
            },
          ]);
        }, delayMs);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          sender: 'model',
          type: 'text',
          text: `⚠️ ${err instanceof Error ? err.message : 'Erro ao gerar PIX.'} Tente outro plano ou fale comigo aqui.`,
          time: nowTime(),
        },
      ]);
    } finally {
      setIsTyping(false);
      setGeneratingPlanId(null);
    }
  };

  const handleCheckPayment = async (purchaseId: string, silent = false) => {
    if (previewMode) return;
    if (!silent) setCheckingPurchaseId(purchaseId);
    try {
      const res = await api.checkProfilePayment(profile.slug, { purchaseId, sessionId, leadToken });
      if (res.purchase.status === 'pago') {
        setUnlockedVip(true);
        setPendingPurchaseId(null);
        if (res.vipInviteLink) setVipInviteLink(res.vipInviteLink);
        setMessages((prev) => [
          ...prev,
          {
            id: `paid_${Date.now()}`,
            sender: 'model',
            type: 'text',
            text: `🎉 **PAGAMENTO CONFIRMADO!** Nosso chat VIP foi 100% desbloqueado! ${res.vipInviteLink ? `Acesse agora seu VIP: ${res.vipInviteLink}` : 'Seu acesso exclusivo já está liberado!'} 💋🔥`,
            time: nowTime(),
          },
          ...(res.audioPreset
            ? [{ id: `paid_aud_${Date.now()}`, sender: 'model' as const, type: 'audio' as const, audio: res.audioPreset, time: nowTime() }]
            : []),
        ]);
      } else if (!silent) {
        setMessages((prev) => [
          ...prev,
          {
            id: `pend_${Date.now()}`,
            sender: 'model',
            type: 'text',
            text: `⏳ O PIX ainda está como pendente, amor. Assim que você concluir o pagamento no app do seu banco, clique em verificar novamente!`,
            time: nowTime(),
          },
        ]);
      }
    } finally {
      if (!silent) setCheckingPurchaseId(null);
    }
  };

  // Auto-sincronização em tempo real do PIX pendente a cada 8s
  useEffect(() => {
    if (!pendingPurchaseId || unlockedVip || previewMode) return;
    const timer = window.setInterval(() => {
      void handleCheckPayment(pendingPurchaseId, true);
    }, 8_000);
    return () => window.clearInterval(timer);
  }, [pendingPurchaseId, unlockedVip, previewMode]);

  const upsellPrice = cfg?.upsellPriceCents || upsell?.priceCents || 2990;
  const upsellTitle = cfg?.upsellHeadline || upsell?.title || '🔥 Pack Proibido + Chamada de Vídeo Privada';
  const basePlanForUpsell = plans[0];

  const wallpaperStyle = useMemo(
    () => ({
      backgroundColor: '#0b141a',
      backgroundImage:
        'radial-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), radial-gradient(rgba(255,255,255,0.025) 1px, transparent 1px)',
      backgroundSize: '28px 28px',
      backgroundPosition: '0 0, 14px 14px',
    }),
    []
  );

  return (
    <div className="flex min-h-screen justify-center bg-[#060a0d] text-[#e9edef]">
      <div className="relative flex h-screen w-full max-w-[460px] flex-col overflow-hidden border-x border-[#1f2c34] shadow-2xl">
        {/* TOPO WHATSAPP DARK */}
        <header className="flex items-center justify-between bg-[#1f2c34] px-3 py-2.5 shadow-md">
          <div className="flex min-w-0 items-center gap-2.5">
            <button type="button" onClick={onBack} className="rounded-full p-1 text-[#aebac1] hover:bg-white/5">
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full bg-[#2a3942]">
              <img src={avatarUrl} alt={displayName} className="h-full w-full object-cover" />
              <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#1f2c34] bg-[#00a884]" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-[15px] font-bold leading-tight text-[#e9edef]">{displayName}</h1>
              <p className="text-[12px] leading-tight text-[#8696a0]">
                {isTyping ? (
                  <span className="font-semibold text-[#00a884]">digitando...</span>
                ) : (
                  cfg?.statusText || 'online'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 pr-1 text-[#aebac1]">
            <button
              type="button"
              onClick={() => plans[0] && void handleSelectPlan(plans[0])}
              title="Chamada VIP"
              className="hover:text-white"
            >
              <Phone className="h-5 w-5" />
            </button>
            <button type="button" onClick={() => setShowEmojiPicker((v) => !v)} className="hover:text-white">
              <MoreVertical className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* ÁREA DE MENSAGENS (ESTILO WHATSAPP DARK) */}
        <div className="flex-1 space-y-2.5 overflow-y-auto px-3 py-3" style={wallpaperStyle}>
          {/* Pill "Hoje" */}
          <div className="flex justify-center">
            <span className="rounded-lg bg-[#182229] px-3 py-1 text-[11px] font-medium text-[#8696a0] shadow">
              Hoje
            </span>
          </div>

          {/* Aviso de Criptografia idêntico às imagens */}
          <div className="mx-auto max-w-[340px] rounded-xl bg-[#182229] px-3.5 py-2 text-center text-[11.5px] leading-relaxed text-[#ffd279]/90 shadow">
            <Lock className="mr-1 inline h-3 w-3 align-text-top" />
            As mensagens e ligações são protegidas com a criptografia de ponta a ponta. Somente as pessoas que fazem
            parte da conversa podem ler, ouvir e compartilhar esse conteúdo.{' '}
            <span className="font-semibold text-[#53bdeb]">Saiba mais</span>
          </div>

          {messages.map((msg) => {
            const isLead = msg.sender === 'lead';

            if (msg.type === 'plans') {
              return (
                <div key={msg.id} className="max-w-[92%] space-y-2 rounded-2xl rounded-tl-none bg-[#1f2c34] p-3 shadow">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#00a884]">
                    <Sparkles className="h-3.5 w-3.5" />
                    {unlockedVip ? 'ACESSO VIP LIBERADO 🔓' : 'DESBLOQUEAR CHAT COMPLETO VIP'}
                  </div>
                  <div className="space-y-2">
                    {plans.map((plan) => (
                      <button
                        key={plan.id}
                        type="button"
                        disabled={generatingPlanId === plan.id}
                        onClick={() => void handleSelectPlan(plan)}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#2a3942] bg-[#111b21] px-3 py-2.5 text-left transition hover:border-[#00a884]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-bold text-white">{plan.name}</span>
                            {plan.badge && (
                              <span className="rounded bg-[#00a884]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#00a884]">
                                {plan.badge}
                              </span>
                            )}
                          </div>
                          {plan.benefits?.[0] && (
                            <div className="truncate text-[10px] text-[#8696a0]">{plan.benefits[0]}</div>
                          )}
                        </div>
                        <span className="shrink-0 rounded-lg bg-[#00a884] px-2.5 py-1 text-xs font-extrabold text-[#0b141a]">
                          {generatingPlanId === plan.id ? '...' : formatBRL(plan.priceCents)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            }

            if (msg.type === 'upsell' && basePlanForUpsell) {
              return (
                <div key={msg.id} className="max-w-[92%] space-y-2 rounded-2xl rounded-tl-none border border-amber-400/35 bg-[#1f2c34] p-3 shadow">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
                    <Flame className="h-4 w-4 fill-current" /> OFERTA ESPECIAL NO CHAT
                  </div>
                  <p className="text-xs font-bold text-white">{upsellTitle}</p>
                  <p className="text-[11px] text-[#aebac1]">
                    Adicione agora com desconto exclusivo por apenas{' '}
                    <strong className="text-[#00a884]">{formatBRL(upsellPrice)}</strong>!
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleSelectPlan(basePlanForUpsell, true, upsellPrice)}
                    className="w-full rounded-xl bg-[#00a884] py-2 text-xs font-extrabold text-[#0b141a] hover:bg-[#029676]"
                  >
                    🔥 ADICIONAR POR {formatBRL(upsellPrice)}
                  </button>
                </div>
              );
            }

            if (msg.type === 'pix' && msg.pix) {
              return (
                <div key={msg.id} className="max-w-[92%] space-y-2.5 rounded-2xl rounded-tl-none bg-[#1f2c34] p-3 shadow">
                  <div className="text-xs font-bold text-[#00a884]">
                    💳 PIX Gerado • {msg.pix.planName} ({msg.pix.amount})
                  </div>
                  <div className="rounded-xl bg-[#111b21] p-2.5 font-mono text-[10.5px] text-[#53bdeb] break-all">
                    {msg.pix.pixCode}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(msg.pix!.pixCode);
                        setCopiedPixId(msg.id);
                        setTimeout(() => setCopiedPixId(null), 2000);
                      }}
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#2a3942] py-2 text-[11px] font-bold text-white"
                    >
                      {copiedPixId === msg.id ? <Check className="h-3.5 w-3.5 text-[#00a884]" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedPixId === msg.id ? 'Copiado!' : 'Copiar PIX'}
                    </button>
                    <button
                      type="button"
                      disabled={checkingPurchaseId === msg.pix.purchase.id}
                      onClick={() => void handleCheckPayment(msg.pix!.purchase.id)}
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#00a884] py-2 text-[11px] font-extrabold text-[#0b141a]"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${checkingPurchaseId === msg.pix.purchase.id ? 'animate-spin' : ''}`} />
                      Já paguei
                    </button>
                  </div>
                </div>
              );
            }

            if (msg.type === 'audio' && msg.audio) {
              const playing = playingAudioId === msg.id;
              return (
                <div key={msg.id} className="group relative max-w-[84%]">
                  <div className="flex items-center gap-2.5 rounded-2xl rounded-tl-none bg-[#1f2c34] px-3 py-2.5 shadow">
                    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full">
                      <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
                      <Mic className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full bg-[#1f2c34] p-0.5 text-[#00a884]" />
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleAudio(msg)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#00a884] text-[#0b141a]"
                    >
                      {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current ml-0.5" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-0.5">
                        {Array.from({ length: 22 }).map((_, i) => (
                          <span
                            key={i}
                            className={`w-1 rounded-full ${playing ? 'animate-pulse bg-[#00a884]' : 'bg-[#8696a0]/60'}`}
                            style={{ height: `${8 + ((i * 7) % 14)}px` }}
                          />
                        ))}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] text-[#8696a0]">
                        <span>0:{String(msg.audio.durationSec).padStart(2, '0')}</span>
                        <span>{msg.time}</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className={`flex ${isLead ? 'justify-end' : 'justify-start'}`}>
                <div
                  onClick={() => setReactingMsgId(reactingMsgId === msg.id ? null : msg.id)}
                  className={`relative max-w-[84%] cursor-pointer rounded-2xl px-3 py-2 text-[13.5px] leading-snug shadow ${
                    isLead
                      ? 'rounded-tr-none bg-[#005c4b] text-[#e9edef]'
                      : 'rounded-tl-none bg-[#1f2c34] text-[#e9edef]'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                  <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#8696a0]">
                    <span>{msg.time}</span>
                    {isLead && <CheckCheck className="h-3.5 w-3.5 text-[#53bdeb]" />}
                  </div>

                  {msg.reaction && (
                    <span className="absolute -bottom-2.5 right-2 rounded-full border border-[#1f2c34] bg-[#233138] px-1.5 py-0.5 text-xs shadow">
                      {msg.reaction}
                    </span>
                  )}

                  {reactingMsgId === msg.id && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute -top-9 left-0 z-20 flex gap-1 rounded-full border border-[#2a3942] bg-[#233138] px-2 py-1 shadow-xl"
                    >
                      {REACTIONS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => {
                            setMessages((prev) =>
                              prev.map((m) => (m.id === msg.id ? { ...m, reaction: emoji } : m))
                            );
                            setReactingMsgId(null);
                          }}
                          className="text-sm transition hover:scale-125"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {isTyping && (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-tl-none bg-[#1f2c34] px-3.5 py-2.5 text-xs text-[#8696a0]">
                <span className="inline-flex gap-1">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#8696a0]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#8696a0] [animation-delay:0.15s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#8696a0] [animation-delay:0.3s]" />
                </span>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* CARD DE ADICIONAR / BLOQUEAR IDÊNTICO À IMAGEM 1 */}
        {!contactAdded && !blocked && (
          <div className="mx-3 mb-2 rounded-2xl border border-[#2a3942] bg-[#1f2c34]/95 p-3 text-center shadow-lg">
            <p className="text-[12px] leading-snug text-[#e9edef]">
              A modelo não saberá que você leu a mensagem até você responder ou adicioná-la aos contatos
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setBlocked(true)}
                className="flex items-center justify-center gap-1.5 rounded-full border border-[#2a3942] bg-[#111b21] py-2 text-xs font-bold text-[#f15c6d]"
              >
                <Ban className="h-3.5 w-3.5" /> Bloquear
              </button>
              <button
                type="button"
                onClick={() => setContactAdded(true)}
                className="flex items-center justify-center gap-1.5 rounded-full border border-[#2a3942] bg-[#111b21] py-2 text-xs font-bold text-[#00a884]"
              >
                <UserPlus className="h-3.5 w-3.5" /> Adicionar
              </button>
            </div>
          </div>
        )}

        {/* SELETOR DE EMOJIS */}
        {showEmojiPicker && (
          <div className="flex flex-wrap gap-2 border-t border-[#2a3942] bg-[#1f2c34] px-3 py-2">
            {EMOJI_LIST.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => setInputText((prev) => prev + e)}
                className="text-xl transition hover:scale-125"
              >
                {e}
              </button>
            ))}
          </div>
        )}

        {/* BARRA DE DIGITAÇÃO WHATSAPP DARK */}
        <footer className="flex items-center gap-2 bg-[#0b141a] px-2.5 py-2">
          <div className="flex flex-1 items-center gap-2 rounded-full bg-[#1f2c34] px-3 py-2">
            <button
              type="button"
              onClick={() => setShowEmojiPicker((v) => !v)}
              className="text-[#8696a0] hover:text-white"
            >
              <Smile className="h-5 w-5" />
            </button>
            <input
              className="min-w-0 flex-1 bg-transparent text-sm text-[#e9edef] placeholder-[#8696a0] focus:outline-none"
              value={inputText}
              disabled={blocked}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder={blocked ? 'Contato bloqueado' : 'Mensagem'}
            />
            <button
              type="button"
              onClick={() => void sendMessage('Quero ver uma foto ou áudio 😍')}
              className="text-[#8696a0] hover:text-white"
            >
              <Paperclip className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => void sendMessage('Me mostra seus planos VIP 🔥')}
              className="text-[#8696a0] hover:text-white"
            >
              <Camera className="h-5 w-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => (inputText.trim() ? void sendMessage() : void sendMessage('Manda um áudio pra mim 😈'))}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#00a884] text-[#0b141a] shadow-lg transition active:scale-95"
          >
            {inputText.trim() ? <Send className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>
        </footer>
      </div>
    </div>
  );
}
