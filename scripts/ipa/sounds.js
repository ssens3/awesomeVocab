// The sounds of English for the IPA page.
//
// Symbols follow the set shared by the large learner's dictionaries (the Oxford Advanced Learner's
// Dictionary and the Longman Pronunciation Dictionary use it): British sounds as in Southern British
// English, American sounds as in General American. The articulation notes are written for this app.
//
//   sym    the symbol, or { us, uk } when the two accents write the same sound differently
//   in     'us' or 'uk' when only one of them has the sound; `twin` is what the other uses instead
//   tab    the tab it belongs to, group the heading under it (either may differ per accent)
//   at     where the tongue is, for the small vowel chart: [front..back 0-1, high..low 0-1], two points for a glide

export const TABS = [['vowels', 'Vowels'], ['diphthongs', 'Diphthongs'], ['consonants', 'Consonants'], ['marks', 'Marks']];
export const GROUPS = {
  short: ['Short vowels', ''],
  long: ['Long vowels', ''],
  weak: ['Weak vowels', 'Only in syllables without stress.'],
  r: ['Vowels with r', 'American English pronounces the r in all of these. British English does not.'],
  closing: ['Closing diphthongs', 'The mouth closes as the sound moves toward /ɪ/ or /ʊ/.'],
  centering: ['Centering diphthongs', 'The sound moves toward the relaxed vowel /ə/.'],
  stop: ['Stops', 'The air is blocked completely, then released.'],
  affricate: ['Affricates', 'A stop released slowly, so that it ends in friction.'],
  fricative: ['Fricatives', 'The air is squeezed through a narrow gap and hisses or buzzes.'],
  nasal: ['Nasals', 'The mouth is blocked and the air leaves through the nose.'],
  approximant: ['Approximants', 'The tongue or lips come close but the air flows freely.'],
};

const V = (id, o) => ({ id, kind: 'vowel', tab: 'vowels', ...o });
const D = (id, o) => ({ id, kind: 'diphthong', tab: 'diphthongs', group: 'closing', ...o });
const C = (id, sym, voiced, group, place, o) => ({ id, sym, kind: 'consonant', tab: 'consonants', group, voiced, place, ...o });

