# Auf eigene Geräte anpassen (auch mit einer KI)

Diesen ganzen Ordner (oder ZIP) an die KI geben, dazu diesen Auftrag:

> Passe diese Home-Assistant-Dateien an meine Geräte an. Lies zuerst README.md und ANPASSEN.md.
> Frag mich nach allem, was fehlt, und erfinde keine Entitätsnamen.
> Meine Lautsprecher (Raum, Marke, Modell, entity_id aus Music Assistant): …
> Meine Radiosender (Name, Stream-URL): …
> Meine Playlists (Name, Spotify-Link): …

## Was angepasst werden muss
- `dashboard.yaml`: `raeume`, `spotify_entity`, `radio`, `mixe`, `feedback_repo` (eigenes Repo oder Zeile löschen)
- `multiroom_start.yaml`: je Raum ein `input_boolean` und ein `input_number`; die Liste `raeume`
  **und** die Auslöser der Automation. Die Namen müssen zu `bevorzugt`/`start` in `dashboard.yaml` passen.
- `multiroom_update.yaml` (optional): die URL auf das eigene Repo setzen oder die Datei weglassen.
- Die Karte `multiroom-musik-card.js` muss normalerweise nicht geändert werden. Drei Spalten sind für drei Geräte
  ausgelegt, weitere rutschen in die nächste Zeile.

## Voraussetzungen
Home Assistant, Music Assistant mit HA-Integration, für "Mein Spotify" die Spotify-Integration (Premium).

## Nicht weitergeben
Client Secret, Tokens, Passwörter, `secrets.yaml`.
