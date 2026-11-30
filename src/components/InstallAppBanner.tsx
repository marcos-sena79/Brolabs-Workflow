import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Download, Share, X } from 'lucide-react';
import { canPromptInstall, isIos, isStandalone, promptInstall, subscribeInstallPrompt } from '../pwa';

const DISMISS_KEY = 'brolabs_install_dismissed_at';
const DISMISS_DAYS = 30;

function recentlyDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return Boolean(at) && Date.now() - at < DISMISS_DAYS * 86400000;
  } catch {
    return false;
  }
}

/**
 * Convite para instalar o app no celular.
 * - Android/Chrome: botão "Instalar" abre o diálogo nativo.
 * - iPhone/iPad: o iOS não tem diálogo — mostra o caminho Compartilhar → Adicionar à Tela de Início.
 * Só em telas de toque, fora do modo instalado; dispensado, volta após 30 dias.
 */
export const InstallAppBanner: React.FC = () => {
  const [, force] = useState(0);
  const [dismissed, setDismissed] = useState(recentlyDismissed);
  const { pathname } = useLocation();

  useEffect(() => subscribeInstallPrompt(() => force((n) => n + 1)), []);

  // Links públicos (quadro /q e tarefa /t) são para visitantes — não oferece instalação
  if (/^\/(q|t)\//.test(pathname)) return null;
  if (dismissed || isStandalone()) return null;
  if (!window.matchMedia('(pointer: coarse)').matches) return null;

  const ios = isIos();
  if (!ios && !canPromptInstall()) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // sem storage: dispensa só nesta sessão
    }
    setDismissed(true);
  };

  const install = async () => {
    const accepted = await promptInstall();
    if (!accepted) dismiss();
  };

  return (
    <div
      role="dialog"
      aria-label="Instalar o aplicativo"
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-3 flex items-start gap-3"
      style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
    >
      <img src="/icons/icon-192.png" alt="" className="w-10 h-10 rounded-lg shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Instale o Brolabs no celular</p>
        {ios ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
            Toque em <Share className="inline w-3.5 h-3.5 -mt-0.5 text-indigo-600" aria-label="Compartilhar" />{' '}
            <strong>Compartilhar</strong> e depois em <strong>Adicionar à Tela de Início</strong>.
          </p>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Acesso direto pela tela inicial, em tela cheia, como um app.
          </p>
        )}
        {!ios && (
          <button
            onClick={install}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <Download className="w-3.5 h-3.5" />
            Instalar
          </button>
        )}
      </div>
      <button
        onClick={dismiss}
        className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
        aria-label="Agora não"
        title="Agora não"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
