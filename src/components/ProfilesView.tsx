import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  Flame,
  Globe,
  Image as ImageIcon,
  Instagram,
  Link2,
  Loader2,
  MessageCircle,
  MousePointerClick,
  Plus,
  QrCode,
  Send,
  Share2,
  Smartphone,
  Sparkles,
  Tag,
  Trash2,
  Twitter,
  UserCheck,
  Users,
  Video,
  X,
  Zap,
} from 'lucide-react';
import type {
  AppState,
  CreateModelProfileInput,
  ModelProfile,
  ModelQuizConfig,
  ProfileButton,
  ProfileExtraAction,
  ProfileGradient,
  WhatsAppChatConfig,
} from '@shared/types';
import { api } from '../lib/api';
import { formatNumber, relativeTime } from '../lib/format';
import { Modal } from './Modal';
import {
  createDefaultExtraAction,
  createDefaultQuiz,
  createDefaultWhatsAppChat,
  ProfileQuizChatEditor,
} from './ProfileQuizChatEditor';
import { PublicSpicyQuiz } from './PublicSpicyQuiz';
import { PublicWhatsAppChat } from './PublicWhatsAppChat';
import { useToast } from './Toast';
import { SmartImageInput } from './SmartImageInput';

function IconTikTok({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.298-.002.595.042.88.13V9.4a6.33 6.33 0 0 0-1-.08A6.34 6.34 0 0 0 3 15.66a6.34 6.34 0 0 0 10.82 4.49 6.3 6.3 0 0 0 1.86-4.49V8.65a8.21 8.21 0 0 0 4.91 1.62v-3.58h-1z" />
    </svg>
  );
}

function IconWhatsApp({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2m.01 1.67c2.2 0 4.26.86 5.82 2.42a8.225 8.225 0 0 1 2.41 5.83c0 4.54-3.7 8.24-8.24 8.24-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.196 8.196 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.24-8.24m4.52 11.66c-.25-.13-1.47-.72-1.7-.81-.23-.08-.39-.13-.56.13-.17.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.13-1.06-.39-2.02-1.25-.75-.67-1.26-1.5-1.41-1.75-.14-.25-.02-.39.11-.51.11-.11.25-.29.37-.44.13-.14.17-.25.25-.42.08-.17.04-.31-.02-.44-.06-.13-.56-1.35-.77-1.85-.2-.49-.41-.42-.56-.43h-.48c-.17 0-.44.06-.67.31-.23.25-.88.86-.88 2.1 0 1.24.9 2.44 1.03 2.61.13.17 1.77 2.7 4.29 3.79.6.26 1.07.41 1.44.53.6.19 1.15.16 1.58.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.07.15-1.18-.06-.11-.23-.17-.48-.29" />
    </svg>
  );
}