export const SOUNDS = [
  // ---- vowels
  V('kit', { sym: 'ɪ', group: 'short', key: 'sh[i]p', at: [[0.26, 0.2]], lips: 'loose, slightly spread', tongue: 'high and forward, but relaxed',
    how: 'Start from /iː/, then let the tongue drop a little and relax everything. Keep it short.', spell: 'i (ship), y (gym), ui (build)', words: ['ship sit big fish'] }),
  V('dress', { sym: 'e', group: 'short', key: 'b[e]d', at: [[0.17, 0.52]], lips: 'relaxed', tongue: 'middle height, at the front',
    how: 'Open the jaw about a finger wide with the tongue at the front of the mouth. Short.', spell: 'e (bed), ea (head), ie (friend)', words: ['bed head friend red'],
    note: 'Many dictionaries, including Wiktionary, write this vowel /ɛ/. It is the same sound.' }),
  V('trap', { sym: 'æ', group: 'short', key: 'h[a]t', at: [[0.24, 0.86]], lips: 'slightly spread', tongue: 'low, pushed forward',
    how: 'Drop the jaw as for “ah”, but keep the tongue forward and flat.', spell: 'a (hat)', words: ['hat hand man bad'],
    differs: 'In American English the vowel often gets longer and higher before /m/ and /n/, as in hand and man. British English today says it with a more open mouth. Words such as bath and dance have /æ/ in American English and /ɑː/ in British English.' }),
  V('strut', { sym: 'ʌ', group: 'short', key: 'c[u]p', at: [[0.56, 0.72]], lips: 'neutral', tongue: 'low to middle, in the center',
    how: 'Open the mouth halfway and relax. The tongue lies in the center and nothing moves. Short.', spell: 'u (cup), o (love), oo (blood)', words: ['cup love blood sun'] }),
  V('foot', { sym: 'ʊ', group: 'short', key: 'b[oo]k', at: [[0.76, 0.2]], lips: 'loosely rounded', tongue: 'high and back, but relaxed',
    how: 'Start from /uː/, then let the lips and tongue relax. Keep it short.', spell: 'oo (book), u (put), ou (could)', words: { us: 'book good foot put', uk: 'book good foot full' } }),
  V('lot', { sym: 'ɒ', in: 'uk', twin: 'palm', group: 'short', key: 'h[o]t', at: [[0.93, 0.9]], lips: 'slightly rounded', tongue: 'low, at the back',
    how: 'Open the mouth as for “ah”, pull the tongue back and round the lips a little. Short.', spell: 'o (hot), a (watch)', words: { uk: 'hot stop clock dog' },
    differs: 'American English does not have this vowel. Most of these words have /ɑː/ there (hot /hɑːt/), and some have /ɔː/ (dog /dɔːɡ/).' }),
  V('schwa', { sym: 'ə', group: 'weak', key: '[a]bout', at: [[0.52, 0.5]], lips: 'neutral', tongue: 'middle height, in the center',
    how: 'Barely open the mouth and make the shortest, laziest sound you can. It is the most common vowel in English and is never stressed.', spell: 'any vowel letter (about, sofa, taken)', words: { us: 'about banana sofa camera', uk: 'banana teacher doctor about' },
    differs: 'At the end of teacher and doctor, British English has a plain /ə/. American English has /ər/ there.' }),
  V('happy', { sym: 'i', group: 'weak', key: 'happ[y]', at: [[0.1, 0.1]], lips: 'slightly spread', tongue: 'high and forward',
    how: 'The tongue is where it is for /iː/, but the sound is short and never stressed.', spell: 'y (happy), ee (coffee)', words: ['happy city coffee baby'],
    note: 'Transcriptions that leave out length marks also use /i/ for the long vowel /iː/.' }),
  V('fleece', { sym: 'iː', group: 'long', key: 's[ee]', at: [[0.06, 0.05]], lips: 'spread, as in a smile', tongue: 'very high and forward',
    how: 'Smile, raise the front of the tongue close to the roof of the mouth, and hold the sound.', spell: 'ee (see), ea (tea), e (me), i (machine)', words: { us: 'see tree tea machine', uk: 'tree tea feel machine' } }),
  V('palm', { sym: 'ɑː', group: 'long', key: 'f[a]ther', at: { us: [[0.8, 0.95]], uk: [[0.88, 0.95]] }, lips: 'open, not rounded', tongue: 'low and back',
    how: 'Open wide and say “ah”, as for the doctor. Hold it.', spell: { us: 'a (father), o (hot)', uk: 'ar (start), a (dance), ear (heart)' }, words: { us: 'father hot stop clock', uk: 'heart father dance class' },
    differs: 'American English also uses this vowel in hot, stop and clock, where British English has /ɒ/. British English also uses it in dance, class and bath, where American English has /æ/, and in words with a silent r such as heart.' }),
  V('thought', { sym: 'ɔː', group: 'long', key: 'l[aw]', at: { us: [[0.9, 0.7]], uk: [[0.92, 0.46]] }, lips: 'rounded', tongue: 'middle height, at the back',
    how: 'Round the lips, pull the tongue back and hold the sound.', spell: { us: 'aw (law), al (talk), ough (thought)', uk: 'aw (law), al (talk), or (north), oor (door)' }, words: { us: 'law saw talk thought', uk: 'law talk door four' },
    differs: 'Many Americans say this vowel exactly like /ɑː/, so that caught and cot sound the same. The British vowel is closer and more rounded, and it is also the vowel of door and four, where the r is silent.' }),
  V('goose', { sym: 'uː', group: 'long', key: 'bl[ue]', at: [[0.86, 0.08]], lips: 'tightly rounded', tongue: 'very high, toward the back',
    how: 'Push the lips forward into a small circle, raise the back of the tongue and hold the sound.', spell: 'oo (moon), ue (blue), ou (soup), oe (shoe)', words: ['blue moon soup shoe'],
    note: 'Many speakers in both countries now say it with the tongue further forward.' }),
  V('nurse', { sym: { us: 'ɜːr', uk: 'ɜː' }, group: { us: 'r', uk: 'long' }, key: 'b[ir]d', at: [[0.5, 0.48]], lips: { us: 'slightly rounded', uk: 'neutral' }, tongue: { us: 'bunched up or curled back in the center', uk: 'middle height, in the center' },
    how: { us: 'Bunch the tongue up in the middle of the mouth and hold it there. The vowel and the r are one single sound.', uk: 'Keep the tongue flat in the center, relax the lips and hold the sound. Do not say an r.' }, spell: 'ir (bird), ur (nurse), or (work), er (her)', words: { us: 'bird nurse work her', uk: 'bird nurse work church' },
    differs: 'The American sound is an r from start to finish. The British one is a long plain vowel. Some dictionaries write the American sound /ɝ/.' }),
  V('letter', { sym: 'ər', in: 'us', twin: 'schwa', group: 'r', key: 'wat[er]', at: [[0.52, 0.5]], lips: 'slightly rounded', tongue: 'bunched up or curled back',
    how: 'The same sound as /ɜːr/, but short, quiet and never stressed.', spell: 'er (teacher), or (doctor), ar (sugar)', words: { us: 'teacher water doctor sugar' },
    differs: 'British English ends these words with a plain /ə/: teacher /ˈtiːtʃə/. Some dictionaries write the American sound /ɚ/.' }),
  V('start', { sym: 'ɑːr', in: 'us', twin: 'palm', group: 'r', key: 'c[ar]', at: [[0.8, 0.95], [0.52, 0.45]], lips: 'open, then slightly rounded', tongue: 'low, then pulled up into the r',
    how: 'Say /ɑː/, then bunch the tongue up into an r without stopping.', spell: 'ar (car), ear (heart)', words: { us: 'car heart start arm' },
    differs: 'British English has the vowel /ɑː/ alone: car /kɑː/. The r is heard there only when a vowel follows, as in “car engine”.' }),
  V('north', { sym: 'ɔːr', in: 'us', twin: 'thought', group: 'r', key: 'd[oor]', at: [[0.9, 0.55], [0.55, 0.42]], lips: 'rounded', tongue: 'back, then pulled up into the r',
    how: 'Round the lips for /ɔː/, then bunch the tongue up into an r without stopping.', spell: 'or (north), ore (more), oor (door), our (four)', words: { us: 'door more four north' },
    differs: 'British English has the vowel /ɔː/ alone: door /dɔː/.' }),
  V('near', { sym: { us: 'ɪr', uk: 'ɪə' }, tab: { us: 'vowels', uk: 'diphthongs' }, kind: { us: 'vowel', uk: 'diphthong' }, group: { us: 'r', uk: 'centering' }, key: 'n[ear]', at: { us: [[0.22, 0.18], [0.5, 0.42]], uk: [[0.26, 0.2], [0.5, 0.52]] }, lips: 'neutral', tongue: { us: 'high and forward, then pulled into the r', uk: 'high and forward, then relaxed to the center' },
    how: { us: 'Say /ɪ/, then bunch the tongue up into an r.', uk: 'Say /ɪ/ and let it slide into /ə/. Do not say an r.' }, spell: 'ear (near), ere (here), eer (beer)', words: ['near here ear beer'],
    differs: 'American English has a vowel plus r. British English has a glide to /ə/, or simply a longer /ɪ/ in many younger speakers.' }),
  V('square', { sym: { us: 'er', uk: 'eə' }, tab: { us: 'vowels', uk: 'diphthongs' }, kind: { us: 'vowel', uk: 'diphthong' }, group: { us: 'r', uk: 'centering' }, key: 'h[air]', at: { us: [[0.18, 0.5], [0.5, 0.42]], uk: [[0.18, 0.56], [0.46, 0.54]] }, lips: 'neutral', tongue: { us: 'middle height at the front, then pulled into the r', uk: 'middle height at the front, then toward the center' },
    how: { us: 'Say /e/, then bunch the tongue up into an r.', uk: 'Say a slightly open /e/ and let it relax into /ə/. Do not say an r.' }, spell: 'air (hair), are (care), ear (bear)', words: ['hair chair bear care'],
    differs: 'American English has a vowel plus r. In British English many speakers today hold one long vowel instead of gliding, and newer dictionaries write it /ɛː/.' }),
  V('cure', { sym: { us: 'ʊr', uk: 'ʊə' }, tab: { us: 'vowels', uk: 'diphthongs' }, kind: { us: 'vowel', uk: 'diphthong' }, group: { us: 'r', uk: 'centering' }, key: 'p[ure]', at: { us: [[0.76, 0.2], [0.52, 0.42]], uk: [[0.76, 0.2], [0.52, 0.52]] }, lips: 'loosely rounded, then neutral', tongue: { us: 'high and back, then pulled into the r', uk: 'high and back, then relaxed to the center' },
    how: { us: 'Say /ʊ/, then bunch the tongue up into an r.', uk: 'Say /ʊ/ and let it slide into /ə/. Do not say an r.' }, spell: 'ure (pure), our (tour)', words: ['secure pure cure tour'],
    differs: 'Many British speakers use /ɔː/ in some of these words, so tour can sound like /tɔː/.' }),

  // ---- diphthongs
  D('face', { sym: 'eɪ', key: 'd[ay]', at: [[0.17, 0.46], [0.24, 0.22]], lips: 'relaxed, then slightly spread', tongue: 'from middle height up toward /ɪ/',
    how: 'Start at /e/ and glide up toward /ɪ/. The first part is the strong one.', spell: 'a_e (face), ay (day), eigh (eight)', words: { us: 'name day face eight', uk: 'name baby paper day' } }),
  D('price', { sym: 'aɪ', key: 'm[y]', at: [[0.42, 0.95], [0.26, 0.26]], lips: 'open, then slightly spread', tongue: 'from low up toward /ɪ/',
    how: 'Open wide, then glide up toward /ɪ/ as the jaw closes.', spell: 'i_e (time), y (my), igh (high)', words: ['my time high behind'] }),
  D('choice', { sym: 'ɔɪ', key: 'b[oy]', at: [[0.9, 0.6], [0.28, 0.24]], lips: 'rounded, then spread', tongue: 'from the back forward to /ɪ/',
    how: 'Start with round lips as for /ɔː/, then glide to /ɪ/ as the lips spread.', spell: 'oy (boy), oi (coin)', words: ['coin voice boy toy'] }),
  D('mouth', { sym: 'aʊ', key: 'n[ow]', at: [[0.45, 0.95], [0.74, 0.28]], lips: 'open, then rounded', tongue: 'from low up toward /ʊ/',
    how: 'Open wide, then round the lips as the sound glides toward /ʊ/.', spell: 'ow (now), ou (house)', words: { us: 'now out mouth about', uk: 'now house mouth out' } }),
  D('goat', { sym: { us: 'oʊ', uk: 'əʊ' }, key: 'n[o]', at: { us: [[0.86, 0.42], [0.78, 0.2]], uk: [[0.52, 0.5], [0.74, 0.24]] }, lips: { us: 'rounded from the start', uk: 'neutral, then rounded' }, tongue: { us: 'at the back, up toward /ʊ/', uk: 'from the center up toward /ʊ/' },
    how: { us: 'Start with round lips and the tongue at the back, then glide up toward /ʊ/.', uk: 'Start in the center of the mouth at /ə/ with relaxed lips, then round them toward /ʊ/.' }, spell: 'o (no), ow (snow), oa (boat), o_e (home)', words: ['no snow window yellow'],
    differs: 'The same words, a different start: American lips are round from the beginning, British lips only at the end.' }),

  // ---- consonants, voiceless before voiced in each pair
  C('p', 'p', false, 'stop', 'both lips', { key: '[p]en', pair: 'b', how: 'Close both lips, let the air build up, and release it with a small puff.', spell: 'p (cup), pp (happy)', words: ['paper happy cup ship'] }),
  C('b', 'b', true, 'stop', 'both lips', { key: '[b]ad', pair: 'p', how: 'Close both lips as for /p/, but let the voice buzz and leave out the puff.', spell: 'b (bad), bb (rubber)', words: ['bad baby job book'] }),
  C('t', 't', false, 'stop', 'tongue tip on the ridge behind the upper teeth', { key: '[t]ea', pair: 'd', how: 'Press the tongue tip on the ridge behind the upper teeth and release it with a small puff.', spell: 't (tea), tt (letter), ed (stopped)', words: ['tea time water hat'],
    differs: 'Between vowels, as in water, American English turns it into a quick tap that sounds close to /d/. Narrow transcriptions write it [ɾ]. British English usually keeps a clear /t/, or in some accents replaces it with a catch in the throat [ʔ].' }),
  C('d', 'd', true, 'stop', 'tongue tip on the ridge behind the upper teeth', { key: '[d]og', pair: 't', how: 'The same position as /t/, with the voice on and no puff.', spell: 'd (dog), dd (add), ed (played)', words: ['dog dinner red bird'] }),
  C('k', 'k', false, 'stop', 'back of the tongue on the soft palate', { key: '[k]ey', pair: 'g', how: 'Press the back of the tongue against the soft part of the roof of the mouth and release it with a small puff.', spell: 'k (key), c (coffee), ck (back), ch (school)', words: ['key coffee book work'] }),
  C('g', 'ɡ', true, 'stop', 'back of the tongue on the soft palate', { key: '[g]ood', pair: 'k', how: 'The same position as /k/, with the voice on and no puff.', spell: 'g (good), gg (egg), gu (guest)', words: ['good sugar big dog'] }),
  C('ch', 'tʃ', false, 'affricate', 'tongue tip and blade behind the ridge', { key: '[ch]air', pair: 'j', how: 'Block the air as for /t/, then release it slowly into /ʃ/. It is one sound, with the lips pushed forward.', spell: 'ch (chair), tch (watch), t (picture)', words: ['chair teacher watch'] }),
  C('j', 'dʒ', true, 'affricate', 'tongue tip and blade behind the ridge', { key: '[j]ob', pair: 'ch', how: 'The same movement as /tʃ/ with the voice on: /d/ released into /ʒ/.', spell: 'j (job), g (age), dge (bridge)', words: ['job age bridge'] }),
  C('f', 'f', false, 'fricative', 'lower lip against the upper teeth', { key: '[f]ish', pair: 'v', how: 'Rest the upper teeth on the lower lip and blow.', spell: 'f (fish), ff (coffee), ph (phone), gh (laugh)', words: ['fish four coffee leaf'] }),
  C('v', 'v', true, 'fricative', 'lower lip against the upper teeth', { key: '[v]ery', pair: 'f', how: 'The same position as /f/ with the voice on, so that the lip tickles.', spell: 'v (very), f (of)', words: ['voice very love vision'] }),
  C('th', 'θ', false, 'fricative', 'tongue tip at the upper teeth', { key: '[th]ree', pair: 'dh', how: 'Put the tongue tip lightly between or just behind the front teeth and blow gently.', spell: 'th (three)', words: ['three think mouth tooth'] }),
  C('dh', 'ð', true, 'fricative', 'tongue tip at the upper teeth', { key: '[th]is', pair: 'th', how: 'The same position as /θ/ with the voice on.', spell: 'th (this)', words: ['mother this father breathe'] }),
  C('s', 's', false, 'fricative', 'tongue close to the ridge behind the upper teeth', { key: '[s]un', pair: 'z', how: 'Bring the tongue tip close to the ridge, leave a narrow groove down the middle and let the air hiss.', spell: 's (sun), c (city), ss (miss), sc (scene)', words: ['sun city soup voice'] }),
  C('z', 'z', true, 'fricative', 'tongue close to the ridge behind the upper teeth', { key: '[z]oo', pair: 's', how: 'The same position as /s/ with the voice on, like a bee.', spell: 'z (zoo), s (easy), zz (buzz)', words: ['easy zoo music buzz'] }),
  C('sh', 'ʃ', false, 'fricative', 'tongue behind the ridge, lips forward', { key: '[sh]ip', pair: 'zh', how: 'Pull the tongue back a little from /s/, push the lips forward and let a wide, quiet stream of air out, as when asking for silence.', spell: 'sh (ship), ti (nation), ch (machine), s (sugar)', words: ['ship shoe fish machine'] }),
  C('zh', 'ʒ', true, 'fricative', 'tongue behind the ridge, lips forward', { key: 'vi[si]on', pair: 'sh', how: 'The same position as /ʃ/ with the voice on.', spell: 'si (vision), s (measure), ge (beige)', words: ['vision measure pleasure'], note: 'It hardly ever begins an English word.' }),
  C('h', 'h', false, 'fricative', 'open throat', { key: '[h]at', how: 'Breathe out audibly. The mouth is already in position for the vowel that follows.', spell: 'h (hat), wh (who)', words: ['hat hand here behind'] }),
  C('m', 'm', true, 'nasal', 'both lips', { key: '[m]an', how: 'Close the lips and hum.', spell: 'm (man), mm (summer), mb (climb)', words: ['man moon name time'] }),
  C('n', 'n', true, 'nasal', 'tongue tip on the ridge behind the upper teeth', { key: '[n]o', how: 'Press the tongue tip on the ridge as for /d/ and hum through the nose.', spell: 'n (no), nn (dinner), kn (know)', words: ['no dinner sun name'] }),
  C('ng', 'ŋ', true, 'nasal', 'back of the tongue on the soft palate', { key: 'si[ng]', how: 'Raise the back of the tongue as for /ɡ/ and hum through the nose. Do not add a /ɡ/ after it in sing.', spell: 'ng (sing), n before k (think)', words: ['sing long young finger'], note: 'It never begins an English word.' }),
  C('l', 'l', true, 'approximant', 'tongue tip on the ridge, air around the sides', { key: '[l]eg', how: 'Touch the ridge with the tongue tip and let the voice flow around the sides of the tongue.', spell: 'l (leg), ll (yellow)', words: ['leg love yellow feel'],
    differs: 'At the end of a word, as in feel, the back of the tongue rises too (“dark l”, written [ɫ]). American English tends to use the dark sound everywhere, British English only before a consonant or at the end.' }),
  C('r', 'r', true, 'approximant', 'tongue raised toward the roof without touching', { key: '[r]ed', how: 'Curl the tongue tip up, or bunch the whole tongue, without touching the roof of the mouth. Round the lips slightly.', spell: 'r (red), rr (sorry), wr (write)', words: ['red run tree very'],
    note: 'Many dictionaries, including Wiktionary, write it /ɹ/. In strict IPA, [r] is the rolled r of Spanish or Italian.',
    differs: 'American English pronounces every written r. British English pronounces it only before a vowel, so car is /kɑːr/ in American and /kɑː/ in British English.' }),
  C('y', 'j', true, 'approximant', 'front of the tongue near the hard palate', { key: '[y]es', how: 'Raise the tongue as for /iː/, then move straight on to the next vowel.', spell: 'y (yes), hidden before u (music)', words: ['yes young yellow music'],
    differs: 'After /t/, /d/ and /n/, American English usually drops it: new is /nuː/ in American and /njuː/ in British English.' }),
  C('w', 'w', true, 'approximant', 'rounded lips, back of the tongue raised', { key: '[w]ater', how: 'Round the lips tightly as for /uː/, then open quickly into the next vowel.', spell: 'w (water), wh (when), u after q (queen)', words: ['water work window queen'] }),
];

