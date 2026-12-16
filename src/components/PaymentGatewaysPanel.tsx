import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  CreditCard,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  AppState,
  PaymentGatewayProvider,
  PublicPaymentGateway,
} from '@shared/types';
import { api } from '../lib/api';
import { formatBRL, relativeTime } from '../lib/format';
import { Modal } from './Modal';
import { useToast } from './Toast';

interface PaymentGatewaysPanelProps {
  state: AppState;
  refresh: () => Promise<void>;
}

const PROVIDER_META: Record<
  PaymentGatewayProvider,
  {
    label: string;
    publicLabel?: string;
    publicPlaceholder?: string;
    secretLabel: string;
    secretPlaceholder: string;
    supportsSandbox?: boolean;
    badgeColor: string;
  }
> = {
  syncpay: {
    label: 'SyncPay',
    publicLabel: 'Client ID (UUID)',
    publicPlaceholder: '00000000-0000-0000-0000-000000000000',
    secretLabel: 'Client Secret',
    secretPlaceholder: 'Cole o Client Secret da SyncPay',
    badgeColor: 'border-[#d4f933]/30 bg-[#d4f933]/10 text-[#d4f933]',
  },
  mercadopago: {
    label: 'Mercado Pago',
    secretLabel: 'Access Token (Produção)',
    secretPlaceholder: 'APP_USR-...',
    badgeColor: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
  },
  pushinpay: {
    label: 'PushinPay',
    secretLabel: 'Token Bearer',
    secretPlaceholder: 'Cole seu Token PushinPay',
    supportsSandbox: true,
    badgeColor: 'border-violet-400/30 bg-violet-400/10 text-violet-300',
  },
  asaas: {
    label: 'Asaas',
    publicLabel: 'Customer ID padrão (opcional)',
    publicPlaceholder: 'cus_... (deixe vazio para criar automático)',
    secretLabel: 'API Key ($aact_...)',
    secretPlaceholder: '$aact_...',
    supportsSandbox: true,
    badgeColor: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  },
  custom_pix: {
    label: 'PIX Manual / Checkout Externo',
    secretLabel: 'Chave secreta (opcional)',
    secretPlaceholder: 'Opcional',
    badgeColor: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  },
};

const ROLE_LABEL: Record<PublicPaymentGateway['role'], { text: string; cls: string }> = {
  primary: { text: 'PRINCIPAL (#1)', cls: 'border-[#d4f933]/40 bg-[#d4f933]/15 text-[#d4f933]' },
  secondary: { text: 'SECUNDÁRIA (#2)', cls: 'border-sky-400/35 bg-sky-400/10 text-sky-300' },
  tertiary: { text: 'TERCIÁRIA (#3)', cls: 'border-purple-400/35 bg-purple-400/10 text-purple-300' },
  fallback: { text: 'RESERVA', cls: 'border-slate-500/35 bg-slate-500/10 text-slate-300' },
};

