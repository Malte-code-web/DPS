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

/* Vorausgefülltes GitHub-Issue. Abgeschickt wird erst dort durch den Nutzer, ohne Token in der Karte. */
function feedbackLink(repo, text) {
  const titel = `Multiroom-Feedback: ${text.split('\n')[0].slice(0, 60)}`;
  return `https://github.com/${repo}/issues/new?${new URLSearchParams({ title: titel, body: text.slice(0, 4000) })}`;
}

const CSS = `
:host{display:block}
ha-card,.karte{display:block;padding:14px;color:#e8f1ff;border-radius:14px;font-family:Roboto,system-ui,sans-serif;
 background:linear-gradient(160deg,#131b2b,#0c111d);container-type:inline-size}
button,select,input[type=text],textarea{font:inherit;color:inherit;background:#172033;border:1px solid #9fc4ee66;border-radius:8px;padding:9px 13px}
button{cursor:pointer}button.an{background:#3a4a63;border-color:#cfe6ff}
button:focus-visible{outline:2px solid #6ff0ff}
h1{margin:2px 0 12px;text-align:center;font-size:19px;letter-spacing:.55em;font-weight:700}
h3{margin:16px 0 8px;font-size:13px;letter-spacing:.06em;text-transform:uppercase}
.rahmen{border:1px solid #bcd9ff99;border-radius:10px;padding:10px 12px;margin-bottom:10px;background:#111a2b}
.gesamt{text-align:center;font-size:12px}.regler{display:flex;gap:10px;align-items:center;font-size:15px}
input[type=range]{width:100%;accent-color:#e8f1ff}
.rund{width:38px;height:38px;flex:none;border-radius:50%;padding:0;font-size:20px;line-height:1}
.jetzt{box-shadow:0 0 10px #8fd8ff88,inset 0 0 12px #8fd8ff33;font-family:'Roboto Mono',ui-monospace,monospace;color:#8ff4ff}
.jetzt .kopf{display:flex;justify-content:space-between;gap:12px;align-items:flex-end}
.quelle{font-size:11px;text-transform:uppercase}.titel{font-size:22px;font-weight:700;margin:3px 0}.kuenstler{font-size:12px}
.balken{display:flex;gap:2px;align-items:flex-end;height:34px}
.balken i{width:4px;height:4px;background:#6ff0ff}
.spielt .balken i{animation:puls .9s ease-in-out infinite alternate}
@keyframes puls{to{height:34px}}
@media (prefers-reduced-motion:reduce){.spielt .balken i{animation:none;height:18px}}
.vier{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:8px}.vier button{color:#e8f1ff;padding:5px}
.geraete,.gruppe{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:10px}
.geraet{margin:0;position:relative}.marke{font-weight:700;font-size:16px}.modell{font-size:11px;opacity:.8}
.ecke{position:absolute;top:8px;right:8px;width:30px;height:30px;border-radius:50%;padding:0;font-size:13px}
.mitte{display:flex;justify-content:space-around;align-items:center;margin:8px 0}
.bild{background:none;border:0;padding:0;width:48%}.bild img,.bild svg{width:100%;max-height:70px;object-fit:contain}
.knopf{width:66px;height:66px;border-radius:50%;display:grid;place-items:center;font-weight:700;
 background:radial-gradient(circle,#31425f 55%,transparent 57%),conic-gradient(from 225deg,#eef6ff calc(var(--v)*.75%),#3b465c 0 75%,transparent 0)}
.unten{display:flex;justify-content:space-between;align-items:center;font-size:11px}
.spalten{display:grid;grid-template-columns:1fr 1fr;gap:14px}.spalten h3{margin-top:4px}
.sp h3{color:#2fe070}
.kacheln{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.kacheln button{min-height:52px;font-weight:700;font-size:13px;overflow:hidden;text-overflow:ellipsis}
.kacheln small{display:block;font-size:9px;font-weight:400;opacity:.65}.sp small{color:#2fe070;opacity:1}
.kacheln img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:6px;display:block;margin-bottom:6px}
.kacheln select{min-width:0}
.zeile{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0}
.raum{display:grid;grid-template-columns:minmax(0,200px) 1fr 44px;gap:10px;align-items:center;margin:6px 0}
.nav{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-top:14px;border-top:1px solid #9fc4ee33;padding-top:10px}
.nav button{font-size:12px;padding:6px 11px}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:5px;text-align:left}
input[type=number]{width:70px;background:transparent;color:inherit;border:1px solid #666;border-radius:6px;padding:4px}
textarea{width:100%;box-sizing:border-box;min-height:90px;margin-bottom:8px}
.hinweis{font-size:12px;opacity:.65;margin:8px 0}.fehler{color:#ff8a8a;font-size:13px;margin:6px 0}
@container (max-width:620px){.geraete,.spalten{grid-template-columns:1fr}h1{letter-spacing:.3em}}
`;