const BY = new Map(SOUNDS.map((s) => [s.id, s]));
export const soundById = (id) => BY.get(id) || null;
/** A field that may differ per accent. */
export const pick = (v, acc) => (v && typeof v === 'object' && !Array.isArray(v) && ('us' in v || 'uk' in v) ? v[acc] : v);
export const symbol = (s, acc) => pick(s.sym, acc) || pick(s.sym, acc === 'us' ? 'uk' : 'us');
export const hasSound = (s, acc) => !s.in || s.in === acc;
export const wordsFor = (s, acc) => { const w = Array.isArray(s.words) ? s.words[0] : s.words[acc] || ''; return w.split(' ').filter(Boolean); };
export const other = (acc) => (acc === 'us' ? 'uk' : 'us');

// ---- marks and the symbols other dictionaries use ------------------------------------------------
export const MARKS = [
  ['ˈ', 'Main stress', 'The syllable after it is the strongest one.', 'about', 'əˈbaʊt'],
  ['ˌ', 'Second stress', 'The syllable after it is strong, but less than the main one.', 'explanation', 'ˌekspləˈneɪʃən'],
  ['ː', 'Length', 'The vowel before it is long.', 'see', 'siː'],
  ['.', 'Syllable break', 'Shows where one syllable ends and the next begins.', 'color', 'ˈkʌl.ər'],
  ['/ /', 'Slashes', 'The sounds that matter for telling words apart. Dictionaries mostly use these.', 'water', 'ˈwɔːtər'],
  ['[ ]', 'Brackets', 'A closer description of one way of saying the word.', '', ''],
  ['( )', 'Parentheses', 'The sound inside may be left out.', '', ''],
];
/** symbol, what it means, the matching sound on this page */
export const VARIANTS = [
  ['ɹ', 'The precise symbol for the English r.', 'r'],
  ['ɛ', 'Another way to write the vowel of bed.', 'dress'],
  ['ɝ', 'One symbol for the American vowel of bird.', 'nurse'],
  ['ɚ', 'One symbol for the American ending of water.', 'letter'],
  ['ɐ', 'Used by some for the vowel of cup.', 'strut'],
  ['ɛː', 'A newer way to write the British vowel of hair.', 'square'],
  ['i, u, ɑ, ɔ', 'Without a length mark: American transcriptions often leave it out.', ''],
  ['t͡ʃ, d͡ʒ', 'The tie bar shows that the two symbols are one sound.', 'ch'],
  ['ɾ', 'The quick American t or d in water and ladder.', 't'],
  ['ʔ', 'A catch in the throat, as in the middle of uh-oh.', ''],
  ['ɫ', 'The dark l at the end of feel.', 'l'],
  ['ʰ', 'A puff of air after the sound before it.', 'p'],
  ['n̩, l̩', 'A small stroke below: the consonant is a syllable by itself, as in button and little.', ''],
  ['x', 'The rough sound at the end of Scottish loch.', ''],
];

