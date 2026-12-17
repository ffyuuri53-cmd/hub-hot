import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Flame,
  Lock,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Unlock,
} from 'lucide-react';
import type { ModelProfile, ModelQuizConfig, QuizOption } from '@shared/types';
import { api } from '../lib/api';

interface PublicSpicyQuizProps {
  profile: ModelProfile;
  quiz: ModelQuizConfig;
  sessionId: string;
  leadToken?: string;
  previewMode?: boolean;
  botAvatar?: string | null;
  onBack: () => void;
  onOpenWhatsApp: () => void;
}

const THEME_ACCENT: Record<string, string> = {
  rose: 'from-rose-500 via-pink-500 to-amber-400',
  violet: 'from-violet-500 via-fuchsia-500 to-pink-500',
  lime: 'from-[#d4f933] via-emerald-400 to-teal-400',
  amber: 'from-amber-400 via-orange-500 to-rose-500',
};

export function PublicSpicyQuiz({
  profile,
  quiz,
  sessionId,
  leadToken,
  previewMode = false,
  botAvatar,
  onBack,
  onOpenWhatsApp,
}: PublicSpicyQuizProps) {
  const questions = [...(quiz.questions || [])].sort((a, b) => a.order - b.order);
  const [stepIndex, setStepIndex] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [reaction, setReaction] = useState<{ text: string; isError?: boolean } | null>(null);
  const [selectedOptId, setSelectedOptId] = useState<string | null>(null);

  const currentQuestion = questions[stepIndex];
  const totalSteps = Math.max(1, questions.length);
  const progressPercent = completed
    ? 100
    : Math.min(100, Math.round(((stepIndex + (selectedOptId ? 1 : 0)) / totalSteps) * 100));

  useEffect(() => {
    if (previewMode) return;
    void api
      .trackQuizProgress(profile.slug, {
        sessionId,
        leadToken,
        currentStep: 0,
        totalSteps,
        status: 'em_andamento',
      })
      .catch(() => undefined);
  }, [profile.slug, sessionId, leadToken, totalSteps, previewMode]);

  const handleSelectOption = (option: QuizOption) => {
    if (!currentQuestion || selectedOptId) return;
    const isWrong = quiz.requireCorrectAnswers && !option.isCorrect;
    if (isWrong) {
      setReaction({
        text: option.reactionText || 'Ops! Essa não é a resposta certa. Tente outra opção!',
        isError: true,
      });
      return;
    }

    setSelectedOptId(option.id);
    setReaction(option.reactionText ? { text: option.reactionText } : null);

    const nextStep = stepIndex + 1;
    const isLast = nextStep >= questions.length;

    if (!previewMode) {
      void api
        .trackQuizProgress(profile.slug, {
          sessionId,
          leadToken,
          currentStep: nextStep,
          totalSteps,
          status: isLast ? 'concluido' : 'em_andamento',
          answer: {
            questionId: currentQuestion.id,
            question: currentQuestion.question,
            optionText: option.text,
            isCorrect: option.isCorrect,
          },
        })
        .catch(() => undefined);
    }

    setTimeout(() => {
      setSelectedOptId(null);
      setReaction(null);
      if (isLast) {
        setCompleted(true);
      } else {
        setStepIndex(nextStep);
      }
    }, option.reactionText ? 950 : 450);
  };

  const gradient = THEME_ACCENT[quiz.themeColor || 'rose'] || THEME_ACCENT.rose;
  const avatar = botAvatar || profile.avatarUrl || profile.bannerUrl;

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#07090e] px-4 py-8 text-white">
      {/* Glows de fundo */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -left-24 top-10 h-80 w-80 rounded-full bg-rose-600/15 blur-[110px]" />
        <div className="absolute -right-24 bottom-10 h-80 w-80 rounded-full bg-purple-600/15 blur-[110px]" />
      </div>

      <div className="relative z-10 w-full max-w-[440px] space-y-5">
        {/* Topo */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white/80 backdrop-blur hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Voltar
          </button>
          <div className="flex items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-[11px] font-bold text-rose-300">
            <Flame className="h-3.5 w-3.5 fill-current" /> +18 EXCLUSIVO
          </div>
        </div>

        {/* Cartão Principal */}
        <div className="overflow-hidden rounded-3xl border border-white/10 bg-[#10141f]/95 p-6 shadow-2xl backdrop-blur-xl">
          {/* Header com Avatar da Modelo */}
          <div className="flex items-center gap-3.5">
            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full border-2 border-rose-500/60 shadow-lg">
              <img src={avatar} alt={profile.name} className="h-full w-full object-cover" />
              <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-[#10141f] bg-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="truncate text-base font-extrabold text-white">{quiz.title}</h1>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-400" />
              </div>
              <p className="text-xs text-[#94a3b8]">{quiz.subtitle}</p>
            </div>
          </div>

          {/* Barra de Progresso */}
          {quiz.showProgressBar && (
            <div className="mt-5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-[#94a3b8]">
                  {completed ? 'Desbloqueio 100% Concluído!' : `Pergunta ${stepIndex + 1} de ${totalSteps}`}
                </span>
                <span className="text-[#d4f933]">{progressPercent}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${gradient} transition-all duration-500`}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Conteúdo: Pergunta ou Tela de Desbloqueio WhatsApp */}
          {!completed && currentQuestion ? (
            <div className="mt-6 space-y-4">
              <div>
                <h2 className="text-lg font-extrabold leading-snug text-white">
                  {currentQuestion.question}
                </h2>
                {currentQuestion.subtitle && (
                  <p className="mt-1 text-xs text-[#94a3b8]">{currentQuestion.subtitle}</p>
                )}
              </div>

              <div className="space-y-2.5">
                {currentQuestion.options.map((opt) => {
                  const isSelected = selectedOptId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectOption(opt)}
                      className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left text-sm font-semibold transition-all active:scale-[0.98] ${
                        isSelected
                          ? 'border-[#d4f933] bg-[#d4f933]/15 text-[#d4f933] shadow-lg shadow-[#d4f933]/10'
                          : 'border-white/10 bg-white/[0.04] text-white hover:border-rose-400/50 hover:bg-rose-500/10'
                      }`}
                    >
                      <span>{opt.text}</span>
                      <Sparkles className={`h-4 w-4 shrink-0 ${isSelected ? 'text-[#d4f933]' : 'text-white/30'}`} />
                    </button>
                  );
                })}
              </div>

              {reaction && (
                <div
                  className={`rounded-2xl border px-3.5 py-2.5 text-xs font-semibold ${
                    reaction.isError
                      ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                      : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  }`}
                >
                  {reaction.text}
                </div>
              )}
            </div>
          ) : (
            /* Tela Final: Conseguir o Contato do WhatsApp da Modelo */
            <div className="mt-6 space-y-5 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-500/15 text-emerald-400 shadow-lg shadow-emerald-500/20">
                <Unlock className="h-8 w-8" />
              </div>
              <div>
                <h2 className="text-xl font-black text-white">{quiz.completionTitle}</h2>
                <p className="mt-2 text-xs leading-relaxed text-[#9aa8bd]">
                  {quiz.completionSubtitle}
                </p>
              </div>

              <div className="flex items-center justify-center gap-3 rounded-2xl border border-emerald-500/25 bg-[#0b141a] p-3.5">
                <img src={avatar} alt={profile.name} className="h-11 w-11 rounded-full object-cover" />
                <div className="text-left">
                  <div className="flex items-center gap-1 text-sm font-bold text-white">
                    {profile.whatsappChat?.displayName || profile.name}
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  </div>
                  <div className="text-[11px] text-emerald-400">
                    {profile.whatsappChat?.phoneNumber || '+55 21 99847-3102'} • online agora
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenWhatsApp}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#00a884] px-5 py-4 text-sm font-extrabold text-white shadow-xl shadow-[#00a884]/25 transition hover:bg-[#029676] active:scale-[0.98]"
              >
                <MessageCircle className="h-5 w-5 fill-current" />
                {quiz.whatsappButtonText || '💬 CHAMAR NO WHATSAPP AGORA'}
              </button>

              <div className="flex items-center justify-center gap-1.5 text-[10px] text-[#64748b]">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                Conversa privada e criptografada de ponta a ponta
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#64748b]">
          <Lock className="h-3 w-3" /> Acesso exclusivo para maiores de 18 anos
        </div>
      </div>
    </div>
  );
}
