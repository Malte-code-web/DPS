const assert = require('node:assert');
const { berechneDelays } = require('./multiroom-musik-card.js');
const [nah, fern] = berechneDelays([{ name: 'a', abstand: 0 }, { name: 'b', abstand: 3.43 }]);
assert.deepStrictEqual([nah.verzoegern, nah.airplay, nah.sendspin], [10, -10, 0]);
assert.deepStrictEqual([fern.verzoegern, fern.airplay, fern.sendspin], [0, 0, 10]);
const [tv] = berechneDelays([{ name: 'tv', abstand: 0, versatz: 100 }, { name: 'b', abstand: 0 }]);
assert.deepStrictEqual([tv.verzoegern, tv.sendspin], [0, 100]);
console.log('OK');
