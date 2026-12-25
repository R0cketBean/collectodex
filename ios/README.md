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
