# Updating a copy that already runs

For anyone who set awesomeVocab up with the first version. You replace files on GitHub, and nothing else: no Firebase settings, no rules, no new accounts.

**Your words are safe.** They live in Firestore and in your browser, not in these files. Nothing saved is converted or rewritten.

## 1. Make a backup

1. Open your site and wait until it says "Synced" beneath your name.
2. Open **Import and export** and click **Download backup**. Keep the `.json` file.

## 2. Upload the new files

1. Unzip `awesomeVocab-update.zip` on your computer and open the `awesomeVocab-update` folder. It holds only what changed.
2. Open your repository on GitHub, `https://github.com/YOURNAME/awesomeVocab`. Stay on its front page, where you see `index.html`.
3. Click **Add file**, then **Upload files**.
4. Select **everything inside** the `awesomeVocab-update` folder and drag it onto the page. Drag the contents, not the folder itself.
5. Wait until all 39 files are listed. Check that the names start with `scripts/`, `styles/` and so on, not with `awesomeVocab-update/`.
6. Click **Commit changes**.

Files with the same name are replaced, and all others stay.

**Your Firebase values are not touched.** The update leaves out `scripts/firebase/config.js` on purpose. Do not upload the full `awesomeVocab.zip` over your copy: it contains an empty `config.js`.

*Using GitHub Desktop?* Copy the contents of the folder over your local copy, choose to replace, then **Commit to main** and **Push origin**.

## 3. Wait, then reload

1. In the repository, open the **Actions** tab. When the newest run has a green check mark, the new files are online. This usually takes one to three minutes.
2. Browsers may keep the old files for 10 minutes. Wait that long, then reload the site **twice**.
3. On a phone, close the site or app completely and open it again.

## 4. Check it

| Do this | You should see |
|---|---|
| Look at the menu | **IPA** between Categories and Progress. On a phone, it is in the bar at the bottom. |
| Open **My words** | The same number of entries as before. |
| Open a word you wrote notes on | The notes, categories and review date are still there. |
| Search `a blessing in disguise` | One entry, *blessing in disguise*. Search it again: the same entry opens. |
| Search `dot the i's and cross the t's` | One entry, not separate words. |
| Search `easy come, easy go` | One entry, although it has a comma. |
| Search `flumpish wotsit` | "No dictionary source has this phrase", and **Create custom entry**. |
| Create it with a meaning, an example and a category | The entry opens, marked "custom". It is in **My words**, in its category and in **Study**. |
| Click **Edit entry**, change the meaning, save | The new meaning. Then delete it with the **...** menu and try **Undo**. |
| Open **IPA**, choose **ʃ**, click **Hear the sound** | A recording, and the examples *ship*, *shoe*, *fish* with their transcriptions. |
| Switch to **British** | */oʊ/* becomes */əʊ/* under Diphthongs, and */ɒ/* appears under Vowels. |
| Open **Study** and answer a card | Works as before. |

## If something is wrong

| What you see | What to do |
|---|---|
| No change at all | Wait 10 minutes and reload twice. If it stays, check that the repository has a folder `scripts/ipa`. |
| A blank page | Old and new files are mixed. Wait 10 minutes, then press Ctrl+Shift+R (Mac: Cmd+Shift+R). If it stays blank, some files are missing: repeat step 2. |
| "This device only" and no sign-in button | `config.js` was overwritten with the empty one. On GitHub, open `scripts/firebase/config.js`, click **History**, open the older version, copy your values and paste them back in. |
| A folder `awesomeVocab-update` in the repository | The outer folder was dragged. Upload again, this time only its contents. |

**Going back:** upload the files of the first version again, except `config.js`. It can read everything the new version saved. If you no longer have them, open the repository's **Commits** list on GitHub, choose the last commit before the update, and use **Browse files**, then **Code**, **Download ZIP**.

## What changes in your database

Nothing existing. Two optional fields can appear on entries saved from now on:

- `custom: true` on entries you write yourself.
- `also`, a list of other wordings that led to the same phrase.

Older entries work without them. Words you added by hand in the first version count as custom entries straight away and can be edited.

## If you changed the code yourself

These files are replaced, so save your own edits first:

- `scripts/backup/backup-page.js`
- `scripts/backup/export.js`
- `scripts/backup/import.js`
- `scripts/categories/categories.js`
- `scripts/categories/category-pages.js`
- `scripts/categories/color.js`
- `scripts/core/store.js`
- `scripts/core/ui.js`
- `scripts/core/util.js`
- `scripts/dictionary/audio.js`
- `scripts/dictionary/lexicon.js`
- `scripts/dictionary/lookup.js`
- `scripts/dictionary/wiktionary.js`
- `scripts/entries/entries.js`
- `scripts/entries/entry-list.js`
- `scripts/entries/entry-page.js`
- `scripts/entries/sections.js`
- `scripts/firebase/auth.js`
- `scripts/flashcards/recommend.js`
- `scripts/flashcards/study-page.js`
- `scripts/home/home-page.js`
- `scripts/main.js`
- `scripts/search/search-bar.js`
- `scripts/search/search-page.js`
- `scripts/settings/settings-page.js`
- `scripts/settings/settings.js`
- `styles/base.css`
- `styles/components.css`
- `styles/pages.css`
- `sw.js`

New: `UPDATE.md`, `scripts/dictionary/phrases.js`, `scripts/entries/custom-form.js`, `scripts/ipa/ipa-page.js`, `scripts/ipa/sounds.js`, `scripts/ipa/words.js`.
