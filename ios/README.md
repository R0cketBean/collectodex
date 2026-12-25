# iPhone-App (in Arbeit)

Dieselbe Oberfläche wie am Desktop, verpackt mit [Capacitor](https://capacitorjs.com).

- `App/App/NativePlugin.swift` – Brücke zum iPhone (Speicher, Bilder, Links, Texterkennung). Gegenstück: `src/mobile/nativeApi.ts`
- `App/App/LocalStore.swift` – Ablage im App-Ordner und das Bildschema `cdx-image://`
- `../native/card-ocr/CardRecognition.swift` – Erkennungskern, gemeinsam mit dem Mac-Programm
- `../src/mobile/` – untere Leiste und Seiten, die es nur auf dem iPhone gibt

Welche Seiten es mobil gibt, steht in `src/App.tsx`.

## Bauen

```bash
npm run ios:sync
npx cap open ios
```

`ios:sync` nach jeder Änderung an der Oberfläche ausführen. In Xcode unter „Signing & Capabilities“ das eigene Team wählen, iPhone anschließen, starten. Ab iOS 17.

## Für TestFlight

```bash
npm run ios:archive
```

Baut ein Archiv nach `ios/App/output/`. Die Version kommt aus `package.json`, die Build-Nummer aus Datum und Uhrzeit (UTC), so ist sie bei jedem Hochladen höher. Mit `npm run ios:archive -- --upload` geht das Archiv danach an App Store Connect. Dafür muss die App dort angelegt und das Apple-Konto in Xcode angemeldet sein. Außerdem braucht der Mac ein eigenes Zertifikat „Apple Distribution“ (Xcode → Settings → Accounts → Manage Certificates).
