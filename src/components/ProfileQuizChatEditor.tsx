import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Flame,
  Loader2,
  MessageCircle,
  Mic,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Zap,
} from 'lucide-react';
import type {
  AppState,
  AudioFlowStage,
  ModelQuizConfig,
  ProfileExtraAction,
  QuizQuestion,
  WhatsAppAudioPreset,
  WhatsAppChatConfig,
  WhatsAppMessageTemplate,
} from '@shared/types';
import { api } from '../lib/api';

export function createDefaultExtraAction(): ProfileExtraAction {
  return {
    enabled: true,
    text: '🔥 Fazer Quiz Picante e Liberar Meu WhatsApp',
    badge: 'NOVO • +18',
    target: 'quiz',
    redirectUrl: '',
  };
}

export const QUIZ_PRESETS: Array<{ id: string; label: string; quiz: ModelQuizConfig }> = [
  {
    id: 'picante_vip',
    label: '🔥 Quiz Picante +18 (Desbloqueio WhatsApp)',
    quiz: {
      enabled: true,
      title: 'Quiz Secreto +18 😈',
      subtitle: 'Responda 3 perguntas rápidas para desbloquear meu número pessoal do WhatsApp agora.',
      themeColor: 'rose',
      showProgressBar: true,
      requireCorrectAnswers: false,
      completionTitle: 'Parabéns! Você desbloqueou meu WhatsApp Privado 🔥',
      completionSubtitle: 'Você passou no meu teste e liberou acesso direto ao meu contato pessoal. Toque abaixo para me chamar agora:',
      whatsappButtonText: '💬 CHAMAR NO WHATSAPP AGORA',
      questions: [
        {
          id: 'q1',
          order: 1,
          question: 'Você tem mais de 18 anos e aguenta conteúdos 100% sem censura?',
          subtitle: 'Seja sincero comigo... 😈',
          options: [
            { id: 'q1o1', text: 'Sim, sou +18 e quero ver tudo sem cortes 🔥', isCorrect: true, reactionText: 'Adoro homem decidido assim... 😈' },
            { id: 'q1o2', text: 'Sim, quero conversar no privado agora 💋', isCorrect: true, reactionText: 'Já gostei da sua atitude, amor!' },
          ],
        },
        {
          id: 'q2',
          order: 2,
          question: 'O que você mais quer receber no meu WhatsApp privado?',
          subtitle: 'Escolha o que mais te dá vontade...',
          options: [
            { id: 'q2o1', text: '🎥 Vídeos completos em 4K sem tarja', isCorrect: true, reactionText: 'Tenho mais de 300 vídeos esperando por você!' },
            { id: 'q2o2', text: '📞 Chamada de vídeo 1 a 1 comigo', isCorrect: false, reactionText: 'Mmm, adoro chamada bem pertinho...' },
            { id: 'q2o3', text: '🎧 Áudios gemidos e fotos proibidas', isCorrect: false, reactionText: 'Vou te mandar um áudio assim que você entrar!' },
          ],
        },
        {
          id: 'q3',
          order: 3,
          question: 'Se eu te der meu WhatsApp pessoal agora, você promete manter segredo?',
          subtitle: 'Última etapa para liberar meu contato!',
          options: [
            { id: 'q3o1', text: '🔒 Sim, segredo absoluto só entre nós dois', isCorrect: true, reactionText: 'Perfeito! Meu contato foi liberado pra você 🔥' },
            { id: 'q3o2', text: '😈 Prometo, quero falar com você agora', isCorrect: true, reactionText: 'Contato desbloqueado! Vem me chamar!' },
          ],
        },
      ],
    },
  },
  {
    id: 'fetiches',
    label: '💋 Perfil Íntimo & Fantasias',
    quiz: {
      enabled: true,
      title: 'Descubra nossa Química 💋',
      subtitle: 'Responda e veja o que eu preparei especialmente para o seu gosto.',
      themeColor: 'violet',
      showProgressBar: true,
      requireCorrectAnswers: false,
      completionTitle: 'Match 100% Confirmado! 😈',
      completionSubtitle: 'Seu perfil combinou perfeitamente comigo. Liberei meu WhatsApp exclusivo para você:',
      whatsappButtonText: '💬 ABRIR MEU WHATSAPP SECRETO',
      questions: [
        {
          id: 'qf1',
          order: 1,
          question: 'Qual horário você prefere ficar bem à vontade comigo?',
          options: [
            { id: 'qf1o1', text: '🌙 De madrugada no sigilo', isCorrect: true, reactionText: 'Madrugada é meu horário favorito...' },
            { id: 'qf1o2', text: '☀️ Qualquer hora que bater a vontade', isCorrect: true, reactionText: 'Também não sei esperar!' },
          ],
        },
        {
          id: 'qf2',
          order: 2,
          question: 'Qual tipo de conteúdo você quer destravar primeiro?',
          options: [
            { id: 'qf2o1', text: '🔥 Solo bem explícito', isCorrect: true, reactionText: 'Você vai amar o que eu gravei ontem...' },
            { id: 'qf2o2', text: '😈 Bastidores + Áudios safados', isCorrect: false, reactionText: 'Separei meus melhores áudios!' },
          ],
        },
      ],
    },
  },
  {
    id: 'teste_vip',
    label: '💎 Desafio VIP (Com Resposta Certa)',
    quiz: {
      enabled: true,
      title: 'Desafio VIP Exclusivo 💎',
      subtitle: 'Acerte a resposta para liberar o acesso direto ao meu WhatsApp.',
      themeColor: 'lime',
      showProgressBar: true,
      requireCorrectAnswers: true,
      completionTitle: 'Você Acertou! WhatsApp Liberado 🔓',
      completionSubtitle: 'Poucos chegam até aqui. Clique abaixo para iniciar nossa conversa privada:',
      whatsappButtonText: '💬 ENTRAR NO WHATSAPP DA MODELO',
      questions: [
        {
          id: 'qt1',
          order: 1,
          question: 'Qual regra é obrigatória no meu VIP privado?',
          options: [
            { id: 'qt1o1', text: '🔞 Ser +18 e respeitar o sigilo dos conteúdos', isCorrect: true, reactionText: 'Acertou! Sigilo total é tudo.' },
            { id: 'qt1o2', text: '❌ Vazar fotos para amigos', isCorrect: false, reactionText: 'Ops! Resposta errada — nosso VIP é 100% sigiloso.' },
          ],
        },
        {
          id: 'qt2',
          order: 2,
          question: 'Como você libera todo o meu acervo sem censura?',
          options: [
            { id: 'qt2o1', text: '💎 Escolhendo um plano VIP com PIX instantâneo', isCorrect: true, reactionText: 'Isso mesmo! Liberação na hora.' },
            { id: 'qt2o2', text: '⏳ Esperando para sempre sem agir', isCorrect: false, reactionText: 'Não perca tempo, amor! Escolha a opção VIP.' },
          ],
        },
      ],
    },
  },
];

