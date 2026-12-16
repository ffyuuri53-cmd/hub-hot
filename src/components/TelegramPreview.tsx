import React, { useState } from 'react';
import { Check, CheckCheck, Copy, Flame, MessageCircle, Play, Sparkles, X } from 'lucide-react';

export interface InlinePreviewButton {
  text: string;
  url?: string;
  callbackData?: string;
  actionType?: string;
  planId?: string | null;
  upsellId?: string | null;
  color?: 'default' | 'green' | 'red' | 'purple' | 'amber';
  row?: number; // 0 para primeira linha, 1 para segunda, etc.
  order?: number;
}

export interface TelegramPreviewProps {
  botName?: string;
  botAvatar?: string | null;
  text: string;
  mediaUrl?: string | null;
  mediaType?: 'photo' | 'video' | 'animation' | 'none';
  mediaGrid?: Array<{
    id?: string;
    url: string;
    type: 'photo' | 'video';
    position?: 'main-left' | 'top-right' | 'bottom-right' | 'auto';
  }>;
  buttons?: InlinePreviewButton[];
  socialProof?: string;
  onButtonClick?: (button: InlinePreviewButton) => void;
  className?: string;
}

const BUTTON_COLORS = {
  default: 'bg-[#203246] hover:bg-[#283e57] text-[#e1ebf5] border-transparent',
  green: 'bg-[#3b7c3d] hover:bg-[#438f46] text-white border-transparent font-bold',
  red: 'bg-[#a33232] hover:bg-[#b83838] text-white border-transparent',
  purple: 'bg-[#5b3c88] hover:bg-[#6b479e] text-white border-transparent',
  amber: 'bg-[#c58b1d] hover:bg-[#d99a22] text-black font-bold border-transparent',
};

