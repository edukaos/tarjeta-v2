export interface CardLink {
  id: 'call' | 'email' | 'web' | 'tiktok' | 'etsy' | 'cults';
  label: string;
  subtitle: string;
  url: string;
}

export interface HoloPreset {
  id: 'cyan' | 'magenta' | 'amber';
  name: string;
  hex: string;
  colorInt: number;
  coneRgb: [number, number, number];
}

export const PERFIL = {
  nombre: 'Eduardo González',
  marca: 'Quirón 3D',
  rubro: 'Diseñador digital multimedia / Web / IA',
  ubicacion: 'Adrogué, Buenos Aires',
  cardUrl: 'https://tarjeta.quiron3d.com/',
  whatsappUrl:
    'https://wa.me/5493546453241?text=' +
    encodeURIComponent('Hola Eduardo! Vi tu tarjeta holograma 👋'),
  phoneRaw: '+5493546453241',
  phoneDisplay: '+54 9 3546 45-3241',
  email: 'quironnet@gmail.com',
};

export const VCARD_TEXT = [
  'BEGIN:VCARD',
  'VERSION:3.0',
  'N:González;Eduardo;;;',
  'FN:Eduardo González',
  'ORG:Quirón 3D',
  'TITLE:Diseñador digital multimedia / Web / IA',
  `TEL;TYPE=CELL,VOICE:${PERFIL.phoneRaw}`,
  `EMAIL;TYPE=WORK,INTERNET:${PERFIL.email}`,
  'URL:https://quiron3d.com',
  'ADR;TYPE=WORK:;;Adrogué;Buenos Aires;;Argentina',
  'NOTE:Tarjeta Holograma Quirón 3D - https://tarjeta.quiron3d.com/',
  'END:VCARD',
].join('\r\n');

export const ANDROID_CONTACT_INTENT_URL =
  'intent:#Intent;' +
  'action=android.intent.action.INSERT;' +
  'type=vnd.android.cursor.dir/contact;' +
  `S.name=${encodeURIComponent(PERFIL.nombre)};` +
  `S.phone=${encodeURIComponent(PERFIL.phoneRaw)};` +
  `S.email=${encodeURIComponent(PERFIL.email)};` +
  `S.company=${encodeURIComponent(PERFIL.marca)};` +
  `S.job_title=${encodeURIComponent(PERFIL.rubro)};` +
  `S.postal=${encodeURIComponent(PERFIL.ubicacion)};` +
  `S.notes=${encodeURIComponent(PERFIL.cardUrl)};` +
  'end';

export const IOS_VCARD_DATA_URL = `data:text/vcard;charset=utf-8,${encodeURIComponent(VCARD_TEXT)}`;

export function triggerVCardDownload(): void {
  const blob = new Blob([VCARD_TEXT], { type: 'text/vcard;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Eduardo-Gonzalez-Quiron3D.vcf';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const CARD_LINKS: CardLink[] = [
  {
    id: 'call',
    label: 'Llamar',
    subtitle: PERFIL.phoneDisplay,
    url: `tel:${PERFIL.phoneRaw}`,
  },
  {
    id: 'email',
    label: 'Email',
    subtitle: PERFIL.email,
    url: `mailto:${PERFIL.email}`,
  },
  {
    id: 'web',
    label: 'quiron3d.com',
    subtitle: 'Tienda y apps',
    url: 'https://quiron3d.com',
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    subtitle: '@quiron.net',
    url: 'https://www.tiktok.com/@quiron.net',
  },
  {
    id: 'etsy',
    label: 'Etsy',
    subtitle: 'TiendaQuiron',
    url: 'https://www.etsy.com/shop/TiendaQuiron',
  },
  {
    id: 'cults',
    label: 'Cults3D',
    subtitle: 'Modelos STL',
    url: 'https://cults3d.com/es/usuarios/edukaos/modelos-3d',
  },
];

export const HOLO_PRESETS: HoloPreset[] = [
  {
    id: 'cyan',
    name: 'Cian Quirón',
    hex: '#39C6FF',
    colorInt: 0x39c6ff,
    coneRgb: [0.22, 0.78, 1.0],
  },
  {
    id: 'magenta',
    name: 'Magenta Láser',
    hex: '#E600FF',
    colorInt: 0xe600ff,
    coneRgb: [0.9, 0.12, 1.0],
  },
  {
    id: 'amber',
    name: 'Ámbar Filamento',
    hex: '#F59E0B',
    colorInt: 0xf59e0b,
    coneRgb: [0.96, 0.62, 0.05],
  },
];
