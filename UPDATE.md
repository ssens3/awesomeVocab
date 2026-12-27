# Updating a copy that already runs

This update adds the **Morphology** section: the roots, prefixes and suffixes in your words. It works for a copy of any earlier version. Time needed: about 5 minutes, or 15 if you have not finished the update that made the site public.

**It costs nothing.** Stay on the free Spark plan. Do not upgrade, even if a Firebase page suggests it.

**Your words are safe.** They live in Firestore and in your browser, not in these files. Nothing saved is converted, moved or rewritten. The new section reads the words you already have, so your collection is there as soon as you open it.

## 1. Make a backup

1. Open your site and wait until it says "Synced" beneath your name.
2. Open **Import and export** and click **Download backup**. Keep the `.json` file.

## 2. Is the public version already set up?

This release changes **nothing** in Firebase. But the release before it needed two changes there. Skip this step only if both are true:

- In the Firebase console, **Firestore**, **Data** shows a collection `owners` with your User UID as the document ID.
- In **Firestore**, **Rules**, the text contains the word `owners`.

If not, do both now, before you upload:

**Make yourself the owner.** Then your account never has a daily limit.

1. Open <https://console.firebase.google.com> and choose your project.
2. Open **Authentication**, **Users**. Find your email address and copy the **User UID** beside it.
3. Open **Firestore**, **Data**. At the top level, where you see `users`, click **Start collection**.
4. **Collection ID:** `owners`. Click **Next**.
5. **Document ID:** paste your User UID. Do not use Auto-ID.
6. Add one field: name `owner`, type **boolean**, value **true**. Click **Save**.

**Publish the security rules.** They enforce the daily limit and keep everyone's data private.

1. In Firestore, open the **Rules** tab and delete everything in the editor.
2. Open `firestore.rules` from the update folder, copy all of it, paste it in, and click **Publish**.

**Check that everyone may sign in.**

1. In **Authentication**, **Settings**, **User actions**: **Enable create (sign-up)** must be on.
2. Open <https://console.cloud.google.com/auth/audience> and choose your project at the top. **User type** should be **External**, and **Publishing status** should be **In production**. If it says **Testing**, click **Publish app**.

## 3. Upload the new files

Unzip `awesomeVocab-update.zip`. The folder `awesomeVocab-update` holds only what changed: 61 files.

**With GitHub Desktop**

1. In GitHub Desktop, choose **Repository**, then **Show in Explorer** (Mac: **Show in Finder**). This is your local copy.
2. Open the `awesomeVocab-update` folder, select **everything inside it**, and copy it into your local copy. Choose to replace the files.
3. Back in GitHub Desktop, the changed files are listed on the left. Type a short summary and click **Commit to main**.
4. Click **Push origin** at the top. **Without this click, nothing reaches GitHub:** a commit alone stays on your computer. Afterward the button says **Fetch origin**.

**In the browser instead**

1. Open your repository on GitHub. Stay on its front page, where you see `index.html`.
2. Click **Add file**, then **Upload files**, and drag **everything inside** the `awesomeVocab-update` folder onto the page. Drag the contents, not the folder itself.
3. Wait until all 61 files are listed. The names must start with `scripts/`, `styles/`, `data/` and so on, not with `awesomeVocab-update/`.
4. Click **Commit changes**.

**Your Firebase values are not touched.** The update leaves out `scripts/firebase/config.js` on purpose. Do not copy the full `awesomeVocab.zip` over your site: it contains an empty `config.js`.

## 4. Wait, then reload

1. In the repository, open the **Actions** tab. When the newest run has a green check mark, the new files are online. This usually takes one to three minutes.
2. Browsers may keep the old files for 10 minutes. Wait that long, then reload the site **twice**.
3. On a phone, close the site or app completely and open it again.

## 5. Check it

