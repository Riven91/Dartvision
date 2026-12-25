# DartVision

DartVision ist eine deutschsprachige Dartanzeige für Chrome auf Android. Sie läuft als statische PWA über HTTPS. Die Kamera ist optional. Spielstände, Profile und Statistiken bleiben in diesem Browser auf diesem Gerät. Die App sendet keine Bilder an einen Server.

## Mit dem Smartphone spielen

1. **Neues Spiel** öffnen, Punkte, Regeln und Namen festlegen, dann **Spiel starten**. Voreingestellt sind 501, Straight In, Double Out, zwei Spieler und ein Gewinnleg.
2. **Ohne Kamera spielen** wählen. Über die Felder, die antippbare Scheibe oder die Aufnahmesumme buchen. Der Ringfaktor geht nach jedem Wurf auf Single zurück. Im Summenmodus die tatsächlich geworfene Anzahl wählen. Für einen Checkout zusätzlich das letzte Feld bestätigen. Bei Double In nur ab dem ersten gültigen Doppel erzielte Punkte eingeben.
3. Der Stift korrigiert die letzte Buchung. Der gebogene Pfeil nimmt die letzte Aktion zurück, auch nach Bust, Spielerwechsel oder Sieg. Nach drei Darts, Bust oder einem gewonnenen Leg wechselt der Spieler automatisch. **Nächster Spieler** beendet eine Aufnahme vorzeitig.
4. Über das Haus zur Startseite wechseln. **Spiel fortsetzen** stellt das Spiel auch nach einem Neuladen wieder her. Ein neues Spiel ersetzt eine offene Partie erst nach Rückfrage. Freies Training zählt für den ersten Spielernamen hoch und wird im Spielmenü beendet.

## Kamera und Kalibrierung

* Das Handy abseits des Wurfbereichs starr befestigen. Die Scheibe gleichmäßig ausleuchten, Spiegelungen vermeiden und den äußeren Doppelring ganz im Bild lassen. Eine leicht seitliche Perspektive hilft, den Schaft zu sehen. Bei extremen Winkeln verdecken Darts ihre Spitze gegenseitig.
* Unter **Kamera einrichten** den Zugriff erlauben. Die rückseitige Hauptkamera wählen, falls Chrome eine andere Kamera verwendet. Nur vom Gerät gemeldete Regler erscheinen. Die Auflösung unter dem Video ist die tatsächlich gelieferte Bildgröße.
* Eine leere, scharfe Scheibe aufnehmen. Nacheinander die Grenzen 20/1, 6/10, 3/19 und 11/14 außen am Doppelring markieren. Danach die Bullmitte setzen. Lupe, Ziehen und Pfeiltasten helfen bei der Präzision. Bei Bedarf weitere Grenzen ergänzen.
* Bei **Kalibrierung prüfen** müssen alle virtuellen Ringe und Speichen auf den Drähten liegen. Die entzerrte Ansicht und den Livebildvergleich prüfen. Bei Abweichung die Punkte korrigieren oder neu aufnehmen. Der Reprojektionsfehler misst die geometrische Konsistenz der Punkte einschließlich der unabhängigen Bullkontrolle. Er garantiert keine Trefferpräzision.
* Bei einem neuen Stream **Gespeicherte Position prüfen** verwenden. Übereinstimmung nur bei unveränderter Position bestätigen. Nach Umstellen, Zoomänderung, Wechsel der Kamera, Orientierung, Auflösung oder Scheibe erneut prüfen. Bei Softdart zuerst die sechs tatsächlichen Radien in den Einstellungen eintragen. Die Startwerte sind Beispiele.
* **Praxistest starten** und vor jedem Dart auf **Wurfbereit** warten. Das tatsächliche Feld bestätigen oder korrigieren. Übersehene Darts und Falschauslösungen gesondert angeben. Nach jeweils drei Würfen die Scheibe leeren und auf die automatische Freigabe warten. **Scheibe ist frei** nur bei wirklich leerer Scheibe verwenden.
* Nach mindestens vier vollständigen Aufnahmen, mindestens 90 % richtigen Feldvorschlägen und null Falschauslösungen lässt sich die Automatik ausdrücklich einschalten. Das ist eine praktische Freigaberegel für den jeweiligen Aufbau. Die Quote zählt richtige Vorschläge geteilt durch alle geworfenen Testdarts einschließlich der übersehenen. Ein kleiner Test liefert keine verlässliche allgemeine Trefferquote.
* Im Spiel über die Schaltfläche für den aktuellen Erfassungsmodus wechseln. Im assistierten Modus den eingefrorenen Vorschlag kontrollieren. Für unklare Bilder die Spitze selbst markieren oder das Feld eingeben. Fehlt ein Vorschlag, **Treffer im Bild markieren** oder **Manuell eingeben** verwenden. Kontrollieren, dass die Aufnahme abgeschlossen ist, bevor Darts entfernt werden.

