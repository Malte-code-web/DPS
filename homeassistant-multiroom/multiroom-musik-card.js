/* Multiroom-Musik-Karte (Prototyp) für Home Assistant + Music Assistant */
const SCHALL = 343; // m/s bei ca. 20 °C

/* Delay-Ausgleich für eine Hörposition.
   ms pro Lautsprecher = Laufzeitunterschied zum fernsten Lautsprecher.
   "versatz" = gemessene Geräte-Latenz in ms (positiv = Gerät hängt hinterher). */
function berechneDelays(raeume) {
  const mitAbstand = raeume.filter((r) => Number.isFinite(r.abstand));
  if (!mitAbstand.length) return [];
  const lauf = mitAbstand.map((r) => ({ ...r, lauf: (r.abstand / SCHALL) * 1000 + (r.versatz || 0) }));
  const max = Math.max(...lauf.map((r) => r.lauf));
  const min = Math.min(...lauf.map((r) => r.lauf));
  return lauf.map((r) => ({
    name: r.name,
    verzoegern: Math.round(max - r.lauf),
    airplay: Math.round(r.lauf - max),   // positiv = früher  -> Werte <= 0
    sendspin: Math.round(r.lauf - min),  // nur >= 0; höher = früher (Richtung testen!)
  }));
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/* Aus einer ID der Spotify-Integration einen Link machen, den Music Assistant abspielen soll. */
function spotifyLink(id) {
  let text = String(id ?? '');
  try { text = decodeURIComponent(text); } catch { /* unverändert lassen */ }
  const t = text.match(/spotify:(?:user:[^:]+:)?(playlist|album|artist|track|show|episode):([A-Za-z0-9]+)/);
  return t ? `https://open.spotify.com/${t[1]}/${t[2]}` : null;
}

/* Master: lautester Raum bekommt "ziel", die anderen bleiben im Verhältnis dazu. */
function masterLautstaerken(anteile, ziel) {
  return Object.fromEntries(Object.entries(anteile).map(([e, a]) => [e, Math.round(ziel * a * 100) / 100]));
}
function anteileAus(lautstaerken) {
  const max = Math.max(0, ...Object.values(lautstaerken));
  return Object.fromEntries(Object.entries(lautstaerken).map(([e, v]) => [e, max ? v / max : 1]));
}

/* Alle Partner eines Raums laut Paarliste (inklusive ihm selbst). */
function mitPartnern(paare, id) {
  return [...new Set([id, ...paare.filter((p) => p.includes(id)).flat()])];
}

/* Welche Schritte sind nötig, um ein Profil herzustellen? */
function profilSchritte(profil, zustaende) {
  const da = (id) => zustaende[id];
  const leiter = profil.leiter;
  if (!da(leiter)) return null;
  const soll = [...new Set([leiter, ...profil.mitglieder])].filter(da);
  const gruppe = zustaende[leiter].attributes.group_members || [];
  const fremdeGruppe = gruppe.length > 1 && gruppe[0] !== leiter; // Leiter hängt an jemand anderem
  const ist = fremdeGruppe ? [leiter] : [...new Set([leiter, ...gruppe])];
  return {
    loesen: [...(fremdeGruppe ? [leiter] : []), ...ist.filter((id) => !soll.includes(id))],
    verbinden: soll.filter((id) => !ist.includes(id)),
    lautstaerken: Object.entries(profil.lautstaerken).filter(([id]) => da(id)),
  };
}

const CSS = `
ha-card,.karte{display:block;padding:16px;background:var(--ha-card-background,#1c1c1e);
 color:var(--primary-text-color,#eee);border-radius:14px;font-family:system-ui,sans-serif}
button{font:inherit;color:inherit;background:var(--secondary-background-color,#2c2c2e);border:0;
 border-radius:10px;padding:9px 13px;cursor:pointer}
button.an{background:var(--primary-color,#1db954);color:#000}
h3{margin:18px 0 8px;font-size:14px;opacity:.7;font-weight:600}
.zeile{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.raum .zeile{flex-wrap:nowrap;min-width:0}
.raum{display:grid;grid-template-columns:minmax(0,170px) 1fr 42px;gap:10px;align-items:center;margin:6px 0}
.kacheln{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px}
.kacheln button{min-height:64px;text-align:left}
.kacheln img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:6px;display:block;margin-bottom:6px}
.jetzt{display:flex;gap:12px;align-items:center}
.jetzt img{width:64px;height:64px;border-radius:8px}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:5px;text-align:left}
input[type=number]{width:70px;background:transparent;color:inherit;border:1px solid #666;border-radius:6px;padding:4px}
input[type=range]{width:100%}
input[type=text],select{font:inherit;background:var(--secondary-background-color,#2c2c2e);color:inherit;border:1px solid #666;border-radius:8px;padding:8px}
.hinweis{font-size:12px;opacity:.65;margin:8px 0}.fehler{color:#ff6b6b;font-size:13px}
`;

class MultiroomMusikCard extends (globalThis.HTMLElement || class {}) {
  setConfig(config) {
    if (!config.raeume?.length) throw new Error('Bitte mindestens einen Raum unter "raeume" angeben.');
    this._config = config;
    this._tab = 'start';
    this._daten = { zuletzt: [], playlists: [] };
    this._fehler = '';
    this._pfad = [];
    this._eintraege = null;
    this._werte = this._ladeWerte();
    this._setup = { profile: [], paare: [], standard: null, auto: false };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('click', (e) => this._klick(e));
      this.shadowRoot.addEventListener('change', (e) => this._aenderung(e));
      this.shadowRoot.addEventListener('pointerdown', (e) => { this._zieht = e.target.type === 'range'; });
      for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => { this._zieht = false; });
    }
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._geladen) { this._geladen = true; this._ladeBibliothek(); this._bereit = this._ladeSetup(); }
    const stand = JSON.stringify(this._config.raeume.map((r) => hass.states[r.entity]));
    const fokus = ['number', 'text', 'select-one'].includes(this.shadowRoot.activeElement?.type);
    if (stand !== this._stand && !this._zieht && !fokus) { this._stand = stand; this._zeichne(); }
  }

  getCardSize() { return 10; }

  _ladeWerte() {
    let gespeichert = {};
    try { gespeichert = JSON.parse(localStorage.getItem('multiroom-delay')) || {}; } catch { /* leer */ }
    return Object.fromEntries(this._config.raeume.map((r) => [r.entity,
      { abstand: r.abstand ?? 2, versatz: r.versatz ?? 0, ...gespeichert[r.entity] }]));
  }

  /* Setup wird pro HA-Benutzer gespeichert und gilt so auf allen Geräten. */
  get _schluessel() { return this._config.setup_schluessel || 'multiroom-setup'; }

  async _ladeSetup() {
    try {
      const { value } = await this._hass.callWS({ type: 'frontend/get_user_data', key: this._schluessel });
      if (value) this._setup = { ...this._setup, ...value };
    } catch (e) {
      this._fehler = `Setup nicht geladen: ${e.message || e}`;
      this._setupGesperrt = true; // nichts überschreiben
    }
    this._zeichne();
  }

  async _speichere() {
    await this._bereit;
    if (this._setupGesperrt) { this._zeichne(); return; }
    try {
      await this._hass.callWS({ type: 'frontend/set_user_data', key: this._schluessel, value: this._setup });
    } catch (e) {
      this._fehler = `Setup nicht gespeichert: ${e.message || e}`;
    }
    this._zeichne();
  }

  _neuesProfil(name) {
    const leiter = this._aktiv?.entity;
    if (!name || !leiter) return;
    const s = this._hass.states;
    const profil = {
      name, leiter, mitglieder: [...this._gruppe()],
      lautstaerken: Object.fromEntries(this._config.raeume.filter((r) => s[r.entity])
        .map((r) => [r.entity, s[r.entity].attributes.volume_level || 0])),
    };
    this._setup.profile = [...this._setup.profile.filter((p) => p.name !== name), profil];
    this._setup.standard ||= name;
    this._speichere();
  }

  async _wendeAn(profil) {
    const schritte = profilSchritte(profil, this._hass.states);
    if (!schritte) { this._fehler = `Profil "${profil.name}": Hauptraum fehlt.`; this._zeichne(); return false; }
    this._leiter = profil.leiter;
    const aufrufe = [
      ...schritte.loesen.map((id) => ['unjoin', { entity_id: id }]),
      ...(schritte.verbinden.length ? [['join', { entity_id: profil.leiter, group_members: schritte.verbinden }]] : []),
      ...schritte.lautstaerken.map(([id, v]) => ['volume_set', { entity_id: id, volume_level: v }]),
    ];
    for (const [dienst, daten] of aufrufe) {
      await this._dienst('media_player', dienst, daten);
      if (this._fehler) return false;
    }
    this._zeichne();
    return true;
  }

  _setupAnsicht() {
    const { profile, paare, standard, auto } = this._setup;
    const name = (id) => this._config.raeume.find((r) => r.entity === id)?.name || id;
    const auswahl = (feld) => `<select id="${feld}" aria-label="${feld}">${this._config.raeume.map((r, i) =>
      `<option value="${esc(r.entity)}" ${feld === 'paar-b' && i === 1 ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>`;
    return `<h3>Aktuellen Stand als Grundeinstellung speichern</h3>
      <div class="zeile"><input type="text" id="profilname" placeholder="Name, z. B. Alltag" aria-label="Profilname">
      <button data-aktion="profil-neu">Speichern</button></div>
      <div class="hinweis">Merkt sich Hauptraum, ausgewählte Lautsprecher und jede Einzellautstärke. Gleicher Name überschreibt.</div>
      ${profile.map((p, i) => `<div class="zeile"><button data-aktion="profil-an" data-wert="${i}">▶ ${esc(p.name)}</button>
        <button data-aktion="profil-standard" data-wert="${i}" class="${p.name === standard ? 'an' : ''}">★ Standard</button>
        <button data-aktion="profil-weg" data-wert="${i}">Löschen</button></div>
        <div class="hinweis">Ausgabe: ${p.mitglieder.map((id) => `${esc(name(id))} ${Math.round((p.lautstaerken[id] || 0) * 100)} %`).join(', ')}</div>`).join('')}
      <div class="zeile"><button data-aktion="auto" class="${auto ? 'an' : ''}">${auto ? '✓ ' : ''}Standard automatisch beim Musikstart</button></div>
      <h3>Paare (gemeinsam zuschalten, gleiche Lautstärke)</h3>
      <div class="zeile">${auswahl('paar-a')}${auswahl('paar-b')}<button data-aktion="paar-neu">Paar anlegen</button></div>
      ${paare.map((p, i) => `<div class="zeile">${p.map((id) => esc(name(id))).join(' + ')}
        <button data-aktion="paar-weg" data-wert="${i}">Trennen</button></div>`).join('')}
      <div class="hinweis">Echtes Stereo (links/rechts) wird in der HEOS- bzw. Bose-App eingerichtet, nicht hier.</div>`;
  }

  async _ladeBibliothek() {
    try {
      let id = this._config.config_entry_id;
      if (!id) {
        const eintraege = await this._hass.callWS({ type: 'config_entries/get', domain: 'music_assistant' });
        id = eintraege[0]?.entry_id;
      }
      if (!id) throw new Error('Keine Music-Assistant-Instanz gefunden.');
      const hole = async (extra) => (await this._hass.callWS({
        type: 'call_service', domain: 'music_assistant', service: 'get_library', return_response: true,
        service_data: { config_entry_id: id, media_type: 'playlist', limit: 24, ...extra },
      })).response.items;
      this._daten.playlists = await hole({ order_by: 'name' });
      // order_by für "zuletzt gespielt" steht nicht in der HA-Doku -> Fehler tolerieren
      this._daten.zuletzt = await hole({ order_by: 'last_played_desc', limit: 8 }).catch(() => []);
    } catch (e) {
      this._fehler = `Bibliothek nicht geladen: ${e.message || e}`;
    }
    this._zeichne();
  }

  async _stoebere() {
    const ziel = this._pfad.at(-1);
    const anfrage = (this._anfrage = (this._anfrage || 0) + 1);
    this._eintraege = null;
    this._fehler = '';
    this._zeichne();
    let eintraege = [];
    try {
      eintraege = (await this._hass.callWS({
        type: 'media_player/browse_media', entity_id: this._config.spotify_entity,
        ...(ziel && { media_content_id: ziel.id, media_content_type: ziel.type }),
      })).children || [];
    } catch (e) {
      this._fehler = `Spotify nicht lesbar: ${e.message || e}`;
    }
    if (anfrage !== this._anfrage) return; // veraltete Antwort
    this._eintraege = eintraege;
    this._zeichne();
  }

  _spotify() {
    if (!this._config.spotify_entity) return '<div class="hinweis">In der Kartenkonfiguration "spotify_entity" eintragen.</div>';
    const zurueck = this._pfad.length
      ? `<div class="zeile"><button data-aktion="zurueck">← Zurück</button><b>${esc(this._pfad.at(-1).titel)}</b></div>` : '';
    if (!this._eintraege) return `<h3>Mein Spotify</h3>${zurueck}<div class="hinweis">Lädt …</div>`;
    return `<h3>Mein Spotify</h3>${zurueck}<div class="kacheln">${this._eintraege.map((k, i) =>
      `<button data-aktion="eintrag" data-wert="${i}">${k.thumbnail ? `<img src="${esc(k.thumbnail)}" alt="">` : ''}${esc(k.title)}
       ${k.can_play && spotifyLink(k.media_content_id) ? ' ▶' : ' ›'}</button>`).join('')}</div>`;
  }

  get _aktiv() {
    const s = this._hass.states;
    const vorhanden = this._config.raeume.filter((r) => s[r.entity]);
    return vorhanden.find((r) => r.entity === this._leiter) ||
      vorhanden.find((r) => s[r.entity].state === 'playing') || vorhanden[0];
  }

  _gruppe() {
    const leiter = this._aktiv?.entity;
    const mitglieder = this._hass.states[leiter]?.attributes.group_members;
    return new Set(mitglieder?.length ? mitglieder : [leiter]);
  }

  async _dienst(domain, dienst, daten) {
    try {
      this._fehler = '';
      await this._hass.callService(domain, dienst, daten);
    } catch (e) {
      this._fehler = `${domain}.${dienst}: ${e.message || e}`;
      this._zeichne();
    }
  }

  /* Lautstärken der Räume, die gerade zusammen spielen (0..1). */
  _gruppenLautstaerken() {
    const gruppe = this._gruppe();
    return Object.fromEntries(this._config.raeume
      .filter((r) => gruppe.has(r.entity) && this._hass.states[r.entity])
      .map((r) => [r.entity, this._hass.states[r.entity].attributes.volume_level || 0]));
  }

  async _master(ziel) {
    const jetzt = this._gruppenLautstaerken();
    const namen = Object.keys(jetzt).join();
    // Verhältnis merken, damit es nach "Master auf 0" nicht verloren geht
    if (Object.values(jetzt).some((v) => v > 0) || this._anteile?.namen !== namen) {
      this._anteile = { namen, werte: anteileAus(jetzt) };
    }
    for (const [entity_id, volume_level] of Object.entries(masterLautstaerken(this._anteile.werte, ziel))) {
      await this._dienst('media_player', 'volume_set', { entity_id, volume_level });
      if (this._fehler) break;
    }
  }

  async _spiele(uri, typ) {
    await this._bereit;
    const standard = this._setup.auto && this._setup.profile.find((p) => p.name === this._setup.standard);
    const still = !this._config.raeume.some((r) => this._hass.states[r.entity]?.state === 'playing');
    if (standard && still && !(await this._wendeAn(standard))) return;
    return this._dienst('music_assistant', 'play_media', {
      entity_id: this._aktiv.entity, media_id: uri, ...(typ && { media_type: typ }), enqueue: 'replace',
    });
  }

  _klick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const { aktion, wert, typ } = b.dataset;
    const leiter = this._aktiv?.entity;
    if (aktion === 'tab') {
      this._tab = wert;
      if (wert === 'ich' && this._config.spotify_entity) { this._pfad = []; this._stoebere(); } else this._zeichne();
    }
    if (aktion === 'zurueck') { this._pfad.pop(); this._stoebere(); }
    if (aktion === 'eintrag') {
      const k = this._eintraege[Number(wert)];
      const link = k.can_play && spotifyLink(k.media_content_id);
      if (link) this._spiele(link);
      else if (k.can_expand) {
        this._pfad.push({ id: k.media_content_id, type: k.media_content_type, titel: k.title });
        this._stoebere();
      }
    }
    if (aktion === 'spiele') this._spiele(wert, typ);
    if (aktion === 'player') this._dienst('media_player', wert, { entity_id: leiter });
    if (aktion === 'alle') {
      const dazu = this._config.raeume.map((r) => r.entity)
        .filter((id) => this._hass.states[id] && !this._gruppe().has(id));
      if (dazu.length) this._dienst('media_player', 'join', { entity_id: leiter, group_members: dazu });
    }
    if (aktion === 'stumm') {
      const ids = Object.keys(this._gruppenLautstaerken());
      const stumm = ids.every((id) => this._hass.states[id].attributes.is_volume_muted);
      for (const entity_id of ids) this._dienst('media_player', 'volume_mute', { entity_id, is_volume_muted: !stumm });
    }
    const profil = this._setup.profile[Number(wert)];
    if (aktion === 'profil-neu') this._neuesProfil(this.shadowRoot.getElementById('profilname').value.trim());
    if (aktion === 'profil-an') this._wendeAn(profil);
    if (aktion === 'profil-standard') { this._setup.standard = profil.name; this._speichere(); }
    if (aktion === 'profil-weg') {
      this._setup.profile = this._setup.profile.filter((p) => p !== profil);
      if (this._setup.standard === profil.name) this._setup.standard = null;
      this._speichere();
    }
    if (aktion === 'auto') { this._setup.auto = !this._setup.auto; this._speichere(); }
    if (aktion === 'paar-neu') {
      const paar = ['paar-a', 'paar-b'].map((id) => this.shadowRoot.getElementById(id).value);
      if (paar[0] !== paar[1]) { this._setup.paare.push(paar); this._speichere(); }
    }
    if (aktion === 'paar-weg') { this._setup.paare.splice(Number(wert), 1); this._speichere(); }
    if (aktion === 'leiter') { this._leiter = wert; this._zeichne(); }
    if (aktion === 'gruppe') {
      if (wert === leiter) return;
      const partner = mitPartnern(this._setup.paare, wert)
        .filter((id) => id !== leiter && this._hass.states[id]);
      const gruppe = this._gruppe();
      if (gruppe.has(wert)) {
        for (const id of partner.filter((x) => gruppe.has(x))) this._dienst('media_player', 'unjoin', { entity_id: id });
      } else {
        this._dienst('media_player', 'join', { entity_id: leiter, group_members: partner.filter((x) => !gruppe.has(x)) });
      }
    }
  }

  _aenderung(e) {
    const { entity, feld } = e.target.dataset;
    if (feld === 'master') { this._master(Number(e.target.value) / 100); return; }
    if (!entity) return;
    const zahl = Number(e.target.value);
    if (feld === 'lautstaerke') {
      for (const entity_id of mitPartnern(this._setup.paare, entity).filter((id) => this._hass.states[id])) {
        this._dienst('media_player', 'volume_set', { entity_id, volume_level: zahl / 100 });
      }
      return;
    }
    this._werte[entity][feld] = zahl;
    try { localStorage.setItem('multiroom-delay', JSON.stringify(this._werte)); } catch { /* privat */ }
    e.target.blur();
    this._zeichne();
  }

  _kacheln(liste, typ) {
    if (!liste?.length) return '<div class="hinweis">Noch nichts vorhanden.</div>';
    return `<div class="kacheln">${liste.map((i) => `<button data-aktion="spiele" data-wert="${esc(i.uri || i.url)}" data-typ="${typ}">
      ${i.image ? `<img src="${esc(i.image)}" alt="">` : ''}${esc(i.name)}</button>`).join('')}</div>`;
  }

  _inhalt() {
    const c = this._config;
    if (this._tab === 'start') {
      return `<h3>Meine Mixe</h3>${this._kacheln(c.mixe, 'playlist')}
        <h3>Zuletzt gehört</h3>${this._kacheln(this._daten.zuletzt, 'playlist')}
        <h3>Playlists</h3>${this._kacheln(this._daten.playlists, 'playlist')}`;
    }
    if (this._tab === 'setup') return this._setupAnsicht();
    if (this._tab === 'ich') return this._spotify();
    if (this._tab === 'dab') return `<h3>DAB+ Sender</h3>${this._kacheln(c.dab, 'radio')}`;
    const delays = berechneDelays(c.raeume.map((r) => ({ name: r.name, ...this._werte[r.entity] })));
    return `<h3>Delay-Ausgleich für deinen Hörplatz</h3>
      <table><tr><th>Raum</th><th>Abstand m</th><th>Versatz ms</th></tr>
      ${c.raeume.map((r) => `<tr><td>${esc(r.name)}</td>${['abstand', 'versatz'].map((f) =>
        `<td><input type="number" step="${f === 'abstand' ? 0.1 : 1}" data-entity="${esc(r.entity)}" data-feld="${f}" value="${this._werte[r.entity][f]}"></td>`).join('')}</tr>`).join('')}</table>
      <h3>In Music Assistant eintragen</h3>
      <table><tr><th>Raum</th><th>muss warten</th><th>AirPlay / Squeezelite</th><th>Sendspin</th></tr>
      ${delays.map((d) => `<tr><td>${esc(d.name)}</td><td>${d.verzoegern} ms</td><td>${d.airplay} ms</td><td>${d.sendspin} ms</td></tr>`).join('')}</table>
      <div class="hinweis">Die Karte rechnet nur, sie ändert nichts am Player. Sendspin-Richtung mit zwei Lautsprechern gegenhören.</div>`;
  }

  _zeichne() {
    if (!this._hass) return;
    const s = this._hass.states;
    const aktiv = this._aktiv;
    const st = s[aktiv?.entity];
    const a = st?.attributes || {};
    const gruppe = this._gruppe();
    const laut = this._gruppenLautstaerken();
    const master = Math.round(Math.max(0, ...Object.values(laut)) * 100);
    const stumm = Object.keys(laut).length > 0 && Object.keys(laut).every((id) => s[id].attributes.is_volume_muted);
    this.shadowRoot.innerHTML = `<style>${CSS}</style><ha-card class="karte">
      ${st ? `<div class="jetzt">${a.entity_picture ? `<img src="${esc(a.entity_picture)}" alt="">` : ''}
        <div><b>${esc(a.media_title || 'Nichts läuft')}</b><div class="hinweis">${a.media_artist ? esc(a.media_artist) + ' · ' : ''}Steuerung: ${esc(aktiv.name)}</div></div></div>
        <div class="zeile"><button data-aktion="player" data-wert="media_previous_track">⏮</button>
        <button data-aktion="player" data-wert="media_play_pause">${st.state === 'playing' ? '⏸' : '▶'}</button>
        <button data-aktion="player" data-wert="media_next_track">⏭</button></div>`
        : '<div class="fehler">Keine der konfigurierten Entitäten gefunden.</div>'}
      <h3>Master (alle Räume mit ✓)</h3>
      <div class="raum master"><div class="zeile">
        <button data-aktion="stumm" class="${stumm ? 'an' : ''}">${stumm ? 'Stumm an' : 'Stumm'}</button>
        <button data-aktion="alle">Alle Räume</button></div>
        <input type="range" aria-label="Master" min="0" max="100" value="${master}" data-feld="master"><span>${master}%</span></div>
      <h3>Räume (Name = Steuerung, ＋ = mitspielen)</h3>
      ${this._config.raeume.map((r) => {
        const z = s[r.entity];
        if (!z) return `<div class="fehler">${esc(r.entity)} fehlt</div>`;
        const vol = Math.round((z.attributes.volume_level || 0) * 100);
        return `<div class="raum"><div class="zeile">
          <button data-aktion="gruppe" data-wert="${esc(r.entity)}" class="${gruppe.has(r.entity) ? 'an' : ''}">${gruppe.has(r.entity) ? '✓' : '＋'}</button>
          <button data-aktion="leiter" data-wert="${esc(r.entity)}">${esc(r.name)}</button></div>
          <input type="range" min="0" max="100" value="${vol}" data-entity="${esc(r.entity)}" data-feld="lautstaerke"><span>${vol}%</span></div>`;
      }).join('')}
      <h3></h3><div class="zeile">${[['start', 'Spotify Start'], ['ich', 'Mein Spotify'], ['dab', 'DAB+'], ['delay', 'Delay'], ['setup', 'Setup']].map(([k, t]) =>
        `<button data-aktion="tab" data-wert="${k}" class="${this._tab === k ? 'an' : ''}">${t}</button>`).join('')}</div>
      ${this._inhalt()}
      ${this._fehler ? `<div class="fehler">${esc(this._fehler)}</div>` : ''}
    </ha-card>`;
  }
}

if (globalThis.customElements && !customElements.get('multiroom-musik-card')) {
  customElements.define('multiroom-musik-card', MultiroomMusikCard);
}
if (typeof module !== 'undefined') module.exports = { berechneDelays, spotifyLink, masterLautstaerken, anteileAus, mitPartnern, profilSchritte };
