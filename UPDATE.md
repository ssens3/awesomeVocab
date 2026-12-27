# Updating a copy that already runs

This update turns awesomeVocab into a public website: anyone can sign in with Google, everyone has a private dictionary, and everyone except you can add 50 new words a day. It works for a copy of the first or the second version. Time needed: about 15 minutes.

**It costs nothing.** Stay on the free Spark plan. Do not upgrade, even if a Firebase page suggests it.

**Your words are safe.** They live in Firestore and in your browser, not in these files. Nothing saved is converted, moved or rewritten.

Do the steps in this order. Steps 2 and 3 are new: this time the Firebase console needs two changes.

## 1. Make a backup

1. Open your site and wait until it says "Synced" beneath your name.
2. Open **Import and export** and click **Download backup**. Keep the `.json` file.

## 2. Make yourself the owner

Do this first, so your account never has a limit, not even for a minute.

1. Open <https://console.firebase.google.com> and choose your project.
2. Open **Authentication**, **Users**. Find your email address and copy the **User UID** beside it.
3. Open **Firestore**, **Data**. At the top level, where you see `users`, click **Start collection**.
4. **Collection ID:** `owners`. Click **Next**.
5. **Document ID:** paste your User UID. Do not use Auto-ID.
6. Add one field: name `owner`, type **boolean**, value **true**. (Only the document ID counts. The console wants at least one field.) Click **Save**.

Nobody can create or change this record through the website, only someone with access to your Firebase console. To change the owner later, add a document with the new User UID and delete the old one.

## 3. Publish the new security rules

The daily limit is enforced here, on Google's servers.

1. Unzip `awesomeVocab-update.zip` and open the `awesomeVocab-update` folder. It holds only what changed.
2. In Firestore, open the **Rules** tab and delete everything in the editor.
3. Open `firestore.rules` from the folder, copy all of it, paste it in, and click **Publish**.

If your old rules let in only your own email address, that restriction is now gone, on purpose: everyone may sign in, and everyone reaches only their own data. Your site keeps working between this step and the next.

## 4. Check that everyone may sign in

1. In **Authentication**, **Settings**, **User actions**: **Enable create (sign-up)** must be on. It is by default.
2. Open <https://console.cloud.google.com/auth/audience> and choose your project at the top. **User type** should be **External**, and **Publishing status** should be **In production**. If it says **Testing**, click **Publish app**.

## 5. Upload the new files

1. Open your repository on GitHub, `https://github.com/YOURNAME/awesomeVocab`. Stay on its front page, where you see `index.html`.
2. Click **Add file**, then **Upload files**.
3. Select **everything inside** the `awesomeVocab-update` folder and drag it onto the page. Drag the contents, not the folder itself.
4. Wait until all 50 files are listed. Check that the names start with `scripts/`, `styles/` and so on, not with `awesomeVocab-update/`.
5. Click **Commit changes**.

Files with the same name are replaced, and all others stay.

**Your Firebase values are not touched.** The update leaves out `scripts/firebase/config.js` on purpose. Do not upload the full `awesomeVocab.zip` over your copy: it contains an empty `config.js`.

*Using GitHub Desktop?* Copy the contents of the folder over your local copy, choose to replace, then **Commit to main** and **Push origin**.

## 6. Wait, then reload

1. In the repository, open the **Actions** tab. When the newest run has a green check mark, the new files are online. This usually takes one to three minutes.
2. Browsers may keep the old files for 10 minutes. Wait that long, then reload the site **twice**.
3. On a phone, close the site or app completely and open it again.

## 7. Check it

With your own account:

| Do this | You should see |
|---|---|
| Open **Settings** | "This is the owner account." No counter, here or on Home. |
| Open **My words** | The same number of entries as before. |
| Open a word you wrote notes on | The notes, categories and review date are still there. |
| Search a new word | It is added as always. |

With a second Google account, in a private window:

