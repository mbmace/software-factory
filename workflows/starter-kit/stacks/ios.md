# Stack-Pack: iOS mit SwiftUI (Swift 6.2, iOS 26+)

Gilt, wenn `docs/stack.md` unter „Stack-Packs" `ios` nennt, und für jedes Repo mit Xcode-Projekt ohne eigene Regeln.
**Vorrang:** Regeln im Repo (`CLAUDE.md`, `AGENTS.md`, `.claude/rules/`) gehen vor. Dieses Pack füllt nur Lücken.

## In der Factory
- **Simulator:** nur den eigenen (`factory-simulator create`), als Ziel immer `-destination "id=<udid>"`, nie `name=iPhone …` und nie `booted`. In Checks: `-destination "$FACTORY_DESTINATION"` (setzt `factory-verify`).
- **Build-Daten:** immer `-derivedDataPath "$FACTORY_DERIVED_DATA"`, nie in den Repo-Ordner.
- **Projekt und Scheme** aus dem Repo ermitteln (`xcodebuild -list -project <name>.xcodeproj`), nicht raten. Gibt es einen `.xcworkspace`, diesen mit `-workspace` nutzen.
- **Neue Dateien:** Nutzt das Projekt synchronisierte Ordner (`PBXFileSystemSynchronizedRootGroup` in `project.pbxproj`), reicht es, die Datei im richtigen Ordner anzulegen. Sonst muss sie in `project.pbxproj` eingetragen werden. Danach immer bauen, um es zu prüfen.
- **Signing, Team, Bundle-ID, Capabilities und Entitlements nie ändern.** Scheitert ein Simulator-Build nur am Signing, für Checks `CODE_SIGNING_ALLOWED=NO` anhängen, nicht das Projekt anpassen.
- **Keine Pakete von Drittanbietern** (Swift Package Manager), außer Spec oder `docs/stack.md` sehen sie vor. Sonst Rückfrage statt Einbau.
- **Abnahme-freundlich bauen:** Bedienelemente, die Szenarien antippen, bekommen ein stabiles `.accessibilityIdentifier("…")`. Texte ändern sich mit der Sprache, Kennungen nicht.

## Swift
- Swift 6.2 mit strikter Concurrency, modernes `async`/`await`. Nie Grand Central Dispatch (`DispatchQueue.main.async` usw.).
- `@Observable`-Klassen immer mit `@MainActor`. Nie `ObservableObject`.
- Swift-native APIs vor Foundation: `replacing(_:with:)` statt `replacingOccurrences`, `URL.documentsDirectory`, `appending(path:)`.
- Zahlen formatieren mit `format:` (`Text(x, format: .number.precision(.fractionLength(2)))`), nie `String(format:)`.
- Filtern nach Nutzereingaben mit `localizedStandardContains()`.
- `Task.sleep(for:)`, nie `Task.sleep(nanoseconds:)`.
- Kein erzwungenes Entpacken (`!`) und kein `try!`, außer der Fehler ist wirklich nicht behebbar.
- Ein Typ pro Datei, Ordner nach Features.

## SwiftUI
- `foregroundStyle()` statt `foregroundColor()`, `clipShape(.rect(cornerRadius:))` statt `cornerRadius()`.
- `NavigationStack` mit `navigationDestination(for:)`, nie `NavigationView`. `Tab`-API statt `tabItem()`.
- `Button` statt `onTapGesture()`, außer Position oder Anzahl der Taps wird gebraucht. Buttons mit Bild immer mit Text: `Button("Hinzufügen", systemImage: "plus", action: add)`.
- `onChange` nur in der Variante mit zwei oder ohne Parameter.
- Statische Member: `.circle`, `.borderedProminent` statt `Circle()`, `BorderedProminentButtonStyle()`.
- Views nicht über berechnete Properties zerlegen, sondern in eigene `View`-Structs.
- Logik in View-Models oder Services, damit sie testbar ist.
- Dynamic Type statt fester Schriftgrößen. `bold()` statt `fontWeight(.bold)`. Keine festen Abstände und Paddings ohne Grund.
- Kein `GeometryReader`, wenn `containerRelativeFrame()` oder `visualEffect()` reicht. Nie `UIScreen.main.bounds`.
- `ForEach(items.enumerated(), id: \.element.id)` ohne Umweg über `Array(…)`. `.scrollIndicators(.hidden)` statt `showsIndicators: false`.
- `ImageRenderer` statt `UIGraphicsImageRenderer`. Kein `AnyView` ohne Not. Kein UIKit und keine UIKit-Farben, außer die Aufgabe verlangt es.
- Human Interface Guidelines und App Review Guidelines einhalten.

## Lokalisierung
- Alle sichtbaren Texte über String Catalogs (`Localizable.xcstrings`), keine `.strings`-Dateien.
- Schlüssel ist der englische Text (`Text("Current Blinds")`). Mit Parametern: `String(localized: "Level \(number)")`.
- Jeder neue Eintrag bekommt einen Kommentar für Übersetzer. Nach dem Bauen prüfen, dass neue Schlüssel im Catalog stehen, sonst von Hand mit Kommentar ergänzen.

## SwiftData
- Mit CloudKit: kein `@Attribute(.unique)`, jede Property mit Standardwert oder optional, alle Beziehungen optional.
- Schemaänderungen an bestehenden Modellen nur mit Migrationsplan (`VersionedSchema`), wenn die App schon Daten bei Nutzern hat.

## Tests
- Swift Testing (`import Testing`), nicht XCTest: `@Test` mit sprechendem Namen, `@Suite` zum Gruppieren, `#expect()`/`#require()` statt erzwungenem Entpacken.
- `@MainActor` an Tests für `@Observable`-Klassen. `Bool(true)` statt nacktem `true` in `#expect`, wo nötig.
- Jede Änderung mit Tests: Normalfall, Randfälle (leer, `nil`, Extremwerte), Fehler, Zustandswechsel. Bei Bugs zuerst ein Test, der den Fehler zeigt.
- Schnell (< 100 ms), unabhängig, deterministisch, nur öffentliche APIs. Ablage spiegelt die Quellen (`Models/`, `ViewModels/`, `Services/`), eine Testdatei pro Quelldatei.
- UI-Tests nur, wenn Unit-Tests nicht reichen. Die Abnahme bedient die App ohnehin mit Maestro.
- SwiftLint, wenn im Projekt eingerichtet (`.swiftlint.yml`): keine Warnungen, keine Fehler.

## Befehle (`.factory/setup.json`)
```json
{
  "install": "xcodebuild -resolvePackageDependencies -project App.xcodeproj -scheme App -derivedDataPath \"${FACTORY_DERIVED_DATA:-$TMPDIR/DerivedData}\"",
  "simulator": { "device": "iPhone 17", "runtime": "26.5" },
  "checks": {
    "test": "xcodebuild test -project App.xcodeproj -scheme App -destination \"${FACTORY_DESTINATION:-platform=iOS Simulator,name=iPhone 17}\" -derivedDataPath \"${FACTORY_DERIVED_DATA:-$TMPDIR/DerivedData}\" -only-testing:AppTests -quiet"
  }
}
```
- `App` durch Projekt, Scheme und Test-Target ersetzen. `simulator` ist optional (ohne: neueste iOS-Version, iPhone 17).
- Die Vorgaben hinter `:-` lassen dieselben Befehle auch außerhalb der Factory laufen.
- Mit SwiftLint zusätzlich `"lint": "swiftlint --strict"`.