// ---- reading a transcription -----------------------------------------------------------------------
// Which of the sounds above are in "/ˈwɔtɚ/"? Longest symbols first, and never across a stress mark.
const R = '[rɹɻ]';
const END = '(?![iɪeɛæaɑɒɔoʊuʌɐəɜɝɚʉɨᵻ])'; // before a vowel, as in very, the r begins the next syllable
const COMMON = [['tʃ', 'ch'], ['dʒ', 'j'], ['eɪ', 'face'], ['aɪ', 'price'], ['ɑɪ', 'price'], ['ʌɪ', 'price'], ['ɔɪ', 'choice'], ['oɪ', 'choice'], ['aʊ', 'mouth'], ['æʊ', 'mouth'], ['oʊ', 'goat'], ['əʊ', 'goat'], ['əʉ', 'goat'], ['ɔʊ', 'goat'],
  ['iː', 'fleece'], ['uː', 'goose'], ['ʉː', 'goose'], ['ɑː', 'palm'], ['ɔː', 'thought'], ['ɪ', 'kit'], ['ᵻ', 'kit'], ['ɛ', 'dress'], ['e', 'dress'], ['æ', 'trap'], ['ʌ', 'strut'], ['ɐ', 'strut'], ['ʊ', 'foot'], ['ə', 'schwa'], ['ɨ', 'schwa'],
  ['p', 'p'], ['b', 'b'], ['t', 't'], ['d', 'd'], ['k', 'k'], ['ɡ', 'g'], ['f', 'f'], ['v', 'v'], ['θ', 'th'], ['ð', 'dh'], ['s', 's'], ['z', 'z'], ['ʃ', 'sh'], ['ʒ', 'zh'], ['h', 'h'], ['m', 'm'], ['n', 'n'], ['ŋ', 'ng'], ['l', 'l'], ['ɫ', 'l'], [R, 'r'], ['j', 'y'], ['w', 'w'], ['ʍ', 'w']];