const STATUS = { playing: 'Wiedergabe', paused: 'Pause', idle: 'Leerlauf', on: 'Ein', off: 'Aus', standby: 'Standby', unavailable: 'Nicht erreichbar' };
const SYMBOL = {
  avr: '<rect x="4" y="14" width="112" height="38" rx="3"/><circle cx="20" cy="33" r="8"/><circle cx="100" cy="33" r="8"/><rect x="38" y="22" width="44" height="10"/><path d="M38 42h44M14 56h10M96 56h10"/>',
  lautsprecher: '<rect x="14" y="8" width="92" height="52" rx="10"/><path d="M14 18h92M52 13h16"/>',
  soundtouch: '<rect x="14" y="8" width="92" height="52" rx="6"/><rect x="50" y="8" width="20" height="52"/><path d="M55 20h10M55 48h10"/>',
};
const symbol = (art) => `<svg viewBox="0 0 120 64" fill="none" stroke="#9fb6d8" stroke-width="2" aria-hidden="true">${SYMBOL[art] || SYMBOL.lautsprecher}</svg>`;
const BALKEN = Array.from({ length: 36 }, (_, i) => `<i style="animation-delay:-${(i * 37 % 90) / 100}s"></i>`).join('');

class MultiroomMusikCard extends (globalThis.HTMLElement || class {}) {
  setConfig(config) {
    if (!config.raeume?.length) throw new Error('Bitte mindestens einen Raum unter "raeume" angeben.');
    this._config = config;
    this._tab = 'steuerung';
    this._auswahl = {};
    this._daten = { zuletzt: [], playlists: [] };
    this._fehler = '';
    this._pfad = [];
    this._eintraege = null;
    this._werte = this._ladeWerte();
    this._setup = { paare: [] };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('click', (e) => this._klick(e));
      this.shadowRoot.addEventListener('input', (e) => { if (e.target.id === 'feedback') this._entwurf = e.target.value; });
      this.shadowRoot.addEventListener('change', (e) => this._aenderung(e));
      this.shadowRoot.addEventListener('pointerdown', (e) => { this._zieht = e.target.type === 'range'; });
      for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => { this._zieht = false; });
    }
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._geladen) { this._geladen = true; this._ladeBibliothek(); this._bereit = this._ladeSetup(); }
    const stand = JSON.stringify(this._config.raeume.flatMap((r) => [r.entity, r.bevorzugt, r.start].map((id) => hass.states[id])));
    const fokus = ['number', 'text', 'select-one', 'textarea'].includes(this.shadowRoot.activeElement?.type);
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

  _startAnsicht() {
    const s = this._hass.states;
    return this._config.raeume.map((r) => {
      if (!s[r.bevorzugt] || !s[r.start]) {
        return `<div class="hinweis">${esc(r.name)}: Helfer fehlen (multiroom_start.yaml, "bevorzugt" und "start").</div>`;
      }
      const an = s[r.bevorzugt].state === 'on';
      const wert = Math.round(Number(s[r.start].state) || 0);
      return `<div class="raum start"><button data-aktion="bevorzugt" data-wert="${esc(r.bevorzugt)}" class="${an ? 'an' : ''}">${an ? '★' : '☆'} ${esc(r.name)}</button>
        <input type="range" aria-label="Start ${esc(r.name)}" min="0" max="100" value="${wert}" data-entity="${esc(r.start)}" data-feld="startwert"><span>${wert}%</span></div>`;
    }).join('');
  }

  _setupAnsicht() {
    const { paare } = this._setup;
    const name = (id) => this._config.raeume.find((r) => r.entity === id)?.name || id;
    const auswahl = (feld) => `<select id="${feld}" aria-label="${feld}">${this._config.raeume.map((r, i) =>
      `<option value="${esc(r.entity)}" ${feld === 'paar-b' && i === 1 ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>`;
    return `<h3>Startwerte (★ = bevorzugter Lautsprecher)</h3>${this._startAnsicht()}
      <div class="zeile"><button data-aktion="uebernehmen">Aktuellen Stand übernehmen</button></div>
      <div class="hinweis">Gilt nach Stopp beim nächsten Start auf einem bevorzugten Lautsprecher. Pause und Weiter ändert nichts.</div>
      <h3>Paare (gemeinsam zuschalten, gleiche Lautstärke)</h3>
      <div class="zeile">${auswahl('paar-a')}${auswahl('paar-b')}<button data-aktion="paar-neu">Paar anlegen</button></div>
      ${paare.map((p, i) => `<div class="zeile">${p.map((id) => esc(name(id))).join(' + ')}
        <button data-aktion="paar-weg" data-wert="${i}">Trennen</button></div>`).join('')}
      <div class="hinweis">Echtes Stereo (links/rechts) wird in der HEOS- bzw. Bose-App eingerichtet, nicht hier.</div>`;
  }

  /* Gruppe und Lautstärken von jetzt als Startwerte speichern. */
  async _uebernehmen() {
    const s = this._hass.states;
    const gruppe = this._gruppe();
    for (const r of this._config.raeume.filter((x) => s[x.entity] && s[x.bevorzugt] && s[x.start])) {
      const drin = gruppe.has(r.entity);
      await this._dienst('input_boolean', drin ? 'turn_on' : 'turn_off', { entity_id: r.bevorzugt });
      if (drin && !this._fehler) {
        await this._dienst('input_number', 'set_value',
          { entity_id: r.start, value: Math.round((s[r.entity].attributes.volume_level || 0) * 100) });
      }
      if (this._fehler) return;
    }
  }

  _feedbackAnsicht() {
    if (!this._config.feedback_repo) return '<div class="hinweis">In der Kartenkonfiguration "feedback_repo" eintragen.</div>';
    return `<h3>Was soll anders werden?</h3>
      <textarea id="feedback" aria-label="Feedback">${esc(this._entwurf)}</textarea>
      <div class="zeile"><button data-aktion="feedback">Auf GitHub absenden</button></div>
      <div class="hinweis">Öffnet ein vorausgefülltes Issue, das du dort bestätigst. In einem öffentlichen Repo kann es jeder lesen: keine Namen, Adressen oder Passwörter.</div>`;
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
      vorhanden.find((r) => s[r.entity].state === 'playing') ||
      vorhanden.find((r) => s[r.bevorzugt]?.state === 'on') || vorhanden[0];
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

  _lautstaerke(id, volume_level) {
    for (const entity_id of mitPartnern(this._setup.paare, id).filter((x) => this._hass.states[x])) {
      this._dienst('media_player', 'volume_set', { entity_id, volume_level });
    }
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

  _spiele(uri, typ) {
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
    if (aktion === 'feedback') {
      const text = (this._entwurf || '').trim();
      if (text) window.open(feedbackLink(this._config.feedback_repo, text), '_blank', 'noopener');
    }
    if (aktion === 'vol') {
      const neu = (this._hass.states[wert].attributes.volume_level || 0) + Number(typ) / 100;
      this._lautstaerke(wert, Math.round(Math.min(1, Math.max(0, neu)) * 100) / 100);
    }
    if (aktion === 'mstep') {
      const max = Math.max(0, ...Object.values(this._gruppenLautstaerken()));
      this._master(Math.round(Math.min(1, Math.max(0, max + Number(wert) / 100)) * 100) / 100);
    }
    if (aktion === 'strom') this._dienst('media_player', 'toggle', { entity_id: wert });
    if (aktion === 'halt') this._dienst('media_player', 'media_stop', { entity_id: wert });
    if (aktion === 'start-liste') {
      const [, weitere] = this._liste(wert);
      const i = weitere[this._auswahl[wert] || 0];
      if (i) this._spiele(i.uri || i.url, wert);
    }
    if (aktion === 'bevorzugt') this._dienst('input_boolean', 'toggle', { entity_id: wert });
    if (aktion === 'uebernehmen') this._uebernehmen();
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
    if (e.target.dataset.liste) { this._auswahl[e.target.dataset.liste] = Number(e.target.value); e.target.blur(); return; }
    if (!entity) return;
    if (feld === 'startwert') { this._dienst('input_number', 'set_value', { entity_id: entity, value: Number(e.target.value) }); return; }
    const zahl = Number(e.target.value);
    if (feld === 'lautstaerke') {
      this._lautstaerke(entity, zahl / 100);
      return;
    }
    this._werte[entity][feld] = zahl;
    try { localStorage.setItem('multiroom-delay', JSON.stringify(this._werte)); } catch { /* privat */ }
    e.target.blur();
    this._zeichne();
  }

  /* [die ersten sechs Kacheln, der Rest fürs Auswahlfeld] */
  _liste(typ) {
    const c = this._config;
    let alle = typ === 'radio' ? [...(c.radio || c.dab || [])] : [...(c.mixe || [])];
    if (typ === 'playlist') {
      const namen = new Set(alle.map((i) => i.name));
      alle = alle.concat(this._daten.playlists.filter((i) => !namen.has(i.name)));
    }
    return [alle.slice(0, 6), alle.slice(6)];
  }

  _spalte(typ, titel, klasse) {
    const [kacheln, weitere] = this._liste(typ);
    return `<div class="${klasse}"><h3>${titel}</h3><div class="kacheln">
      ${kacheln.map((i, n) => `<button data-aktion="spiele" data-wert="${esc(i.uri || i.url)}" data-typ="${typ}"><small>0${n + 1}</small>${esc(i.name)}</button>`).join('')}
      ${weitere.length ? `<select data-liste="${typ}" aria-label="Weitere ${titel}">${weitere.map((i, n) =>
        `<option value="${n}" ${n === (this._auswahl[typ] || 0) ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select>
      <button data-aktion="start-liste" data-wert="${typ}">▶ Start</button>` : ''}</div></div>`;
  }

  _geraet(r) {
    const z = this._hass.states[r.entity];
    if (!z) return `<div class="rahmen geraet fehler">${esc(r.entity)} fehlt</div>`;
    const vol = Math.round((z.attributes.volume_level || 0) * 100);
    const e = esc(r.entity);
    return `<div class="rahmen geraet"><div class="marke">${esc(r.marke || r.name)}</div><div class="modell">${esc(r.modell || '')}</div>
      <button class="ecke" data-aktion="${r.strom ? 'strom' : 'halt'}" data-wert="${e}" aria-label="${r.strom ? 'Ein/Aus' : 'Stopp'} ${esc(r.name)}">${r.strom ? '⏻' : '■'}</button>
      <div class="mitte"><button class="bild" data-aktion="leiter" data-wert="${e}" aria-label="${esc(r.name)} steuern">${r.bild ? `<img src="${esc(r.bild)}" alt="">` : symbol(r.symbol)}</button>
      <div class="knopf" style="--v:${vol}">${vol}%</div></div>
      <div class="unten"><button class="rund" data-aktion="vol" data-wert="${e}" data-typ="-2" aria-label="${esc(r.name)} leiser">−</button>
      <span>${esc(STATUS[z.state] || z.state)}</span>
      <button class="rund" data-aktion="vol" data-wert="${e}" data-typ="2" aria-label="${esc(r.name)} lauter">+</button></div></div>`;
  }

  _steuerung() {
    const s = this._hass.states;
    const aktiv = this._aktiv;
    const st = s[aktiv?.entity];
    const a = st?.attributes || {};
    const gruppe = this._gruppe();
    const laut = this._gruppenLautstaerken();
    const master = Math.round(Math.max(0, ...Object.values(laut)) * 100);
    const stumm = Object.keys(laut).length > 0 && Object.keys(laut).every((id) => s[id].attributes.is_volume_muted);
    const dabei = this._config.raeume.filter((r) => s[r.entity] && gruppe.has(r.entity));
    const knopf = (wert, zeichen, name) => `<button data-aktion="player" data-wert="${wert}" aria-label="${name}">${zeichen}</button>`;
    return `<div class="rahmen gesamt">Gesamtlautstärke · ${esc(this._config.gruppenname || 'HiFi Multiroom')}
        <div class="regler"><button class="rund" data-aktion="mstep" data-wert="-2" aria-label="Alles leiser">−</button>
        <input type="range" aria-label="Master" min="0" max="100" value="${master}" data-feld="master">
        <button class="rund" data-aktion="mstep" data-wert="2" aria-label="Alles lauter">+</button><span>${master}%</span></div>
        <div class="zeile" style="justify-content:center"><button data-aktion="stumm" class="${stumm ? 'an' : ''}">${stumm ? 'Stumm an' : 'Stumm'}</button>
        <button data-aktion="alle">Alle Räume</button></div></div>
      <div class="rahmen jetzt ${st?.state === 'playing' ? 'spielt' : ''}"><div class="kopf"><div>
        <div class="quelle">Digital Audio · ${esc(dabei.map((r) => r.kurz || r.name).join(' + '))}</div>
        <div class="titel">${esc(a.media_title || 'Nichts läuft')}</div><div class="kuenstler">${esc(a.media_artist || '')}</div></div>
        <div class="balken" aria-hidden="true">${BALKEN}</div></div>
        <div class="vier">${knopf('media_previous_track', '⏮', 'Zurück')}${knopf('media_play_pause', st?.state === 'playing' ? '⏸' : '▶', 'Play/Pause')}
        ${knopf('media_stop', '■', 'Alles stoppen')}${knopf('media_next_track', '⏭', 'Weiter')}</div></div>
      <div class="geraete">${this._config.raeume.map((r) => this._geraet(r)).join('')}</div>
      <div class="gruppe">${this._config.raeume.filter((r) => s[r.entity]).map((r) =>
        `<button data-aktion="gruppe" data-wert="${esc(r.entity)}" class="${gruppe.has(r.entity) ? 'an' : ''}" aria-pressed="${gruppe.has(r.entity)}">${esc(r.kurz || r.name)}</button>`).join('')}</div>
      <div class="spalten">${this._spalte('radio', 'Internet Radio', 'ir')}${this._spalte('playlist', 'Spotify', 'sp')}</div>`;
  }

  _inhalt() {
    const c = this._config;
    if (this._tab === 'steuerung') return this._steuerung();
    if (this._tab === 'feedback') return this._feedbackAnsicht();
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
    this.shadowRoot.innerHTML = `<style>${CSS}</style><ha-card class="karte">
      <h1>${esc(this._config.titel || 'HIFICONTROL')}</h1>
      ${this._inhalt()}
      ${this._fehler ? `<div class="fehler">${esc(this._fehler)}</div>` : ''}
      <div class="nav">${[['steuerung', 'Steuerung'], ['ich', 'Mein Spotify'], ['delay', 'Delay'], ['setup', 'Setup'], ['feedback', 'Feedback']].map(([k, t]) =>
        `<button data-aktion="tab" data-wert="${k}" class="${this._tab === k ? 'an' : ''}">${t}</button>`).join('')}</div>
    </ha-card>`;
  }
}

if (globalThis.customElements && !customElements.get('multiroom-musik-card')) {
  customElements.define('multiroom-musik-card', MultiroomMusikCard);
}
if (typeof module !== 'undefined') module.exports = { berechneDelays, spotifyLink, masterLautstaerken, anteileAus, mitPartnern, feedbackLink };
