# awesomeVocab

A personal dictionary that grows with every word you look up. Each meaning becomes an entry with its own notes, categories and flashcard.

**To set it up, follow [SETUP.md](SETUP.md). To update a copy that already runs, follow [UPDATE.md](UPDATE.md).** Sources and licenses are in [LICENSES.md](LICENSES.md).

It is plain HTML, CSS and JavaScript modules. There is no build step: what is in this folder is what runs.

## How it works

```
 search ──> already saved? ──yes──> open it, no request sent
               │ no
               ▼
        Wiktionary (live) + bundled dictionary (data/)
               │ group into meanings, suggest categories
               ▼
        IndexedDB on this device  <── every screen reads from here
               │ only what changed
               ▼
        Firestore  users/{uid}/...  <──> your other devices
```

**Local first.** Every change is saved on the device at once and copied to Firestore a moment later. That makes the app fast, lets it work offline, and keeps it far below the free quota: a sync asks only for documents changed since the last one.

If the same document was changed on two devices, the most recent edit wins. Entry IDs are built from the word and its meaning, so adding a word on two devices gives one entry, not two.

### Data in Firestore

| Path under `users/{uid}/` | Contents |
|---|---|
| `entries/{word_meaning}` | One meaning of one word: summary fields, plus `dict` with the dictionary data as JSON text |
| `personal/{same id}` | Notes, own definition, own examples, favorite, difficult, reminder |
| `cards/{same id}` | FSRS state: due date, last review, stability, difficulty, counts |
| `categories/{id}` | Name, color, second color, description, keywords |
| `categoryImages/{id}` | Cover image, 640 x 360, under about 150 KB |
| `settings/app` | All preferences |
| `studyHistory/{day_device}` | That day's answers |
| `searchHistory/{month_device}` | Recent searches, used for recommendations |

`personal` is separate from `entries` so that updating the dictionary data can never touch your notes. `dict` is JSON text because Firestore indexes every separate field, which would waste the free storage.

Two fields of an entry are optional, and older entries simply lack them: `custom: true` marks an entry you wrote yourself, and `also` lists other wordings that led to a phrase ("a blessing in disguise" for *blessing in disguise*).

### Folders

| Folder | What is in it |
|---|---|
| `scripts/core/` | Storage, router, small helpers, shared interface pieces |
| `scripts/dictionary/` | `wiktionary.js` fetches and parses, `lexicon.js` reads the bundled data, `meanings.js` separates meanings, `phrases.js` matches idioms whatever their punctuation or article, `lookup.js` merges it all, `audio.js` plays sound |
| `scripts/entries/` | Adding, refreshing, splitting and merging, the word list, the word page, and `custom-form.js` for entries you write |
| `scripts/search/` | Search box, category filter, results |
| `scripts/ipa/` | The IPA page. `sounds.js` describes the sounds and reads transcriptions, `words.js` holds the example words |
| `scripts/categories/` | Suggestions, pages, images. `color.js` is the only place a category color becomes CSS |
| `scripts/flashcards/` | FSRS scheduling, study sessions, recommendations |
| `scripts/stats/` | Study history and the progress page |
| `scripts/home/`, `settings/`, `backup/` | Dashboard, settings and themes, import and export |
| `scripts/firebase/` | `config.js` (yours to fill in), sign-in, sync |
| `data/` | Bundled dictionary: 121,000 words in 64 files. One lookup loads one file, about 200 KB compressed |
| `vendor/` | Firebase and FSRS code, kept here so the app depends on no other site to start |

## How meanings are separated

1. **Different origin, different entry.** Wiktionary numbers the etymologies of words that only look alike, such as *bank* (money) and *bank* (river).
2. **Same origin, different kind of thing.** *Crane* the bird and *crane* the machine share an origin. If WordNet's groups clearly place the senses in different concrete domains, they are split too.
3. **Noun, verb and adjective uses of one meaning stay together.**
4. Rare and obsolete meanings are offered, not saved automatically.

No free source draws these lines perfectly. When you disagree, use **Split into two meanings** or **Merge with another meaning** in the word's menu. Later updates respect your choice.

## How phrases are found

Dictionaries file "a blessing in disguise" under *blessing in disguise* and "not my cup of tea" under *someone's cup of tea*. The app asks Wiktionary about the likely titles in one request, then uses its search for titles that differ only in commas, apostrophes or capitals. Saved phrases are compared the same way before anything is added.

Commas are ambiguous: *easy come, easy go* is one proverb, *spill the beans, bite the bullet* are two idioms. Text with commas counts as one phrase if Wiktionary has it as one, otherwise as a list. "Double quotes" always keep it together.

## Sources considered and not used

| Source | Why not |
|---|---|
| Datamuse | Its documentation says a key becomes mandatory on 1 February 2027. A key in a public web page is visible to everyone. |
| Free dictionary APIs built on Wiktionary | They repackage Wiktionary with fewer fields and add another service that can fail. Asking Wiktionary directly gives more. |
| Merriam-Webster and similar | Need a key, limit daily use, and restrict how entries may be stored. |
| English Vocabulary Profile (Cambridge) | Not available as open data. |
| Firebase Cloud Storage | Not included in the free Spark plan. |

## Known limits

- **CEFR.** The open lists cover about 8,900 words, with one level per part of speech, not per meaning. Other words get an estimate from their frequency, always marked "est.". Checked against the published lists, the estimate is exact 40% of the time and within one level 85% of the time.
- **Etymology, idiom origins and usage notes** appear only where Wiktionary has them.
- **"What it adds"** in the synonym table compares definitions, frequency and level. No free source has written notes on nuance.
- **Collocations** are counted per spelling, so *bank account* also appears under the river meaning.
- **Category suggestions** are rules based on subject and wording, not a judgment. Correct them freely.
- **Rate limits.** Wiktionary allows a few hundred anonymous requests an hour. The app spaces its requests, and falls back to the bundled dictionary when refused.
- **Reminders** appear on Home. A site without a server cannot send notifications.
- **Computer voices** depend on the device, and are always labeled as such.
- **Phrase suggestions while typing** come only from your own dictionary, because the bundled word list has single words.
- **IPA page.** It covers General American and Southern British English, and notes only the most common differences within them. Single vowels have no recording, because the free ones are reference vowels, not English ones. Of the British examples, 23 have no free recording and use the computer voice. The tongue positions in the small chart are approximate.

## What was tested

Automated runs in Chromium covered the acceptance points of both briefs: word and phrase lookup, custom entries, the IPA page in both accents, themes and palettes against WCAG 2.1 AA, a 5,000-entry dictionary, offline start, hostile text in imported files, and updating from the first version with saved data in place.

These used stand-ins where the real service could not be reached from the test environment:

- **Wiktionary:** test pages written in the markup of live pages captured on 26 December 2026. Which idiom titles exist and redirect was read from the live site the same day. The app itself has not yet run against it.
- **Wikimedia Commons:** all 238 recordings on the IPA page were found on the live site, and the way their addresses are built was compared with live answers. In the tests, a stand-in sound was played.
- **Sign-in:** Google's official Firebase Auth emulator. The real Google pop-up was not opened.
- **Firestore:** the real Firebase SDK against a local imitation of the service. `firestore.rules` has not been run by Google's own checker. The Rules Playground in step 6 does that.

Step 10 of SETUP.md checks exactly these parts on the real services. Safari and Firefox were not tested.