const TABLE = {
  us: [[`(?:ɝː?|ɜ˞ː?|ɜː?${R}|əː${R})`, 'nurse'], [`(?:ɚ|ə${R}${END})`, 'letter'], [`ɑː?${R}${END}`, 'start'], [`(?:ɔː?|oː?)${R}${END}`, 'north'], [`(?:ɪə?|iː?|iə)${R}${END}`, 'near'], [`(?:ɛə?|eə?|ɛː)${R}${END}`, 'square'], [`(?:ʊə?|uː?)${R}${END}`, 'cure'],
    ['ɑ', 'palm'], ['ɒː?', 'palm'], ['a', 'trap'], ['ɔ', 'thought'], ['oː?', 'goat'], ['u', 'goose'], ...COMMON],
  uk: [['(?:ɪə|iə|ɪː)', 'near'], ['(?:eə|ɛə|ɛː|eː)', 'square'], ['(?:ʊə|ɵː|uə)', 'cure'], ['(?:ɜː?|əː)', 'nurse'], ['oː', 'thought'], ['ɒ', 'lot'], ['ɑ', 'palm'], ['a', 'trap'], ['u', 'goose'], ...COMMON],
};
const LEX = Object.fromEntries(Object.entries(TABLE).map(([k, t]) => [k, t.map(([p, id]) => [new RegExp(p, 'y'), id])]));
const VOWEL = /[iɪeɛæaɑɒɔoʊuʌɐəɜɝɚʉɨᵻ]/;