| Do this | You should see |
|---|---|
| Look at the menu (on a phone: **More**) | **Morphology**, below **IPA**. |
| Open it | Three collections, already filled from the words you have. With an empty dictionary, three examples to try. |
| Choose a part | Its meaning, origin, original form, your words, and links under **Sources**. |
| Search `unhappiness`, then look at **Word formation** on its page | un-, hap, -y, -ness. Each one is a link. |
| Search `religion` | "Uncertain", with two candidates, lect and lig. |
| Search `bank` | No parts. The page says so instead of guessing. |
| Open **My words** | The same number of entries as before, with their notes and review dates. |

## If something is wrong

| What you see | What to do |
|---|---|
| No change at all | Did you click **Push origin**? On GitHub, the front page of the repository shows the time of the last commit. Then wait 10 minutes and reload twice. The repository should have a folder `scripts/morphology`. |
| "The list of word parts could not be loaded" | `data/morphology.json` is missing. Upload it into the folder `data`. |
| "The database refused to count new words" | Step 2 is missing: the current `firestore.rules` is not published. Allow a few minutes after publishing. |
| The counter appears although you are the owner | The document ID in `owners` must be exactly your User UID, without spaces. Then click **Sync now** in Settings. |
| A blank page | Old and new files are mixed. Wait 10 minutes, then press Ctrl+Shift+R (Mac: Cmd+Shift+R). If it stays blank, some files are missing: repeat step 3. |
| "This device only" and no sign-in button | `config.js` was overwritten with the empty one. On GitHub, open `scripts/firebase/config.js`, click **History**, open the older version, copy your values and paste them back in. |
| A folder `awesomeVocab-update` in the repository | The outer folder was copied. Do step 3 again, this time only with its contents. |

**Going back:** upload the files of the earlier version again, except `config.js`. They can read everything the new version saved. Favorites and review dates of word parts stay in the database and return with the next update.

## What changes in your database

Nothing existing, no new collection and no new rules. Two kinds of documents can appear when you use the new section:

- `users/{User UID}/personal/part_...`: a word part you marked as a favorite.
- `users/{User UID}/cards/part_...`: the review dates of a word part.

The collection itself is not stored. It is worked out from your words each time, so it uses none of the free allowance.

## If you changed the code yourself

These files are replaced, so save your own edits first. An asterisk marks the ones that differ from the last version. The others only differ from older ones.

- `firestore.rules`
- `index.html`
- `manifest.webmanifest`
- `scripts/backup/backup-page.js`
- `scripts/backup/export.js`
- `scripts/backup/import.js` *
- `scripts/categories/categories.js`
- `scripts/categories/category-pages.js`
- `scripts/categories/color.js`
- `scripts/core/store.js`
- `scripts/core/ui.js` *
- `scripts/core/util.js`
- `scripts/dictionary/audio.js`
- `scripts/dictionary/lexicon.js`
- `scripts/dictionary/lookup.js` *
- `scripts/dictionary/wiktionary.js`
- `scripts/entries/custom-form.js`
- `scripts/entries/entries.js`
- `scripts/entries/entry-list.js`
- `scripts/entries/entry-page.js` *
- `scripts/entries/sections.js` *
- `scripts/firebase/account.js`
- `scripts/firebase/auth.js`
- `scripts/firebase/sync.js`
- `scripts/flashcards/recommend.js`
- `scripts/flashcards/scheduler.js` *
- `scripts/flashcards/study-page.js` *
- `scripts/home/home-page.js`
- `scripts/ipa/ipa-page.js` *
- `scripts/main.js` *
- `scripts/search/search-bar.js`
- `scripts/search/search-page.js` *
- `scripts/settings/settings-page.js`
- `scripts/settings/settings.js` *
- `styles/base.css`
- `styles/components.css`
- `styles/pages.css` *
- `sw.js` *

New since the last version: `data/morphology.json`, `scripts/morphology/analyze.js`, `scripts/morphology/blocks.js`, `scripts/morphology/collection.js`, `scripts/morphology/etymology.js`, `scripts/morphology/morphology-page.js`, `scripts/morphology/reference.js`, `scripts/morphology/review.js`, `scripts/morphology/sense.js`, `scripts/morphology/stems.js`.
