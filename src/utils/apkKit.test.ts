import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import {
  buildAndroidWorkflowYaml,
  buildAssetLinksJson,
  buildCompressedZip,
  buildPlayStoreGuideArabic,
  buildReadmeArabic,
  buildTwaManifestJson,
  crc32,
  resolveSafeAppOrigin,
} from './apkKit';

test('resolveSafeAppOrigin accepts https or localhost and strips paths', () => {
  assert.equal(
    resolveSafeAppOrigin('https://vrpass.example.com/foo?bar=1', 'http://localhost:3000'),
    'https://vrpass.example.com',
  );
  assert.equal(
    resolveSafeAppOrigin('javascript:alert(1)', 'http://localhost:3000/test'),
    'http://localhost:3000',
  );
});

test('buildTwaManifestJson emits valid Bubblewrap TWA config pointing at live origin', () => {
  const raw = buildTwaManifestJson('https://ais-pre-demo.run.app/room');
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  assert.equal(parsed.packageId, 'com.vrpass.spatialos');
  assert.equal(parsed.host, 'ais-pre-demo.run.app');
  assert.equal(parsed.iconUrl, 'https://ais-pre-demo.run.app/pwa-512x512.png');
  assert.equal(parsed.webManifestUrl, 'https://ais-pre-demo.run.app/manifest.webmanifest');
});

test('buildCompressedZip produces valid PKZIP headers, CRC-32, and deflated content', () => {
  const sampleText = 'VRPass Spatial OS Android TWA Kit '.repeat(20);
  const sampleBuf = Buffer.from(sampleText, 'utf8');
  const zip = buildCompressedZip([
    { name: 'twa-manifest.json', data: sampleBuf },
    { name: 'README-AR.md', data: Buffer.from(buildReadmeArabic('https://vrpass.app'), 'utf8') },
    { name: '.github/workflows/build-android-apk.yml', data: Buffer.from(buildAndroidWorkflowYaml(), 'utf8') },
  ]);

  // Verify local header signature & EOCD signature
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  const eocdOffset = zip.length - 22;
  assert.equal(zip.readUInt32LE(eocdOffset), 0x06054b50);
  assert.equal(zip.readUInt16LE(eocdOffset + 10), 3);

  // Verify first entry decompresses identically and CRC matches
  const method = zip.readUInt16LE(8);
  const expectedCrc = zip.readUInt32LE(14);
  const compSize = zip.readUInt32LE(18);
  const uncompSize = zip.readUInt32LE(22);
  const nameLen = zip.readUInt16LE(26);
  const payload = zip.subarray(30 + nameLen, 30 + nameLen + compSize);
  const restored = method === 8 ? inflateRawSync(payload) : payload;
  assert.equal(uncompSize, sampleBuf.length);
  assert.equal(crc32(restored), expectedCrc);
  assert.equal(restored.toString('utf8'), sampleText);
  assert.ok(compSize < uncompSize, 'repetitive text should be compressed');
});

test('buildAssetLinksJson validates SHA-256 fingerprints and Play Store guide includes AAB instructions', () => {
  const validFp = 'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99';
  const assetLinks = JSON.parse(buildAssetLinksJson('com.vrpass.spatialos', ['bad', validFp.toLowerCase()]));
  assert.equal(assetLinks.length, 1);
  assert.equal(assetLinks[0].target.package_name, 'com.vrpass.spatialos');
  assert.deepEqual(assetLinks[0].target.sha256_cert_fingerprints, [validFp]);

  assert.deepEqual(JSON.parse(buildAssetLinksJson('com.vrpass.spatialos', ['invalid'])), []);

  const guide = buildPlayStoreGuideArabic('https://vrpass.example.com');
  assert.ok(guide.includes('AAB'));
  assert.ok(guide.includes('assetlinks.json'));
});
