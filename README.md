# Tarjeta Holograma 3D — Eduardo González (Quirón 3D)

Tarjeta digital interactiva en 3D con Three.js, React, TypeScript y Tailwind CSS.

## Scripts

```bash
npm install
npm run dev      # Servidor de desarrollo en http://localhost:3000
npm run build    # Genera la versión final lista para subir en dist/
npm run lint     # Verificación de tipos TypeScript (tsc --noEmit)
```

## Estructura del proyecto

- `src/data/quironData.ts` — Datos de contacto (`PERFIL`, `VCARD_TEXT`, `ANDROID_CONTACT_INTENT_URL`, `IOS_VCARD_DATA_URL`, `CARD_LINKS` y colores `HOLO_PRESETS`).
- `src/three/hologramShaders.ts` — Shaders WebGL personalizados con rotación automática de 4 efectos en modo **Holo**:
  1. Líneas de escaneo clásicas
  2. Cascada Matrix con atlas procedural de caracteres chinos, katakana y símbolos
  3. Píxeles rústicos que se desarman hacia arriba
  4. Wireframe 3D con pulso luminoso y onda de calibración
- `src/components/HologramStage.tsx` — Escena Three.js, carga de `public/assets/models/edu.glb`, controles de cámara/giroscopio, detección táctil por zonas (hombros -> `Saludo`, cabeza, zona baja) y cambio entre modo **Holo** y **Real**.
- `src/components/QrSheet.tsx` — Modal con QR para compartir la tarjeta web o agendar contacto directo.
- `src/components/BrandIcons.tsx` — Íconos SVG de WhatsApp, TikTok, Etsy, Cults3D y Quirón 3D.
- `src/App.tsx` — Interfaz principal de pantalla completa, botones laterales y tarjeta inferior con **Agendar contacto** (Intent nativo en Android, vCard directa en iOS y descarga `.vcf` en PC) y **WhatsApp**.
- `public/assets/models/edu.glb` — Modelo 3D Mixamo con clips `Idle_espera` y `Saludo`.
