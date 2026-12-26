import { deflateRawSync } from 'node:zlib';

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const CRC32_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[n] = c >>> 0;
}

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Sanitizes an incoming origin URL for Android TWA packaging.
 * Accepts https:// (or http://localhost for local inspection) and strips paths/queries.
 */
export function resolveSafeAppOrigin(rawUrl: string | undefined | null, fallbackOrigin: string): string {
  const candidates = [rawUrl, fallbackOrigin];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate.trim());
      if (parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
        return parsed.origin;
      }
    } catch {
      // Try next candidate
    }
  }
  return 'https://example.com';
}

/**
 * Builds a valid Bubblewrap / PWABuilder-compatible TWA manifest JSON string
 * configured for VRPass Spatial OS (Arabic RTL, camera/microphone permissions, dark theme).
 */
export function buildTwaManifestJson(origin: string): string {
  const parsed = new URL(resolveSafeAppOrigin(origin, origin));
  const manifest = {
    packageId: 'com.vrpass.spatialos',
    host: parsed.host,
    name: 'VRPass Spatial OS',
    launcherName: 'VRPass',
    display: 'standalone',
    themeColor: '#0f172a',
    themeColorDark: '#020617',
    navigationColor: '#020617',
    navigationColorDark: '#020617',
    navigationDividerColor: '#0f172a',
    backgroundColor: '#020617',
    enableNotifications: false,
    startUrl: '/',
    iconUrl: `${parsed.origin}/pwa-512x512.png`,
    maskableIconUrl: `${parsed.origin}/pwa-maskable-512x512.png`,
    splashScreenFadeOutDuration: 200,
    signingKey: {
      path: './android.keystore',
      alias: 'vrpass-key',
    },
    appVersionName: '1.0.0',
    appVersionCode: 1,
    shortcuts: [],
    generatorApp: 'VRPass Spatial OS APK Kit',
    webManifestUrl: `${parsed.origin}/manifest.webmanifest`,
    fallbackType: 'customtabs',
    features: {},
    alphaDependencies: { enabled: false },
    enableSiteSettingsShortcut: true,
    isChromeOSOnly: false,
    isMetaQuest: false,
    fullScopeUrl: `${parsed.origin}/`,
    minSdkVersion: 24,
    orientation: 'default',
    fingerprints: [],
    additionalTrustedOrigins: [],
    retainedBundles: [],
    displayOverride: ['standalone', 'fullscreen'],
  };
  return JSON.stringify(manifest, null, 2);
}

/**
 * Builds the GitHub Actions workflow YAML that compiles a signed Android APK
 * automatically in the cloud using Bubblewrap + JDK 17 + Android SDK.
 */
export function buildAndroidWorkflowYaml(): string {
  return `name: Build Android APK

on:
  workflow_dispatch:
  push:
    branches: [main]

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Setup Java 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17

      - name: Install Bubblewrap CLI
        run: npm install -g @bubblewrap/cli

      - name: Initialize Android TWA project (if missing)
        run: |
          if [ ! -f twa-manifest.json ]; then
            echo "Put twa-manifest.json from vrpass-android-apk-kit.zip in repository root."
            exit 1
          fi
          bubblewrap doctor --quiet || true
          bubblewrap update --skipPwaValidation || true

      - name: Build Android APK
        run: bubblewrap build --skipPwaValidation

      - name: Upload APK & Play Store AAB artifacts
        uses: actions/upload-artifact@v4
        with:
          name: VRPass-Spatial-OS-Android
          path: |
            app-release-signed.apk
            app-release-unsigned-aligned.apk
            app-release-bundle.aab
            *.apk
            *.aab
`;
}

/**
 * Generates Google Digital Asset Links JSON (`/.well-known/assetlinks.json`)
 * so a Trusted Web Activity (TWA) published on Google Play runs fullscreen
 * without the Chrome address bar.
 */
export function buildAssetLinksJson(
  packageName = 'com.vrpass.spatialos',
  sha256Fingerprints: string[] = [],
): string {
  const cleanPrints = sha256Fingerprints
    .map((fp) => fp.trim().toUpperCase())
    .filter((fp) => /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(fp));
  const payload = cleanPrints.length > 0
    ? [
        {
          relation: ['delegate_permission/common.handle_all_urls'],
          target: {
            namespace: 'android_app',
            package_name: packageName,
            sha256_cert_fingerprints: cleanPrints,
          },
        },
      ]
    : [];
  return JSON.stringify(payload, null, 2);
}

