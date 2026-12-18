import { useState, type MouseEvent, type ReactNode } from 'react';
import { Mail, Phone, UserPlus } from 'lucide-react';
import {
  CultsIcon,
  EtsyIcon,
  QuironMarkIcon,
  TikTokIcon,
  WhatsAppIcon,
} from './components/BrandIcons';
import HologramStage from './components/HologramStage';
import QrSheet from './components/QrSheet';
import {
  ANDROID_CONTACT_INTENT_URL,
  CARD_LINKS,
  HOLO_PRESETS,
  IOS_VCARD_DATA_URL,
  PERFIL,
  triggerVCardDownload,
  type CardLink,
  type HoloPreset,
} from './data/quironData';

const LEFT_IDS: CardLink['id'][] = ['call', 'email', 'web'];
const RIGHT_IDS: CardLink['id'][] = ['tiktok', 'etsy', 'cults'];

const BRAND_CIRCLES: Record<
  CardLink['id'],
  { icon: ReactNode; shortLabel: string }
> = {
  call: {
    icon: <Phone className="h-5 w-5 text-[#EAF6FF]" aria-hidden="true" />,
    shortLabel: 'Llamar',
  },
  email: {
    icon: <Mail className="h-5 w-5 text-[#EAF6FF]" aria-hidden="true" />,
    shortLabel: 'Email',
  },
  web: {
    icon: <QuironMarkIcon className="h-5 w-5 text-[#EAF6FF]" />,
    shortLabel: 'Tienda',
  },
  tiktok: {
    icon: <TikTokIcon className="h-5 w-5 text-[#EAF6FF]" />,
    shortLabel: 'TikTok',
  },
  etsy: {
    icon: <EtsyIcon className="h-5 w-5 text-[#EAF6FF]" />,
    shortLabel: 'Etsy',
  },
  cults: {
    icon: <CultsIcon className="h-5 w-5 text-[#EAF6FF]" />,
    shortLabel: 'Cults3D',
  },
};

