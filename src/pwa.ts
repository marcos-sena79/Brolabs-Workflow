// PWA: registro do service worker e captura do convite de instalação (Android/desktop).

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

/** Registra o service worker só no build de produção (em dev ele serviria módulos antigos). */
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;

  if (!__PWA_ENABLED__) {
    // Remove SW deixado por um build de produção rodado na mesma origem (ex.: localhost:3000)
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => regs.forEach((r) => r.unregister()))
      .catch(() => {});
    return;
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Falha ao registrar o service worker:', err);
    });
  });
}

/**
 * O navegador dispara `beforeinstallprompt` cedo — antes do React montar o aviso.
 * Guardamos o evento para oferecer o botão "Instalar" no momento certo.
 */
export function captureInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // usa o nosso aviso no lugar da mini-barra do Chrome
    deferredPrompt = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notify();
  });
}

export const canPromptInstall = (): boolean => deferredPrompt !== null;

export function subscribeInstallPrompt(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Abre o diálogo nativo de instalação. Retorna true se o usuário aceitou. */
export async function promptInstall(): Promise<boolean> {
  if (!deferredPrompt) return false;
  const event = deferredPrompt;
  deferredPrompt = null; // o evento só pode ser usado uma vez
  notify();
  await event.prompt();
  const { outcome } = await event.userChoice;
  return outcome === 'accepted';
}

/** App aberto como aplicativo instalado (tela inicial), não numa aba do navegador. */
export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** iPhone/iPad (inclui iPad que se identifica como Mac). No iOS a instalação é manual. */
export function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}
