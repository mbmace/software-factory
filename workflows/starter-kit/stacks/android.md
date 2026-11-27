# Stack-Pack: Android mit Kotlin und Jetpack Compose (auch Kotlin Multiplatform)

Gilt, wenn `docs/stack.md` unter „Stack-Packs" `android` nennt, und für jedes Gradle-Repo mit Android-App ohne eigene Regeln.
Bei Kotlin Multiplatform (Compose Multiplatform, gemeinsamer Code für iOS und Android) gilt es für den Android- und den gemeinsamen Teil. Für den iOS-Teil (`iosApp/`) zusätzlich `ios`.
**Vorrang:** Regeln im Repo (`CLAUDE.md`, `AGENTS.md`, `.claude/rules/`) gehen vor. Dieses Pack füllt nur Lücken.

## In der Factory
- Immer den Gradle-Wrapper (`./gradlew`), nie ein global installiertes Gradle. Das Android-SDK liegt unter `$ANDROID_HOME`. `local.properties` nie committen.
- **Geräte:** nur der eigene Emulator (`factory-emulator create`), mit `adb -s <seriennummer>`. Nie `adb` ohne `-s`, nie fremde Geräte.
- Gradle läuft ohne Daemon (Einstellung des Agenten), damit nach dem Job keine Prozesse Speicher belegen. Das nicht im Projekt ändern.
- **Build-Varianten:** Hat das Projekt `productFlavors`, gilt für Tests und Abnahme die Variante, die das Repo dafür nennt (`.factory/setup.json`, `docs/stack.md`, README). Steht dort keine, Rückfrage statt raten. Nie eine Produktiv-Variante für Abläufe, die Daten schreiben. Gradle-Tasks dann mit Variantennamen (`assemble<Variante>Debug`), `appId` für Maestro inklusive `applicationIdSuffix`.
- **Signing, `applicationId`, `namespace`, Keystores und `minSdk`/`targetSdk` nie ändern**, außer die Spec verlangt es. Für die Abnahme reicht der Debug-Build.
- **Neue Abhängigkeiten** nur über den Versionskatalog (`gradle/libs.versions.toml`) und nur, wenn Spec oder `docs/stack.md` sie vorsehen. Sonst Rückfrage.
- **Abnahme-freundlich bauen:** Bedienelemente, die Szenarien antippen, bekommen `Modifier.testTag("login-button")`, und im Wurzel-Composable einmal `Modifier.semantics { testTagsAsResourceId = true }`. Maestro findet sie dann über `id:`.

## Kotlin
- Idiomatisches Kotlin: `val` vor `var`, Datenklassen, `sealed interface` für Zustände und Ergebnisse, kein `!!`.
- Nebenläufigkeit mit Coroutines und `Flow`. Kein `GlobalScope`, kein `runBlocking` im App-Code. `viewModelScope` bzw. `lifecycleScope`, Dispatcher injizierbar für Tests.
- Ein öffentlicher Typ pro Datei, Pakete nach Features.

## Architektur
- UI (Compose) → ViewModel (`StateFlow` mit unveränderlichem UI-Zustand) → Repository/Use-Case → Datenquelle. Logik nie in Composables.
- Abhängigkeiten wie im Projekt (Hilt, Koin oder manuell), keine zweite Lösung einführen.
- KMP: plattformunabhängige Logik in `commonMain`, Plattform-APIs über `expect`/`actual` oder Interfaces. Nichts Android-spezifisches in `commonMain`.

## Compose
- Material 3, Farben und Typografie aus `MaterialTheme`, keine festen Farben oder `sp`-Werte im Composable.
- Composables zustandslos (State hoisting): Zustand und Ereignisse als Parameter, `Modifier` als erster optionaler Parameter.
- Zustand im Composable mit `collectAsStateWithLifecycle()`, `remember`/`rememberSaveable` bewusst einsetzen. Listen mit `LazyColumn` und stabilen `key`s.
- Hell- und Dunkelmodus, große Schrift, kleine Displays, Edge-to-Edge mit korrekten Insets. Inhaltsbeschreibungen (`contentDescription`) für Icons mit Bedeutung.
- `@Preview` für neue Bildschirme.

## Lokalisierung
- Alle sichtbaren Texte als Ressourcen (`res/values/strings.xml`, bei Compose Multiplatform `composeResources/values/strings.xml`), keine festen Strings im UI.
- Neue Strings in jeder vorhandenen Sprachdatei, Platzhalter mit Position (`%1$s`), Mengen über `plurals`.

## Tests
- Unit-Tests für ViewModels, Repositories und Logik (JUnit bzw. `kotlin.test`, Coroutines mit `runTest`, Flows z. B. mit Turbine, wenn vorhanden).
- KMP: gemeinsame Tests in `commonTest`.
- Compose-UI-Tests nur, wo Unit-Tests nicht reichen. Die Abnahme bedient die App ohnehin mit Maestro.
- Jede Änderung mit Tests: Normalfall, Randfälle, Fehler. Bei Bugs zuerst ein Test, der den Fehler zeigt.

## Befehle (`.factory/setup.json`)
Natives Android (Modul `app`):
```json
{
  "install": "./gradlew --version",
  "checks": {
    "test": "./gradlew testDebugUnitTest",
    "lint": "./gradlew lintDebug",
    "build": "./gradlew assembleDebug"
  }
}
```
Kotlin Multiplatform (Module wie im Projekt, z. B. `composeApp`, `shared`):
```json
{
  "install": "./gradlew --version",
  "checks": {
    "test": "./gradlew :composeApp:testDebugUnitTest :shared:allTests",
    "build-android": "./gradlew :composeApp:assembleDebug",
    "build-ios": "xcodebuild build -project iosApp/iosApp.xcodeproj -scheme iosApp -destination \"${FACTORY_DESTINATION:-platform=iOS Simulator,name=iPhone 17}\" -derivedDataPath \"${FACTORY_DERIVED_DATA:-$TMPDIR/DerivedData}\" CODE_SIGNING_ALLOWED=NO -quiet"
  }
}
```
- Mit ktlint oder detekt im Projekt zusätzlich deren Gradle-Task als Check. Die APK für die Abnahme liegt unter `<modul>/build/outputs/apk/debug/`.
