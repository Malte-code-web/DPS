const assert = require('node:assert');
const { berechneDelays, spotifyLink, masterLautstaerken, anteileAus, mitPartnern, profilSchritte } = require('./multiroom-musik-card.js');
const [nah, fern] = berechneDelays([{ name: 'a', abstand: 0 }, { name: 'b', abstand: 3.43 }]);
assert.deepStrictEqual([nah.verzoegern, nah.airplay, nah.sendspin], [10, -10, 0]);
assert.deepStrictEqual([fern.verzoegern, fern.airplay, fern.sendspin], [0, 0, 10]);
const [tv] = berechneDelays([{ name: 'tv', abstand: 0, versatz: 100 }, { name: 'b', abstand: 0 }]);
assert.deepStrictEqual([tv.verzoegern, tv.sendspin], [0, 100]);
assert.strictEqual(spotifyLink('spotify://abc/spotify:playlist:5xd'), 'https://open.spotify.com/playlist/5xd');
assert.strictEqual(spotifyLink('spotify://abc/spotify%3Aalbum%3AX1'), 'https://open.spotify.com/album/X1');
assert.strictEqual(spotifyLink('spotify://abc/current_user_playlists'), null);
const anteile = anteileAus({ a: 0.4, b: 0.2 });
assert.deepStrictEqual(masterLautstaerken(anteile, 0.8), { a: 0.8, b: 0.4 });
assert.deepStrictEqual(anteileAus({ a: 0, b: 0 }), { a: 1, b: 1 });
assert.deepStrictEqual(mitPartnern([['a', 'b']], 'b'), ['b', 'a']);
const z = { a: { attributes: { group_members: ['c', 'a'] } }, b: { attributes: {} }, c: { attributes: {} } };
assert.deepStrictEqual(profilSchritte({ leiter: 'a', mitglieder: ['a', 'b'], lautstaerken: { b: 0.2, x: 1 } }, z),
  { loesen: ['a'], verbinden: ['b'], lautstaerken: [['b', 0.2]] });
assert.strictEqual(profilSchritte({ leiter: 'x', mitglieder: [], lautstaerken: {} }, z), null);
console.log('OK');