export function buildPlayStoreGuideArabic(origin: string): string {
  const safeOrigin = resolveSafeAppOrigin(origin, origin);
  return `# دليل نشر VRPass Spatial OS على متجر Google Play

يقبل متجر Google Play للتطبيقات الجديدة صيغة **AAB (Android App Bundle)** الموقّعة (وليس APK فقط).

## الخطوات المختصرة للنشر
1. انشر التطبيق على رابط **HTTPS دائم** (الرابط الحالي: ${safeOrigin}).
2. افتح موقع **https://www.pwabuilder.com/** وأدخل رابط التطبيق ثم اضغط **Start**.
3. اختر **Package for stores → Android → Google Play** ثم قم بتنزيل الحزمة (تحتوي على ملف **\`.aab\`** ومفتاح التوقيع **\`signing.keystore\`** وكلمة مروره — احتفظ بهما بأمان!).
4. أضف بصمة **SHA-256** الخاصة بالتطبيق في إعدادات بيئة الخادم تحت المتغير \`ANDROID_SHA256_FINGERPRINT\` ليعمل الرابط \`/.well-known/assetlinks.json\` ويُفتح تطبيقك في أندرويد بملء الشاشة بدون شريط متصفح.
5. أنشئ حساب مطور في **Google Play Console** (رسوم Google لمرة واحدة)، وأنشئ تطبيقاً جديداً باسم **VRPass Spatial OS**.
6. ارفع ملف **\`.aab\`** في قسم **Production** أو **Internal testing**، وأضف الأيقونة (512×512 من مجلد \`public/pwa-512x512.png\`) ولقطات الشاشة وسياسة الخصوصية (وضّح استخدام الكاميرا والميكروفون محلياً للواقع المعزز والمساعد الصوتي).
`;
}

export function buildReadmeArabic(origin: string): string {
  const safeOrigin = resolveSafeAppOrigin(origin, origin);
  return `# حزمة بناء APK لتطبيق VRPass Spatial OS

تحتوي هذه الحزمة المضغوطة على إعدادات **Trusted Web Activity (TWA)** الكاملة وأيقونات التطبيق الرسمية لبناء ملف \`.apk\` صالح للتثبيت على أندرويد.

## أسرع طريقة (بدون تثبيت أي برامج — عبر السحابة)
1. افتح الموقع الرسمي: https://www.pwabuilder.com/
2. الصق رابط تطبيقك المنشور:
   ${safeOrigin}
3. اضغط **Start** ثم **Package for stores → Android → Download**.
4. ستحصل على ملف \`.apk\` موقّع ومضغوط جاهز للتثبيت مباشرة على هاتف أندرويد أو داخل نظارة AR.

## طريقة بناء APK على حاسوبك (Bubblewrap)
المتطلبات: Node.js 18+ و Java 17 (سيُنزّل Bubblewrap حزمة Android SDK تلقائياً).

- على macOS / Linux:
  \`\`\`bash
  chmod +x build-apk.sh
  ./build-apk.sh
  \`\`\`
- على Windows:
  \`\`\`bat
  build-apk.bat
  \`\`\`

## طريقة GitHub Actions التلقائية
ضع محتوى المجلد \`.github/workflows/build-android-apk.yml\` وملف \`twa-manifest.json\` في مستودعك على GitHub، ثم شغّل الإجراء **Build Android APK** لتحميل ملف \`.apk\` من قسم Artifacts.

## الصلاحيات المطلوبة عند التشغيل
التطبيق يطلب إذن **الكاميرا** (للكاميرا الخلفية وتتبع اليد) و**الميكروفون** (للمساعد الصوتي «شمس الدين»).
`;
}

export function buildShellScript(): string {
  return `#!/usr/bin/env bash
set -euo pipefail
echo "Installing Bubblewrap CLI..."
npm install -g @bubblewrap/cli
echo "Updating and building Android APK from twa-manifest.json..."
bubblewrap build --skipPwaValidation
echo "Done! Look for app-release-signed.apk in this directory."
`;
}

export function buildWindowsBatchScript(): string {
  return `@echo off
echo Installing Bubblewrap CLI...
call npm install -g @bubblewrap/cli
echo Building Android APK from twa-manifest.json...
call bubblewrap build --skipPwaValidation
echo Done! Look for app-release-signed.apk in this folder.
pause
`;
}

/**
 * Pure zero-dependency compressed ZIP archive builder using deflate-raw (level 9)
 * with full CRC-32 and UTF-8 filename flags (bit 11).
 */
export function buildCompressedZip(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  // Fixed DOS timestamp: 2026-01-01 00:00:00
  const dosTime = 0;
  const dosDate = (2026 - 1980) << 9 | (1 << 5) | 1;

  for (const entry of entries) {
    const cleanName = entry.name.replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanName, 'utf8');
    const rawBuf = Buffer.from(entry.data);
    const compressed = deflateRawSync(rawBuf, { level: 9 });
    const useDeflate = compressed.length < rawBuf.length;
    const payload = useDeflate ? compressed : rawBuf;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(rawBuf);

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative local header offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // central dir disk
  eocd.writeUInt16LE(entries.length, 8); // entries on this disk
  eocd.writeUInt16LE(entries.length, 10); // total entries
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment len

  return Buffer.concat([...localParts, centralDir, eocd]);
}
