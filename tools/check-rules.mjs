// Tries to break firestore.rules, using Google's Firestore emulator on your own computer. Optional.
// It never touches your real project. Needs Node 20+ and Java 21+. In the project folder run:
//
//   npx firebase-tools@latest emulators:exec --only firestore --project demo-awesomevocab "node tools/check-rules.mjs"

import { readFile } from 'node:fs/promises';

const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-awesomevocab';
const ROOT = `projects/${PROJECT}/databases/(default)/documents`;
const BASE = `http://${HOST}/v1/${ROOT}`;
const DAY = 86400000;
let good = 0, bad = 0;

// ---- talking to the emulator the way a stranger's script would: plain requests, no app ----------------
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);
const token = (uid) => (uid === 'ADMIN' ? 'owner' : `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: uid, user_id: uid, iat: now(), auth_time: now(), exp: now() + 3600, firebase: { sign_in_provider: 'google.com', identities: {} } })}.`);
async function call(uid, path, method, body) {
  const r = await fetch(path.startsWith('http') ? path : BASE + path, { method, headers: { 'content-type': 'application/json', ...(uid ? { authorization: `Bearer ${token(uid)}` } : {}) }, body: body && JSON.stringify(body) });
  return { ok: r.ok, status: r.status, body: await r.json().catch(() => null) };
}
class At { constructor(ms) { this.ms = ms; } }
const value = (v) => (v instanceof At ? { timestampValue: new Date(v.ms).toISOString() } : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(value) } } : { mapValue: { fields: fields(v) } });
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, value(v)]));
const STAMP = [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }];
const set = (path, data, stamp = true) => ({ update: { name: `${ROOT}/${path}`, fields: fields(data) }, ...(stamp ? { updateTransforms: STAMP } : {}) });
const del = (path) => ({ delete: `${ROOT}/${path}` });
const commit = (uid, ...writes) => call(uid, ':commit', 'POST', { writes: writes.flat() });
const read = async (path) => (await call('ADMIN', ':batchGet', 'POST', { documents: [`${ROOT}/${path}`] })).body?.[0]?.found;
const get = (uid, path) => call(uid, ':batchGet', 'POST', { documents: [`${ROOT}/${path}`] });
const list = (uid, parent, col) => call(uid, `/${parent}:runQuery`, 'POST', { structuredQuery: { from: [{ collectionId: col }], limit: 5 } });
const allow = async (what, p) => tell(what, (await p).ok, 'should be allowed, was refused');
const deny = async (what, p) => { const r = await p; tell(what, !r.ok && r.status === 403, r.ok ? 'WAS ALLOWED' : `unexpected answer ${r.status} ${JSON.stringify(r.body)?.slice(0, 200)}`); };
function tell(what, ok, why) { if (ok) good++; else bad++; console.log(ok ? `  ok    ${what}` : `  FAIL  ${what}: ${why}`); }

// ---- the documents the app writes ------------------------------------------------------------------------
const dateOf = (offset, t = Date.now()) => Math.floor((t + offset * 60000) / DAY) * DAY;
const clock = (offset = 0, more = {}) => { const d = dateOf(offset); return { date: new At(d), start: new At(d - offset * 60000), offset, ...more }; };
const listOf = (words, offset = 0) => ({ date: new At(dateOf(offset)), words });
const name = (w) => `${w}|${w}`;
const word = (w, more = {}) => ({ word: w, key: w, label: 'test', def: 'test', mtime: 1, rev: 'r', ...more });
const many = (n, p = 'w') => Array.from({ length: n }, (_, i) => `${p}${i}`);
const U = (uid, rest) => `users/${uid}/${rest}`;
const today = (offset = 0) => String(dateOf(offset));