/** Sound ids in the order they are heard. Symbols it does not know are skipped. */
export function soundsIn(ipa, acc = 'us') {
  const plain = String(ipa || '').normalize('NFC').replace(/[\u0361\u035C\u0329\u032F\u0303\u031A\u02D1ʰ‿]/g, '').replace(/g/g, 'ɡ').replace(/ɹ̩/g, 'ɚ');
  // "(ɹ)" at the end of a British transcription is not normally heard; in an American one it is
  const text = plain.replace(/\(([^)]*)\)/g, (_, x) => (acc === 'us' && /^[rɹ]$/.test(x) ? x : '')).replace(/^[\s/[]+|[\s/\]]+$/g, '');
  const out = [];
  const marked = text.includes('ː');
  for (const part of text.split(/[ˈˌ.\s-]+/)) {
    for (let i = 0; i < part.length;) {
      let best = null;
      for (const [re, id] of LEX[acc]) {
        re.lastIndex = i;
        const m = re.exec(part);
        if (m && (!best || m[0].length > best.n)) best = { id, n: m[0].length };
      }
      if (part[i] === 'i' && best?.n === 1) best = null;
      if (best) { out.push(best.id); i += best.n; continue; }
      if (part[i] === 'i') out.push(isWeakI(text, part, i, marked) ? 'happy' : 'fleece');
      i++;
    }
  }
  return out;
}
// Plain /i/ is the weak vowel of happy when long vowels carry a length mark, or at the end of an unstressed syllable.
function isWeakI(text, part, i, marked) {
  if (marked) return true;
  if ([...text].filter((c) => VOWEL.test(c)).length < 2) return false;
  const at = text.lastIndexOf(part) + i;
  const before = text.slice(0, at);
  const stressed = /[ˈˌ][^ˈˌ.iɪeɛæaɑɒɔoʊuʌɐəɜɝɚ]*$/.test(before);
  const next = text[at + 1] || '';
  return !stressed && (next === '' || next === '.' || next === ' ' || VOWEL.test(next));
}
