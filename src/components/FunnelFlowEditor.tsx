import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AppState,
  Bot,
  BotFunnelStageConfig,
  TemplateButton,
  TemplateButtonAction,
} from '@shared/types';
import { api } from '../lib/api';
import { formatBRL } from '../lib/format';
import { SmartImageInput } from './SmartImageInput';
import { TelegramPreview, type InlinePreviewButton } from './TelegramPreview';
import { useToast } from './Toast';

interface FunnelFlowEditorProps {
  bot: Bot;
  state: AppState;
  stages: BotFunnelStageConfig[];
  onChangeStages: (next: BotFunnelStageConfig[]) => void;
  refresh: () => Promise<void>;
}

export function FunnelFlowEditor({
  bot,
  state,
  stages,
  onChangeStages,
  refresh,
}: FunnelFlowEditorProps) {
  const { notify } = useToast();
  const sortedStages = useMemo(
    () => [...stages].sort((a, b) => a.order - b.order),
    [stages]
  );
  const [selectedId, setSelectedId] = useState<string>(() => sortedStages[0]?.id || 'welcome');
  const [saving, setSaving] = useState(false);

  const selectedStage = useMemo(
    () => sortedStages.find((s) => s.id === selectedId) || sortedStages[0],
    [sortedStages, selectedId]
  );

  const updateStage = (id: string, patch: Partial<BotFunnelStageConfig>) => {
    const next = sortedStages.map((s) => (s.id === id ? { ...s, ...patch } : s));
    onChangeStages(next);
  };

  const moveStage = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= sortedStages.length) return;
    const next = [...sortedStages];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onChangeStages(next.map((s, i) => ({ ...s, order: i + 1 })));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.updateBot(bot.id, { funnelStages: sortedStages });
      notify('success', 'Fluxo de mensagens salvo', `As etapas e mensagens de ${bot.firstName} estão 100% sincronizadas.`);
      await refresh();
    } catch (error) {
      notify('error', 'Erro ao salvar fluxo', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const addCustomStage = () => {
    const id = `custom_${Date.now().toString(36)}`;
    const nextStage: BotFunnelStageConfig = {
      id,
      name: 'Nova Etapa Personalizada',
      description: 'Etapa customizada do fluxo.',
      enabled: true,
      order: sortedStages.length + 1,
      messageText: 'Olá {nome}! Confira minha oferta especial:',
      mediaType: 'none',
      mediaMode: 'none',
      buttons: [{ text: '💎 VER PLANOS', actionType: 'view_plans', callbackData: 'menu', color: 'green', row: 0 }],
    };
    onChangeStages([...sortedStages, nextStage]);
    setSelectedId(id);
  };

  const linkedTemplate = selectedStage?.templateId
    ? state.templates.find((t) => t.id === selectedStage.templateId)
    : undefined;

  const previewData = useMemo(() => {
    if (!selectedStage) return { text: '', buttons: [] as InlinePreviewButton[], mediaUrl: null, mediaType: 'none' as const, mediaGrid: [] };
    const rawText = linkedTemplate?.body || selectedStage.messageText || selectedStage.description;
    let rendered = rawText
      .replaceAll('{nome}', 'João')
      .replaceAll('{bot}', bot.firstName)
      .replaceAll('{username}', '@joao_vip');

    const activePlans = state.products
      .filter((p) => p.active && (!p.botIds?.length || p.botIds.includes(bot.id)))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    let buttons: InlinePreviewButton[] = (
      linkedTemplate?.buttons?.length ? linkedTemplate.buttons : selectedStage.buttons || []
    ).map((b) => ({
      text: b.text,
      url: b.url,
      callbackData: b.callbackData,
      actionType: b.actionType,
      planId: b.planId,
      upsellId: b.upsellId,
      color: b.color,
      row: b.row,
      order: b.order,
    }));

    if (selectedStage.id === 'plans_checkout' && activePlans.length > 0) {
      const planLines = activePlans.map(
        (p, idx) => `${idx + 1}️⃣ **${p.name}** — **${formatBRL(p.priceCents)}**`
      );
      rendered = `${rendered}\n\n${planLines.join('\n')}`;
      buttons = [
        ...activePlans.map((p, idx) => ({
          text: `💎 ${p.name} — ${formatBRL(p.priceCents)}`,
          callbackData: `buy_plan:${p.id}`,
          actionType: 'buy_plan',
          planId: p.id,
          color: 'green' as const,
          row: idx,
        })),
        ...buttons,
      ];
    }

    return {
      text: rendered,
      buttons,
      mediaUrl: linkedTemplate ? linkedTemplate.mediaUrl : selectedStage.mediaUrl || null,
      mediaType: ((linkedTemplate ? linkedTemplate.mediaType : selectedStage.mediaType) || 'none') as
        | 'none'
        | 'photo'
        | 'video'
        | 'animation',
      mediaGrid: (linkedTemplate ? linkedTemplate.mediaGrid : selectedStage.mediaGrid) || [],
    };
  }, [selectedStage, linkedTemplate, bot, state.products]);

  const handlePreviewButtonClick = (btn: InlinePreviewButton) => {
    if (btn.actionType === 'view_plans' || btn.callbackData === 'menu') {
      setSelectedId('plans_checkout');
    } else if (btn.callbackData === 'teaser_amostra') {
      setSelectedId('teaser_sample');
    } else if (btn.actionType === 'accept_terms' || btn.callbackData === 'accept_vip_terms') {
      setSelectedId('plans_checkout');
    } else if (btn.callbackData === 'check_vip_access') {
      setSelectedId('age_gate');
    } else if (btn.actionType === 'buy_plan') {
      setSelectedId('payment_validation');
    }
  };

  const buttons = selectedStage?.buttons || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-500/30 bg-[#130f22] p-4">
        <div>
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-purple-200">
            <Sparkles className="h-4 w-4 text-purple-400" /> Editor Supremo de Fluxo & Posições
          </h3>
          <p className="mt-0.5 text-[11px] text-[#9a8ca8]">
            Edite mensagens, mídias, ordem das etapas e posição de cada botão. Clique nos botões do preview para simular o funil real.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={addCustomStage} className="btn-secondary text-xs">
            <Plus className="h-3.5 w-3.5" /> Nova Etapa
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="btn-primary text-xs"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            Salvar Fluxo Completo
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[280px_1fr_360px]">
        {/* Coluna 1: Lista Ordenável de Etapas */}
        <div className="space-y-2 rounded-2xl border border-[#232d3d] bg-[#0c1017] p-3">
          <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-[#6f7c91]">
            Ordem do Funil ({sortedStages.filter((s) => s.enabled).length}/{sortedStages.length} ativas)
          </div>
          {sortedStages.map((stage, idx) => (
            <div
              key={stage.id}
              onClick={() => setSelectedId(stage.id)}
              className={`cursor-pointer rounded-xl border p-2.5 transition ${
                selectedStage?.id === stage.id
                  ? 'border-[#d4f933]/60 bg-[#d4f933]/10'
                  : 'border-[#1d2534] bg-[#111620] hover:border-[#2c384e]'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <label
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="checkbox"
                    checked={stage.enabled}
                    onChange={(e) => updateStage(stage.id, { enabled: e.target.checked })}
                  />
                  <span className="truncate text-xs font-bold text-white">
                    #{stage.order} {stage.name}
                  </span>
                </label>
                <div className="flex shrink-0 gap-0.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => moveStage(idx, -1)}
                    disabled={idx === 0}
                    className="rounded p-1 text-[#7e8b9f] hover:text-white disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveStage(idx, 1)}
                    disabled={idx === sortedStages.length - 1}
                    className="rounded p-1 text-[#7e8b9f] hover:text-white disabled:opacity-30"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Coluna 2: Editor da Etapa Selecionada */}
        {selectedStage && (
          <div className="space-y-3 rounded-2xl border border-[#232d3d] bg-[#0c1017] p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Nome da Etapa</label>
                <input
                  className="input text-xs"
                  value={selectedStage.name}
                  onChange={(e) => updateStage(selectedStage.id, { name: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Usar Template Salvo (opcional)</label>
                <select
                  className="input text-xs"
                  value={selectedStage.templateId || ''}
                  onChange={(e) => updateStage(selectedStage.id, { templateId: e.target.value || null })}
                >
                  <option value="">Mensagem personalizada abaixo</option>
                  {state.templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.category})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!selectedStage.templateId && (
              <>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="label mb-0">Texto da Mensagem</label>
                    <div className="flex gap-1 text-[10px]">
                      {['{nome}', '{bot}', '*negrito*', '_itálico_'].map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() =>
                            updateStage(selectedStage.id, {
                              messageText: `${selectedStage.messageText || ''} ${chip}`.trimStart(),
                            })
                          }
                          className="rounded border border-[#273244] bg-[#141a24] px-1.5 py-0.5 text-[#9aa6ba] hover:text-white"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={5}
                    className="input text-xs"
                    value={selectedStage.messageText || ''}
                    onChange={(e) => updateStage(selectedStage.id, { messageText: e.target.value })}
                    placeholder="Escreva a mensagem desta etapa..."
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
                  <SmartImageInput
                    label="Mídia da Etapa (Foto/Vídeo/GIF)"
                    value={selectedStage.mediaUrl || ''}
                    onChange={(url) =>
                      updateStage(selectedStage.id, {
                        mediaUrl: url || null,
                        mediaType: url ? (selectedStage.mediaType && selectedStage.mediaType !== 'none' ? selectedStage.mediaType : 'photo') : 'none',
                        mediaMode: url ? 'single' : 'none',
                      })
                    }
                    placeholder="https://... ou upload"
                  />
                  <div>
                    <label className="label">Tipo Mídia</label>
                    <select
                      className="input text-xs"
                      value={selectedStage.mediaType || 'none'}
                      onChange={(e) =>
                        updateStage(selectedStage.id, {
                          mediaType: e.target.value as BotFunnelStageConfig['mediaType'],
                        })
                      }
                    >
                      <option value="none">Sem mídia</option>
                      <option value="photo">Foto</option>
                      <option value="video">Vídeo</option>
                      <option value="animation">GIF</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="label mb-0">Botões & Posições (Linha = 0, 1, 2...)</label>
                    <button
                      type="button"
                      onClick={() =>
                        updateStage(selectedStage.id, {
                          buttons: [
                            ...buttons,
                            {
                              text: 'Novo Botão',
                              actionType: 'view_plans',
                              callbackData: 'menu',
                              color: 'default',
                              row: buttons.length,
                            },
                          ],
                        })
                      }
                      className="text-[11px] font-semibold text-[#d4f933] hover:underline"
                    >
                      + Adicionar Botão
                    </button>
                  </div>
                  <div className="space-y-2">
                    {buttons.map((btn, idx) => (
                      <div key={idx} className="rounded-xl border border-[#1e2636] bg-[#111620] p-2 space-y-2">
                        <div className="grid grid-cols-[1fr_120px_55px_28px] items-center gap-1.5">
                          <input
                            className="input py-1 text-xs"
                            value={btn.text}
                            placeholder="Texto do botão"
                            onChange={(e) => {
                              const next = [...buttons];
                              next[idx] = { ...next[idx], text: e.target.value };
                              updateStage(selectedStage.id, { buttons: next });
                            }}
                          />
                          <select
                            className="input py-1 text-xs"
                            value={btn.actionType || 'callback'}
                            onChange={(e) => {
                              const next = [...buttons];
                              next[idx] = { ...next[idx], actionType: e.target.value as TemplateButtonAction };
                              updateStage(selectedStage.id, { buttons: next });
                            }}
                          >
                            <option value="view_plans">Ver Planos</option>
                            <option value="buy_plan">Gerar PIX Plano</option>
                            <option value="accept_terms">Aceitar +18</option>
                            <option value="callback">Callback</option>
                            <option value="url">Link URL</option>
                          </select>
                          <input
                            type="number"
                            min={0}
                            max={10}
                            title="Linha"
                            className="input py-1 text-xs"
                            value={btn.row ?? idx}
                            onChange={(e) => {
                              const next = [...buttons];
                              next[idx] = { ...next[idx], row: Number(e.target.value) || 0 };
                              updateStage(selectedStage.id, { buttons: next });
                            }}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateStage(selectedStage.id, {
                                buttons: buttons.filter((_, i) => i !== idx),
                              })
                            }
                            className="text-rose-400 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {btn.actionType === 'buy_plan' && (
                          <select
                            className="input py-1 text-xs"
                            value={btn.planId || ''}
                            onChange={(e) => {
                              const next = [...buttons];
                              next[idx] = { ...next[idx], planId: e.target.value || null };
                              updateStage(selectedStage.id, { buttons: next });
                            }}
                          >
                            <option value="">Selecione o Plano...</option>
                            {state.products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({formatBRL(p.priceCents)})
                              </option>
                            ))}
                          </select>
                        )}
                        {btn.actionType === 'url' && (
                          <input
                            className="input py-1 text-xs"
                            value={btn.url || ''}
                            placeholder="https://..."
                            onChange={(e) => {
                              const next = [...buttons];
                              next[idx] = { ...next[idx], url: e.target.value };
                              updateStage(selectedStage.id, { buttons: next });
                            }}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Coluna 3: Preview Interativo 100% Real */}
        <div className="flex flex-col items-center rounded-2xl border border-[#232d3d] bg-[#080b10] p-3">
          <span className="mb-2 text-[10px] font-bold uppercase tracking-widest text-[#d4f933]">
            Preview Interativo 100% Real
          </span>
          <TelegramPreview
            botName={bot.firstName}
            botAvatar={bot.avatarUrl}
            text={previewData.text}
            mediaUrl={previewData.mediaUrl}
            mediaType={previewData.mediaType}
            mediaGrid={previewData.mediaGrid}
            buttons={previewData.buttons}
            onButtonClick={handlePreviewButtonClick}
          />
          <p className="mt-2 text-center text-[10px] text-[#6f7c91]">
            Clique nos botões acima para navegar pelas etapas do funil.
          </p>
        </div>
      </div>
    </div>
  );
}