export function createDefaultQuiz(): ModelQuizConfig {
  return structuredClone(QUIZ_PRESETS[0].quiz);
}

export function createDefaultWhatsAppChat(modelName = 'Modelo VIP', avatarUrl = ''): WhatsAppChatConfig {
  return {
    enabled: true,
    syncFromBot: true,
    displayName: modelName,
    phoneNumber: '+55 21 99847-3102',
    avatarUrl,
    statusText: 'online',
    welcomeMessages: [
      'Oie amor! 😈 Vi que você acabou de concluir meu quiz...',
      'Tô aqui online agora só esperando você. Quer ouvir um áudio meu ou já quer ver os planos para desbloquear nosso chat completo? 🔥',
    ],
    audioPresets: [
      {
        id: 'aud_1',
        title: 'Áudio provocante de boas-vindas',
        durationSec: 14,
        audioUrl: '',
        transcript: 'Oi amor, que delícia você aqui no meu WhatsApp... Tô bem à vontade agora pensando em você. Libera o seu acesso VIP pra gente ir sem limites!',
        triggerKeywords: ['oi', 'audio', 'voz', 'ouvir'],
      },
      {
        id: 'aud_2',
        title: 'Áudio convite VIP exclusivo',
        durationSec: 18,
        audioUrl: '',
        transcript: 'Vida, aqui no chat grátis eu não consigo te mandar meus vídeos completos... Clica no plano abaixo que em 10 segundos já libero tudo pra você!',
        triggerKeywords: ['foto', 'video', 'preco', 'valor', 'plano'],
      },
    ],
    spicyTemplates: [
      {
        id: 'wt_1',
        name: 'Pedido de Foto / Vídeo',
        category: 'provocacao',
        text: 'Mmm amor, tô louca pra te mandar meus vídeos sem tarja nenhuma 😈🔥 Mas antes preciso que você desbloqueie nosso chat escolhendo um dos planos abaixo:',
        keywords: ['foto', 'video', 'nude', 'pelada', 'pack', 'amostra'],
        audioPresetId: 'aud_2',
        sendPlans: true,
        active: true,
      },
      {
        id: 'wt_2',
        name: 'Pergunta de Preço / Plano',
        category: 'oferta',
        text: 'Os valores estão super acessíveis hoje, amor! 💎 Você escolhe o plano abaixo, paga no PIX na hora e já desbloqueia tudo comigo:',
        keywords: ['preco', 'valor', 'quanto', 'pix', 'plano', 'vip'],
        sendPlans: true,
        active: true,
      },
    ],
    alwaysProposePlans: true,
    unlockChatPrompt: 'Para desbloquear o chat completo, fotos sem censura e minha chamada de vídeo, escolha seu plano abaixo:',
    upsellEnabled: true,
    upsellId: null,
    upsellHeadline: '🔥 OFERTA SECRETA NO WHATSAPP: Pack Proibido + Chamada Privada',
    upsellPriceCents: 2990,
    upsellDelaySeconds: 2,
  };
}

