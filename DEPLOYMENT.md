# DartVision auf Vercel

## Import vom Handy

1. Auf GitHub den Branch mit DartVision in den gewünschten Produktionsbranch übernehmen, falls er dort noch fehlt. Auf vercel.com **Add New → Project** öffnen und das Repository **Riven91/Dartvision** importieren.
2. Projektwurzel im Stamm lassen, Vite wählen und die Vorgaben aus `vercel.json` prüfen. Installationsbefehl `npm ci`, Build `npm run build`, Ausgabe `dist`. Node.js 24 verwenden. Es sind keine Umgebungsvariablen nötig.
3. **Deploy** wählen, die ausgegebene HTTPS-Adresse direkt in Chrome öffnen und unter **Einstellungen** auf **Offline bereit** warten. Im Chrome-Menü **Zum Startbildschirm hinzufügen** und anschließend **Installieren** wählen.

## Betrieb

Eine geschützte Vorschau kann beim ersten Aufruf eine Vercel-Anmeldung verlangen. Der Zugriff auf Kamera und Wake Lock erfordert einen sicheren Ursprung. Kamera im eigenen Tab erlauben. Eingebettete Vorschaufenster können den Zugriff einschränken.

Bei der Bereitstellung wird das WASM-Modul direkt mit `/opencv.js` ausgeliefert. Der Worker, beide Schriften, Icons, Manifest, App und OpenCV gehören zum versionsgebundenen Cache. Der Status in den Einstellungen wird vom aktiven Service Worker aus den tatsächlich vorhandenen Cache-Einträgen ermittelt. Erst nach vollständigem Download offline gehen. Bei einem Fehler Netzwerkverbindung und freien Speicher prüfen und die Seite online neu öffnen.

Bei Updates bleibt der bisherige Worker während der Partie aktiv. Ein wartendes Update kann in den Einstellungen angewendet werden. Beim Schließen aller Tabs kann der Browser es regulär aktivieren. Spielstände bleiben bei gleicher HTTPS-Domain erhalten. Preview-Adressen haben jeweils einen eigenen Browser-Speicher.

Die automatisch generierte Datei `dist/sw.js` kommt aus `scripts/cache.mjs` und `scripts/worker.js`. Der Entwicklungsserver installiert keinen Service Worker. Für Offline-Prüfungen den Produktionsbuild verwenden.
