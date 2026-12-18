import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, UserPlus, X } from 'lucide-react';
import { PERFIL, VCARD_TEXT, triggerVCardDownload } from '../data/quironData';

interface QrSheetProps {
  open: boolean;
  onClose: () => void;
}

export default function QrSheet({ open, onClose }: QrSheetProps) {
  const [mode, setMode] = useState<'card' | 'vcard'>('card');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const payload = mode === 'card' ? PERFIL.cardUrl : VCARD_TEXT;

    QRCode.toDataURL(payload, {
      width: 320,
      margin: 2,
      color: {
        dark: '#040812',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: mode === 'card' ? 'M' : 'L',
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(PERFIL.cardUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-sheet-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl border border-[#9FE8FF]/20 bg-[#081021] p-5 pb-7 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag handle */}
        <div
          className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#9FE8FF]/20 sm:hidden"
          aria-hidden="true"
        />

        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2
              id="qr-sheet-title"
              className="font-[var(--font-display)] text-lg font-semibold text-white"
            >
              Compartir por QR
            </h2>
            <p className="text-xs text-[#88A5BE]">
              {mode === 'card'
                ? 'Escaneá para abrir la tarjeta holograma'
                : 'Escaneá con la cámara para agendar directo'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar código QR"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#9FE8FF]/15 bg-[#050B16] text-[#9CB7CC] transition-colors hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Mode selector */}
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#9FE8FF]/12 bg-[#040812] p-1 mb-5">
          <button
            type="button"
            onClick={() => setMode('card')}
            className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'card'
                ? 'bg-[#122645] text-white'
                : 'text-[#88A5BE] hover:text-white'
            }`}
          >
            Tarjeta web
          </button>
          <button
            type="button"
            onClick={() => setMode('vcard')}
            className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'vcard'
                ? 'bg-[#122645] text-white'
                : 'text-[#88A5BE] hover:text-white'
            }`}
          >
            Agendar directo
          </button>
        </div>

        {/* High-contrast QR box */}
        <div className="mx-auto flex w-56 h-56 items-center justify-center rounded-2xl bg-white p-3 shadow-inner">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={
                mode === 'card'
                  ? 'Código QR de la tarjeta Quirón 3D'
                  : 'Código QR vCard de Edu González'
              }
              className="h-full w-full object-contain"
            />
          ) : (
            <div className="h-8 w-8 rounded-full border-2 border-[#081021]/20 border-t-[#081021] animate-spin" />
          )}
        </div>

        {/* Actions */}
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleCopyUrl}
            className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#9FE8FF]/20 bg-[#0C1830] px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-[#39C6FF] cursor-pointer whitespace-nowrap"
          >
            {copied ? (
              <Check className="h-4 w-4 text-[#29D17A]" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4 text-[#39C6FF]" aria-hidden="true" />
            )}
            <span>{copied ? 'Copiado' : 'Copiar link'}</span>
          </button>

          <button
            type="button"
            onClick={triggerVCardDownload}
            className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#39C6FF] px-3 py-2 text-xs font-semibold text-[#040812] transition-colors hover:bg-[#66D4FF] whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>Agendar (.vcf)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
