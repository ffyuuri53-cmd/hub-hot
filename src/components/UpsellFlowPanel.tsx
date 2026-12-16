import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Flame,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type {
  AppState,
  TemplateButton,
  UpsellOffer,
  UpsellTrigger,
} from '@shared/types';
import { api } from '../lib/api';
import { formatBRL } from '../lib/format';
import { Modal } from './Modal';
import { SmartImageInput } from './SmartImageInput';
import { TelegramPreview } from './TelegramPreview';
import { useToast } from './Toast';

interface UpsellFlowPanelProps {
  state: AppState;
  selectedBotId: string;
  refresh: () => Promise<void>;
}

const TRIGGER_LABELS: Record<UpsellTrigger, { label: string; cls: string }> = {
  after_purchase: {
    label: 'Pós-Compra (Imediato)',
    cls: 'border-[#d4f933]/30 bg-[#d4f933]/10 text-[#d4f933]',
  },
  on_plan_select: {
    label: 'Ao Selecionar Plano',
    cls: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
  },
  on_decline: {
    label: 'Downsell (Após Recusa)',
    cls: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  },
  manual: {
    label: 'Disparo Manual',
    cls: 'border-purple-400/30 bg-purple-400/10 text-purple-300',
  },
};

function parsePriceToCents(input: string): number {
  let value = String(input || '').trim().replace(/[^\d.,]/g, '');
  if (value.includes(',') && value.includes('.')) value = value.replace(/\./g, '').replace(',', '.');
  else if (value.includes(',')) value = value.replace(',', '.');
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.round(numeric * 100) : 0;
}

function priceInput(cents: number): string {
  return (Math.max(0, cents) / 100).toFixed(2).replace('.', ',');
}