## Galaxy A16

Mit **Assistiert**, Leistungsprofil **Automatisch**, Empfindlichkeit 1, Stabilisierungszeit 480 ms, Annahmeschwelle 87 und ausgeschalteter Diagnose beginnen. Zuerst 1× Zoom nutzen. Bei thermischer Belastung das Energiesparprofil wählen. Die Vorschau und Analyse laufen mit unterschiedlichen Bildraten. Die Diagnose zeigt die gemessene Verarbeitung im Worker und die Analysefrequenz. Es gibt keine Messung auf einem physischen A16 in diesem Repository.

## Technik und Grenzen

* React und TypeScript im Strict-Modus. Die Regelengine in `src/game.ts` rekonstruiert den Zustand aus Ereignissen mit IDs. Bei Bust zählt die Aufnahme null Punkte. Die tatsächlich erfassten Darts bleiben im Nenner des Drei-Dart-Averages. Die Checkoutquote bezieht sich auf Darts mit einer legalen Ein-Dart-Chance. Bei Summeneingaben fehlen Einzelwurfdetails und die Quote entfällt. 100+ und 140+ sind inklusive höhere Aufnahmen.
* Die Homographie projiziert von der Scheibenebene ins normierte Kamerabild. Nur der vermutete Eintrittspunkt wird zurückprojiziert. Die 20 liegt bei 0°, ihre Grenze zur 1 bei 9°. Die Geometrie verwendet Millimeter und den Uhrzeigersinn. Direkt auf einem Draht gibt es eine deterministische Zuordnung für manuelle Eingaben. Die Automatik sperrt Kandidaten unter 2,5 mm Grenzabstand.
* Der Worker analysiert einen Ausschnitt der Kamera in zwei Auflösungen. Er registriert leichte Verschiebungen, prüft Helligkeit und Bewegung, mittelt drei stabile Frames und extrahiert Komponenten aus lokal normalisierten Differenzen. PCA, Form, Breiten beider Enden und zeitlicher Vergleich liefern einen Spitzenvorschlag. OpenCV.js 4.12 mit integriertem WASM führt die Morphologie aus, andernfalls arbeitet die TypeScript-Variante. Eine lokale Anpassung des UMD-Laders steht in `vite.config.ts`.
* Die Erkennungsqualität ist ein heuristischer Wert von 0 bis 100. Unter 50 muss die Position vom Spieler angegeben werden. Darüber wird assistiert bestätigt. Die Automatik setzt eine freigegebene Kalibrierung und eine ausreichende Qualität voraus. Verdeckte Spitzen, kurze Projektionen, Schatten, reflektierende Drähte, Bouncer und dicht gruppierte Darts können Fehlentscheidungen oder ausbleibende Vorschläge verursachen. Vor dem nächsten Dart die Bereitschaft abwarten.
* Speichermedium ist localStorage. Private Tabs, Löschen der Websitedaten oder ein Wechsel der Domain können den Zugriff auf gespeicherte Spiele beenden. Unter Einstellungen lassen sich alle persönlichen App-Daten löschen. Der Offline-Cache enthält nur statische Programmdateien. Sprachstimme, Wake Lock, Fokus, Zoom und Belichtung hängen von Android und Chrome ab. Für Offline-Ansagen eine lokale deutsche Stimme installieren.

## Entwicklung

Node.js 22.12+ oder 24 und npm verwenden.

```sh
npm ci
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
npm run e2e
npm run preview
```

Playwright nutzt vorhandenes Chromium unter /usr/bin/chromium oder den mit `npx playwright install chromium` installierten Browser. Die E2E-Suite startet ihre eigene Vorschau auf Port 4173. Die Kamera-Tests verwenden ausschließlich synthetische Bildfolgen und im Browser erzeugte Teststreams. Das Startbild ist eine generierte Illustration. Es dient weder als Kalibrierung noch als Testmaterial. Die Lizenzhinweise der ausgelieferten Bibliotheken und Schriften stehen in `public/lizenzen.txt`.

[Deployment und Installation](DEPLOYMENT.md)