function renderInlineMarkdown(line: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`|_[^_\n]+_|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={key++} className="font-bold text-white">{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<strong key={key++} className="font-bold text-white">{token.slice(1, -1)}</strong>);
    } else if (token.startsWith('_') && token.endsWith('_')) {
      parts.push(<em key={key++} className="italic text-[#dce5f0]">{token.slice(1, -1)}</em>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code key={key++} className="rounded bg-[#101923] px-1 py-0.5 font-mono text-[11px] text-[#86c5da]">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (linkMatch) {
        parts.push(
          <a
            key={key++}
            href={linkMatch[2]}
            target="_blank"
            rel="noreferrer"
            className="text-[#539fd6] underline"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        parts.push(token);
      }
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }
  return parts;
}

const POSITION_PRIORITY: Record<string, number> = {
  'main-left': 0,
  'top-right': 1,
  'bottom-right': 2,
  auto: 3,
};

export function TelegramPreview({
  botName = 'Modelo VIP 💋',
  botAvatar,
  text,
  mediaUrl,
  mediaType = 'none',
  mediaGrid = [],
  buttons = [],
  socialProof,
  onButtonClick,
  className = '',
}: TelegramPreviewProps) {
  const [copiedCode, setCopiedCode] = useState(false);

  // Ordena grid pela posição escolhida
  const orderedGrid = [...mediaGrid]
    .filter((m) => m.url)
    .sort((a, b) => (POSITION_PRIORITY[a.position || 'auto'] ?? 3) - (POSITION_PRIORITY[b.position || 'auto'] ?? 3));

  // Agrupa e ordena os botões por linha
  const rowMap = new Map<number, InlinePreviewButton[]>();
  buttons.forEach((btn, idx) => {
    const rowIdx = typeof btn.row === 'number' && btn.row >= 0 ? btn.row : idx;
    const list = rowMap.get(rowIdx) || [];
    list.push({ ...btn, order: btn.order ?? idx });
    rowMap.set(rowIdx, list);
  });
  const buttonRows = Array.from(rowMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, items]) => items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));

  // Extrai trecho de código caso seja PIX
  const codeMatch = text.match(/```(?:copy)?\s*([\s\S]*?)```/) || text.match(/`([^`\n]{15,})`/);
  const cleanCode = codeMatch ? codeMatch[1].trim() : null;
  const hasMedia = orderedGrid.length >= 2 || (Boolean(mediaUrl) && mediaType !== 'none');
  const captionWarning = hasMedia && text.length > 1024;

  return (
    <div
      className={`relative mx-auto flex w-full max-w-[390px] flex-col overflow-hidden rounded-3xl border border-[#2b3548] bg-[#0e1621] text-[#f5f5f5] shadow-2xl ${className}`}
    >
      {/* Header do Chat Telegram */}
      <div className="flex items-center gap-3 border-b border-[#17212b] bg-[#17212b]/90 px-4 py-3 backdrop-blur">
        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-pink-500/30 bg-gradient-to-tr from-pink-600 via-rose-500 to-amber-400 text-xs font-bold text-white shadow-md">
          {botAvatar ? (
            <img src={botAvatar} alt={botName} className="h-full w-full object-cover" />
          ) : (
            <span>{botName.slice(0, 2).toUpperCase()}</span>
          )}
          <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border border-[#17212b] bg-emerald-400" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-xs font-bold text-white">{botName}</span>
            <span className="rounded bg-[#2b5278]/60 px-1 py-0.2 text-[9px] font-semibold text-[#82b5e7]">
              bot
            </span>
          </div>
          <p className="text-[10px] text-[#708499]">online agora</p>
        </div>
      </div>

      {/* Área da Conversa com Papel de Parede Escuro do Telegram */}
      <div className="relative flex-1 space-y-3 bg-[#0e1621] p-3 sm:p-4 pl-10 sm:pl-12">
        {/* Contêiner da Mensagem Completa com Avatar Alinhado na Base */}
        <div className="relative w-full space-y-1.5">
          {/* Avatar no Canto Inferior Esquerdo (Idêntico ao Telegram Oficial) */}
          <div className="absolute -left-9 bottom-0 h-7 w-7 overflow-hidden rounded-full border border-[#242f3d] bg-[#1d2733] shadow">
            {botAvatar ? (
              <img src={botAvatar} alt={botName} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-tr from-pink-600 to-amber-500 text-[10px] font-bold text-white">
                {botName.slice(0, 1)}
              </div>
            )}
          </div>

          {/* Balão de Mensagem */}
          <div className="relative w-full rounded-2xl rounded-tl-sm border border-[#242f3d] bg-[#182533] p-3 shadow-md">
            {/* Álbum / Grid de Mídias (Estilo Telegram com Múltiplas Posições) */}
            {orderedGrid.length >= 2 ? (
              <div className="relative mb-3 overflow-hidden rounded-xl border border-white/10 bg-black/40">
                {orderedGrid.length === 3 ? (
                  /* Grid 3 Itens (Esquerda 58% vertical, Direita 42% com 2 itens) */
                  <div className="grid grid-cols-[1.35fr_1fr] gap-[2px] bg-[#0c1219]">
                    {/* Item 1 (Esquerda Principal / Alto) */}
                    <div className="relative aspect-[3/4] w-full overflow-hidden bg-black/60">
                      {orderedGrid[0].type === 'video' ? (
                        <video src={orderedGrid[0].url} className="h-full w-full object-cover" autoPlay loop muted playsInline />
                      ) : (
                        <img src={orderedGrid[0].url} alt="Foto 1" className="h-full w-full object-cover" />
                      )}
                    </div>

                    {/* Coluna Direita (2 Itens Empilhados) */}
                    <div className="grid grid-rows-2 gap-[2px]">
                      <div className="relative h-full w-full overflow-hidden bg-black/60">
                        {orderedGrid[1].type === 'video' ? (
                          <video src={orderedGrid[1].url} className="h-full w-full object-cover" autoPlay loop muted playsInline />
                        ) : (
                          <img src={orderedGrid[1].url} alt="Foto 2" className="h-full w-full object-cover" />
                        )}
                      </div>

                      <div className="relative h-full w-full overflow-hidden bg-black/60">
                        {orderedGrid[2].type === 'video' ? (
                          <>
                            <video src={orderedGrid[2].url} className="h-full w-full object-cover" autoPlay loop muted playsInline />
                            <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 backdrop-blur">
                                <Play className="h-4 w-4 fill-white text-white" />
                              </div>
                            </div>
                          </>
                        ) : (
                          <img src={orderedGrid[2].url} alt="Mídia 3" className="h-full w-full object-cover" />
                        )}
                      </div>
                    </div>
                  </div>
                ) : orderedGrid.length === 2 ? (
                  /* Grid 2 Itens lado a lado */
                  <div className="grid grid-cols-2 gap-[2px] bg-[#0c1219]">
                    {orderedGrid.slice(0, 2).map((item, i) => (
                      <div key={i} className="relative aspect-square w-full overflow-hidden bg-black/60">
                        {item.type === 'video' ? (
                          <>
                            <video src={item.url} className="h-full w-full object-cover" autoPlay loop muted playsInline />
                            <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                              <Play className="h-6 w-6 fill-white text-white" />
                            </div>
                          </>
                        ) : (
                          <img src={item.url} alt={`Mídia ${i + 1}`} className="h-full w-full object-cover" />
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  /* Grid 4 Itens (2x2) */
                  <div className="grid grid-cols-2 gap-[2px] bg-[#0c1219]">
                    {orderedGrid.slice(0, 4).map((item, i) => (
                      <div key={i} className="relative aspect-square w-full overflow-hidden bg-black/60">
                        {item.type === 'video' ? (
                          <video src={item.url} className="h-full w-full object-cover" autoPlay loop muted playsInline />
                        ) : (
                          <img src={item.url} alt={`Mídia ${i + 1}`} className="h-full w-full object-cover" />
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              /* Mídia Individual (Foto / Vídeo / GIF) */
              mediaUrl && mediaType !== 'none' && (
                <div className="relative mb-3 overflow-hidden rounded-xl border border-white/10 bg-black/40">
                  {mediaType === 'video' ? (
                    <div className="relative aspect-video w-full bg-black/60">
                      <video src={mediaUrl} className="h-full w-full object-cover" autoPlay loop muted playsInline controls />
                    </div>
                  ) : mediaType === 'animation' ? (
                    <div className="relative aspect-video w-full">
                      <img src={mediaUrl} alt="GIF" className="h-full w-full object-cover" />
                      <span className="absolute bottom-2 left-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[9px] font-bold text-white backdrop-blur">
                        GIF
                      </span>
                    </div>
                  ) : (
                    <div className="aspect-video w-full">
                      <img src={mediaUrl} alt="Foto" className="h-full w-full object-cover" />
                    </div>
                  )}
                </div>
              )
            )}

            {/* Texto Formatado da Mensagem */}
            <div className="whitespace-pre-wrap text-[13px] leading-relaxed text-[#f0f2f5]">
              {text.split('\n').map((line, idx) => {
                // Destaque para bloco de código Copia e Cola
                if (line.startsWith('```') || line.endsWith('```')) {
                  return null;
                }
                if (cleanCode && line.includes(cleanCode)) {
                  return (
                    <div
                      key={idx}
                      onClick={() => {
                        navigator.clipboard.writeText(cleanCode);
                        setCopiedCode(true);
                        setTimeout(() => setCopiedCode(false), 2000);
                      }}
                      className="my-2 cursor-pointer rounded-xl border border-[#3b4759] bg-[#101923] p-2.5 font-mono text-[11px] text-[#86c5da] transition hover:border-[#5288c1]"
                      title="Clique para copiar"
                    >
                      <div className="mb-1 flex items-center justify-between text-[10px] text-[#6f8298]">
                        <span>PIX Copia e Cola</span>
                        <span className="flex items-center gap-1 text-[#5288c1]">
                          {copiedCode ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                          {copiedCode ? 'Copiado!' : 'Copiar'}
                        </span>
                      </div>
                      <div className="break-all">{cleanCode}</div>
                    </div>
                  );
                }
                return (
                  <span key={idx}>
                    {renderInlineMarkdown(line)}
                    {idx < text.split('\n').length - 1 && <br />}
                  </span>
                );
              })}
            </div>

            {captionWarning && (
              <div className="mt-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-[10px] text-amber-200">
                ⚠️ Legenda com {text.length}/1024 caracteres (Telegram trunca legendas de mídia acima de 1024).
              </div>
            )}

            {/* Rodapé com Hora e Status de Entrega */}
            <div className="mt-1 flex items-center justify-end gap-1 text-[11px] text-[#788a9c]">
              <span>08:58</span>
              <CheckCheck className="h-3.5 w-3.5 text-[#539fd6]" />
            </div>
          </div>

          {/* Botões Inline Interativos (Posicionados abaixo do balão, idêntico ao Telegram) */}
          {buttonRows.length > 0 && (
            <div className="space-y-1">
              {buttonRows.map((row, rIdx) => (
                <div key={rIdx} className="flex gap-1">
                  {row.map((btn, bIdx) => {
                    const colorClass = BUTTON_COLORS[btn.color || 'default'];
                    return (
                      <button
                        key={bIdx}
                        type="button"
                        onClick={() => onButtonClick?.(btn)}
                        className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-center text-[12.5px] font-semibold shadow-sm transition active:scale-[0.98] ${colorClass}`}
                      >
                        <span className="truncate">{btn.text}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Prova Social Opcional (Igual da Imagem 4) */}
        {socialProof && (
          <div className="ml-auto w-full max-w-[340px] rounded-2xl rounded-tr-sm border border-[#2b3548] bg-[#182533]/85 p-2.5 text-[11px] text-[#d6deeb] shadow-sm">
            <div className="flex items-start gap-1.5">
              <MessageCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span className="italic leading-relaxed">{socialProof}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

