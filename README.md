# Nordreise · Silvester 26/27

Gemeinsamer Reiseplan für Tallinn und Helsinki vom 30. Dezember 2026 bis 4. Januar 2027.
Statische Web-App für GitHub Pages. Eine Internetverbindung und ein entschlüsselter
Firestore-Stand sind für den Zugriff erforderlich.

**Vor dem Update:** [Umstellung und Firebase-Einrichtung](FIREBASE_SETUP.md) lesen.
Zuerst alte Daten sichern, dann die neuen Firestore-Regeln veröffentlichen und erst danach die
App umstellen. Kein automatisches Deployment durch `npm test` oder `npm run vendor`.

## Bedienung

- **Anmelden** mit vorhandener Trip-ID und Passphrase. Nur für einen neuen, unabhängigen
  gemeinsamen Stand **Reise erstellen** wählen.
- **Reiseplan:** Tag antippen oder wischen, Stopps abhaken, Ort und Navigation öffnen.
  „Stopp hinzufügen“ braucht nur einen Ortsnamen; die Vorschau zeigt sofort, was Google Maps findet.
  Stopps sind immer nach Uhrzeit sortiert, Zeiten vor 5 Uhr zählen zur Nacht am Ende des Tages.
  Unter „Bearbeiten“ lassen sich Titel und Stopps ändern. Nur Stopps ohne Uhrzeit werden von Hand verschoben.
- **Kasse:** Ausgaben mit Kategorie, Zahler und Datum erfassen, zum Bearbeiten antippen. Die Abrechnung erfolgt in Cent;
  einzelne Restcent werden in der Reihenfolge der Reisenden zugeteilt.
- **Packliste und Infos:** gemeinsame Checkliste, Buchungen, Adressen, Reisetipps und Sprachführer.
- **Zugang:** Trip-ID kopieren, abmelden, Klartext-Backup exportieren oder importieren.
  Import und Zurücksetzen ersetzen nach Bestätigung den gemeinsamen Stand.
- **Countdown:** bis zur Landung, danach bis Mitternacht in Tallinn. Antippen startet
  das Feuerwerk. Bei reduzierten Bewegungseinstellungen entfällt der Effekt.

Dialoge schließen erst nach Serverbestätigung. Abhaken, Verschieben und neue Packeinträge erscheinen
sofort und werden mit einem Hinweis zurückgenommen, falls der Server sie ablehnt. Bei gleichzeitiger Bearbeitung
bleibt der neuere Cloud-Stand erhalten. Einen veralteten Dialog schließen und die Änderung
auf dem aktuellen Stand erneut vornehmen. Ohne Netz bleibt die geöffnete Reise
lesbar, Änderungen sind bis zur Wiederverbindung gesperrt. Es gibt bewusst keine Warteschlange für
später, damit alte Änderungen nichts überschreiben. Eingaben in einem offenen Dialog bleiben stehen.
Der Stand liegt nur im Arbeitsspeicher: Neu laden oder anmelden geht nur mit Internetverbindung.

## Daten und Zugriffsmodell

Anmeldung bedeutet **gemeinsamer Reisezugang**, keine personenbezogenen Konten. Die
Web-App nutzt anonyme Firebase-Authentifizierung. Wer Trip-ID und Passphrase besitzt,
kann die Reise lesen und ändern. Es gibt keine individuelle Sperre oder Passwortrettung.
Anonyme Nutzer können neue Dokumente anlegen. Die Regeln erlauben keine Auflistung oder
Löschung. Für eine feste Personen-Whitelist wäre zusätzlich individuelle Authentifizierung nötig.

`vault.js` leitet mit PBKDF2-SHA-256 (600.000 Iterationen, Trip-ID als Bestandteil des Salts)
einen Hauptschlüssel ab. Sein Hash dient als nicht auflistbare Dokumentadresse, ein separater
HKDF-Schlüssel für AES-256-GCM verschlüsselt den Stand. Jede Änderung erhält einen frischen
IV; die Revision und Trip-ID sind authentifiziert. Die Adresse ist eine Zugriffsberechtigung:
Wer sie kennt, kann den verschlüsselten Stand lesen oder beschädigen. Keine Dokumentpfade teilen.
Firestore-Transaktionen verhindern versehentliches Überschreiben paralleler Änderungen.

Die App legt weder die Passphrase noch neue entschlüsselte Reisedaten in Browser-Speichern ab.
Trip-ID, Darstellung und Standardzahler bleiben auf dem Gerät. Ein Passwortmanager kann
Zugangsdaten unabhängig davon speichern. Alte lokale Kopien und Exporte sind unverschlüsselt.
Die statische Vorlage in `data.js` ist **öffentlich** – dort keine vertraulichen Informationen
eintragen. Auch die Firebase-Webkonfiguration ist öffentlich.

Nach Anmeldung: Open-Meteo erhält die Stadtkoordinaten und den Reisetag. Google Maps
liefert die eingebettete Karte für den jeweiligen Tag bzw. ausgewählten Stopp sowie
die geöffneten Navigations- und Routenlinks.

## Lokale Entwicklung

```sh
python -m http.server 4173 --bind 127.0.0.1
npm test
```

`http://127.0.0.1:4173/` öffnen. Die Seite benötigt HTTPS oder localhost für Web Crypto.
Die Vorschau verwendet bei einer echten Anmeldung das Projekt aus `firebase-config.js`.
Für manuelle Schreibtests ein separates Firebase-Testprojekt konfigurieren. `npm test`
verwendet ausschließlich lokale Testdaten und einen Speicheradapter ohne Netzwerk.
`?now=2026-12-31T23:59` simuliert die Uhrzeit im Plan, nicht die Datenbank.

Die Browserdateien unter `vendor/` sind eingecheckt. Nur zum Aktualisieren dieser
Abhängigkeiten Node.js ab 24.12 verwenden und `npm ci` sowie `npm run vendor` ausführen.
Keine CDN-Skripte zur Laufzeit. `sw.js` entfernt frühere Offline-Caches.

`trip-boot.js` steuert die Anmeldung, `trip-sync.js` die Sitzung und `firebase-store.js`
die Datenbankzugriffe. `model.js` prüft eingelesene Daten und berechnet Zeiten und Salden.
`app.js`, `plan.js`, `map.js`, `sections.js`, `editor.js`, `picker.js` und `ui.js` bilden die Oberfläche.
`picker.js` liefert die Zeit- und Datumsfelder für den Desktop; auf Touch-Geräten gelten die des Systems.
