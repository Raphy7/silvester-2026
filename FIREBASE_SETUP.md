# Firebase für Nordreise

## Bestehende Installation umstellen

1. Beide Geräte synchronisieren und die bisherige Trip-ID sichern. Vor dem Wechsel auf jedem Gerät
   mit lokalen Änderungen unter „Einstellungen → Export“ ein Backup erstellen. Die Dateien enthalten Klartext.
2. Prüfen, dass anonyme Anmeldung aktiv ist. Die neuen `firestore.rules` im richtigen Firebase-Projekt
   veröffentlichen (Abschnitt 3). Ab jetzt kann die alte App nicht mehr schreiben.
3. Die neue App auf GitHub Pages veröffentlichen. Alte Tabs schließen und die installierte App
   online neu öffnen, gegebenenfalls zweimal neu laden, damit der alte Offline-Cache abgelöst wird.
4. Auf einem Gerät mit bisheriger Trip-ID und Passphrase **anmelden**, keine neue Reise erstellen.
   Erst nach erfolgreicher Entschlüsselung wird der alte Cloud-Stand unter `vaults` neu verschlüsselt
   abgelegt. Das Original unter `trips` bleibt unverändert. Bei einem Konflikt erneut anmelden.
5. Den Stand prüfen und das zweite Gerät mit denselben Daten anmelden. Eine Änderung auf Gerät A
   muss auf B sichtbar werden. Bei Bedarf unter „Zugang“ das richtige Backup einspielen. Ein Import
   ersetzt den gesamten Stand; lokale Änderungen werden nicht automatisch zusammengeführt.
6. Sobald alle Reisen umgestellt sind, den Regelblock `match /trips/{tripId}` entfernen und die Regeln
   erneut veröffentlichen. Alte Dokumente nach geprüfter Sicherung separat in Firebase entfernen.
   Alte lokale Klartextkopien unter „Zugang“ bzw. über die Website-Daten des Browsers löschen.

**Bisher nur lokal genutzt?** Vor dem Update exportieren, danach „Reise erstellen“ wählen und
unter „Zugang → Importieren“ das Backup laden. Bei einer schwachen alten Passphrase ist dieser Weg
auch für bestehende Cloud-Reisen sinnvoll. Alle Geräte müssen dann die neue ID und Passphrase benutzen.

## Neue Installation

## 1. Firebase-Projekt

1. Öffne [Firebase Console](https://console.firebase.google.com/) → **Projekt hinzufügen** (z. B. `silvester-2027`).
2. **Google Analytics** kann aus bleiben.
3. Warte, bis das Projekt fertig ist.

## 2. Firestore

1. Links **Build → Firestore Database** → **Datenbank erstellen**.
2. Modus: **Produktionsmodus** (Rules kommen gleich).
3. Region: **europe-west3** (Frankfurt) oder **europe-north1** (näher an Tallinn/Helsinki).

## 3. Security Rules

1. Firestore → **Regeln**.
2. Inhalt von `firestore.rules` aus diesem Repo einfügen → **Veröffentlichen**. Bei einer
   neuen Installation den Übergangsblock für `trips` weglassen. Keine weiteren offenen Regeln
   parallel aktiv lassen. Die Datei ist für ein dediziertes Projekt ausgelegt.

Oder mit Firebase CLI im Projektordner:

```bash
npm install -g firebase-tools
firebase login
firebase init firestore   # bestehendes Projekt wählen, lokale firestore.rules NICHT überschreiben
firebase deploy --only firestore:rules --project DEINE_PROJEKT_ID
```

## 4. Anonyme Anmeldung

1. **Build → Authentication** → **Loslegen**.
2. Tab **Anmeldemethode** → **Anonym** → **Aktivieren** → Speichern.

## 5. Web-App registrieren

1. Projektübersicht → **</> Web** hinzufügen.
2. App-Spitzname z. B. `Reiseplan`.
3. **Firebase Hosting** vorerst nicht nötig (du nutzt GitHub Pages).
4. Das `firebaseConfig`-Objekt kopieren.

## 6. Konfiguration in der App

Werte aus der Firebase-Konsole in das exportierte `firebaseConfig`-Objekt in `firebase-config.js`
eintragen. Die Web-Konfiguration ist öffentlich. Niemals Admin-Zugangsdaten oder private Schlüssel eintragen.

## 7. Dateien deployen

Alle Laufzeitdateien aus dem Projektstamm und das Verzeichnis `vendor/` zusammen
veröffentlichen. GitHub Pages: „Settings → Pages → Deploy from a branch“, `main`, `/(root)`.
Nicht `node_modules` hochladen.

## 8. Sync zwischen Raphael & Jasmin

**Raphael (erstes Gerät):**

1. „Reise erstellen“ wählen und die automatisch generierte Trip-ID sichern.
2. Eine zufällige, einzigartige Passphrase mit mindestens 12 Zeichen wählen. Es gibt kein Zurücksetzen.
3. ID und Passphrase über getrennte sichere Wege an Jasmin weitergeben.

**Jasmin (zweites Gerät):**

1. Trip-ID einfügen, dieselbe Passphrase eingeben → **Anmelden**.
2. Prüfen, dass derselbe Cloud-Stand geladen wird.

Die App braucht Netzwerkzugriff. Nach Neuladen oder Abmelden ist die Passphrase erneut nötig.

## Kosten

Bei zwei Geräten ist der Verbrauch typischerweise gering. Anonyme Anmeldung ist keine
Beschränkung auf zwei Personen. Nutzung und Kontingente in der Firebase-Konsole prüfen.

## Backup

Export/Import als `reiseplan.json` unter **Zugang → Backup**. Sicherungen nicht im Repository ablegen.
