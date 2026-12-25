// Baut das Archiv der iPhone-App für TestFlight; mit `--upload` geht es danach
// an App Store Connect. Aufruf über `npm run ios:archive`, das vorher die
// Oberfläche baut und ins iPhone-Projekt kopiert.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TEAM = '8QQHV834VF';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
// 2026-12-25T22:05 → 20261225.2205; steigt bei jedem Hochladen.
const now = new Date().toISOString();
const build = `${now.slice(0, 10).replaceAll('-', '')}.${Number(now.slice(11, 16).replace(':', ''))}`;
const output = join(root, 'ios/App/output');
const archive = join(output, `CollectODex-${version}-${build}.xcarchive`);
mkdirSync(output, { recursive: true });

const xcodebuild = (...args) => execFileSync('xcodebuild', args, { stdio: 'inherit' });

xcodebuild(
  'archive', '-quiet',
  '-project', join(root, 'ios/App/App.xcodeproj'), '-scheme', 'App', '-configuration', 'Release',
  '-destination', 'generic/platform=iOS', '-archivePath', archive, '-allowProvisioningUpdates',
  `DEVELOPMENT_TEAM=${TEAM}`, 'CODE_SIGN_IDENTITY=Apple Development',
  `MARKETING_VERSION=${version}`, `CURRENT_PROJECT_VERSION=${build}`
);
console.log(`Archiv: ${archive}`);

if (process.argv.includes('--upload')) {
  const options = (destination) => {
    const file = join(output, `ExportOptions-${destination}.plist`);
    writeFileSync(file, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>${destination}</string>
  <key>teamID</key><string>${TEAM}</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
`);
    return file;
  };
  const exportArchive = (destination, ...args) =>
    xcodebuild('-exportArchive', '-archivePath', archive, '-exportOptionsPlist', options(destination), '-allowProvisioningUpdates', ...args);

  // Erst hier prüfen: Ohne eigenes Zertifikat „Apple Distribution“ signiert Xcode
  // über die Cloud und zerlegt dabei Umlaute im Namen; Apple lehnt das Paket ab.
  const check = join(output, 'pruefung');
  rmSync(check, { recursive: true, force: true });
  exportArchive('export', '-exportPath', check);
  const ipa = readdirSync(check).find((f) => f.endsWith('.ipa'));
  execFileSync('unzip', ['-q', join(check, ipa), '-d', join(check, 'inhalt')]);
  // codesign endet auch bei unpassender Anforderung mit 0, deshalb zählt der Text.
  const { status, stderr } = spawnSync('codesign', ['--verify', '--strict', '-vv', join(check, 'inhalt/Payload/App.app')], { encoding: 'utf8' });
  if (status !== 0 || !stderr.includes('satisfies its Designated Requirement')) {
    throw new Error(`Signatur passt nicht, nichts hochgeladen:\n${stderr}`);
  }

  exportArchive('upload');
  console.log(`Version ${version} (${build}) ist hochgeladen. App Store Connect verarbeitet sie noch.`);
}