export function UpsellFlowPanel({ state, selectedBotId, refresh }: UpsellFlowPanelProps) {
  const { notify } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UpsellOffer | null>(null);
  const [testModal, setTestModal] = useState<UpsellOffer | null>(null);
  const [testBotId, setTestBotId] = useState(selectedBotId !== 'all' ? selectedBotId : state.bots[0]?.id || '');
  const [testLeadId, setTestLeadId] = useState('');

  const [form, setForm] = useState({
    name: '',
    title: '',
    description: '',
    trigger: 'after_purchase' as UpsellTrigger,
    triggerPlanIds: [] as string[],
    offerPlanId: '',
    price: '29,90',
    discountPercent: 30,
    delaySeconds: 2,
    messageText:
      '🔥 **OFERTA EXCLUSIVA PÓS-COMPRA, {nome}!**\n\nComo você acabou de garantir seu acesso, liberei meu **Pack Proibido + Chamada de Vídeo Privada** com desconto especial por apenas **{preco}**!\n\n👇 Toque abaixo para adicionar ao seu acesso agora:',
    mediaUrl: '',
    mediaType: 'none' as 'none' | 'photo' | 'video' | 'animation',
    buttons: [
      { text: '🔥 SIM! QUERO POR {preco}', actionType: 'accept_upsell', color: 'green', row: 0 },
      { text: 'Não, obrigado', actionType: 'decline_upsell', color: 'default', row: 1 },
    ] as TemplateButton[],
    nextUpsellOnAcceptId: '',
    nextUpsellOnDeclineId: '',
    deliveryText: '✅ **Upsell liberado, {nome}!**\n\nSeu conteúdo extra já está disponível!',
    active: true,
    order: 1,
  });

  const upsells = useMemo(
    () => [...(state.upsells || [])].sort((a, b) => a.order - b.order),
    [state.upsells]
  );

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: `Upsell #${upsells.length + 1}`,
      title: 'Chamada de Vídeo Privada + Pack Secreto',
      description: '',
      trigger: 'after_purchase',
      triggerPlanIds: [],
      offerPlanId: state.products[0]?.id || '',
      price: '29,90',
      discountPercent: 30,
      delaySeconds: 2,
      messageText:
        '🔥 **OFERTA EXCLUSIVA PÓS-COMPRA, {nome}!**\n\nComo você acabou de entrar no VIP, liberei meu **Pack Proibido + Chamada Privada** com condição única por apenas **{preco}**!\n\n👇 Clique abaixo para gerar o PIX na hora:',
      mediaUrl: '',
      mediaType: 'none',
      buttons: [
        { text: '🔥 SIM! ADICIONAR AGORA', actionType: 'accept_upsell', color: 'green', row: 0 },
        { text: 'Não, obrigado', actionType: 'decline_upsell', color: 'default', row: 1 },
      ],
      nextUpsellOnAcceptId: '',
      nextUpsellOnDeclineId: '',
      deliveryText: '✅ **Upsell confirmado, {nome}!**\n\nSeu acesso extra foi liberado com sucesso!',
      active: true,
      order: upsells.length + 1,
    });
    setModalOpen(true);
  };

  const openEdit = (u: UpsellOffer) => {
    setEditing(u);
    setForm({
      name: u.name,
      title: u.title,
      description: u.description,
      trigger: u.trigger,
      triggerPlanIds: u.triggerPlanIds || [],
      offerPlanId: u.offerPlanId || '',
      price: priceInput(u.priceCents),
      discountPercent: u.discountPercent,
      delaySeconds: u.delaySeconds,
      messageText: u.messageText,
      mediaUrl: u.mediaUrl || '',
      mediaType: (u.mediaType as 'none' | 'photo' | 'video' | 'animation') || 'none',
      buttons: u.buttons?.length
        ? u.buttons
        : [
            { text: '🔥 SIM! ADICIONAR AGORA', actionType: 'accept_upsell', color: 'green', row: 0 },
            { text: 'Não, obrigado', actionType: 'decline_upsell', color: 'default', row: 1 },
          ],
      nextUpsellOnAcceptId: u.nextUpsellOnAcceptId || '',
      nextUpsellOnDeclineId: u.nextUpsellOnDeclineId || '',
      deliveryText: u.deliveryText || '',
      active: u.active,
      order: u.order,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const priceCents = parsePriceToCents(form.price);
    if (priceCents < 100) {
      notify('error', 'Preço inválido', 'Informe um valor mínimo de R$ 1,00.');
      return;
    }
    setBusy('save');
    try {
      const payload = {
        name: form.name.trim(),
        title: form.title.trim(),
        description: form.description.trim(),
        trigger: form.trigger,
        triggerPlanIds: form.triggerPlanIds,
        offerPlanId: form.offerPlanId || null,
        priceCents,
        discountPercent: Number(form.discountPercent) || 0,
        delaySeconds: Number(form.delaySeconds) || 0,
        messageText: form.messageText,
        mediaUrl: form.mediaUrl.trim() || null,
        mediaType: (form.mediaUrl.trim() ? (form.mediaType === 'none' ? 'photo' : form.mediaType) : 'none') as
          | 'none'
          | 'photo'
          | 'video'
          | 'animation',
        mediaMode: form.mediaUrl.trim() ? ('single' as const) : ('none' as const),
        buttons: form.buttons,
        nextUpsellOnAcceptId: form.nextUpsellOnAcceptId || null,
        nextUpsellOnDeclineId: form.nextUpsellOnDeclineId || null,
        deliveryText: form.deliveryText,
        active: form.active,
        order: Number(form.order) || 1,
      };
      if (editing) {
        await api.updateUpsell(editing.id, payload);
        notify('success', 'Upsell atualizado', form.name);
      } else {
        await api.createUpsell(payload);
        notify('success', 'Upsell criado', form.name);
      }
      setModalOpen(false);
      await refresh();
    } catch (error) {
      notify('error', 'Erro ao salvar upsell', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async (u: UpsellOffer) => {
    if (!window.confirm(`Excluir o upsell "${u.name}"?`)) return;
    setBusy(`del-${u.id}`);
    try {
      await api.deleteUpsell(u.id);
      notify('success', 'Upsell excluído', u.name);
      await refresh();
    } catch (error) {
      notify('error', 'Erro ao excluir', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setBusy(null);
    }
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testModal || !testBotId || !testLeadId) return;
    setBusy('send-test');
    try {
      await api.sendUpsell(testModal.id, testBotId, testLeadId);
      notify('success', 'Upsell enviado no Telegram', 'Métrica de impressão contabilizada.');
      setTestModal(null);
      await refresh();
    } catch (error) {
      notify('error', 'Falha ao enviar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setBusy(null);
    }
  };

  const previewText = useMemo(() => {
    const formattedPrice = formatBRL(parsePriceToCents(form.price));
    return form.messageText
      .replaceAll('{nome}', 'João')
      .replaceAll('{preco}', formattedPrice)
      .replaceAll('{produto}', form.title || 'Oferta VIP')
      .replaceAll('{bot}', state.bots[0]?.firstName || 'Modelo VIP');
  }, [form.messageText, form.price, form.title, state.bots]);

  const leadsForTestBot = useMemo(
    () => state.leads.filter((l) => l.botId === testBotId),
    [state.leads, testBotId]
  );

  return (
    <div className="space-y-4">
      <div className="card p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <Sparkles className="h-4 w-4 text-[#d4f933]" /> Fluxo de Upsell & Downsell Automático
            </h2>
            <p className="mt-1 text-[11px] text-[#7b879b]">
              Crie ofertas encadeadas após a compra ou na recusa (Downsell) com geração automática de PIX na gateway principal e métricas em tempo real.
            </p>
          </div>
          <button type="button" onClick={openCreate} className="btn-primary shrink-0 text-xs">
            <Plus className="h-3.5 w-3.5" /> Novo Upsell / Downsell
          </button>
        </div>

        {upsells.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[#252e3f] bg-[#0c1017] p-6 text-center text-xs text-[#7b879b]">
            Nenhum upsell configurado. Crie o primeiro para aumentar seu ticket médio automaticamente!
          </div>
        ) : (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {upsells.map((u) => {
              const tMeta = TRIGGER_LABELS[u.trigger];
              const acceptRate =
                u.impressions > 0 ? Math.round((u.acceptedCount / u.impressions) * 1000) / 10 : 0;
              const nextAccept = upsells.find((x) => x.id === u.nextUpsellOnAcceptId);
              const nextDecline = upsells.find((x) => x.id === u.nextUpsellOnDeclineId);
              return (
                <article key={u.id} className="rounded-2xl border border-[#232b3a] bg-[#0c1017] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="badge border-[#2a3447] bg-[#141a24] text-[10px] text-white">
                          #{u.order}
                        </span>
                        <span className={`badge text-[10px] ${tMeta.cls}`}>{tMeta.label}</span>
                        {!u.active && (
                          <span className="badge border-slate-500/30 bg-slate-500/10 text-[10px] text-slate-400">
                            Inativo
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2 truncate text-sm font-bold text-white">{u.title}</h3>
                      <p className="text-[11px] text-[#7b879b]">
                        {u.name} · <strong className="text-[#d4f933]">{formatBRL(u.priceCents)}</strong> · delay {u.delaySeconds}s
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setTestModal(u);
                          setTestLeadId(leadsForTestBot[0]?.id || '');
                        }}
                        className="btn-secondary px-2 py-1 text-[10px]"
                        title="Disparar teste para um lead"
                      >
                        <Send className="h-3 w-3" /> Testar
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        className="btn-secondary px-2 py-1 text-[10px]"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(u)}
                        disabled={busy === `del-${u.id}`}
                        className="rounded-lg p-1.5 text-[#657287] hover:bg-rose-400/10 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-4 gap-2 rounded-xl border border-[#1c2330] bg-[#080b10] p-2.5 text-center">
                    <div>
                      <div className="text-[10px] text-[#6f7c91]">Enviados</div>
                      <div className="text-xs font-bold text-white">{u.impressions}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6f7c91]">Aceitos</div>
                      <div className="text-xs font-bold text-emerald-400">{u.acceptedCount}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6f7c91]">Taxa</div>
                      <div className="text-xs font-bold text-[#d4f933]">{acceptRate}%</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6f7c91]">Receita</div>
                      <div className="text-xs font-bold text-white">{formatBRL(u.revenueCents)}</div>
                    </div>
                  </div>

                  {(nextAccept || nextDecline) && (
                    <div className="mt-2.5 flex flex-wrap gap-2 text-[10px] text-[#8d99ad]">
                      {nextAccept && (
                        <span className="flex items-center gap-1 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-2 py-1 text-emerald-300">
                          <ArrowRight className="h-3 w-3" /> Se aceitar: {nextAccept.name}
                        </span>
                      )}
                      {nextDecline && (
                        <span className="flex items-center gap-1 rounded-lg border border-amber-500/20 bg-amber-500/5 px-2 py-1 text-amber-300">
                          <ArrowRight className="h-3 w-3" /> Se recusar: {nextDecline.name}
                        </span>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Editar ${editing.name}` : 'Novo Upsell / Fluxo'}
        description="Configure a oferta, o encadeamento e veja o preview 100% real do Telegram."
        size="xl"
      >
        <form onSubmit={handleSave} className="grid gap-5 lg:grid-cols-[1.2fr_0.9fr]">
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Nome Interno</label>
                <input
                  className="input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="label">Título da Oferta</label>
                <input
                  className="input"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label">Gatilho</label>
                <select
                  className="input"
                  value={form.trigger}
                  onChange={(e) => setForm({ ...form, trigger: e.target.value as UpsellTrigger })}
                >
                  <option value="after_purchase">Pós-Compra (Imediato)</option>
                  <option value="on_plan_select">Ao Selecionar Plano</option>
                  <option value="on_decline">Downsell (Após Recusa)</option>
                  <option value="manual">Disparo Manual</option>
                </select>
              </div>
              <div>
                <label className="label">Preço da Oferta (R$)</label>
                <input
                  className="input"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="label">Delay (segundos)</label>
                <input
                  type="number"
                  min={0}
                  max={300}
                  className="input"
                  value={form.delaySeconds}
                  onChange={(e) => setForm({ ...form, delaySeconds: Number(e.target.value) || 0 })}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Se Aceitar → Próximo Upsell</label>
                <select
                  className="input"
                  value={form.nextUpsellOnAcceptId}
                  onChange={(e) => setForm({ ...form, nextUpsellOnAcceptId: e.target.value })}
                >
                  <option value="">Finalizar fluxo</option>
                  {upsells
                    .filter((x) => x.id !== editing?.id)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} ({formatBRL(x.priceCents)})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="label">Se Recusar → Downsell</label>
                <select
                  className="input"
                  value={form.nextUpsellOnDeclineId}
                  onChange={(e) => setForm({ ...form, nextUpsellOnDeclineId: e.target.value })}
                >
                  <option value="">Encerrar sem downsell</option>
                  {upsells
                    .filter((x) => x.id !== editing?.id)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} ({formatBRL(x.priceCents)})
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div>
              <label className="label">Mensagem da Oferta (use {'{nome}'}, {'{preco}'}, {'{produto}'})</label>
              <textarea
                rows={4}
                className="input"
                value={form.messageText}
                onChange={(e) => setForm({ ...form, messageText: e.target.value })}
                required
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
              <SmartImageInput
                label="Mídia da Oferta (opcional)"
                value={form.mediaUrl}
                onChange={(url) => setForm({ ...form, mediaUrl: url })}
                placeholder="https://... ou faça upload"
              />
              <div>
                <label className="label">Tipo</label>
                <select
                  className="input"
                  value={form.mediaType}
                  onChange={(e) =>
                    setForm({ ...form, mediaType: e.target.value as 'none' | 'photo' | 'video' | 'animation' })
                  }
                >
                  <option value="photo">Foto</option>
                  <option value="video">Vídeo</option>
                  <option value="animation">GIF</option>
                </select>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="label mb-0">Botões & Posições</label>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      buttons: [
                        ...form.buttons,
                        { text: 'Novo Botão', actionType: 'accept_upsell', color: 'default', row: form.buttons.length },
                      ],
                    })
                  }
                  className="text-[11px] font-semibold text-[#d4f933] hover:underline"
                >
                  + Adicionar Botão
                </button>
              </div>
              <div className="space-y-2">
                {form.buttons.map((btn, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_110px_65px_30px] items-center gap-2">
                    <input
                      className="input py-1.5 text-xs"
                      value={btn.text}
                      onChange={(e) => {
                        const next = [...form.buttons];
                        next[idx] = { ...next[idx], text: e.target.value };
                        setForm({ ...form, buttons: next });
                      }}
                    />
                    <select
                      className="input py-1.5 text-xs"
                      value={btn.actionType || 'accept_upsell'}
                      onChange={(e) => {
                        const next = [...form.buttons];
                        next[idx] = { ...next[idx], actionType: e.target.value as TemplateButton['actionType'] };
                        setForm({ ...form, buttons: next });
                      }}
                    >
                      <option value="accept_upsell">Aceitar (PIX)</option>
                      <option value="decline_upsell">Recusar</option>
                      <option value="view_plans">Ver Planos</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      title="Linha (0 = topo)"
                      className="input py-1.5 text-xs"
                      value={btn.row ?? idx}
                      onChange={(e) => {
                        const next = [...form.buttons];
                        next[idx] = { ...next[idx], row: Number(e.target.value) || 0 };
                        setForm({ ...form, buttons: next });
                      }}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setForm({ ...form, buttons: form.buttons.filter((_, i) => i !== idx) })
                      }
                      className="text-rose-400 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="label">Mensagem de Entrega após Pagamento do Upsell</label>
              <textarea
                rows={2}
                className="input"
                value={form.deliveryText}
                onChange={(e) => setForm({ ...form, deliveryText: e.target.value })}
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#9aa6ba]">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm({ ...form, active: e.target.checked })}
              />
              Upsell ativo no funil
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary text-xs">
                Cancelar
              </button>
              <button type="submit" disabled={busy === 'save'} className="btn-primary text-xs">
                {busy === 'save' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                Salvar Upsell
              </button>
            </div>
          </div>

          <div className="flex flex-col items-center justify-start rounded-2xl border border-[#1f2634] bg-[#080b10] p-4">
            <span className="mb-3 text-[10px] font-bold uppercase tracking-widest text-[#6f7c91]">
              Preview 100% Real no Telegram
            </span>
            <TelegramPreview
              botName={state.bots[0]?.firstName || 'Modelo VIP'}
              botAvatar={state.bots[0]?.avatarUrl}
              text={previewText}
              mediaUrl={form.mediaUrl || null}
              mediaType={form.mediaUrl ? (form.mediaType === 'none' ? 'photo' : form.mediaType) : 'none'}
              buttons={form.buttons}
            />
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(testModal)}
        onClose={() => setTestModal(null)}
        title={`Testar "${testModal?.name}"`}
        description="Envia a oferta real para um lead no Telegram."
      >
        <form onSubmit={handleSendTest} className="space-y-3">
          <div>
            <label className="label">Bot</label>
            <select
              className="input"
              value={testBotId}
              onChange={(e) => setTestBotId(e.target.value)}
            >
              {state.bots.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.firstName} (@{b.username})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Lead</label>
            <select
              className="input"
              value={testLeadId}
              onChange={(e) => setTestLeadId(e.target.value)}
              required
            >
              <option value="">Selecione um lead...</option>
              {leadsForTestBot.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.username ? `@${l.username}` : l.telegramUserId})
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTestModal(null)} className="btn-secondary text-xs">
              Cancelar
            </button>
            <button type="submit" disabled={busy === 'send-test'} className="btn-primary text-xs">
              {busy === 'send-test' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Enviar Upsell Agora
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
