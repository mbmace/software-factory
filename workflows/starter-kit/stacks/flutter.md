# Stack-Pack: Flutter (iOS und Android)

Gilt, wenn `docs/stack.md` unter „Stack-Packs" `flutter` nennt, und für jedes Repo mit `pubspec.yaml` ohne eigene Regeln.
**Vorrang:** Regeln im Repo (`CLAUDE.md`, `AGENTS.md`, `.claude/rules/`, `analysis_options.yaml`) gehen vor. Dieses Pack füllt nur Lücken.

## In der Factory
- `flutter` ist eine eigene Installation des Agenten (stabiler Kanal). Hält das Projekt eine Version fest (`.fvmrc`, `environment.flutter` in `pubspec.yaml`) und passt sie nicht, melde das als Rückfrage, statt Flutter umzustellen.
- **Geräte:** iOS nur mit `factory-simulator create`, Android nur mit `factory-emulator create`. Flutter-Befehle immer mit `-d <udid|seriennummer>`, nie ohne Gerät und nie `-d all`.
- `flutter run` blockiert und bleibt offen: für die Abnahme die App stattdessen bauen und installieren (`flutter build ios --simulator --debug` → `xcrun simctl install <udid> build/ios/iphonesimulator/Runner.app`; `flutter build apk --debug` → `adb -s <seriennummer> install -r build/app/outputs/flutter-apk/app-debug.apk`).
- **Flavors:** Hat das Projekt Varianten (`productFlavors` in `android/app/build.gradle*`, eigene Schemes in `ios/`), braucht jeder Build `--flavor <name>`. Für Tests und Abnahme gilt die Variante, die das Repo dafür nennt (`.factory/setup.json`, `docs/stack.md`, README). Steht dort keine, Rückfrage statt raten. Nie eine Produktiv-Variante für Abläufe, die Daten schreiben. APK dann unter `build/app/outputs/flutter-apk/app-<flavor>-debug.apk`, `appId` für Maestro inklusive `applicationIdSuffix`.
- **Signing, Bundle-ID/applicationId, Entitlements, `Podfile`-Plattform und Gradle-Signing nie ändern.**
- **Neue Pakete** (`flutter pub add`) nur, wenn Spec oder `docs/stack.md` sie vorsehen. Sonst Rückfrage. Bevorzugt Pakete von flutter.dev und dart.dev (verifizierte Publisher).
- Generierter Code (`*.g.dart`, `*.freezed.dart`) mit `dart run build_runner build --delete-conflicting-outputs` neu erzeugen und mit committen, wenn das Projekt ihn eincheckt.
- **Abnahme-freundlich bauen:** Bedienelemente, die Szenarien antippen, bekommen eine stabile Kennung: `Semantics(identifier: 'login-button', child: …)`. Maestro findet sie über `id:`.

## Dart
- Dart 3 mit Null Safety, kein `!` ohne Not, kein `dynamic`, wo ein Typ bekannt ist. `final` und `const` wo möglich.
- `flutter analyze` ohne Befunde, `dart format` auf alle geänderten Dateien.
- Records und Pattern Matching statt Hilfsklassen für kleine Rückgabewerte. `sealed` Klassen für Zustände mit festen Varianten.
- Asynchron mit `async`/`await`. Nach einem `await` vor Zugriff auf `context` immer `if (!context.mounted) return;`.

## Struktur und Zustand
- Ordner nach Features oder wie im Projekt vorhanden (`models/`, `providers/`, `services/`, `screens/`, `widgets/`). Eine öffentliche Klasse pro Datei.
- State Management wie im Projekt (meist Riverpod mit Code-Generierung). Keine zweite Lösung einführen.
- Logik in Providern, Services oder Notifiern, nicht in `build()`. Widgets bleiben schlank und testbar.
- Widgets als eigene Klassen statt Hilfsmethoden, die Widgets zurückgeben. `const`-Konstruktoren nutzen.

## Oberfläche
- Erst eingebaute Material- bzw. Cupertino-Widgets, eigene nur als Zusammensetzung.
- Farben und Schriften aus dem `ThemeData` (`Theme.of(context).colorScheme`, `textTheme`), keine festen Farben oder Schriftgrößen im Widget.
- Hell- und Dunkelmodus, große Schrift (Textskalierung) und kleine Displays müssen funktionieren. Kein Overflow (gelb-schwarze Streifen).
- Plattformkonventionen beachten (Human Interface Guidelines auf iOS, Material auf Android), etwa Zurück-Navigation und Sicherheitsabstände (`SafeArea`).

## Lokalisierung
- Alle sichtbaren Texte über `flutter_localizations` und ARB-Dateien (`lib/l10n/`), keine festen Strings im UI.
- Neue Schlüssel in jeder vorhandenen ARB-Datei, mit `@schlüssel`-Beschreibung für Übersetzer. Danach `flutter gen-l10n` (oder Build), wenn nicht automatisch.

## Tests
- Unit-Tests für Logik, Widget-Tests für Bildschirme (`testWidgets`), Integrationstests unter `integration_test/` nur, wo nötig.
- Ablage spiegelt `lib/` unter `test/`. Jede Änderung mit Tests: Normalfall, Randfälle, Fehler. Bei Bugs zuerst ein Test, der den Fehler zeigt.
- Abhängigkeiten in Tests ersetzen (Provider-Overrides, Fakes), keine echten Netzwerkaufrufe.

## Befehle (`.factory/setup.json`)
```json
{
  "install": "flutter pub get",
  "checks": {
    "format": "dart format --output=none --set-exit-if-changed lib test",
    "analyze": "flutter analyze",
    "test": "flutter test",
    "build-android": "flutter build apk --debug",
    "build-ios": "flutter build ios --simulator --debug"
  }
}
```
- Die Builds nur aufnehmen, wenn das Projekt die Plattform hat (`android/`, `ios/`). Mit Flavors die Test-Variante des Projekts als `--flavor <name>` an beide Builds anhängen. Damit ist sie zugleich für die Abnahme festgelegt. Mit Code-Generierung vor `analyze` zusätzlich `"codegen": "dart run build_runner build --delete-conflicting-outputs && git diff --exit-code"`.