interface ProfileQuizChatEditorProps {
  state: AppState;
  extraAction: ProfileExtraAction;
  onChangeExtraAction: (next: ProfileExtraAction) => void;
  quiz: ModelQuizConfig;
  onChangeQuiz: (next: ModelQuizConfig) => void;
  whatsappChat: WhatsAppChatConfig;
  onChangeWhatsappChat: (next: WhatsAppChatConfig) => void;
}

export function ProfileQuizChatEditor({
  state,
  extraAction,
  onChangeExtraAction,
  quiz,
  onChangeQuiz,
  whatsappChat,
  onChangeWhatsappChat,
}: ProfileQuizChatEditorProps) {
  const [subTab, setSubTab] = useState<'action' | 'quiz' | 'whatsapp'>('action');
  const [uploadingAudioIdx, setUploadingAudioIdx] = useState<number | null>(null);

  const handleUploadAudio = async (idx: number, file: File) => {
    setUploadingAudioIdx(idx);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo de áudio.'));
        reader.readAsDataURL(file);
      });
      const res = await api.uploadMedia({
        filename: file.name,
        dataUrl,
        mediaType: 'audio',
      });
      const next = [...whatsappChat.audioPresets];
      next[idx] = { ...next[idx], audioUrl: res.dataUrl || res.url };
      onChangeWhatsappChat({ ...whatsappChat, audioPresets: next });
    } catch {
      // Silencioso; usuário pode colar URL manualmente
    } finally {
      setUploadingAudioIdx(null);
    }
  };

  const addQuestion = () => {
    const idx = quiz.questions.length + 1;
    const nextQ: QuizQuestion = {
      id: `q_${Date.now().toString(36)}`,
      order: idx,
      question: `Nova pergunta picante #${idx}`,
      subtitle: '',
      options: [
        { id: `o_${Date.now().toString(36)}_1`, text: 'Sim, com certeza 🔥', isCorrect: true, reactionText: 'Adorei sua resposta!' },
        { id: `o_${Date.now().toString(36)}_2`, text: 'Quero saber mais 😈', isCorrect: false, reactionText: 'Vou te mostrar já já!' },
      ],
    };
    onChangeQuiz({ ...quiz, questions: [...quiz.questions, nextQ] });
  };

  const moveQuestion = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= quiz.questions.length) return;
    const next = [...quiz.questions];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onChangeQuiz({ ...quiz, questions: next.map((q, i) => ({ ...q, order: i + 1 })) });
  };

  const addAudio = () => {
    const next: WhatsAppAudioPreset = {
      id: `aud_${Date.now().toString(36)}`,
      title: `Áudio #${whatsappChat.audioPresets.length + 1}`,
      durationSec: 15,
      audioUrl: '',
      transcript: 'Oi amor, gravei esse áudio rapidinho só pra você...',
      triggerKeywords: ['oi', 'audio'],
    };
    onChangeWhatsappChat({ ...whatsappChat, audioPresets: [...whatsappChat.audioPresets, next] });
  };

  const addTemplate = () => {
    const next: WhatsAppMessageTemplate = {
      id: `wt_${Date.now().toString(36)}`,
      name: `Modelo Picante #${whatsappChat.spicyTemplates.length + 1}`,
      category: 'provocacao',
      text: 'Mmm amor... vem desbloquear meu acesso VIP agora pra eu te mostrar tudo sem censura 😈',
      keywords: ['oi', 'quero'],
      sendPlans: true,
      active: true,
    };
    onChangeWhatsappChat({ ...whatsappChat, spicyTemplates: [...whatsappChat.spicyTemplates, next] });
  };

  return (
    <div className="space-y-4 rounded-2xl border border-[#273144] bg-[#0c1018] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d2534] pb-3">
        <div>
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
            <Flame className="h-4 w-4 text-rose-400" /> Funil Interativo: Ação Extra → Quiz Picante → WhatsApp Chat
          </h3>
          <p className="text-[11px] text-[#7c889d]">
            Configure a ação principal da página, o quiz com barra de progresso e o chat estilo WhatsApp com áudios, planos e upsell.
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {[
            { id: 'action' as const, label: '1. Ação Extra' },
            { id: 'quiz' as const, label: `2. Quiz (${quiz.questions.length})` },
            { id: 'whatsapp' as const, label: '3. Chat WhatsApp & Upsell' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                subTab === t.id
                  ? 'bg-[#d4f933] text-[#090c12]'
                  : 'bg-[#141a24] text-[#9aa6ba] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* 1. AÇÃO EXTRA */}
      {subTab === 'action' && (
        <div className="space-y-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-white">
            <input
              type="checkbox"
              checked={extraAction.enabled}
              onChange={(e) => onChangeExtraAction({ ...extraAction, enabled: e.target.checked })}
            />
            Ativar Botão de Ação Extra Principal na Página da Modelo
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Texto da Ação (Botão)</label>
              <input
                className="input text-xs"
                value={extraAction.text}
                onChange={(e) => onChangeExtraAction({ ...extraAction, text: e.target.value })}
                placeholder="🔥 Fazer Quiz Picante e Liberar Meu WhatsApp"
              />
            </div>
            <div>
              <label className="label">Selo / Badge (opcional)</label>
              <input
                className="input text-xs"
                value={extraAction.badge || ''}
                onChange={(e) => onChangeExtraAction({ ...extraAction, badge: e.target.value })}
                placeholder="NOVO • +18"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Redirecionamento ao Clicar</label>
              <select
                className="input text-xs"
                value={extraAction.target}
                onChange={(e) =>
                  onChangeExtraAction({ ...extraAction, target: e.target.value as ProfileExtraAction['target'] })
                }
              >
                <option value="quiz">🔥 Quiz Picante → Liberar WhatsApp (Recomendado)</option>
                <option value="whatsapp_chat">💬 Ir direto para o Chat WhatsApp</option>
                <option value="url">🔗 Redirecionar para URL externa</option>
              </select>
            </div>
            {extraAction.target === 'url' && (
              <div>
                <label className="label">URL de Redirecionamento</label>
                <input
                  className="input text-xs"
                  value={extraAction.redirectUrl || ''}
                  onChange={(e) => onChangeExtraAction({ ...extraAction, redirectUrl: e.target.value })}
                  placeholder="https://..."
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. QUIZ PICANTE */}
      {subTab === 'quiz' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/25 bg-rose-500/5 p-3">
            <div className="text-[11px] text-rose-200">
              <strong>Modelos Prontos Inteligentes:</strong> carregue um quiz completo em 1 clique e edite como quiser.
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUIZ_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangeQuiz(structuredClone(preset.quiz))}
                  className="rounded-lg border border-rose-400/30 bg-[#141a24] px-2.5 py-1 text-[10px] font-bold text-white hover:border-[#d4f933]"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Título do Quiz</label>
              <input
                className="input text-xs"
                value={quiz.title}
                onChange={(e) => onChangeQuiz({ ...quiz, title: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Tema Visual</label>
              <select
                className="input text-xs"
                value={quiz.themeColor || 'rose'}
                onChange={(e) =>
                  onChangeQuiz({ ...quiz, themeColor: e.target.value as ModelQuizConfig['themeColor'] })
                }
              >
                <option value="rose">Rosa / Picante</option>
                <option value="violet">Violeta / Neon</option>
                <option value="lime">Verde / Cyber</option>
                <option value="amber">Dourado / VIP</option>
              </select>
            </div>
          </div>

          <div>
            <label className="label">Subtítulo do Quiz</label>
            <input
              className="input text-xs"
              value={quiz.subtitle}
              onChange={(e) => onChangeQuiz({ ...quiz, subtitle: e.target.value })}
            />
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-[#9aa6ba]">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={quiz.showProgressBar}
                onChange={(e) => onChangeQuiz({ ...quiz, showProgressBar: e.target.checked })}
              />
              Exibir barra de progresso animada
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={quiz.requireCorrectAnswers}
                onChange={(e) => onChangeQuiz({ ...quiz, requireCorrectAnswers: e.target.checked })}
              />
              Exigir resposta certa para avançar
            </label>
          </div>

          {/* Lista de Perguntas */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white">Perguntas do Quiz ({quiz.questions.length})</span>
              <button type="button" onClick={addQuestion} className="btn-secondary text-[11px]">
                <Plus className="h-3.5 w-3.5" /> Nova Pergunta
              </button>
            </div>

            {quiz.questions.map((q, qIdx) => (
              <div key={q.id} className="space-y-2 rounded-xl border border-[#222a3a] bg-[#101520] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#d4f933]">Pergunta #{qIdx + 1}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveQuestion(qIdx, -1)}
                      disabled={qIdx === 0}
                      className="rounded p-1 text-[#7e8b9f] hover:text-white disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveQuestion(qIdx, 1)}
                      disabled={qIdx === quiz.questions.length - 1}
                      className="rounded p-1 text-[#7e8b9f] hover:text-white disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeQuiz({
                          ...quiz,
                          questions: quiz.questions.filter((_, i) => i !== qIdx),
                        })
                      }
                      className="rounded p-1 text-rose-400 hover:bg-rose-400/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <input
                  className="input text-xs"
                  value={q.question}
                  placeholder="Digite a pergunta..."
                  onChange={(e) => {
                    const next = [...quiz.questions];
                    next[qIdx] = { ...next[qIdx], question: e.target.value };
                    onChangeQuiz({ ...quiz, questions: next });
                  }}
                />

                <div className="space-y-1.5 pl-2">
                  {q.options.map((opt, oIdx) => (
                    <div key={opt.id} className="grid grid-cols-[auto_1fr_1fr_28px] items-center gap-2">
                      <label className="flex cursor-pointer items-center gap-1 text-[10px] text-emerald-300" title="Marcar como resposta certa">
                        <input
                          type="checkbox"
                          checked={Boolean(opt.isCorrect)}
                          onChange={(e) => {
                            const next = [...quiz.questions];
                            const opts = [...next[qIdx].options];
                            opts[oIdx] = { ...opts[oIdx], isCorrect: e.target.checked };
                            next[qIdx] = { ...next[qIdx], options: opts };
                            onChangeQuiz({ ...quiz, questions: next });
                          }}
                        />
                        Certa
                      </label>
                      <input
                        className="input py-1 text-xs"
                        value={opt.text}
                        placeholder="Texto da opção"
                        onChange={(e) => {
                          const next = [...quiz.questions];
                          const opts = [...next[qIdx].options];
                          opts[oIdx] = { ...opts[oIdx], text: e.target.value };
                          next[qIdx] = { ...next[qIdx], options: opts };
                          onChangeQuiz({ ...quiz, questions: next });
                        }}
                      />
                      <input
                        className="input py-1 text-xs"
                        value={opt.reactionText || ''}
                        placeholder="Reação da modelo (opcional)"
                        onChange={(e) => {
                          const next = [...quiz.questions];
                          const opts = [...next[qIdx].options];
                          opts[oIdx] = { ...opts[oIdx], reactionText: e.target.value };
                          next[qIdx] = { ...next[qIdx], options: opts };
                          onChangeQuiz({ ...quiz, questions: next });
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...quiz.questions];
                          next[qIdx] = {
                            ...next[qIdx],
                            options: next[qIdx].options.filter((_, i) => i !== oIdx),
                          };
                          onChangeQuiz({ ...quiz, questions: next });
                        }}
                        className="text-rose-400 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const next = [...quiz.questions];
                      next[qIdx] = {
                        ...next[qIdx],
                        options: [
                          ...next[qIdx].options,
                          { id: `o_${Date.now().toString(36)}`, text: 'Nova opção', isCorrect: true, reactionText: '' },
                        ],
                      };
                      onChangeQuiz({ ...quiz, questions: next });
                    }}
                    className="text-[10px] font-semibold text-[#d4f933] hover:underline"
                  >
                    + Adicionar Opção
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Tela Pós-Quiz (Conseguir Contato WhatsApp) */}
          <div className="space-y-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
            <span className="text-[11px] font-bold text-emerald-300">Tela de Desbloqueio do WhatsApp (Após Quiz)</span>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                className="input text-xs"
                value={quiz.completionTitle}
                onChange={(e) => onChangeQuiz({ ...quiz, completionTitle: e.target.value })}
                placeholder="Título de conquista"
              />
              <input
                className="input text-xs"
                value={quiz.whatsappButtonText}
                onChange={(e) => onChangeQuiz({ ...quiz, whatsappButtonText: e.target.value })}
                placeholder="Texto do botão WhatsApp"
              />
            </div>
            <input
              className="input text-xs"
              value={quiz.completionSubtitle}
              onChange={(e) => onChangeQuiz({ ...quiz, completionSubtitle: e.target.value })}
              placeholder="Subtítulo explicando a liberação do contato"
            />
          </div>
        </div>
      )}

      {/* 3. CHAT WHATSAPP INTERNO & UPSELL */}
      {subTab === 'whatsapp' && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#222a3a] bg-[#101520] p-3 text-xs text-white">
              <input
                type="checkbox"
                checked={whatsappChat.syncFromBot}
                onChange={(e) => onChangeWhatsappChat({ ...whatsappChat, syncFromBot: e.target.checked })}
              />
              <span>Sincronizar Foto e Nome automaticamente do Bot Telegram</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#222a3a] bg-[#101520] p-3 text-xs text-white">
              <input
                type="checkbox"
                checked={whatsappChat.alwaysProposePlans}
                onChange={(e) => onChangeWhatsappChat({ ...whatsappChat, alwaysProposePlans: e.target.checked })}
              />
              <span>Foco 100% Conversão: sempre propor planos para liberar o chat</span>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label">Nome / Título no WhatsApp</label>
              <input
                className="input text-xs"
                value={whatsappChat.displayName}
                onChange={(e) => onChangeWhatsappChat({ ...whatsappChat, displayName: e.target.value })}
                placeholder="Nome da modelo (se não usar do bot)"
              />
            </div>
            <div>
              <label className="label">Telefone exibido</label>
              <input
                className="input text-xs"
                value={whatsappChat.phoneNumber}
                onChange={(e) => onChangeWhatsappChat({ ...whatsappChat, phoneNumber: e.target.value })}
                placeholder="+55 21 99847-3102"
              />
            </div>
            <div>
              <label className="label">Status do Topo</label>
              <input
                className="input text-xs"
                value={whatsappChat.statusText}
                onChange={(e) => onChangeWhatsappChat({ ...whatsappChat, statusText: e.target.value })}
                placeholder="online"
              />
            </div>
          </div>

          <div>
            <label className="label">Mensagem de Convite aos Planos (Desbloqueio do Chat)</label>
            <textarea
              rows={2}
              className="input text-xs"
              value={whatsappChat.unlockChatPrompt}
              onChange={(e) => onChangeWhatsappChat({ ...whatsappChat, unlockChatPrompt: e.target.value })}
            />
          </div>

          {/* Áudios Padrões */}
          <div className="space-y-2 rounded-xl border border-[#222a3a] bg-[#101520] p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Mic className="h-3.5 w-3.5 text-emerald-400" /> Áudios Padrões da Modelo ({whatsappChat.audioPresets.length})
              </span>
              <button type="button" onClick={addAudio} className="text-[11px] font-semibold text-[#d4f933] hover:underline">
                + Novo Áudio
              </button>
            </div>
            {whatsappChat.audioPresets.map((aud, idx) => (
              <div key={aud.id} className="space-y-2 rounded-lg border border-[#1d2534] bg-[#0b0f16] p-2.5">
                <div className="grid grid-cols-[1fr_72px_1fr_auto_28px] items-center gap-2">
                  <input
                    className="input py-1 text-xs"
                    value={aud.title}
                    placeholder="Título do áudio"
                    onChange={(e) => {
                      const next = [...whatsappChat.audioPresets];
                      next[idx] = { ...next[idx], title: e.target.value };
                      onChangeWhatsappChat({ ...whatsappChat, audioPresets: next });
                    }}
                  />
                  <input
                    type="number"
                    min={3}
                    max={180}
                    className="input py-1 text-xs"
                    value={aud.durationSec}
                    title="Duração (s)"
                    onChange={(e) => {
                      const next = [...whatsappChat.audioPresets];
                      next[idx] = { ...next[idx], durationSec: Number(e.target.value) || 12 };
                      onChangeWhatsappChat({ ...whatsappChat, audioPresets: next });
                    }}
                  />
                  <input
                    className="input py-1 text-xs"
                    value={aud.audioUrl || ''}
                    placeholder="URL MP3/OGG ou anexe ao lado →"
                    onChange={(e) => {
                      const next = [...whatsappChat.audioPresets];
                      next[idx] = { ...next[idx], audioUrl: e.target.value };
                      onChangeWhatsappChat({ ...whatsappChat, audioPresets: next });
                    }}
                  />
                  <label className="btn-secondary cursor-pointer px-2 py-1 text-[10px]" title="Anexar arquivo de áudio (MP3, OGG, WAV, M4A)">
                    {uploadingAudioIdx === idx ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Upload className="h-3 w-3" />
                    )}
                    <span>Anexar</span>
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleUploadAudio(idx, file);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeWhatsappChat({
                        ...whatsappChat,
                        audioPresets: whatsappChat.audioPresets.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Fluxo Inteligente do Áudio */}
                <div className="grid gap-2 sm:grid-cols-[170px_1fr_auto]">
                  <select
                    className="input py-1 text-xs"
                    value={aud.triggerStage || 'on_enter'}
                    onChange={(e) => {
                      const next = [...whatsappChat.audioPresets];
                      next[idx] = { ...next[idx], triggerStage: e.target.value as AudioFlowStage };
                      onChangeWhatsappChat({ ...whatsappChat, audioPresets: next });
                    }}
                  >
                    <option value="on_enter">Ao entrar no WhatsApp</option>
                    <option value="on_keyword">Por palavra-chave</option>
                    <option value="after_plan_view">Ao pedir planos/preço</option>
                    <option value="on_pix_generated">Ao gerar PIX</option>
                    <option value="after_payment">Após pagamento aprovado</option>
                  </select>
                  <input
                    className="input py-1 text-xs"
                    value={(aud.triggerKeywords || []).join(', ')}
                    placeholder="Palavras-chave (ex: oi, audio, foto)"
                    onChange={(e) => {
                      const next = [...whatsappChat.audioPresets];
                      next[idx] = {
                        ...next[idx],
                        triggerKeywords: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                      };
                      onChangeWhatsappChat({ ...whatsappChat, audioPresets: next });
                    }}
                  />
                  <label className="flex items-center gap-1 text-[10px] text-[#9aa6ba]">
                    <input
                      type="checkbox"
                      checked={Boolean(aud.sendPlansAfter)}
                      onChange={(e) => {
                        const next = [...whatsappChat.audioPresets];
                        next[idx] = { ...next[idx], sendPlansAfter: e.target.checked };
                        onChangeWhatsappChat({ ...whatsappChat, audioPresets: next });
                      }}
                    />
                    Enviar planos após áudio
                  </label>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    className="input py-1 text-xs"
                    value={aud.transcript}
                    placeholder="Fala / transcrição do áudio"
                    onChange={(e) => {
                      const next = [...whatsappChat.audioPresets];
                      next[idx] = { ...next[idx], transcript: e.target.value };
                      onChangeWhatsappChat({ ...whatsappChat, audioPresets: next });
                    }}
                  />
                  <input
                    className="input py-1 text-xs"
                    value={aud.nextMessageText || ''}
                    placeholder="Mensagem seguinte após áudio (opcional)"
                    onChange={(e) => {
                      const next = [...whatsappChat.audioPresets];
                      next[idx] = { ...next[idx], nextMessageText: e.target.value };
                      onChangeWhatsappChat({ ...whatsappChat, audioPresets: next });
                    }}
                  />
                </div>

                {aud.audioUrl && (
                  <audio controls src={aud.audioUrl} className="h-8 w-full" />
                )}
              </div>
            ))}
          </div>

          {/* Modelos de Mensagens Picantes */}
          <div className="space-y-2 rounded-xl border border-[#222a3a] bg-[#101520] p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                <MessageCircle className="h-3.5 w-3.5 text-rose-400" /> Modelos Picantes & Gatilhos de Mensagem ({whatsappChat.spicyTemplates.length})
              </span>
              <button type="button" onClick={addTemplate} className="text-[11px] font-semibold text-[#d4f933] hover:underline">
                + Novo Modelo
              </button>
            </div>
            {whatsappChat.spicyTemplates.map((tpl, idx) => (
              <div key={tpl.id} className="space-y-1.5 rounded-lg border border-[#1d2534] bg-[#0b0f16] p-2.5">
                <div className="grid grid-cols-[1fr_1fr_auto_28px] items-center gap-2">
                  <input
                    className="input py-1 text-xs"
                    value={tpl.name}
                    placeholder="Nome"
                    onChange={(e) => {
                      const next = [...whatsappChat.spicyTemplates];
                      next[idx] = { ...next[idx], name: e.target.value };
                      onChangeWhatsappChat({ ...whatsappChat, spicyTemplates: next });
                    }}
                  />
                  <input
                    className="input py-1 text-xs"
                    value={tpl.keywords.join(', ')}
                    placeholder="Palavras-chave (ex: foto, video, pix)"
                    onChange={(e) => {
                      const next = [...whatsappChat.spicyTemplates];
                      next[idx] = {
                        ...next[idx],
                        keywords: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                      };
                      onChangeWhatsappChat({ ...whatsappChat, spicyTemplates: next });
                    }}
                  />
                  <label className="flex items-center gap-1 text-[10px] text-[#9aa6ba]">
                    <input
                      type="checkbox"
                      checked={Boolean(tpl.sendPlans)}
                      onChange={(e) => {
                        const next = [...whatsappChat.spicyTemplates];
                        next[idx] = { ...next[idx], sendPlans: e.target.checked };
                        onChangeWhatsappChat({ ...whatsappChat, spicyTemplates: next });
                      }}
                    />
                    Planos
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeWhatsappChat({
                        ...whatsappChat,
                        spicyTemplates: whatsappChat.spicyTemplates.filter((_, i) => i !== idx),
                      })
                    }
                    className="text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <textarea
                  rows={2}
                  className="input py-1 text-xs"
                  value={tpl.text}
                  onChange={(e) => {
                    const next = [...whatsappChat.spicyTemplates];
                    next[idx] = { ...next[idx], text: e.target.value };
                    onChangeWhatsappChat({ ...whatsappChat, spicyTemplates: next });
                  }}
                />
              </div>
            ))}
          </div>

          {/* Configuração Avançada de Upsell no Chat WhatsApp */}
          <div className="space-y-3 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3">
            <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-bold text-amber-200">
              <span className="flex items-center gap-1.5">
                <Zap className="h-4 w-4 text-[#d4f933]" /> Ativar Upsell nos Planos do Chat WhatsApp
              </span>
              <input
                type="checkbox"
                checked={whatsappChat.upsellEnabled}
                onChange={(e) => onChangeWhatsappChat({ ...whatsappChat, upsellEnabled: e.target.checked })}
              />
            </label>

            {whatsappChat.upsellEnabled && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label">Vincular Upsell Cadastrado (opcional)</label>
                  <select
                    className="input text-xs"
                    value={whatsappChat.upsellId || ''}
                    onChange={(e) => onChangeWhatsappChat({ ...whatsappChat, upsellId: e.target.value || null })}
                  >
                    <option value="">Usar oferta personalizada / primeiro upsell ativo</option>
                    {(state.upsells || []).map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.title})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Título do Upsell no Chat</label>
                  <input
                    className="input text-xs"
                    value={whatsappChat.upsellHeadline || ''}
                    onChange={(e) => onChangeWhatsappChat({ ...whatsappChat, upsellHeadline: e.target.value })}
                    placeholder="🔥 Pack Proibido + Chamada Privada"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
