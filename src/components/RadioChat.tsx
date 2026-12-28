import React, { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import { ChatMessage, MAX_CHAT_LENGTH } from '../shared/protocol';

export interface RadioChatProps {
  messages: ChatMessage[];
  myPlayerId: string | null;
  reducedMotion: boolean;
  onSendChat: (text: string) => void;
  title?: string;
  subtitle?: string;
  emptyText?: string;
  /** Shows a close button and allows closing on Escape (even while focused in the input) */
  onClose?: () => void;
  closeLabel?: string;
  /** Automatically focuses the text input on desktop when opened */
  autoFocusInput?: boolean;
  /** Compact side-panel styling when used next to the 3D control room */
  variant?: 'console' | 'side';
  className?: string;
}

export const RadioChat: React.FC<RadioChatProps> = ({
  messages,
  myPlayerId,
  reducedMotion,
  onSendChat,
  title = 'Canal de radio · Chat',
  subtitle = `Máximo ${MAX_CHAT_LENGTH} caracteres · Siempre disponible para ti`,
  emptyText = 'Sin mensajes aún. Escribe para coordinarte con el equipo cuando lleguen a un teléfono o recojan el walkie.',
  onClose,
  closeLabel = 'Colgar',
  autoFocusInput = false,
  variant = 'console',
  className = '',
}) => {
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [messages.length, reducedMotion]);

  useEffect(() => {
    if (!autoFocusInput) return;
    // Skip auto-focus on touch viewports so the mobile keyboard doesn't jump open unexpectedly
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) {
      return;
    }
    inputRef.current?.focus();
  }, [autoFocusInput]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim().slice(0, MAX_CHAT_LENGTH);
    if (!cleaned) return;
    onSendChat(cleaned);
    setDraft('');
  };

  const isSide = variant === 'side';

  return (
    <section
      data-ui-control="true"
      className={`rounded-lg border border-emerald-500/45 bg-[#031108] flex flex-col overflow-hidden text-[#86efac] font-mono ${
        isSide ? 'shadow-[0_0_28px_rgba(0,0,0,0.65)]' : ''
      } ${className}`}
    >
      <div className="px-3.5 py-2.5 border-b border-emerald-500/30 bg-[#04180b] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h2 className="text-xs sm:text-sm font-bold tracking-wider uppercase text-emerald-300 truncate">
            {title}
          </h2>
          {subtitle && (
            <p className="text-[10px] sm:text-[11px] text-emerald-500/80 truncate">{subtitle}</p>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-2.5 rounded border border-emerald-400/55 bg-emerald-950/80 hover:bg-emerald-900/80 text-emerald-100 text-[11px] font-bold uppercase tracking-wider flex items-center gap-1 shrink-0 transition-colors"
            aria-label={closeLabel}
          >
            <X className="w-3.5 h-3.5" />
            <span>{closeLabel}</span>
          </button>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2 text-xs sm:text-sm">
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center text-emerald-600 text-xs px-3 py-4">
            {emptyText}
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.senderId === myPlayerId;
            return (
              <div
                key={msg.id}
                className={`rounded border px-3 py-2 ${
                  isMine
                    ? 'bg-emerald-950/55 border-emerald-400/45 text-emerald-100'
                    : 'bg-[#020d06] border-emerald-500/25 text-emerald-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] text-emerald-400/80 mb-0.5">
                  <span className="font-bold uppercase tracking-wider truncate">
                    {msg.senderRole === 'capturado' ? '[CAP] ' : '[RES] '}
                    {msg.senderName}
                  </span>
                </div>
                <p className="break-words leading-snug">{msg.text}</p>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Chat Input */}
      <form
        onSubmit={handleSubmit}
        className="p-2.5 sm:p-3 border-t border-emerald-500/30 bg-[#04180b] space-y-1.5 shrink-0"
      >
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            maxLength={MAX_CHAT_LENGTH}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && onClose) {
                e.preventDefault();
                e.stopPropagation();
                onClose();
                return;
              }
              e.stopPropagation();
            }}
            placeholder="Escribe un mensaje corto..."
            className="flex-1 min-w-0 rounded bg-[#020b05] border border-emerald-500/45 px-2.5 sm:px-3 py-2 text-xs sm:text-sm text-emerald-100 placeholder-emerald-700 focus:outline-none focus:border-emerald-300"
          />
          <button
            type="submit"
            disabled={draft.trim().length === 0}
            className="h-9 px-3 rounded bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#021207] text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span className={isSide ? 'hidden sm:inline' : ''}>Enviar</span>
          </button>
        </div>
        <div className="flex items-center justify-between text-[10px] text-emerald-500/75 font-mono-tabular">
          <span>{onClose ? 'Enter enviar · Esc cerrar' : 'Enter para enviar'}</span>
          <span>
            {draft.length}/{MAX_CHAT_LENGTH}
          </span>
        </div>
      </form>
    </section>
  );
};