| Do this | You should see |
|---|---|
| Open the site without signing in | A card on Home, "Keep a dictionary of your own". |
| Sign in | An empty dictionary and **0/50 words used today**. None of your words. |
| Search `bank`, then `bank` again | **1/50**, and it stays there. |
| **Import and export**: paste 60 words, click **Check this list** | How many fit today, and how many will not be added. |
| Import them (tick **Quick import** to make it fast) | 50/50, and a list of what was left out. |
| Search one more new word | Its meaning, and a message that it was not added and when you can add more. |

## If something is wrong

| What you see | What to do |
|---|---|
| "The database refused to count new words" | Step 3 is missing: the current `firestore.rules` is not published. Allow a few minutes after publishing. |
| You see the counter yourself | The document ID in `owners` must be exactly your User UID, without spaces (step 2). Then click **Sync now** in Settings. |
| No change at all | Wait 10 minutes and reload twice. If it stays, check that the repository has a folder `scripts/quota`. |
| A blank page | Old and new files are mixed. Wait 10 minutes, then press Ctrl+Shift+R (Mac: Cmd+Shift+R). If it stays blank, some files are missing: repeat step 5. |
| "This device only" and no sign-in button | `config.js` was overwritten with the empty one. On GitHub, open `scripts/firebase/config.js`, click **History**, open the older version, copy your values and paste them back in. |
| A folder `awesomeVocab-update` in the repository | The outer folder was dragged. Upload again, this time only its contents. |

**Going back:** upload the files of the earlier version again, except `config.js`. They can read everything the new version saved, and they work with the new rules for the owner. If you no longer have them, open the repository's **Commits** list on GitHub, choose the last commit before the update, and use **Browse files**, then **Code**, **Download ZIP**.

## What changes in your database

Nothing existing. These are new:

- `owners/{User UID}`: the record you make in step 2.
- `users/{User UID}/usage`: the daily counts. The owner has none.
- `day` or `from` on new entries of regular accounts: the proof that the word was counted.

## If you changed the code yourself

These files are replaced if you come from the first version, so save your own edits first. An asterisk marks the ones that also differ from the second version.

- `LICENSES.md`
- `firestore.rules` *
- `index.html` *
- `manifest.webmanifest` *
- `scripts/backup/backup-page.js` *
- `scripts/backup/export.js`
- `scripts/backup/import.js` *
- `scripts/categories/categories.js`
- `scripts/categories/category-pages.js`
- `scripts/categories/color.js`
- `scripts/core/store.js` *
- `scripts/core/ui.js`
- `scripts/core/util.js`
- `scripts/dictionary/audio.js`
- `scripts/dictionary/lexicon.js`
- `scripts/dictionary/lookup.js`
- `scripts/dictionary/wiktionary.js`
- `scripts/entries/custom-form.js` *
- `scripts/entries/entries.js` *
- `scripts/entries/entry-list.js`
- `scripts/entries/entry-page.js`
- `scripts/entries/sections.js`
- `scripts/firebase/account.js` *
- `scripts/firebase/auth.js` *
- `scripts/firebase/sync.js` *
- `scripts/flashcards/recommend.js`
- `scripts/flashcards/study-page.js`
- `scripts/home/home-page.js` *
- `scripts/main.js` *
- `scripts/search/search-bar.js`
- `scripts/search/search-page.js` *
- `scripts/settings/settings-page.js` *
- `scripts/settings/settings.js`
- `styles/base.css` *
- `styles/components.css` *
- `styles/pages.css`
- `sw.js` *

New since the second version: `firebase.json`, `scripts/firebase/cloud.js`, `scripts/quota/meter.js`, `scripts/quota/quota.js`, `scripts/settings/privacy-page.js`, `tools/check-rules.mjs`.

New since the first: `scripts/dictionary/phrases.js`, `scripts/entries/custom-form.js`, `scripts/ipa/ipa-page.js`, `scripts/ipa/sounds.js`, `scripts/ipa/words.js`.
