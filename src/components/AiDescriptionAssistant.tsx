import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, RefreshCw, Check, X, Undo2, Wand2 } from 'lucide-react';
import { api } from '../services/api';
import { IssueType } from '../types';
import { MarkdownView } from '../utils/markdown';

interface AiDescriptionAssistantProps {
  boardId: string;
  title: string;
  description: string;
  issueType: IssueType;
  priority?: string;
  parentId?: string | null;
  /** Rótulo do campo (fica à esquerda do botão de IA) */
  label: React.ReactNode;
  /** Aplica a descrição escolhida no card */
  onApply: (text: string) => void;
  /** Esconde o botão (ex.: sem permissão de edição) */
  disabled?: boolean;
  /** O editor de descrição */
  children: React.ReactNode;
}

/**
 * Botão "Gerar com IA" / "Melhorar com IA" para a descrição do card.
 * Sem descrição → gera a partir do título; com descrição → melhora o texto.
 * A sugestão aparece como prévia e só substitui a descrição ao confirmar (com desfazer).
 */
export const AiDescriptionAssistant: React.FC<AiDescriptionAssistantProps> = ({
  boardId,
  title,
  description,
  issueType,
  priority,
  parentId,
  label,
  onApply,
  disabled,
  children,
}) => {
  const [running, setRunning] = useState(false);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [suggestionMode, setSuggestionMode] = useState<'generate' | 'improve'>('generate');
  const [error, setError] = useState<string | null>(null);
  const [undoText, setUndoText] = useState<string | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
  }, []);

  const hasDescription = description.trim().length > 0;
  const mode: 'generate' | 'improve' = hasDescription ? 'improve' : 'generate';
  const titleReady = title.trim().length >= 3;

  const run = async (runMode: 'generate' | 'improve' = mode) => {
    if (!titleReady || running) return;
    setRunning(true);
    setError(null);
    setUndoText(null);
    try {
      const { content } = await api.generateTaskDescription(boardId, {
        mode: runMode,
        issueType,
        title: title.trim(),
        // "Gerar" parte só do título; "Melhorar" reescreve o texto atual
        description: runMode === 'improve' ? description : '',
        priority,
        parentId: parentId || null,
      });
      setSuggestion(content);
      setSuggestionMode(runMode);
    } catch (err: any) {
      setError(err?.message || 'Falha ao gerar a descrição com IA');
    } finally {
      setRunning(false);
    }
  };

  const apply = () => {
    if (!suggestion) return;
    setUndoText(description);
    onApply(suggestion);
    setSuggestion(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndoText(null), 20000);
  };

  const undo = () => {
    if (undoText === null) return;
    onApply(undoText);
    setUndoText(null);
  };

  const buttonLabel = running
    ? hasDescription
      ? 'Melhorando…'
      : 'Gerando…'
    : hasDescription
    ? 'Melhorar com IA'
    : 'Gerar com IA';

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        {label}
        {!disabled && (
          <button
            type="button"
            onClick={() => run()}
            disabled={running || !titleReady}
            className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded-md font-semibold transition-colors bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-900 hover:bg-violet-100 dark:hover:bg-violet-950 disabled:opacity-50 shrink-0"
            title={
              !titleReady
                ? 'Preencha o título do card para usar a IA'
                : hasDescription
                ? 'Reescrever a descrição atual com mais clareza e estrutura, mantendo o conteúdo'
                : 'Gerar uma descrição estruturada a partir do título e do tipo do card'
            }
          >
            {running ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {buttonLabel}
          </button>
        )}
      </div>

      {children}

      {undoText !== null && (
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-md px-2.5 py-1.5">
          <span className="flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5" /> Descrição atualizada pela IA.
          </span>
          <button type="button" onClick={undo} className="flex items-center gap-1 font-semibold hover:underline">
            <Undo2 className="w-3.5 h-3.5" /> Desfazer
          </button>
        </div>
      )}

      {error && (
        <div className="mt-2 flex items-start justify-between gap-2 text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded-md px-2.5 py-1.5">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="shrink-0 text-rose-400 hover:text-rose-600">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {suggestion && (
        <div className="mt-2 bg-violet-50/60 dark:bg-violet-950/30 p-3 rounded-xl border border-violet-200 dark:border-violet-900 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-violet-700 dark:text-violet-300 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              {suggestionMode === 'improve' ? 'Descrição melhorada' : 'Descrição sugerida'}
            </span>
            <button
              type="button"
              onClick={() => setSuggestion(null)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
              title="Descartar sugestão"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="max-h-72 overflow-y-auto rounded-md bg-white dark:bg-slate-900 border border-violet-100 dark:border-violet-900/60 p-3 text-xs text-slate-800 dark:text-slate-200">
            <MarkdownView source={suggestion} />
          </div>

          <p className="text-[10px] text-slate-500 dark:text-slate-400">
            Revise antes de aplicar — trechos marcados como <em>[a definir]</em> precisam ser completados.
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {hasDescription && suggestionMode === 'improve' && (
              <button
                type="button"
                onClick={() => run('generate')}
                disabled={running}
                className="mr-auto flex items-center gap-1 text-[11px] text-violet-600 dark:text-violet-400 hover:underline disabled:opacity-50"
                title="Ignorar o texto atual e escrever uma descrição nova a partir do título"
              >
                <Wand2 className="w-3.5 h-3.5" /> Gerar do zero
              </button>
            )}
            <button
              type="button"
              onClick={() => run(suggestionMode)}
              disabled={running}
              className="flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-md text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${running ? 'animate-spin' : ''}`} /> Tentar outra
            </button>
            <button
              type="button"
              onClick={apply}
              disabled={running}
              className="flex items-center gap-1 text-[11px] font-semibold px-3 py-1 rounded-md bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {hasDescription ? 'Substituir descrição' : 'Usar esta descrição'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