export function PaymentGatewaysPanel({ state, refresh }: PaymentGatewaysPanelProps) {
  const { notify } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PublicPaymentGateway | null>(null);
  const [form, setForm] = useState({
    provider: 'syncpay' as PaymentGatewayProvider,
    name: '',
    enabled: true,
    priority: 1,
    publicKey: '',
    secretKey: '',
    pixKey: '',
    checkoutUrl: '',
    sandbox: false,
  });

  const gateways = [...(state.integrations.gateways || [])].sort((a, b) => a.priority - b.priority);

  const openCreate = () => {
    setEditing(null);
    setForm({
      provider: 'syncpay',
      name: `Gateway #${gateways.length + 1}`,
      enabled: true,
      priority: gateways.length + 1,
      publicKey: '',
      secretKey: '',
      pixKey: '',
      checkoutUrl: '',
      sandbox: false,
    });
    setModalOpen(true);
  };

  const openEdit = (gw: PublicPaymentGateway) => {
    setEditing(gw);
    setForm({
      provider: gw.provider,
      name: gw.name,
      enabled: gw.enabled,
      priority: gw.priority,
      publicKey: gw.publicKey || '',
      secretKey: '',
      pixKey: gw.pixKey || '',
      checkoutUrl: gw.checkoutUrl || '',
      sandbox: Boolean(gw.sandbox),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      notify('error', 'Nome obrigatório', 'Informe um nome identificador para a gateway.');
      return;
    }
    setBusy('save');
    try {
      if (editing) {
        await api.updateGateway(editing.id, {
          name: form.name.trim(),
          enabled: form.enabled,
          priority: Number(form.priority) || editing.priority,
          publicKey: form.publicKey.trim(),
          secretKey: form.secretKey.trim() || undefined,
          pixKey: form.pixKey.trim(),
          checkoutUrl: form.checkoutUrl.trim(),
          sandbox: form.sandbox,
        });
        notify('success', 'Gateway atualizada', `${form.name} salva com sucesso.`);
      } else {
        await api.createGateway({
          provider: form.provider,
          name: form.name.trim(),
          enabled: form.enabled,
          priority: Number(form.priority) || gateways.length + 1,
          publicKey: form.publicKey.trim(),
          secretKey: form.secretKey.trim() || undefined,
          pixKey: form.pixKey.trim() || undefined,
          checkoutUrl: form.checkoutUrl.trim() || undefined,
          sandbox: form.sandbox,
        });
        notify('success', 'Gateway adicionada', `${form.name} configurada na posição #${form.priority}.`);
      }
      setModalOpen(false);
      await refresh();
    } catch (error) {
      notify('error', 'Erro ao salvar gateway', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setBusy(null);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= gateways.length) return;
    const next = [...gateways];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    setBusy(`move-${moved.id}`);
    try {
      await api.reorderGateways(next.map((g) => g.id));
      notify('success', 'Posição atualizada', `${moved.name} agora está na posição #${targetIndex + 1}.`);
      await refresh();
    } catch (error) {
      notify('error', 'Erro ao reordenar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setBusy(null);
    }
  };

  const handleToggle = async (gw: PublicPaymentGateway) => {
    setBusy(`toggle-${gw.id}`);
    try {
      await api.updateGateway(gw.id, { enabled: !gw.enabled });
      notify('info', !gw.enabled ? 'Gateway ativada' : 'Gateway pausada', gw.name);
      await refresh();
    } catch (error) {
      notify('error', 'Erro ao alterar status', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setBusy(null);
    }
  };

  const handleTest = async (gw: PublicPaymentGateway) => {
    setBusy(`test-${gw.id}`);
    try {
      const res = await api.testGateway(gw.id);
      notify('success', 'Conexão 100% válida', res.message);
      await refresh();
    } catch (error) {
      notify('error', 'Falha na gateway', error instanceof Error ? error.message : 'Verifique as credenciais.');
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const handleRotate = async (gw: PublicPaymentGateway) => {
    if (!window.confirm(`Rotacionar o token do webhook de "${gw.name}"?`)) return;
    setBusy(`rot-${gw.id}`);
    try {
      await api.rotateGatewayWebhook(gw.id);
      notify('success', 'Webhook rotacionado', 'Atualize a nova URL no painel da gateway.');
      await refresh();
    } catch (error) {
      notify('error', 'Erro ao rotacionar', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async (gw: PublicPaymentGateway) => {
    if (!window.confirm(`Excluir a gateway "${gw.name}"?`)) return;
    setBusy(`del-${gw.id}`);
    try {
      await api.deleteGateway(gw.id);
      notify('success', 'Gateway removida', gw.name);
      await refresh();
    } catch (error) {
      notify('error', 'Erro ao remover', error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      setBusy(null);
    }
  };

  const copyText = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      notify('success', 'Copiado', 'URL de webhook copiada para a área de transferência.');
    } catch {
      notify('error', 'Falha ao copiar', 'Copie manualmente o texto.');
    }
  };

  const meta = PROVIDER_META[form.provider];

  return (
    <div className="space-y-4">
      <div className="card p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-white">
              <ShieldCheck className="h-4 w-4 text-[#d4f933]" /> Gateways de Pagamento & Failover Automático
            </h2>
            <p className="mt-1 text-[11px] text-[#7b879b]">
              Defina sua gateway <strong className="text-white">Principal (#1)</strong>, <strong className="text-white">Secundária (#2)</strong>, <strong className="text-white">Terciária (#3)</strong> ou quantas quiser. Se a principal falhar, o sistema troca automaticamente na ordem escolhida por você.
            </p>
          </div>
          <button type="button" onClick={openCreate} className="btn-primary shrink-0 text-xs">
            <Plus className="h-3.5 w-3.5" /> Adicionar Gateway
          </button>
        </div>

        {gateways.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[#252e3f] bg-[#0c1017] p-6 text-center text-xs text-[#7b879b]">
            Nenhuma gateway configurada. Adicione SyncPay, Mercado Pago, PushinPay, Asaas ou PIX Manual.
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {gateways.map((gw, idx) => {
              const pMeta = PROVIDER_META[gw.provider];
              const rMeta = ROLE_LABEL[gw.role];
              return (
                <div
                  key={gw.id}
                  className={`rounded-2xl border p-4 transition ${
                    gw.enabled && gw.configured
                      ? 'border-[#263042] bg-[#0c1017]'
                      : 'border-[#1d2330] bg-[#0a0d13] opacity-75'
                  }`}
                >
                  <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`badge text-[10px] font-bold ${rMeta.cls}`}>
                          {idx === 0 ? '👑 ' : ''}#{gw.priority} · {rMeta.text}
                        </span>
                        <span className={`badge text-[10px] ${pMeta.badgeColor}`}>{pMeta.label}</span>
                        <h3 className="text-sm font-bold text-white">{gw.name}</h3>
                        <span
                          className={`badge text-[10px] ${
                            gw.configured
                              ? gw.enabled
                                ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                                : 'border-slate-500/30 bg-slate-500/10 text-slate-300'
                              : 'border-amber-400/30 bg-amber-400/10 text-amber-300'
                          }`}
                        >
                          {!gw.configured ? 'Sem credenciais' : gw.enabled ? 'Ativa' : 'Pausada'}
                        </span>
                        {gw.lastStatus === 'healthy' && (
                          <span className="text-[10px] text-emerald-400">
                            ● Online ({gw.lastLatencyMs} ms)
                          </span>
                        )}
                        {gw.lastStatus === 'error' && (
                          <span className="text-[10px] text-rose-400" title={gw.lastError || ''}>
                            ● Erro: {gw.lastError}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#8d99ad]">
                        <span>
                          Cobranças: <strong className="text-white">{gw.stats.totalCharges}</strong>
                        </span>
                        <span>
                          Pagas: <strong className="text-[#d4f933]">{gw.stats.paidCount}</strong> ({gw.stats.conversionRate}%)
                        </span>
                        <span>
                          Faturado: <strong className="text-white">{formatBRL(gw.stats.paidCents)}</strong>
                        </span>
                        {gw.lastTestAt && (
                          <span className="text-[#657287]">Testada {relativeTime(gw.lastTestAt)}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleMove(idx, -1)}
                        disabled={idx === 0 || Boolean(busy)}
                        className="btn-secondary px-2 py-1.5 text-[11px]"
                        title="Subir prioridade"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleMove(idx, 1)}
                        disabled={idx === gateways.length - 1 || Boolean(busy)}
                        className="btn-secondary px-2 py-1.5 text-[11px]"
                        title="Descer prioridade"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggle(gw)}
                        disabled={busy === `toggle-${gw.id}`}
                        className="btn-secondary text-[11px]"
                      >
                        <Zap className={`h-3.5 w-3.5 ${gw.enabled ? 'text-[#d4f933]' : 'text-slate-400'}`} />
                        {gw.enabled ? 'Ativa' : 'Ativar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTest(gw)}
                        disabled={busy === `test-${gw.id}`}
                        className="btn-secondary text-[11px]"
                      >
                        {busy === `test-${gw.id}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        Testar
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(gw)}
                        className="btn-secondary text-[11px]"
                      >
                        <KeyRound className="h-3.5 w-3.5" /> Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(gw)}
                        disabled={busy === `del-${gw.id}`}
                        className="rounded-lg p-2 text-[#657287] hover:bg-rose-400/10 hover:text-rose-300"
                        title="Excluir gateway"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {gw.provider !== 'custom_pix' && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1d2432] bg-[#080b10] px-3 py-2 text-[10px]">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <Link2 className="h-3.5 w-3.5 shrink-0 text-[#d4f933]" />
                        <code className="truncate text-[#8f9bb0]">
                          {gw.webhookUrl || 'Defina a URL pública em Ajustes para gerar a URL de webhook'}
                        </code>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => void copyText(gw.webhookUrl)}
                          disabled={!gw.webhookUrl}
                          className="rounded-md border border-[#252f41] px-2 py-1 text-[#b6c2d4] hover:text-white"
                        >
                          <Copy className="mr-1 inline h-3 w-3" /> Copiar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRotate(gw)}
                          disabled={busy === `rot-${gw.id}`}
                          className="rounded-md border border-[#252f41] px-2 py-1 text-[#b6c2d4] hover:text-white"
                        >
                          Rotacionar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Editar ${editing.name}` : 'Nova Gateway de Pagamento'}
        description="Configure credenciais reais e defina a posição de prioridade (1 = Principal)."
      >
        <form onSubmit={handleSave} className="space-y-3">
          {!editing && (
            <div>
              <label className="label">Provedor</label>
              <select
                className="input"
                value={form.provider}
                onChange={(e) => setForm({ ...form, provider: e.target.value as PaymentGatewayProvider })}
              >
                <option value="syncpay">SyncPay (PIX Automático)</option>
                <option value="mercadopago">Mercado Pago (PIX Oficial)</option>
                <option value="pushinpay">PushinPay (PIX Instantâneo)</option>
                <option value="asaas">Asaas (PIX & Cobrança)</option>
                <option value="custom_pix">PIX Manual / Checkout Externo</option>
              </select>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Nome da Gateway</label>
              <input
                className="input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ex.: SyncPay Principal"
              />
            </div>
            <div>
              <label className="label">Posição / Prioridade (1 = Principal)</label>
              <input
                type="number"
                min={1}
                max={20}
                className="input"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: Number(e.target.value) || 1 })}
              />
            </div>
          </div>

          {meta.publicLabel && (
            <div>
              <label className="label">{meta.publicLabel}</label>
              <input
                className="input"
                value={form.publicKey}
                onChange={(e) => setForm({ ...form, publicKey: e.target.value })}
                placeholder={meta.publicPlaceholder}
              />
            </div>
          )}

          {form.provider !== 'custom_pix' ? (
            <div>
              <label className="label">{meta.secretLabel}</label>
              <input
                type="password"
                className="input"
                value={form.secretKey}
                onChange={(e) => setForm({ ...form, secretKey: e.target.value })}
                placeholder={editing?.configured ? '•••••• (deixe vazio para manter atual)' : meta.secretPlaceholder}
              />
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="label">Chave PIX / Copia e Cola</label>
                <input
                  className="input"
                  value={form.pixKey}
                  onChange={(e) => setForm({ ...form, pixKey: e.target.value })}
                  placeholder="Chave PIX ou código copia e cola"
                />
              </div>
              <div>
                <label className="label">URL de Checkout Externo (opcional)</label>
                <input
                  className="input"
                  value={form.checkoutUrl}
                  onChange={(e) => setForm({ ...form, checkoutUrl: e.target.value })}
                  placeholder="https://..."
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[#9aa6ba]">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
              />
              Gateway ativa para receber cobranças
            </label>
            {meta.supportsSandbox && (
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.sandbox}
                  onChange={(e) => setForm({ ...form, sandbox: e.target.checked })}
                />
                Modo Sandbox (Testes)
              </label>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary text-xs">
              Cancelar
            </button>
            <button type="submit" disabled={busy === 'save'} className="btn-primary text-xs">
              {busy === 'save' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              Salvar Gateway
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
