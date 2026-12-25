// Baut das Archiv der iPhone-App für TestFlight; mit `--upload` geht es danach
// an App Store Connect. Aufruf über `npm run ios:archive`, das vorher die
// Oberfläche baut und ins iPhone-Projekt kopiert.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
  const options = join(output, 'ExportOptions.plist');
  writeFileSync(options, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>teamID</key><string>${TEAM}</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
`);
  xcodebuild('-exportArchive', '-archivePath', archive, '-exportOptionsPlist', options, '-allowProvisioningUpdates');
  console.log(`Version ${version} (${build}) ist hochgeladen. App Store Connect verarbeitet sie noch.`);
}