export default function App() {
  const [activePreset, setActivePreset] = useState<HoloPreset>(HOLO_PRESETS[0]);
  const [qrOpen, setQrOpen] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((current) => (current === msg ? null : current));
    }, 3000);
  };

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroid = /Android/i.test(ua);
  const isIos = /iPhone|iPad|iPod/i.test(ua);

  const handleSaveContact = (e: MouseEvent<HTMLAnchorElement>) => {
    if (isAndroid) {
      // Let browser launch native Android Contacts via intent: URL; fall back to .vcf only if browser ignores intent:
      let openedApp = false;
      const onVisibility = () => {
        if (document.hidden) markOpened();
      };
      const cleanup = () => {
        window.removeEventListener('pagehide', markOpened);
        window.removeEventListener('blur', markOpened);
        document.removeEventListener('visibilitychange', onVisibility);
      };
      const markOpened = () => {
        openedApp = true;
        cleanup();
      };
      window.addEventListener('pagehide', markOpened);
      window.addEventListener('blur', markOpened);
      document.addEventListener('visibilitychange', onVisibility);
      window.setTimeout(() => {
        cleanup();
        if (!openedApp && !document.hidden) {
          triggerVCardDownload();
          showToast('Contacto descargado · Tocá "Abrir" para agendarlo');
        }
      }, 950);
      return;
    }

    if (isIos) {
      // Let iOS Safari open the inline data:text/vcard URL directly in Contacts
      return;
    }

    e.preventDefault();
    triggerVCardDownload();
    showToast('Contacto descargado · Abrilo para agendarlo');
  };

  const handleShare = async () => {
    const shareUrl =
      typeof window !== 'undefined' && window.location.hostname !== 'localhost'
        ? window.location.href
        : PERFIL.cardUrl;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${PERFIL.nombre} · ${PERFIL.marca}`,
          text: `${PERFIL.rubro} — Tarjeta personal`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Enlace de la tarjeta copiado');
    } catch {
      setQrOpen(true);
    }
  };

  const leftLinks = LEFT_IDS.map((id) => CARD_LINKS.find((item) => item.id === id)!);
  const rightLinks = RIGHT_IDS.map((id) => CARD_LINKS.find((item) => item.id === id)!);

  const renderCircleLink = (item: CardLink) => {
    const style = BRAND_CIRCLES[item.id];
    const isExternal = item.url.startsWith('http');
    return (
      <a
        key={item.id}
        href={item.url}
        target={isExternal ? '_blank' : undefined}
        rel={isExternal ? 'noopener noreferrer' : undefined}
        aria-label={`${item.label} (${item.subtitle})`}
        title={`${item.label} · ${item.subtitle}`}
        className="group flex flex-col items-center gap-1 focus-visible:outline-none"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full border border-[#9FE8FF]/30 bg-[#050B18]/48 shadow-[0_4px_14px_rgba(0,0,0,0.45)] transition-all duration-150 group-hover:scale-105 group-hover:border-[#9FE8FF]/60 group-hover:bg-[#09152E]/65 group-active:scale-95 group-focus-visible:ring-2 group-focus-visible:ring-[#39C6FF]">
          {style.icon}
        </span>
        <span className="text-[10px] font-medium tracking-tight text-white/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] group-hover:text-white">
          {style.shortLabel}
        </span>
      </a>
    );
  };

  return (
    <main className="relative h-[100svh] w-full overflow-hidden bg-[#030712] text-[#EDF6FC]">
      {/* Full-viewport 3D Hologram + always-visible top controls */}
      <HologramStage
        activePreset={activePreset}
        onPresetChange={setActivePreset}
        onOpenQr={() => setQrOpen(true)}
        onShare={handleShare}
      />

      {/* Orbital Circular Brand Buttons centered vertically alongside the hologram */}
      <nav
        aria-label="Redes y contacto directo"
        className="pointer-events-none fixed inset-x-0 top-[46%] -translate-y-1/2 z-20 mx-auto flex max-w-2xl items-center justify-between px-3 sm:px-6"
      >
        <div className="pointer-events-auto flex flex-col gap-3">
          {leftLinks.map(renderCircleLink)}
        </div>

        <div className="pointer-events-auto flex flex-col gap-3">
          {rightLinks.map(renderCircleLink)}
        </div>
      </nav>

      {/* Compact Bottom Personal Card Bar: Name + Save to Android + WhatsApp */}
      <section
        aria-label="Acciones principales de tarjeta"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 mx-auto max-w-lg px-3 pb-2.5 sm:pb-4"
      >
        <div className="pointer-events-auto rounded-2xl border border-[#9FE8FF]/20 bg-[#050B18]/72 px-3.5 py-3 shadow-[0_12px_36px_rgba(0,0,0,0.65)]">
          <div className="flex items-baseline justify-between gap-2 mb-2.5">
            <div className="min-w-0">
              <h1 className="font-[var(--font-display)] text-base sm:text-lg font-bold tracking-tight text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)] truncate">
                {PERFIL.nombre}
              </h1>
              <p className="text-[11px] font-medium text-[#AEE8FF] drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)] truncate">
                {PERFIL.rubro}
              </p>
            </div>
            <span className="text-[10px] font-medium text-white/70 whitespace-nowrap shrink-0">
              Adrogué, BA
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={
                isAndroid
                  ? ANDROID_CONTACT_INTENT_URL
                  : isIos
                    ? IOS_VCARD_DATA_URL
                    : '#agendar'
              }
              onClick={handleSaveContact}
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#9FE8FF]/35 bg-gradient-to-r from-[#39C6FF] via-[#22D3EE] to-[#60A5FA] px-3.5 py-2 text-xs sm:text-sm font-bold text-[#030712] shadow-[0_6px_22px_rgba(57,198,255,0.34),inset_0_1px_0_rgba(255,255,255,0.4)] transition-all duration-150 active:scale-[0.98] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="h-4 w-4 shrink-0 stroke-[2.4]" aria-hidden="true" />
              <span>Agendar contacto</span>
            </a>

            <a
              href={PERFIL.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#25D366]/70 bg-[#093826]/75 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-[0_6px_20px_rgba(37,211,102,0.22),inset_0_1px_0_rgba(255,255,255,0.16)] transition-all duration-150 active:scale-[0.98] hover:bg-[#0D4A33]/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#25D366] whitespace-nowrap"
            >
              <WhatsAppIcon className="h-4 w-4 text-[#25D366] shrink-0" />
              <span>WhatsApp</span>
            </a>
          </div>
        </div>
      </section>

      {/* Subtle status toast */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[#39C6FF]/45 bg-[#081226] px-4 py-2 text-xs font-medium text-white shadow-xl whitespace-nowrap"
        >
          {toastMsg}
        </div>
      )}

      {/* QR Code Sheet (Card link & direct vCard scan) */}
      <QrSheet open={qrOpen} onClose={() => setQrOpen(false)} />
    </main>
  );
}