const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
await call('ADMIN', `http://${HOST}/emulator/v1/projects/${PROJECT}:securityRules`, 'PUT', { rules: { files: [{ name: 'firestore.rules', content: rules }] } });
await call('ADMIN', `http://${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, 'DELETE');
if (new Date(Date.now() + 60000).getUTCDate() !== new Date().getUTCDate()) { console.log('It is almost midnight in UTC. Waiting a minute so the date does not change during the test.'); await new Promise((r) => setTimeout(r, 65000)); }

console.log('\nPrivate data');
await commit('ADMIN', set(U('ann', 'entries/secret'), word('secret')), set(U('ann', 'personal/secret'), { notes: 'private' }), set(U('ann', 'usage/clock'), clock()), set('owners/olga', { owner: true }));
await deny('Ben cannot read a word of Ann', get('ben', U('ann', 'entries/secret')));
await deny('Ben cannot list the words of Ann', list('ben', 'users/ann', 'entries'));
await deny('Ben cannot read a note of Ann', get('ben', U('ann', 'personal/secret')));
await deny('Ben cannot see how many words Ann added', get('ben', U('ann', 'usage/clock')));
await deny('Ben cannot change a word of Ann', commit('ben', set(U('ann', 'entries/secret'), word('secret', { def: 'x' }))));
await deny('Ben cannot delete a word of Ann', commit('ben', del(U('ann', 'entries/secret'))));
await deny('Ben cannot search all accounts at once', call('ben', ':runQuery', 'POST', { structuredQuery: { from: [{ collectionId: 'entries', allDescendants: true }], limit: 5 } }));
await deny('nobody reads without signing in', get(null, U('ann', 'entries/secret')));
await deny('nobody writes without signing in', commit(null, set(U('ann', 'personal/x'), { notes: 'x' })));
await deny('the owner cannot read words of Ann through the app either', get('olga', U('ann', 'entries/secret')));
await allow('Ann reads her own word', get('ann', U('ann', 'entries/secret')));
await allow('Ann saves a note', commit('ann', set(U('ann', 'personal/secret'), { notes: 'mine' })));
await deny('unknown collections are refused', commit('ann', set(U('ann', 'other/x'), { a: 1 })));
await deny('a made-up time stamp is refused', commit('ann', set(U('ann', 'personal/secret'), { notes: 'x', updatedAt: new At(Date.now() - 5000) }, false)));

console.log('\nAdding words');
await deny('a word that was not counted', commit('cat', set(U('cat', 'entries/a'), word('a'))));
await deny('a word that names a day without a list', commit('cat', set(U('cat', 'entries/a'), word('a', { day: today() }))));
await deny('a list without a clock', commit('cat', set(U('cat', `usage/${today()}`), listOf([name('a')]))));
await allow('counting a word, first of the day', commit('cat', set(U('cat', 'usage/clock'), clock()), set(U('cat', `usage/${today()}`), listOf([name('a')]))));
await allow('the counted word', commit('cat', set(U('cat', 'entries/a_1'), word('a', { day: today() }))));
await allow('a second meaning of it', commit('cat', set(U('cat', 'entries/a_2'), word('a', { day: today() }))));
await allow('the same word with a capital letter', commit('cat', set(U('cat', 'entries/a_4'), word('A', { key: 'a', day: today() }))));
await deny('another word on the same count', commit('cat', set(U('cat', 'entries/b'), word('b', { day: today() }))));
await deny('another word under the counted key', commit('cat', set(U('cat', 'entries/b'), word('b', { key: 'a', day: today() }))));
await deny('turning the saved word into another one', commit('cat', set(U('cat', 'entries/a_2'), word('b', { day: today() }))));
await deny('changing only how the saved word is written', commit('cat', set(U('cat', 'entries/a_2'), word('b', { key: 'a', day: today() }))));
await allow('changing its label', commit('cat', set(U('cat', 'entries/a_2'), word('a', { label: 'new', day: today() }))));
await allow('a new meaning that points at a saved one', commit('cat', set(U('cat', 'entries/a_3'), word('a', { from: 'a_1' }))));
await deny('another word that points at a saved one', commit('cat', set(U('cat', 'entries/b'), word('b', { from: 'a_1' }))));
await deny('another word under the key of a saved one', commit('cat', set(U('cat', 'entries/b'), word('b', { key: 'a', from: 'a_1' }))));
await deny('a word that points at itself', commit('cat', set(U('cat', 'entries/b'), word('b', { from: 'b' }))));
await deny('a word that points into another account', commit('cat', set(U('cat', 'entries/secret2'), word('secret', { from: '../../ann/entries/secret' }))));
await deny('naming the clock as the day', commit('cat', set(U('cat', 'entries/b'), word('b', { day: 'clock' }))));
await allow('marking an entry as deleted', commit('cat', set(U('cat', 'entries/a_2'), { deleted: true, mtime: 2, rev: 's' })));
await deny('hiding a word in a deletion mark', commit('cat', set(U('cat', 'entries/a_2'), { deleted: true, mtime: 2, rev: 's', word: 'b' })));
await deny('reviving the mark as another word', commit('cat', set(U('cat', 'entries/a_2'), word('b', { day: today() }))));
await allow('undoing the deletion', commit('cat', set(U('cat', 'entries/a_2'), word('a', { day: today() }))));

console.log('\nThe limit of 50');
const open = (uid, words, offset = 0) => commit(uid, set(U(uid, 'usage/clock'), clock(offset)), set(U(uid, `usage/${today(offset)}`), listOf(words, offset)));
const count = async (uid, day = today()) => (await read(U(uid, `usage/${day}`)))?.fields.words.arrayValue.values?.length || 0;
await deny('51 words at once', open('dan', many(51).map(name)));
await allow('35 words', open('dan', many(35).map(name)));
await deny('16 more', commit('dan', set(U('dan', `usage/${today()}`), listOf(many(51).map(name)))));
await allow('15 more', commit('dan', set(U('dan', `usage/${today()}`), listOf(many(50).map(name)))));
await deny('one more', commit('dan', set(U('dan', `usage/${today()}`), listOf(many(51).map(name)))));
await deny('swapping a counted word for a new one', commit('dan', set(U('dan', `usage/${today()}`), listOf([...many(49), 'new'].map(name)))));
await deny('emptying the list', commit('dan', set(U('dan', `usage/${today()}`), listOf([]))));
await deny('deleting the list', commit('dan', del(U('dan', `usage/${today()}`))));
await deny('deleting the clock', commit('dan', del(U('dan', 'usage/clock'))));
await deny('deleting and rewriting the list in one step', commit('dan', del(U('dan', `usage/${today()}`)), set(U('dan', `usage/${today()}`), listOf([name('new')]))));
await deny('a second list under another name', commit('dan', set(U('dan', 'usage/extra'), listOf([name('new')]))));
await deny('a list with extra fields', commit('eve', set(U('eve', 'usage/clock'), clock()), set(U('eve', `usage/${today()}`), { ...listOf([name('a')]), limit: 500 })));
const six = many(6).map((w) => set(U('dan', `entries/${w}`), word(w, { day: today() })));
await allow('six counted words in one request, as the app sends them', commit('dan', six));
await deny('five counted words with one stowaway', commit('dan', six.slice(0, 5), set(U('dan', 'entries/zzz'), word('zzz', { day: today() }))));
tell('nothing of the refused request was saved', !(await read(U('dan', 'entries/zzz'))), 'the stowaway is there');
await open('fay', ['a|b|c', name('long '.repeat(80))]);
await deny('one count for two names, with separators', commit('fay', set(U('fay', 'entries/x'), { ...word('c', { day: today() }), key: 'a|b' })));
await deny('a whole list disguised as one word', commit('fay', set(U('fay', 'entries/x'), word('long '.repeat(80), { day: today() }))));

console.log('\nSeveral requests at the same moment');
await open('gus', many(45).map(name));
const old = many(45).map(name);
const race = await Promise.all(many(12, 'race').map((w) => commit('gus', set(U('gus', `usage/${today()}`), listOf([...old, name(w)])))));
tell('of 12 writes based on the same count, one wins', race.filter((r) => r.ok).length === 1 && await count('gus') === 46, `${race.filter((r) => r.ok).length} won, ${await count('gus')} words`);
const push = async (w) => { for (let i = 0; i < 60; i++) { const d = await read(U('gus', `usage/${today()}`)); const have = d.fields.words.arrayValue.values.map((v) => v.stringValue); const r = await commit('gus', { ...set(U('gus', `usage/${today()}`), listOf([...have, name(w)])), currentDocument: { updateTime: d.updateTime } }); if (r.ok) return true; if (r.status === 403 && have.length >= 50) return false; } return false; };
const won = (await Promise.all(many(15, 'p').map(push))).filter(Boolean).length;
tell('15 devices competing for the last 4 places get 4', won === 4 && await count('gus') === 50, `${won} won, ${await count('gus')} words`);

console.log('\nDates and time zones');
const off = (d, o = 0) => ({ date: new At(dateOf(o) + d * DAY), start: new At(dateOf(o) + d * DAY - o * 60000), offset: o });
await deny('a clock set to tomorrow', commit('hal', set(U('hal', 'usage/clock'), off(1))));
await deny('a clock set to yesterday', commit('hal', set(U('hal', 'usage/clock'), off(-1))));
await deny('a time zone that does not exist', commit('hal', set(U('hal', 'usage/clock'), clock(5000))));
await deny('a clock with a false start', commit('hal', set(U('hal', 'usage/clock'), { ...clock(), start: new At(dateOf(0) - 5 * DAY) })));
await deny('tomorrow\u2019s list', commit('dan', set(U('dan', `usage/${dateOf(0) + DAY}`), { date: new At(dateOf(0) + DAY), words: [name('t')] })));
await deny('yesterday\u2019s list', commit('dan', set(U('dan', `usage/${dateOf(0) - DAY}`), { date: new At(dateOf(0) - DAY), words: [name('t')] })));
let extra = 0;
for (let o = -720; o <= 840; o += 60) { const r = await commit('dan', set(U('dan', 'usage/clock'), clock(o)), set(U('dan', `usage/${today(o)}`), listOf([name('tz')], o))); if (r.ok) extra++; }
tell('trying all 27 time zones gives no second allowance', extra === 0, `${extra} worked`);
await deny('moving the start of the day', commit('dan', set(U('dan', 'usage/clock'), { ...clock(), start: new At(dateOf(0) - 12 * 3600000) })));
await allow('changing the time zone within the same day', commit('dan', set(U('dan', 'usage/clock'), { ...clock(), offset: dateOf(1) === dateOf(0) ? 1 : -1 })));
await allow('asking for the server\u2019s time', commit('dan', set(U('dan', 'usage/ping'), {})));

console.log('\nThe next day');
const yday = dateOf(0) - DAY;
await commit('ADMIN', set(U('ida', 'usage/clock'), { date: new At(yday), start: new At(yday), offset: 0 }), set(U('ida', `usage/${yday}`), { date: new At(yday), words: many(50).map(name) }));
await deny('yesterday\u2019s full list cannot take more', commit('ida', set(U('ida', `usage/${yday}`), { date: new At(yday), words: many(51).map(name) })));
await deny('today\u2019s list needs today\u2019s clock', commit('ida', set(U('ida', `usage/${today()}`), listOf([name('n')]))));
await allow('a new day starts with a new allowance', open('ida', many(50, 'n').map(name)));
await allow('words counted yesterday can still be saved', commit('ida', set(U('ida', 'entries/w1'), word('w1', { day: String(yday) }))));
await deny('going back to yesterday', commit('ida', set(U('ida', 'usage/clock'), { date: new At(yday), start: new At(yday), offset: 0 })));
await deny('yesterday\u2019s list cannot be deleted yet', commit('ida', del(U('ida', `usage/${yday}`))));
const past = dateOf(0) - 9 * DAY;
await commit('ADMIN', set(U('ida', `usage/${past}`), { date: new At(past), words: [name('old')] }));
await allow('an old list can be deleted', commit('ida', del(U('ida', `usage/${past}`))));

console.log('\nThe owner');
const hundred = await Promise.all(many(20).map((_, i) => commit('olga', many(100).slice(i * 5, i * 5 + 5).map((w) => set(U('olga', `entries/${w}`), word(w))))));
tell('the owner adds 100 words', hundred.every((r) => r.ok), 'some were refused');
await allow('the owner sees that she is the owner', get('olga', 'owners/olga'));
await deny('others cannot see who the owner is', get('ben', 'owners/olga'));
await deny('nobody can list the owners', list('olga', '', 'owners').then(async () => call('olga', ':runQuery', 'POST', { structuredQuery: { from: [{ collectionId: 'owners' }], limit: 5 } })));
await deny('nobody can make themselves the owner', commit('ben', set('owners/ben', { owner: true })));
await deny('the owner cannot appoint others through the website', commit('olga', set('owners/ben', { owner: true })));
await deny('a role in the own settings changes nothing', commit('ben', set(U('ben', 'settings/app'), { role: 'owner', owner: true }), set(U('ben', 'entries/a'), word('a', { owner: true, role: 'owner' }))));
await deny('the owner cannot write into another account', commit('olga', set(U('ann', 'entries/x'), word('x'))));
await commit('ADMIN', del('owners/olga'), set('owners/ben', { owner: true }));
await deny('a former owner is limited again', commit('olga', set(U('olga', 'entries/later'), word('later'))));
await allow('and keeps and edits the words she has', commit('olga', set(U('olga', 'entries/w1'), word('w1', { def: 'edited' }))));
await allow('and adds a meaning to one of them', commit('olga', set(U('olga', 'entries/w1_2'), word('w1', { from: 'w1' }))));
const sixty = await Promise.all(many(12).map((_, i) => commit('ben', many(60).slice(i * 5, i * 5 + 5).map((w) => set(U('ben', `entries/${w}`), word(w))))));
tell('the new owner has no limit', sixty.every((r) => r.ok), 'some were refused');

console.log(`\n${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
