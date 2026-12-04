# Änderungen

## 1.2.0

- Lokale Regie erstellt aus der Filmidee einen bearbeitbaren Szenenplan mit automatischen Schnitten. Die Freigabe startet das Rendering.
- Motivbilder, Stilbeispiele und Bewegungsvorlagen haben eigene Eingaben. Format, Bildrate und Auflösung sind einstellbar.
- Der Modellstatus und laufende Aufträge sind im Webstudio sichtbar. Eine vorbereitete WanGP-Sitzung wird für weitere Aufträge wiederverwendet.
- Neuer Windows-Installer Webstudio.exe und optionaler Hintergrundstart bei der Benutzeranmeldung.

## 0.2.3-preview

- Behebt `ImportError: Module use of python312.dll conflicts with this version of Python` beim Start des Vorschau-Workers aus der Windows-EXE.
- Die separate KI-Python-Umgebung startet isoliert, mit eigenem Modulpfad und UTF-8-Ausgabe. Dateien aus dem temporären Installer-Verzeichnis werden nicht mehr als KI-Module geladen.
- Bereinigt geerbte Suchpfade und setzt beim Start die Windows-DLL-Suche vorübergehend zurück; danach wird der Zustand der Oberfläche wiederhergestellt.
- Neue Regressionstests für kollidierende Module und einen echten Start aus einer Python-3.12-Windows-EXE in eine Python-3.11-KI-Umgebung, ohne Videoberechnung.

## 0.2.2-preview

- Episodenregie mit dynamischer Szenenanzahl, eigenen Start-/Schlussbildern, Anweisungen, Sprache, Geräuschen und Dauer je Szene; Szenen lassen sich umordnen.
- Gesamtlänge auf Szenen verteilen, beispielsweise 30 Sekunden auf fünf Kameraeinstellungen.
- Charakterbibliothek mit Referenzbild und optionalen wiederkehrenden Merkmalen. Kein zusätzliches Training und keine Garantie identischer Figuren.
- Episodenvorlagen lokal speichern, später laden und als neue Folge weiterverwenden.
- Vorhandene Videos importieren, Ausschnitte wiederverwenden und Standbilder als neue Referenzen übernehmen.
- Einheitliche Ausgabe nach Bildformat, 480p/720p/1080p, FPS und MP4/WebM; Bildzahl und Länge werden beim Export angepasst.
- Grobe RGB-Zwischenbilder aus der laufenden WanGP-Berechnung ohne neue Modelle; fertige Szenen sofort ansehen und speichern.
- Abbrechen beendet den eigenen Render-/Exportprozess einschließlich Unterprozessen; bereits fertige Szenen bleiben erhalten.
- Videomodell und Textencoder bleiben auf dem Stand der 0.2.1-Version.

## 0.2.1-preview

- Direkte Szenenbeschreibung standardmäßig aktiv; bisherige Stil- und Kleidungsvorgaben sind optional.
- Vorschau des an WanGP übergebenen Textes mit derselben Logik wie bei der Videoerstellung.
- Neue Aufträge speichern den tatsächlich übergebenen Text und zeigen ihn in der Oberfläche an.
- Separat eingegebene Sprache und Geräusche werden nachvollziehbar ergänzt.
- Mehrzeilige Beschreibungen werden als ein Prompt übergeben; keine automatische Prompt-Umschreibung durch ein zusätzliches Sprachmodell.

## 0.2.0-preview

- Frei eingebbare Videolänge in ganzen Sekunden ab 1 statt fester Auswahl.
- Automatische Fortsetzung längerer Videos in überlappenden Abschnitten mit begrenzter Fenstergröße.
- Mehr Platz für längere Sprechtexte.
- Automatische Updateprüfung beim Start und alle sechs Stunden sowie manuelle Prüfung unter Hilfe.
- Signierte Update-Manifeste (Ed25519), SHA-256-Prüfung, feste Downloadadressen und erlaubte Programmdateien.
- Installation erst ohne laufenden Auftrag, automatischer Neustart mit Startprüfung und Wiederherstellung bei Fehlern.
- Erhalt der lokalen Einstellungen, Bilder, Videos und KI-Dateien bei Updates.

## 0.1.0-preview

- Einfaches lokales Frontend mit einem Startbild und optionalem Schlussbild.
- Szenenbeschreibung, optional deutscher Sprechtext und Geräusche.
- Videos mit 4, 8 oder 12 Sekunden; automatische Bildausrichtung und feste Modellvorgaben.
- Fortschrittsanzeige, Abbrechen, Vorschau, Download und lokale Videohistorie.
- Wiederherstellung von Eingaben nach dem Neuladen.
- Windows-Installer mit Desktop- und Startmenüverknüpfung.
- Automatische lokale Einrichtung mit festen Modellrevisionen, Prüfsummen und fortsetzbaren Downloads.
- Offline-Berechnung mit WanGP / LTX-2.3; Dateien bleiben auf dem eigenen PC.

Dies ist eine Vorschau. Geprüft auf RTX 3060 Ti mit 8 GB Grafikspeicher und 64 GB Arbeitsspeicher. Identität, genaue Worte, Lippenbewegungen und Prompttreue sind nicht garantiert. Eine vollständige Ersteinrichtung auf einem separaten sauberen Windows-PC steht noch aus.
