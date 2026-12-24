# Multiroom-Musik für Home Assistant (Prototyp)

Gehört nicht zur DPS-App; eigenständiger Ordner.

## Design
Aufgebaut wie das bisherige HiFiControl-Panel. Für das Wandtablet die Karte in einer Ansicht vom Typ "Panel (1 Karte)" verwenden.
Die Balken neben dem Titel sind Deko und messen kein Audio. Ohne `bild:` zeigt jedes Gerät eine Strichzeichnung.

## Ausprobieren ohne Home Assistant
`demo.html` im Browser öffnen (liegt neben der JS-Datei).

## Einbau
1. Music Assistant (Server) und die HA-Integration "Music Assistant" einrichten, Spotify als Quelle hinzufügen (Premium nötig).
2. `multiroom-musik-card.js` nach `/config/www/` kopieren.
3. Einstellungen → Dashboards → ⋮ → Ressourcen: `/local/multiroom-musik-card.js`, Typ JavaScript-Modul.
4. Karte manuell hinzufügen, Inhalt aus `dashboard.yaml`, eigene Entitäten eintragen.
   Es müssen die von **Music Assistant** erzeugten `media_player`-Entitäten sein.

## "Mein Spotify" (offizielle Integration)
1. Im [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) "Create app" (braucht Premium).
2. Redirect URI: `https://my.home-assistant.io/redirect/oauth`, API: "Web API".
3. In HA: Einstellungen → Geräte & Dienste → Integration "Spotify", Client ID und Secret eintragen, mit deinem Konto anmelden.
4. Die entstandene `media_player.spotify_…`-Entität als `spotify_entity` in die Karte eintragen.

Der Reiter zeigt, was die Integration liefert (u. a. Playlists, Alben, zuletzt gespielt, Top-Titel). Daily Mix und "Made for you" sind nicht dabei.
Client Secret nur in HA eingeben, nie in die Karten-Konfiguration.

## Master
Der Master regelt alle Räume mit ✓: der lauteste bekommt den Master-Wert, die übrigen bleiben im Verhältnis.
"Alle Räume" gruppiert alles (klappt nur, wenn die Geräte zusammen gruppiert werden können), "Stumm" schaltet die Gruppe stumm.

## Startwerte und Paare
1. In `configuration.yaml`: `homeassistant:` → `packages: !include_dir_named packages`
2. `multiroom_start.yaml` nach `/config/packages/` kopieren, Entitäten anpassen, HA neu starten.
3. Im Reiter "Setup" Startlautstärken einstellen und die bevorzugten Lautsprecher mit ★ markieren.

Verhalten:
- Start nach Stopp/Aus auf einem ★-Lautsprecher: alle ★ werden gruppiert und auf ihre Startwerte gesetzt, andere Mitglieder gelöst.
- Start auf einem anderen Lautsprecher: nur dessen Startwert wird gesetzt.
- Pause → Weiter, Titelwechsel oder Start während woanders Musik läuft: keine Änderung.
- Wirkt unabhängig davon, ob du per Karte, Spotify-App oder Sprache startest. Am Anfang kann kurz die alte Lautstärke zu hören sein.
- Ob ein Stopp am Gerät als "idle"/"off" (nicht "paused") ankommt, hängt vom Gerät ab: unter Entwicklerwerkzeuge → Zustände prüfen.

Paare werden in der Karte zusammen zugeschaltet und bekommen beim Einzelregler dieselbe Lautstärke. Es ist keine Stereo-Kopplung.

## Feedback
Reiter "Feedback": Text eingeben, das vorausgefüllte GitHub-Issue bestätigen (GitHub-Login nötig).
Änderungen kommen nicht von selbst ins Home Assistant: danach die neue `multiroom-musik-card.js` kopieren
und in den Dashboard-Ressourcen z. B. `?v=2` anhängen, damit der Browser sie neu lädt.

## Automatisch von GitHub laden
1. `multiroom_update.yaml` nach `/config/packages/`, `multiroom-loader.js` nach `/config/www/` kopieren.
2. Dashboard-Ressourcen: den Eintrag der Karte durch `/local/multiroom-loader.js` (JavaScript-Modul) ersetzen.
3. HA neu starten. Sofort aktualisieren: Aktion `shell_command.multiroom_karte_holen` ausführen, dann die Seite neu laden.

Aktualisiert wird nur die Karte. Änderungen an der Start-Automation werden von Hand übernommen.
Bei privatem Repo funktioniert dieser Download ohne Token nicht.

## Denon und Bose
- **Denon (HEOS):** MA hat einen HEOS-Player; HEOS-Geräte untereinander laufen synchron. Eine Delay-Einstellung nennt die Doku dort nicht.
- **Bose SoundTouch:** MA hat einen eigenen Player (Stand Doku: Alpha), Gruppen über SoundTouch-Zonen. Neuere Bose-Geräte erscheinen ggf. über AirPlay oder Cast.
- **Denon zusammen mit Bose:** Über die herstellereigenen Gruppen nicht zu erwarten. Weg: beide in MA als **AirPlay**-Player nutzen (sofern das Modell AirPlay kann), dann gibt es auch die Delay-Korrektur.

## Spotify "Start" und Mixe
Music Assistant liefert laut Doku **keine** personalisierten Mixe oder Empfehlungen von Spotify.
"Spotify Start" ist deshalb nachgebaut: deine Mixe als feste Links, dazu zuletzt gespielte und eigene Playlists aus MA.

**Zuerst testen:** ob MA einen Mix-Link wirklich abspielt. Das ist nicht belegt.
Falls nicht: in MA das Plugin "Spotify Connect" aktivieren und die Mixe aus der Spotify-App
(mit der echten Startseite) auf den Lautsprecher schicken.

## DAB+
Annahme: RTL-SDR-Stick und `welle-cli` (welle.io) auf einem Rechner im Netz:

    welle-cli -c 5C -w 7979

Die Stream-URL pro Sender (`/mp3/<SID>`) zeigt die Weboberfläche unter `http://<host>:7979`; das Pfadformat kann je nach Version abweichen.
Ein Stick empfängt nur **ein Ensemble (Kanal) gleichzeitig**. Ein Kanalwechsel ist in dieser Karte nicht eingebaut.
Jede andere Stream-URL funktioniert in der Liste genauso.

## Delay
- Schall braucht rund 2,9 ms pro Meter. 7 m Unterschied sind etwa 20 ms.
- Sinnvoll nur, wenn man die Lautsprecher vom selben Hörplatz gleichzeitig hört.
- Geräte-Latenz (Verstärker, TV, Cast) kann deutlich größer sein. Diesen Wert im Feld "Versatz" eintragen (positiv = hängt hinterher).
- Die Werte trägt man von Hand in MA in den Player-Einstellungen ein:
  "Audio synchronization delay correction" (AirPlay/Squeezelite, ±500 ms, positiv = früher) bzw.
  "Static playback delay (ms)" (Sendspin, 0–5000 ms; Richtung in der Doku nicht eindeutig).
- Versatz bei Korrektur 0 messen. Sonst die gerechneten Werte zur vorhandenen Korrektur addieren.
- Abstände/Versatz aus der Karte werden pro Browser gespeichert, nicht in Home Assistant.

## Nachträglich ausbauen
Suche (`music_assistant.search`), Warteschlange (`get_queue`), DAB-Kanalwechsel, Delay-Profile für mehrere Hörplätze.