function IconTwitterX({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

interface ProfilesViewProps {
  state: AppState;
  selectedBotId: string;
  refresh: () => Promise<void>;
}

export function ProfilesView({ state, selectedBotId, refresh }: ProfilesViewProps) {
  const { notify } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<ModelProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [qrModalSlug, setQrModalSlug] = useState<string | null>(null);

  // Form state
  const [botId, setBotId] = useState('');
  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');
  const [verified, setVerified] = useState(true);
  const [handle, setHandle] = useState('');
  const [bio, setBio] = useState('');
  const [followersCount, setFollowersCount] = useState('2.9M');
  const [bannerUrl, setBannerUrl] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [overlayGradient, setOverlayGradient] = useState<ProfileGradient>('dark-fade');
  const [socialLinks, setSocialLinks] = useState({
    instagram: '',
    tiktok: '',
    telegram: '',
    twitter: '',
    whatsapp: '',
  });
  const [buttons, setButtons] = useState<Array<Omit<ProfileButton, 'clicks'> & { clicks?: number }>>([
    {
      id: 'btn-1',
      title: 'Contenido exclusivo 🙈',
      subtitle: 'Acesse minhas fotos e vídeos secretos sem censura',
      url: '',
      imageUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=800&q=80',
      badge: '🔥 EXCLUSIVO',
      order: 0,
      active: true,
      clicks: 0,
    },
  ]);
  const [extraAction, setExtraAction] = useState<ProfileExtraAction>(() => createDefaultExtraAction());
  const [quiz, setQuiz] = useState<ModelQuizConfig>(() => createDefaultQuiz());
  const [whatsappChat, setWhatsappChat] = useState<WhatsAppChatConfig>(() => createDefaultWhatsAppChat());
  const [previewTab, setPreviewTab] = useState<'bio' | 'quiz' | 'whatsapp'>('bio');

  const profiles = state.profiles || [];
  const filteredProfiles =
    selectedBotId === 'all' ? profiles : profiles.filter((p) => p.botId === selectedBotId);

  const baseUrl = (state.server.publicBaseUrl || window.location.origin).replace(/\/$/, '');

  // Métricas Consolidadas 100% REAIS de todos os links de bio
  const totalViews = profiles.reduce((acc, p) => acc + (p.metrics?.views || 0), 0);
  const totalUniques = profiles.reduce((acc, p) => acc + (p.metrics?.uniqueVisitors || 0), 0);
  const totalClicks = profiles.reduce((acc, p) => acc + (p.metrics?.clicks || 0), 0);
  const totalExits = profiles.reduce((acc, p) => acc + (p.metrics?.exits || 0), 0);
  const avgCtr = totalViews > 0 ? ((totalClicks / totalViews) * 100).toFixed(1) : '0.0';
  const avgRetention =
    totalViews > 0 ? Math.max(0, 100 - (totalExits / totalViews) * 100).toFixed(1) : '100.0';

  const openCreateModal = () => {
    setEditingProfile(null);
    const defaultBot = state.bots[0]?.id || '';
    setBotId(selectedBotId !== 'all' ? selectedBotId : defaultBot);
    setSlug('');
    setName('Valentina Rodríguez');
    setVerified(true);
    setHandle('@valeng');
    setBio('Bem-vindo ao meu paraíso privado. Escolha uma opção abaixo.');
    setFollowersCount('2.9M');
    setBannerUrl(
      'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=1000&q=85'
    );
    setAvatarUrl('');
    setOverlayGradient('dark-fade');
    setSocialLinks({
      instagram: 'https://instagram.com',
      tiktok: 'https://tiktok.com',
      telegram: state.bots[0] ? `https://t.me/${state.bots[0].username}` : '',
      twitter: '',
      whatsapp: '',
    });
    setButtons([
      {
        id: 'btn-1',
        title: 'Contenido exclusivo 🙈',
        subtitle: 'Acesso VIP aos meus conteúdos proibidos',
        url: state.bots[0] ? `https://t.me/${state.bots[0].username}?start=bio_exclusivo` : '',
        imageUrl:
          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=800&q=80',
        badge: '🔥 HOT',
        order: 0,
        active: true,
        clicks: 0,
      },
      {
        id: 'btn-2',
        title: 'Chamada de Vídeo Privada 📹',
        subtitle: 'Conversa particular direto no meu Telegram',
        url: state.bots[0] ? `https://t.me/${state.bots[0].username}?start=bio_call` : '',
        imageUrl:
          'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=800&q=80',
        badge: '30% OFF',
        order: 1,
        active: true,
        clicks: 0,
      },
    ]);
    setExtraAction(createDefaultExtraAction());
    setQuiz(createDefaultQuiz());
    setWhatsappChat(
      createDefaultWhatsAppChat(
        state.bots[0]?.firstName || 'Valentina Rodríguez',
        state.bots[0]?.avatarUrl || ''
      )
    );
    setModalOpen(true);
  };

  const openEditModal = (profile: ModelProfile) => {
    setEditingProfile(profile);
    setBotId(profile.botId);
    setSlug(profile.slug);
    setName(profile.name);
    setVerified(profile.verified);
    setHandle(profile.handle);
    setBio(profile.bio || '');
    setFollowersCount(profile.followersCount || '2.9M');
    setBannerUrl(profile.bannerUrl);
    setAvatarUrl(profile.avatarUrl || '');
    setOverlayGradient(profile.overlayGradient || 'dark-fade');
    setSocialLinks({
      instagram: profile.socialLinks?.instagram || '',
      tiktok: profile.socialLinks?.tiktok || '',
      telegram: profile.socialLinks?.telegram || '',
      twitter: profile.socialLinks?.twitter || '',
      whatsapp: profile.socialLinks?.whatsapp || '',
    });
    setButtons(
      (profile.buttons || []).map((btn) => ({
        ...btn,
      }))
    );
    setExtraAction(profile.extraAction || createDefaultExtraAction());
    setQuiz(profile.quiz || createDefaultQuiz());
    setWhatsappChat(profile.whatsappChat || createDefaultWhatsAppChat(profile.name, profile.avatarUrl || ''));
    setModalOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!botId) {
      notify('error', 'Selecione um Bot', 'É necessário vincular um bot Telegram ao perfil.');
      return;
    }
    if (!slug.trim()) {
      notify('error', 'Slug Obrigatório', 'Informe o slug da URL (ex: valentina).');
      return;
    }
    if (!bannerUrl.trim()) {
      notify('error', 'Foto de Capa Obrigatória', 'Informe a URL da foto de capa da modelo.');
      return;
    }

    setBusy(true);
    try {
      const payload: CreateModelProfileInput = {
        botId,
        slug: slug.trim(),
        name: name.trim(),
        verified,
        handle: handle.trim(),
        bio: bio.trim(),
        followersCount: followersCount.trim() || '2.9M',
        bannerUrl: bannerUrl.trim(),
        avatarUrl: avatarUrl.trim() || undefined,
        overlayGradient,
        socialLinks: {
          instagram: socialLinks.instagram.trim() || undefined,
          tiktok: socialLinks.tiktok.trim() || undefined,
          telegram: socialLinks.telegram.trim() || undefined,
          twitter: socialLinks.twitter.trim() || undefined,
          whatsapp: socialLinks.whatsapp.trim() || undefined,
        },
        buttons: buttons.map((b, idx) => ({
          id: b.id,
          title: b.title.trim(),
          subtitle: b.subtitle?.trim() || undefined,
          url: b.url.trim() || `${baseUrl}/p/${slug.trim()}`,
          imageUrl: b.imageUrl?.trim() || undefined,
          badge: b.badge?.trim() || undefined,
          order: idx,
          active: b.active ?? true,
          clicks: b.clicks ?? 0,
        })),
        extraAction,
        quiz,
        whatsappChat,
        active: true,
      };

      if (editingProfile) {
        await api.updateProfile(editingProfile.id, payload);
        notify('success', 'Perfil Atualizado!', 'As alterações já estão ativas na página pública.');
      } else {
        await api.createProfile(payload);
        notify('success', 'Perfil Criado!', 'O link da modelo já está pronto para divulgação.');
      }

      setModalOpen(false);
      await refresh();
    } catch (err) {
      notify('error', 'Falha ao Salvar', err instanceof Error ? err.message : 'Verifique os campos.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProfile = async (profile: ModelProfile) => {
    if (!window.confirm(`Deseja realmente excluir o perfil de ${profile.name} (/p/${profile.slug})?`)) {
      return;
    }
    try {
      await api.deleteProfile(profile.id);
      notify('success', 'Perfil Removido', 'O link foi desativado com sucesso.');
      await refresh();
    } catch (err) {
      notify('error', 'Erro ao excluir', err instanceof Error ? err.message : 'Tente novamente.');
    }
  };

  const handleCopyLink = (targetSlug: string) => {
    const full = `${baseUrl}/p/${targetSlug}`;
    void navigator.clipboard.writeText(full);
    setCopiedSlug(targetSlug);
    notify('success', 'Link Copiado!', full);
    setTimeout(() => setCopiedSlug(null), 2500);
  };

  const addButton = () => {
    const linkedBot = state.bots.find((b) => b.id === botId);
    setButtons((prev) => [
      ...prev,
      {
        id: `btn-${Date.now()}`,
        title: 'Novo Conteúdo VIP 🔞',
        subtitle: 'Clique para desbloquear na DM da modelo',
        url: linkedBot ? `https://t.me/${linkedBot.username}?start=bio_novo` : '',
        imageUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=800&q=80',
        badge: 'NOVO',
        order: prev.length,
        active: true,
        clicks: 0,
      },
    ]);
  };

  const removeButton = (index: number) => {
    setButtons((prev) => prev.filter((_, i) => i !== index));
  };

  const updateButton = (index: number, patch: Partial<ProfileButton>) => {
    setButtons((prev) =>
      prev.map((btn, i) => (i === index ? { ...btn, ...patch } : btn))
    );
  };

  return (
    <div className="space-y-6 pb-20 md:pb-6">
      {/* Top Banner de Apresentação */}
      <section className="card p-6 border-l-4 border-l-[#d4f933] shadow-lg">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#d4f933]/15 text-[#d4f933]">
                <Globe className="h-4 w-4" />
              </span>
              <h2 className="text-base font-bold text-white sm:text-lg">
                Bio Links & Páginas de Perfil das Modelos
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#8c9bb0] max-w-2xl leading-relaxed">
              Crie páginas de bio estilo Link-in-Bio dark com fotos provocantes, efeitos de degradê, links
              rastreados para o Telegram e <strong>métricas 100% reais</strong> de entradas, saídas e cliques por botão.
              (Campo de e-mail removido conforme suas regras!).
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="btn-primary flex shrink-0 items-center gap-2 shadow-lg shadow-[#d4f933]/10"
          >
            <Plus className="h-4 w-4" />
            Nova Página de Modelo
          </button>
        </div>
      </section>

      {/* Barra Executiva de Métricas 100% REAIS Consolidadas */}
      {profiles.length > 0 && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="card p-3.5 border border-[#1e2535] bg-[#0c1017]">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#738297] flex items-center gap-1.5">
              <Eye className="h-3 w-3 text-sky-400" /> Entradas / Views
            </span>
            <div className="mt-1 text-lg font-bold text-white">{formatNumber(totalViews)}</div>
            <span className="text-[10px] text-[#556377]">Total de acessos</span>
          </div>

          <div className="card p-3.5 border border-[#1e2535] bg-[#0c1017]">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#738297] flex items-center gap-1.5">
              <Users className="h-3 w-3 text-purple-400" /> Visitantes Únicos
            </span>
            <div className="mt-1 text-lg font-bold text-white">{formatNumber(totalUniques)}</div>
            <span className="text-[10px] text-[#556377]">IP / Dispositivo real</span>
          </div>

          <div className="card p-3.5 border border-[#1e2535] bg-[#0c1017]">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#738297] flex items-center gap-1.5">
              <MousePointerClick className="h-3 w-3 text-[#d4f933]" /> Cliques nos Botões
            </span>
            <div className="mt-1 text-lg font-bold text-[#d4f933]">{formatNumber(totalClicks)}</div>
            <span className="text-[10px] text-[#556377]">Destinos acionados</span>
          </div>

          <div className="card p-3.5 border border-[#1e2535] bg-[#0c1017]">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#738297] flex items-center gap-1.5">
              <Sparkles className="h-3 w-3 text-emerald-400" /> CTR / Conversão
            </span>
            <div className="mt-1 text-lg font-bold text-emerald-400">{avgCtr}%</div>
            <span className="text-[10px] text-[#556377]">Taxa clique/visita</span>
          </div>

          <div className="card p-3.5 border border-[#1e2535] bg-[#0c1017] col-span-2 sm:col-span-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#738297] flex items-center gap-1.5">
              <Zap className="h-3 w-3 text-amber-400" /> Saídas Registradas
            </span>
            <div className="mt-1 text-lg font-bold text-white">{formatNumber(totalExits)}</div>
            <span className="text-[10px] text-[#556377]">Retenção: {avgRetention}%</span>
          </div>
        </section>
      )}

      {/* Monitoramento em Tempo Real do Quiz & Chat WhatsApp */}
      {(state.quizSessions || []).length > 0 && (
        <section className="rounded-3xl border border-[#232b3b] bg-[#0c1017] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
                Leads no Quiz & WhatsApp ao Vivo ({(state.quizSessions || []).length})
              </h3>
              <p className="text-[11px] text-[#7c889d]">
                Acompanhe em tempo real quem está respondendo o quiz picante ou conversando no chat da modelo.
              </p>
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {(state.quizSessions || [])
              .filter((s) => selectedBotId === 'all' || s.botId === selectedBotId)
              .slice(0, 9)
              .map((sess) => {
                const statusBadge =
                  sess.status === 'comprou'
                    ? 'border-[#d4f933]/40 bg-[#d4f933]/15 text-[#d4f933]'
                    : sess.status === 'no_chat'
                    ? 'border-emerald-400/35 bg-emerald-400/10 text-emerald-300'
                    : sess.status === 'concluido'
                    ? 'border-sky-400/35 bg-sky-400/10 text-sky-300'
                    : 'border-rose-400/35 bg-rose-400/10 text-rose-300';
                const statusText =
                  sess.status === 'comprou'
                    ? '💰 Comprou VIP'
                    : sess.status === 'no_chat'
                    ? '💬 No WhatsApp'
                    : sess.status === 'concluido'
                    ? '✅ Concluiu Quiz'
                    : '🔥 Fazendo Quiz';
                return (
                  <div key={sess.id} className="rounded-2xl border border-[#1f2635] bg-[#101520] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{sess.visitorLabel}</span>
                      <span className={`badge text-[10px] ${statusBadge}`}>{statusText}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-[#7c889d]">
                      <span>/p/{sess.slug}</span>
                      <span>
                        Etapa {sess.currentStep}/{sess.totalSteps} ({sess.progressPercent}%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#1b2232]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-rose-500 to-[#d4f933] transition-all"
                        style={{ width: `${sess.progressPercent}%` }}
                      />
                    </div>
                    <div className="mt-1.5 text-[10px] text-[#667387]">
                      Atualizado {relativeTime(sess.updatedAt)}
                    </div>
                  </div>
                );
              })}
          </div>
        </section>
      )}

      {/* Grid de Perfis Cadastrados */}
      {filteredProfiles.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#263042] bg-[#0c1017] p-12 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#141a24] text-[#8e9cae]">
            <Globe className="h-7 w-7 text-[#d4f933]" />
          </div>
          <h3 className="mt-4 text-sm font-bold text-white">Nenhum perfil de modelo criado ainda</h3>
          <p className="mt-1 text-xs text-[#6e7d90] max-w-md mx-auto">
            Crie sua primeira página de bio exclusiva para divulgar nas redes sociais (Instagram, TikTok) e atrair
            leads direto para os bots.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="btn-primary mt-5 inline-flex items-center gap-2 text-xs"
          >
            <Plus className="h-4 w-4" />
            Criar Primeiro Perfil Agora
          </button>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {filteredProfiles.map((p) => {
            const linkedBot = state.bots.find((b) => b.id === p.botId);
            const publicUrl = `${baseUrl}/p/${p.slug}`;
            const ctr =
              p.metrics.views > 0
                ? ((p.metrics.clicks / p.metrics.views) * 100).toFixed(1)
                : '0.0';

            return (
              <div
                key={p.id}
                className="group flex flex-col overflow-hidden rounded-3xl border border-[#232b3b] bg-[#0d1017] shadow-xl transition-all hover:border-[#384660]"
              >
                {/* Header com Banner Preview e Degradê */}
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-black/50">
                  <img
                    src={p.bannerUrl}
                    alt={p.name}
                    className="h-full w-full object-cover object-center transition duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0d1017] via-[#0d1017]/40 to-transparent" />

                  {/* Badges superiores */}
                  <div className="absolute left-3 top-3 flex items-center gap-2">
                    <span className="rounded-full border border-black/40 bg-black/60 px-2.5 py-0.5 text-[10px] font-bold text-[#d4f933] backdrop-blur">
                      /p/{p.slug}
                    </span>
                    {linkedBot && (
                      <span className="rounded-full border border-sky-400/30 bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-300 backdrop-blur">
                        @{linkedBot.username}
                      </span>
                    )}
                  </div>

                  <div className="absolute right-3 top-3 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setQrModalSlug(p.slug)}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur hover:bg-black"
                      title="Ver QR Code do Perfil"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                    </button>
                    <a
                      href={publicUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur hover:bg-black"
                      title="Abrir Página Pública"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>

                  {/* Nome e Handle na base da foto */}
                  <div className="absolute inset-x-0 bottom-2 px-4">
                    <div className="flex items-center gap-1.5">
                      <span className="text-base font-bold text-white drop-shadow">{p.name}</span>
                      {p.verified && (
                        <div className="flex h-4 w-4 items-center justify-center rounded-full bg-[#3b82f6] text-white">
                          <CheckCircle2 className="h-3 w-3 fill-current" />
                        </div>
                      )}
                    </div>
                    <div className="text-[11px] font-medium text-white/70">{p.handle}</div>
                  </div>
                </div>

                {/* Métricas 100% REAIS da Página */}
                <div className="p-4 space-y-4 flex-1 flex flex-col justify-between">
                  <div className="grid grid-cols-5 gap-1.5 rounded-2xl border border-[#202736] bg-[#090c12] p-2.5 text-center">
                    <div>
                      <div className="flex items-center justify-center text-[9px] text-[#6d7b8f]">
                        <Eye className="mr-0.5 h-2.5 w-2.5 text-sky-400" /> Entradas
                      </div>
                      <div className="text-xs font-bold text-white mt-0.5">{formatNumber(p.metrics.views)}</div>
                    </div>
                    <div>
                      <div className="flex items-center justify-center text-[9px] text-[#6d7b8f]">
                        <Users className="mr-0.5 h-2.5 w-2.5 text-purple-400" /> Únicos
                      </div>
                      <div className="text-xs font-bold text-white mt-0.5">
                        {formatNumber(p.metrics.uniqueVisitors)}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-center text-[9px] text-[#6d7b8f]">
                        <MousePointerClick className="mr-0.5 h-2.5 w-2.5 text-[#d4f933]" /> Cliques
                      </div>
                      <div className="text-xs font-bold text-[#d4f933] mt-0.5">
                        {formatNumber(p.metrics.clicks)}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-center text-[9px] text-[#6d7b8f]">
                        <Zap className="mr-0.5 h-2.5 w-2.5 text-amber-400" /> Saídas
                      </div>
                      <div className="text-xs font-bold text-white mt-0.5">
                        {formatNumber(p.metrics.exits || 0)}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-center text-[9px] text-[#6d7b8f]">
                        CTR
                      </div>
                      <div className="text-xs font-bold text-emerald-400 mt-0.5">{ctr}%</div>
                    </div>
                  </div>

                  {/* Prévia dos Botões Cadastrados com Cliques Reais e Barra de Conversão */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#758498]">
                      <span>Cards & Destinos ({p.buttons.length})</span>
                      <span>Cliques Reais</span>
                    </div>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {p.buttons.map((b) => {
                        const buttonShare =
                          p.metrics.clicks > 0
                            ? Math.round(((b.clicks || 0) / p.metrics.clicks) * 100)
                            : 0;
                        return (
                          <div
                            key={b.id}
                            className="space-y-1 rounded-xl border border-[#1b2230] bg-[#121620] p-2 text-xs"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2 min-w-0">
                                {b.imageUrl ? (
                                  <img
                                    src={b.imageUrl}
                                    alt=""
                                    className="h-6 w-6 rounded object-cover shrink-0 border border-white/10"
                                  />
                                ) : (
                                  <Link2 className="h-3.5 w-3.5 text-[#d4f933] shrink-0" />
                                )}
                                <span className="truncate text-white font-medium text-[11px]">{b.title}</span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="mono rounded bg-[#d4f933]/15 px-1.5 py-0.2 text-[10px] font-bold text-[#d4f933]">
                                  {b.clicks || 0} cliques
                                </span>
                                <span className="text-[9px] text-[#78889e]">{buttonShare}%</span>
                              </div>
                            </div>
                            {/* Barra de progresso do botão */}
                            <div className="h-1 w-full rounded-full bg-[#1b2230] overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-emerald-500 to-[#d4f933] rounded-full transition-all duration-300"
                                style={{ width: `${Math.min(100, buttonShare)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Barra de Ações do Card */}
                  <div className="pt-2 border-t border-[#1d2432] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyLink(p.slug)}
                      className="btn-ghost flex-1 text-xs text-[#d4f933] hover:bg-[#d4f933]/10"
                    >
                      {copiedSlug === p.slug ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedSlug === p.slug ? 'Copiado!' : 'Copiar Link'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(p)}
                      className="btn-secondary text-xs"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteProfile(p)}
                      className="rounded-xl p-2 text-[#68768a] hover:bg-rose-500/10 hover:text-rose-400 transition"
                      title="Excluir Perfil"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Criação / Edição de Perfil com PREVIEW AO VIVO */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingProfile ? `Editar Perfil · /p/${slug}` : 'Criar Novo Perfil de Modelo'}
        description="Configure as fotos, redes sociais, degradê e os cards de botões com preview instantâneo ao vivo."
        size="xl"
      >
        <form onSubmit={handleSaveProfile} className="space-y-6">
          <div className="grid lg:grid-cols-[1.1fr_0.9fr] gap-6">
            {/* Lado Esquerdo: Campos de Edição */}
            <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-2">
              {/* Bot Telegram Vinculado */}
              <div className="rounded-2xl border border-[#232b3b] bg-[#0c1017] p-4 space-y-3">
                <label className="text-[11px] font-bold uppercase tracking-wider text-[#8fa0b6]">
                  1. Bot Telegram Vinculado & URL Slug
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <span className="text-[10px] text-[#718096]">Bot Telegram:</span>
                    <select
                      value={botId}
                      onChange={(e) => setBotId(e.target.value)}
                      className="input mt-1 text-xs"
                    >
                      {state.bots.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.firstName} (@{b.username})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#718096]">Link Único (/p/...):</span>
                    <div className="relative mt-1">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 mono text-[11px] text-[#5e6b7f]">
                        /p/
                      </span>
                      <input
                        value={slug}
                        onChange={(e) => setSlug(e.target.value)}
                        placeholder="valentina"
                        className="input mono pl-9 text-xs"
                        required
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Informações da Modelo */}
              <div className="rounded-2xl border border-[#232b3b] bg-[#0c1017] p-4 space-y-3">
                <label className="text-[11px] font-bold uppercase tracking-wider text-[#8fa0b6]">
                  2. Dados da Modelo & Prova Social
                </label>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <span className="text-[10px] text-[#718096]">Nome de Exibição:</span>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Valentina Rodríguez"
                      className="input mt-1 text-xs"
                      required
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-[#718096]">@Handle:</span>
                    <input
                      value={handle}
                      onChange={(e) => setHandle(e.target.value)}
                      placeholder="@valeng"
                      className="input mt-1 text-xs"
                      required
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-[#718096]">Contador de Seguidores:</span>
                    <input
                      value={followersCount}
                      onChange={(e) => setFollowersCount(e.target.value)}
                      placeholder="2.9M"
                      className="input mt-1 text-xs"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="verifiedCheck"
                    checked={verified}
                    onChange={(e) => setVerified(e.target.checked)}
                    className="rounded border-[#293345] bg-[#121620] text-[#3b82f6] focus:ring-0"
                  />
                  <label htmlFor="verifiedCheck" className="text-xs text-white cursor-pointer font-medium">
                    Exibir Selo Verificado Oficial Azul (✔️)
                  </label>
                </div>

                <div>
                  <span className="text-[10px] text-[#718096]">Biografia curta (opcional):</span>
                  <input
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Bem-vindo ao meu paraíso secreto."
                    className="input mt-1 text-xs"
                  />
                </div>
              </div>

              {/* Fotos e Efeito Degradê */}
              <div className="rounded-2xl border border-[#232b3b] bg-[#0c1017] p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[#8fa0b6]">
                    3. Fotos & Efeito de Degradê Dark
                  </label>
                  <span className="text-[10px] text-[#6d7b8f]">Cole prints (Ctrl+V), anexe arquivos ou use URL</span>
                </div>

                <SmartImageInput
                  label="Foto de Capa / Banner (alta resolução vertical)"
                  value={bannerUrl}
                  onChange={setBannerUrl}
                  placeholder="Cole uma imagem (Ctrl+V), arraste um arquivo ou insira URL..."
                  aspectHint="Recomendado vertical 4:5 ou 9:16 (Ex: 1080x1350 ou 1080x1920)"
                  required
                />

                <SmartImageInput
                  label="Foto de Perfil / Avatar Circular (opcional)"
                  value={avatarUrl}
                  onChange={setAvatarUrl}
                  placeholder="Cole o avatar da modelo ou anexe arquivo..."
                  aspectHint="Recomendado foto de rosto quadrada (1:1)"
                />

                <div>
                  <span className="text-[10px] text-[#718096]">Efeito de Degradê de Fundo:</span>
                  <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        { id: 'dark-fade', label: 'Dark Fade', colorBg: '#07090e' },
                        { id: 'smooth-black', label: 'Pure Black', colorBg: '#000000' },
                        { id: 'violet-glow', label: 'Violet Glow', colorBg: '#080312' },
                        { id: 'rose-glow', label: 'Rose Glow', colorBg: '#0e020b' },
                      ] as const
                    ).map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setOverlayGradient(g.id)}
                        className={`group relative flex items-center justify-center gap-2 rounded-xl border p-2.5 text-center text-xs font-semibold transition ${
                          overlayGradient === g.id
                            ? 'border-[#d4f933] bg-[#d4f933]/15 text-white ring-2 ring-[#d4f933]/40'
                            : 'border-[#202736] bg-[#090c12] text-[#808fa5] hover:border-[#313c50]'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-white/20 shadow-sm"
                          style={{ backgroundColor: g.colorBg }}
                        />
                        <span>{g.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Redes Sociais */}
              <div className="rounded-2xl border border-[#232b3b] bg-[#0c1017] p-4 space-y-3">
                <label className="text-[11px] font-bold uppercase tracking-wider text-[#8fa0b6]">
                  4. Redes Sociais da Modelo
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="relative">
                    <Instagram className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-pink-400" />
                    <input
                      value={socialLinks.instagram}
                      onChange={(e) => setSocialLinks({ ...socialLinks, instagram: e.target.value })}
                      placeholder="https://instagram.com/..."
                      className="input pl-9 text-xs"
                    />
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-cyan-300">
                      Tk
                    </span>
                    <input
                      value={socialLinks.tiktok}
                      onChange={(e) => setSocialLinks({ ...socialLinks, tiktok: e.target.value })}
                      placeholder="https://tiktok.com/@..."
                      className="input pl-9 text-xs"
                    />
                  </div>
                  <div className="relative">
                    <Send className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-sky-400" />
                    <input
                      value={socialLinks.telegram}
                      onChange={(e) => setSocialLinks({ ...socialLinks, telegram: e.target.value })}
                      placeholder="https://t.me/..."
                      className="input pl-9 text-xs"
                    />
                  </div>
                  <div className="relative">
                    <MessageCircle className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-emerald-400" />
                    <input
                      value={socialLinks.whatsapp}
                      onChange={(e) => setSocialLinks({ ...socialLinks, whatsapp: e.target.value })}
                      placeholder="https://wa.me/..."
                      className="input pl-9 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Construtor de Cards e Botões com Fotos Provocantes */}
              <div className="rounded-2xl border border-[#232b3b] bg-[#0c1017] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[#8fa0b6]">
                    5. Cards de Botões & Destinos
                  </label>
                  <button
                    type="button"
                    onClick={addButton}
                    className="btn-secondary text-[11px] py-1 px-2.5 flex items-center gap-1 text-[#d4f933]"
                  >
                    <Plus className="h-3 w-3" /> Adicionar Card
                  </button>
                </div>

                <div className="space-y-3">
                  {buttons.map((btn, index) => (
                    <div
                      key={btn.id || index}
                      className="rounded-2xl border border-[#1f2635] bg-[#121620] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">Card #{index + 1}</span>
                        <button
                          type="button"
                          onClick={() => removeButton(index)}
                          className="text-[#6d7b8f] hover:text-rose-400 p-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <span className="text-[10px] text-[#718096]">Título do Card:</span>
                          <input
                            value={btn.title}
                            onChange={(e) => updateButton(index, { title: e.target.value })}
                            placeholder="Contenido exclusivo 🙈"
                            className="input mt-1 text-xs"
                            required
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-[#718096]">Badge (opcional):</span>
                          <input
                            value={btn.badge || ''}
                            onChange={(e) => updateButton(index, { badge: e.target.value })}
                            placeholder="🔥 HOT ou 30% OFF"
                            className="input mt-1 text-xs"
                          />
                        </div>
                      </div>

                      <div>
                        <span className="text-[10px] text-[#718096]">URL de Destino (Telegram ou Checkout):</span>
                        <input
                          value={btn.url}
                          onChange={(e) => updateButton(index, { url: e.target.value })}
                          placeholder="https://t.me/seubot?start=bio_exclusivo"
                          className="input mt-1 text-xs mono"
                          required
                        />
                      </div>

                      <SmartImageInput
                        label="Foto de Fundo Provocante do Card (opcional)"
                        value={btn.imageUrl || ''}
                        onChange={(val) => updateButton(index, { imageUrl: val })}
                        placeholder="Cole foto para o card (Ctrl+V), arraste ou insira URL..."
                        aspectHint="Recomendado foto horizontal 16:9 ou 16:10"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Lado Direito: PREVIEW AO VIVO DA TELA DO CLIENTE (MÓVEL 100% REAL) */}
            <div className="flex flex-col items-center">
              <span className="mb-2 text-xs font-bold uppercase tracking-wider text-[#8da0b6] flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[#d4f933]" /> Preview 100% Real (Visão do Lead)
              </span>

              <div className="mb-3 flex flex-wrap justify-center gap-1 rounded-xl border border-[#232b3b] bg-[#0b0f17] p-1">
                {[
                  { id: 'bio' as const, label: '📱 Bio Link' },
                  { id: 'quiz' as const, label: '🔥 Quiz Picante' },
                  { id: 'whatsapp' as const, label: '💬 WhatsApp Chat' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPreviewTab(tab.id)}
                    className={`rounded-lg px-2.5 py-1 text-[10px] font-bold transition ${
                      previewTab === tab.id
                        ? 'bg-[#d4f933] text-[#090c12]'
                        : 'text-[#8e9bb0] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {previewTab === 'quiz' && (() => {
                const draftProfile: ModelProfile = {
                  id: editingProfile?.id || 'preview',
                  botId,
                  slug: slug || 'modelo',
                  name: name || 'Modelo VIP',
                  verified,
                  handle: handle || '@modelo',
                  bio,
                  followersCount,
                  bannerUrl: bannerUrl || 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=800&q=80',
                  avatarUrl,
                  overlayGradient,
                  socialLinks,
                  buttons: buttons.map((b, i) => ({ ...b, clicks: b.clicks ?? 0, order: i })),
                  extraAction,
                  quiz,
                  whatsappChat,
                  metrics: editingProfile?.metrics || { views: 0, uniqueVisitors: 0, clicks: 0, exits: 0 },
                  active: true,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                };
                const linkedBot = state.bots.find((b) => b.id === botId);
                return (
                  <div className="w-[330px] h-[580px] overflow-y-auto rounded-[2.4rem] border-[6px] border-[#1f2634] bg-[#07090e] shadow-2xl">
                    <PublicSpicyQuiz
                      profile={draftProfile}
                      quiz={quiz}
                      sessionId="preview_sess"
                      previewMode
                      botAvatar={linkedBot?.avatarUrl}
                      onBack={() => setPreviewTab('bio')}
                      onOpenWhatsApp={() => setPreviewTab('whatsapp')}
                    />
                  </div>
                );
              })()}

              {previewTab === 'whatsapp' && (() => {
                const draftProfile: ModelProfile = {
                  id: editingProfile?.id || 'preview',
                  botId,
                  slug: slug || 'modelo',
                  name: name || 'Modelo VIP',
                  verified,
                  handle: handle || '@modelo',
                  bio,
                  followersCount,
                  bannerUrl: bannerUrl || 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=800&q=80',
                  avatarUrl,
                  overlayGradient,
                  socialLinks,
                  buttons: buttons.map((b, i) => ({ ...b, clicks: b.clicks ?? 0, order: i })),
                  extraAction,
                  quiz,
                  whatsappChat,
                  metrics: editingProfile?.metrics || { views: 0, uniqueVisitors: 0, clicks: 0, exits: 0 },
                  active: true,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                };
                const linkedBot = state.bots.find((b) => b.id === botId);
                const activePlans = state.products
                  .filter((p) => p.active && (!p.botIds?.length || p.botIds.includes(botId)))
                  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
                return (
                  <div className="w-[330px] h-[580px] overflow-hidden rounded-[2.4rem] border-[6px] border-[#1f2634] bg-[#060a0d] shadow-2xl">
                    <PublicWhatsAppChat
                      profile={draftProfile}
                      botInfo={
                        linkedBot
                          ? { id: linkedBot.id, firstName: linkedBot.firstName, username: linkedBot.username, avatarUrl: linkedBot.avatarUrl }
                          : null
                      }
                      plans={activePlans}
                      upsell={state.upsells?.find((u) => u.active) || null}
                      sessionId="preview_sess"
                      previewMode
                      onBack={() => setPreviewTab('bio')}
                    />
                  </div>
                );
              })()}

              {/* Moldura de Smartphone Dark com fundo dinâmico conforme degradê */}
              {previewTab === 'bio' && (() => {
                const previewGradientClass =
                  overlayGradient === 'violet-glow'
                    ? 'from-transparent via-[#140826]/85 to-[#080312]'
                    : overlayGradient === 'rose-glow'
                    ? 'from-transparent via-[#220719]/85 to-[#0e020b]'
                    : overlayGradient === 'smooth-black'
                    ? 'from-transparent via-black/85 to-[#000000]'
                    : 'from-transparent via-[#080b12]/90 to-[#07090e]';

                const previewPhoneBg =
                  overlayGradient === 'violet-glow'
                    ? '#080312'
                    : overlayGradient === 'rose-glow'
                    ? '#0e020b'
                    : overlayGradient === 'smooth-black'
                    ? '#000000'
                    : '#07090e';

                return (
                  <div className="relative p-3.5 rounded-[44px] overflow-hidden border border-white/10 shadow-2xl bg-black/40">
                    {/* Fundo Difuso Ambiental idêntico às imagens de referência */}
                    {bannerUrl && (
                      <div className="absolute inset-0 -z-10 overflow-hidden pointer-events-none">
                        <img
                          src={bannerUrl}
                          alt=""
                          className="h-full w-full object-cover scale-150 filter blur-2xl opacity-40"
                        />
                        <div className="absolute inset-0 bg-black/75" />
                      </div>
                    )}

                    <div
                      className="w-[310px] rounded-[34px] border-4 border-[#2b3547] shadow-2xl overflow-hidden flex flex-col aspect-[9/18] transition-colors duration-300 relative"
                      style={{ backgroundColor: previewPhoneBg }}
                    >
                      {/* Top Notch */}
                      <div className="h-5 bg-black flex items-center justify-center">
                        <div className="h-2.5 w-18 rounded-full bg-[#1b2230]" />
                      </div>

                    {/* Conteúdo Renderizado da Bio */}
                    <div className="flex-1 overflow-y-auto no-scrollbar relative">
                      {/* Banner */}
                      <div className="relative aspect-[4/5] w-full bg-[#10141d]">
                        {bannerUrl ? (
                          <img
                            src={bannerUrl}
                            alt=""
                            className="h-full w-full object-cover object-center"
                          />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-xs text-[#556377]">
                            Sem Foto
                          </div>
                        )}
                        {/* Overlay Degradê dinâmico 100% fiel */}
                        <div className={`absolute inset-0 bg-gradient-to-b ${previewGradientClass}`} />

                        <div className="absolute inset-x-0 bottom-0 p-3 text-center">
                          {avatarUrl && (
                            <div className="mb-2 flex justify-center">
                              <img
                                src={avatarUrl}
                                alt=""
                                className="h-14 w-14 rounded-full border-2 border-white/20 object-cover shadow-2xl"
                              />
                            </div>
                          )}

                          <div className="flex items-center justify-center gap-1">
                            <span className="text-sm font-bold text-white drop-shadow">
                              {name || 'Nome da Modelo'}
                            </span>
                            {verified && (
                              <div className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#3b82f6] text-white">
                                <CheckCircle2 className="h-2.5 w-2.5 fill-current" />
                              </div>
                            )}
                          </div>
                          <span className="text-[10px] text-white/70">{handle || '@handle'}</span>

                          {bio && (
                            <p className="mt-1 text-[10px] text-white/80 line-clamp-2 px-2">
                              {bio}
                            </p>
                          )}

                          {/* Redes Sociais Preview */}
                          <div className="mt-2 flex items-center justify-center gap-2">
                            {socialLinks.instagram && (
                              <div className="h-6 w-6 rounded-full bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888] flex items-center justify-center text-white shadow">
                                <Instagram className="h-3 w-3" />
                              </div>
                            )}
                            {socialLinks.tiktok && (
                              <div className="h-6 w-6 rounded-full bg-black border border-white/20 flex items-center justify-center text-white shadow">
                                <IconTikTok className="h-3 w-3" />
                              </div>
                            )}
                            {socialLinks.telegram && (
                              <div className="h-6 w-6 rounded-full bg-[#24A1DE] flex items-center justify-center text-white shadow">
                                <Send className="h-3 w-3" />
                              </div>
                            )}
                            {socialLinks.twitter && (
                              <div className="h-6 w-6 rounded-full bg-[#1DA1F2] flex items-center justify-center text-white shadow">
                                <IconTwitterX className="h-3 w-3" />
                              </div>
                            )}
                            {socialLinks.whatsapp && (
                              <div className="h-6 w-6 rounded-full bg-[#25D366] flex items-center justify-center text-white shadow">
                                <IconWhatsApp className="h-3 w-3" />
                              </div>
                            )}
                          </div>

                          {/* Seguidores Pill */}
                          <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/40 px-2 py-0.5 text-[9px] font-medium text-white">
                            <span>{followersCount || '2.9M'} Total Followers</span>
                            <ChevronDown className="h-2.5 w-2.5 text-white/70" />
                          </div>
                        </div>
                      </div>

                      {/* Cards de Botões Preview */}
                      <div className="p-3 space-y-2.5">
                        {extraAction.enabled && (
                          <div
                            onClick={() => setPreviewTab(extraAction.target === 'whatsapp_chat' ? 'whatsapp' : 'quiz')}
                            className="flex cursor-pointer items-center justify-between gap-2 rounded-2xl border border-rose-500/40 bg-gradient-to-r from-rose-600/25 to-amber-500/20 p-2.5"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-500 text-white">
                                <Flame className="h-3.5 w-3.5 fill-current" />
                              </div>
                              <span className="truncate text-[10px] font-extrabold text-white">{extraAction.text}</span>
                            </div>
                            {extraAction.badge && (
                              <span className="shrink-0 rounded-full bg-[#d4f933] px-1.5 py-0.5 text-[7px] font-black text-black">
                                {extraAction.badge}
                              </span>
                            )}
                          </div>
                        )}
                        {buttons.map((btn, idx) => (
                          <div
                            key={idx}
                            className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#121620] aspect-[16/10]"
                          >
                            {btn.imageUrl && (
                              <img
                                src={btn.imageUrl}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-black/20" />
                            <div className="absolute left-2.5 top-2.5 h-6 w-6 rounded-full bg-black/50 text-white flex items-center justify-center border border-white/20">
                              <Link2 className="h-3 w-3" />
                            </div>
                            {btn.badge && (
                              <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-[#d4f933] px-2 py-0.5 text-[8px] font-extrabold text-black shadow">
                                <Flame className="h-2.5 w-2.5 fill-current" />
                                {btn.badge.replace(/[🔥🔞⚡🎁]/g, '').trim()}
                              </span>
                            )}
                            <div className="absolute inset-x-0 bottom-0 p-2 text-center">
                              <span className="text-[11px] font-bold text-white drop-shadow">
                                {btn.title}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Rodapé Preview */}
                      <div className="p-3 text-center text-[8px] text-[#556377]">
                        Privacy Policy | Terms | Report
                      </div>
                    </div>
                  </div>
                </div>
              );
              })()}
            </div>
          </div>

          <ProfileQuizChatEditor
            state={state}
            extraAction={extraAction}
            onChangeExtraAction={setExtraAction}
            quiz={quiz}
            onChangeQuiz={setQuiz}
            whatsappChat={whatsappChat}
            onChangeWhatsappChat={setWhatsappChat}
          />

          <div className="flex items-center justify-end gap-3 border-t border-[#1e2533] pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="btn-secondary text-xs"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary text-xs flex items-center gap-2"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {editingProfile ? 'Salvar Alterações' : 'Publicar Perfil da Modelo'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal de QR Code para Compartilhar */}
      <Modal
        open={Boolean(qrModalSlug)}
        onClose={() => setQrModalSlug(null)}
        title="QR Code Oficial da Modelo"
        description="Aponte a câmera do celular para abrir o link instantaneamente."
        size="sm"
      >
        {qrModalSlug && (
          <div className="flex flex-col items-center p-4 text-center">
            <div className="rounded-2xl border-4 border-[#2b3547] bg-white p-4 shadow-2xl">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(
                  `${baseUrl}/p/${qrModalSlug}`
                )}`}
                alt="QR Code"
                className="h-48 w-48"
              />
            </div>
            <span className="mono mt-4 text-xs font-bold text-[#d4f933]">
              {baseUrl}/p/{qrModalSlug}
            </span>
            <button
              type="button"
              onClick={() => handleCopyLink(qrModalSlug)}
              className="btn-primary mt-4 w-full text-xs"
            >
              Copiar Link Oficial
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}

