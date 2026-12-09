# ABOREA · Kampagnen-App

Web-App für eure ABOREA-Runde: Charakterbögen, Würfelmaske, Kampf-Tracker und eine Tisch-Ansicht – live synchron auf allen Handys. Läuft kostenlos über GitHub Pages, Daten liegen in Firebase.

## Was drin ist (Version 1)

**Spieler** – Charakterbogen mit Reitern
- Werte: Attribute (Kaufwert + Volksmodifikator → Wert → Bonus automatisch), Stufe/EP mit Aufstiegs-Hinweis, TP/MP automatisch berechnet (überschreibbar), Talente & Extras
- Fertigkeiten: Rang, Kosten je Beruf, Waffen/Spruchlisten/Wissen mehrfach mit Spezialisierung, 🎲 pro Fertigkeit
- Kampf: Waffen aus der Waffenliste (KB automatisch: Rang + Attributsbonus, ungeübt −2), Rüstung/Schild (Rüstung + Volks-/Berufsbonus), INI
- Inventar (nach eurem Bogen: Vermögen, Wasser, Rationen, Verbrauchsgüter, Gewicht)
- Alchemie (Zutaten, Gifte, Gegengifte, Salben, Tees, Aufbewahrung + Rezepte)
- Magie (pro Magieart Stufe 1–10 mit Beschreibung, Upgrade, Upgradekosten; „wirken“ zieht MP ab)
- Geschichte, Aussehen, Notizen

**Würfelmaske** (🎲 unten rechts, überall)
- Würfelergebnis selbst eintippen (echte Würfel) **oder** automatisch würfeln
- W10 offen: 10 → nochmal würfeln und addieren (eintippen als `10+4`), 1 = Fehlschlag
- MS-Schnellwahl (Routine 5 … absurd 18), Attribut wählbar
- Jeder Wurf landet im Protokoll und kann später angetippt und **korrigiert** werden

**Spielleiter** (mit PIN geschützt)
- Spielleiter-PIN: Bereich ist für Spieler gesperrt, „Sperren“ auf geteilten Geräten; verdeckte Würfe (🙈) sieht nur die Spielleitung
- Kampf-Tracker: Helden mit einem Klick rein (Werte live aus dem Bogen), Gegnergruppen mit Anzahl („Troll 1, Troll 2 …“), Reihenfolge nach INI, Runden, Zustände, Schaden/Heilen
- Angriff: KB in Offensiv-/Defensivbonus aufteilen, AW = W10 + OB gegen VW = Rüstung + DB, Schaden = AW − VW + Waffenschaden (mind. 1) – auf Knopfdruck beim Ziel abgezogen. Wird der Wurf nachträglich korrigiert, wird die Schadensdifferenz verrechnet.
- Regeln & Hausregeln: alles editierbar (Bonus-Tabelle, Völker, Berufe inkl. Fertigkeitskosten, Talente/Gadgets mit Stufe und Freigabe, Waffen-/Rüstungsliste, Waffengruppen …)
- Mehrere Kampagnen, Backup als JSON herunterladen/einspielen

**Karte / Dungeon** (Spielleiter → Karte, Spieler → Karte)
- Kartenbild hochladen (wird automatisch verkleinert), Raster passend einstellen (Feldgröße, Versatz, Meter pro Feld)
- Nebel des Krieges: Helden sehen im Sichtradius, **Wände blockieren die Sicht** (Wand-Pinsel), Erkundetes bleibt gedimmt sichtbar
- SL deckt zusätzlich per Pinsel auf/zu, sieht selbst alles halbtransparent
- Figuren antippen → Zielfeld antippen; die Bewegungsreichweite (Standard 10 m) wird blau angezeigt
- Gegner/Figuren mit Farbe, versteckt bis zur Freigabe; Marker für Rätsel, Fallen, Schätze (nur SL oder freigegeben)
- 📍 Ping für alle sichtbar; „Für Spieler anzeigen“ legt fest, welche Karte die Gruppe sieht

**Tisch** – für Beamer/Tablet: Runde, wer dran ist, TP-Balken, Gruppe, letzte Würfe.

Geplant: NSC-Log, Monsterbuch, Scan von Charakterbögen.

## Firebase einrichten (einmalig, ca. 10 Minuten)

Ohne Firebase läuft die App im **lokalen Modus** (Daten nur im eigenen Browser) – gut zum Ausprobieren.

1. <https://console.firebase.google.com> → **Projekt hinzufügen** → Name z. B. `aborea` → Google Analytics ausschalten → erstellen.
2. Links **Build → Realtime Database → Datenbank erstellen** → Standort **Belgien (europe-west1)** → „Im gesperrten Modus starten“.
3. Reiter **Regeln** → Inhalt ersetzen durch und **Veröffentlichen**:
   ```json
   {
     "rules": {
       "aborea": { ".read": "auth != null", ".write": "auth != null" }
     }
   }
   ```
4. **Build → Authentication → Jetzt starten → Anmeldemethode „Anonym“** aktivieren.
5. Authentication → **Einstellungen → Autorisierte Domains → Domain hinzufügen**: `holunder24.github.io`
6. Zahnrad ⚙ → **Projekteinstellungen** → unten „Meine Apps“ → Web-Symbol **</>** → Name `aborea` → registrieren. Den angezeigten `firebaseConfig`-Block kopieren.
7. In diesem Repo `firebase-config.js` öffnen (auf GitHub: Stift-Symbol) und `window.FIREBASE_CONFIG = null;` ersetzen durch `window.FIREBASE_CONFIG = { …kopierter Block… };` – wichtig: `databaseURL` muss mit drin sein. Committen.
8. Seite neu laden: oben rechts steht dann **● Live**.

Hinweis: Die PIN sperrt die Oberfläche. Wer sich mit Browser-Entwicklertools auskennt, könnte die Daten trotzdem auslesen – für eine Spielrunde unter Freunden reicht das.

Der `apiKey` ist kein Geheimnis (steht bei Web-Apps immer im Code). Geschützt wird über die Regeln oben. Jeder mit dem Link kann alles sehen und bearbeiten – macht ab und zu ein Backup (Spielleiter → Daten).

## Technik

Reines HTML/CSS/JavaScript ohne Build-Schritt. `js/data.js` = Startregeln, `js/store.js` = Speicher (Firebase oder localStorage), `js/app.js` = App.
