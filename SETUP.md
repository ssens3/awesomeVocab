# Setting up awesomeVocab

Time needed: about 30 minutes. Cost: nothing. You need a Google account and a GitHub account.

You can try the app before any of this (see "Try it on your computer" at the end). Without Firebase it saves words on that one device. The steps below add sign-in and sync.

**The order matters:** Firebase first (steps 1 to 6), then GitHub (steps 7 to 9), then testing (step 10).

Replace these two names wherever they appear:

- `YOURNAME`: your GitHub user name
- `YOURPROJECT`: the project ID Firebase gives you, such as `awesomevocab-4f2a1`

---

## Step 1. Create the Firebase project

Firebase is Google's service for sign-in and data storage. The project is the container for both.

1. Open <https://console.firebase.google.com> and sign in.
2. Click **Create a Firebase project** (or **Add project**).
3. Type `awesomeVocab` as the name. Click **Continue**.
4. If it offers Gemini or Google Analytics, switch them **off**. The app does not use them.
5. Click **Create project**, wait, then **Continue**.

At the bottom left you should see **Spark**, "no-cost". Leave it there. **Never click Upgrade.** On Spark there is no payment method, so nothing can be charged.

## Step 2. Get your configuration

This tells the app which Firebase project is yours.

1. On the project's overview page, click the web icon **`</>`** (under "Add app" if you do not see it).
2. App nickname: `awesomeVocab`. Leave **Firebase Hosting** unchecked, because GitHub Pages does the hosting.
3. Click **Register app**.
4. You now see code with `const firebaseConfig = { ... }`. Keep this page open.

You can find it again under the gear icon, **Project settings**, **General**, **Your apps**.

## Step 3. Put the configuration in the app

1. Unzip the project and open `scripts/firebase/config.js` in a text editor (Notepad, TextEdit or VS Code).
2. Copy these four values between the quotes:

   ```js
   export const firebaseConfig = {
     apiKey: 'AIzaSy...',
     authDomain: 'YOURPROJECT.firebaseapp.com',
     projectId: 'YOURPROJECT',
     appId: '1:1234567890:web:abc123',
   };
   ```

3. Leave out the other values Firebase shows (`storageBucket`, `messagingSenderId`, `measurementId`). They are not used.
4. Save the file.

### What is public and what is private

| Value | Public? | Why |
|---|---|---|
| The four values above | **Public.** Fine on GitHub | They are an address, not a password. Access is decided by sign-in and the rules in step 6. |
| `firestore.rules` | Public | It only describes who may read what. |
| Service-account file (`...-firebase-adminsdk-....json`) | **Private. Never upload it** | It bypasses all rules. This app never needs one, so never create one for it. |
| Your Google and GitHub passwords | Private | Nobody setting up this app needs them. |

## Step 4. Switch on Google sign-in

1. In the left menu: **Security**, then **Authentication**. (In older versions of the console it is under **Build**.)
2. Click **Get started** if it is shown.
3. Open the **Sign-in method** tab and click **Google**.
4. Turn on **Enable**, choose your email as the **support email**, and click **Save**.

### Allow your website's address

Firebase only accepts sign-ins from addresses on a list. Without this step you get an "unauthorized domain" error.

1. Still in **Authentication**, open the **Settings** tab, then **Authorized domains**.
2. Click **Add domain**, type `YOURNAME.github.io`, and click **Add**.
   Type only that: no `https://`, no `/awesomeVocab`.
3. Leave the two addresses that are already there.

## Step 5. Create the database

Firestore stores your words so every device can reach them.

1. In the left menu: **Databases & Storage**, then **Firestore**. (Older console: **Build**, **Firestore Database**.)
2. Click **Create database**.
3. If asked for an edition, choose **Standard**. Keep the database ID as **(default)**. The app looks for that exact name.
4. Choose the **location** closest to you, such as `asia-southeast1` (Singapore), `eur3` (Europe) or `nam5` (United States). **It cannot be changed later.**
5. Choose **Start in production mode**. This refuses everyone until you add the rules in the next step, which is what you want.
6. Click **Create**.

## Step 6. Publish the security rules

This is the step that makes your words private. The rules run on Google's servers for every request, so nobody can get around them by changing the web page.

1. In Firestore, open the **Rules** tab.
2. Delete everything in the editor.
3. Open `firestore.rules` from the project, copy all of it, and paste it in.
4. **Recommended:** let only yourself in. Find `return true;` and replace it with the line below, using your own address:

   ```
   return request.auth.token.email in ['you@gmail.com'];
   ```

   Your site's address is public. Without this line, strangers could sign in and use up your free quota. They could never see your words either way.
5. Click **Publish**. If there is a typing mistake, the editor marks the line and refuses to publish.

### Check the rules

In the **Rules** tab, open the **Rules Playground**:

| Simulation type | Location | Authenticated | Expected |
|---|---|---|---|
| get | `/users/abc/entries/test` | Off | **Denied** |
| get | `/users/abc/entries/test` | On, provider Google, UID `abc`, your email | **Allowed** |
| get | `/users/someone-else/entries/test` | On, UID `abc` | **Denied** |

No other API needs setting up. Wiktionary needs no key, and the rest of the dictionary data is inside the project.

---

## Step 7. Create the GitHub repository

1. Go to <https://github.com/new>.
2. Repository name: `awesomeVocab`.
3. Choose **Public**. Free accounts can only publish Pages from public repositories. This makes the app's code public, never your words.
4. Leave everything else unchecked and click **Create repository**.

## Step 8. Upload the files

GitHub's website takes up to 100 files at a time, so do it in **two rounds**.

**Round 1: everything except `data`**

1. On the empty repository page, click **uploading an existing file**.
2. Open the unzipped `awesomeVocab` folder. Select everything inside it **except the `data` folder** and drag it onto the page. Drag the contents, not the outer folder: `index.html` must end up at the top level.
3. Wait until all files are listed, then click **Commit changes**.

**Round 2: the `data` folder**

1. Click **Add file**, then **Upload files**.
2. Drag the whole `data` folder onto the page. It is about 40 MB, so give it a few minutes.
3. Wait until all 65 files are listed, then click **Commit changes**.

Check: the repository's front page shows `index.html`, `scripts`, `styles`, `vendor`, `assets` and `data`.

*Prefer an app?* With [GitHub Desktop](https://desktop.github.com), clone the repository, copy all files into its folder, then click **Commit to main** and **Push origin**. That handles any number of files at once.

## Step 9. Switch on GitHub Pages

1. In the repository, click **Settings**, then **Pages** in the left menu.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Set **Branch** to `main` and the folder to `/ (root)`. Click **Save**.
4. Wait one to three minutes and reload the page. It shows your address:

   **`https://YOURNAME.github.io/awesomeVocab/`**

---

## Step 10. Test everything

Go through this once after the first deployment.

| # | Do this | You should see |
|---|---|---|
| 1 | Open your address and click **Sign in** (bottom left; top right on a phone). Choose your account. | Your name, then "Synced" beneath it. |
| 2 | Search `poignant`. | Its page opens. Definition, IPA, examples and etymology are filled in. |
| 3 | Search `bank`. | At least two entries: the financial institution and the river's edge. |
| 4 | Search `BANK` again. | The same entries. "Already in your dictionary". |
| 5 | Search `colour`. | The entry **color**, with "British spelling: colour". |
| 6 | Search `ephemeral, ubiquitous, zzqxv`. | Two added, one reported as not found. |
| 7 | On a word page, open the **...** menu and choose **Delete**, then **Undo** in the message. | The word disappears and comes back. |
| 8 | In the Firebase console, open Firestore, **Data**. | `users`, then your ID, then `entries` and the others. |
| 9 | Open the address on your phone and sign in with the same account. | The same words. |
| 10 | Write a note on the phone, wait for "Synced", then switch back to the tab on your computer. | The note arrives within moments. |
| 11 | **Categories**, pick one, **Edit**: upload an image and choose a color. | A preview first. After saving, the same color on its tags, filters and cards. |
| 12 | Sign out, then sign in again. | Image and color are still there. |
| 13 | **Study**, **Start review**. Answer three cards with different grades. | A different next interval on every button. **Progress** shows three answers. |
| 14 | **Import and export**: **Download text file**, then **Download backup**. | A sorted list, and a `.json` file. |
| 15 | Import that same `.json` file. | "0 new". Nothing is duplicated. |
| 16 | Search `a blessing in disguise`, then `not my cup of tea`. | One entry each. The page says under which wording dictionaries list it. |
| 17 | Search `flumpish wotsit`, then click **Create custom entry**. | A form. After saving, the entry is marked "custom" and appears in **My words**. |
| 18 | **IPA**, choose **ʃ**, then **Hear the sound** and the play button beside *ship*. | Two recordings. **British** at the top changes the examples. |
| 19 | Turn off Wi-Fi and reload. | The app still opens, with your words. |

---

## When something goes wrong

| What you see | Cause and fix |
|---|---|
| **404** at your address | Pages is still building (wait 3 minutes), or `index.html` is not at the top level of the repository. |
| Blank page, or "could not start" | Usually an incomplete upload. Check that `scripts`, `styles` and `vendor` are there. A private window can also block storage. |
| "The bundled word list could not be loaded" | The `data` folder is missing. Repeat round 2 of step 8. |
| "This address is not on the authorized list" | Step 4, authorized domains. Enter `YOURNAME.github.io` only. |
| "Google sign-in is not switched on" | Step 4: enable Google in **Sign-in method** and click Save. |
| "Your browser blocked the Google window" | Allow pop-ups for your site, then try again. |
| "Google's sign-in window could not start" | An ad blocker or privacy extension blocks `apis.google.com`. Allow it for this site. |
| "The API key ... is wrong" | Copy the four values again (step 3). Look for a missing character or quote. |
| "Firestore refused access" | The rules are not published, or the email in `isInvited` is not the one you signed in with (step 6). |
| "The Firestore database does not exist yet" | Step 5. The database ID must be `(default)`. |
| "This device only", no sign-in button | `config.js` still has empty values, or an old copy is cached. Reload twice. |
| Your change does not show up | GitHub Pages lets browsers keep files for 10 minutes. Wait, then reload. |
| "Wiktionary could not be reached" | It is down or limiting requests. The word is saved from the bundled dictionary. Open it later and the details are filled in. |
| "The free daily quota is used up" | Unlikely with one person. Your words are safe on the device and upload after the daily reset. |
| A meaning is split or grouped badly | Use **Split into two meanings** or **Merge with another meaning** in the word's **...** menu. |
| No sound for British or American | There is no recording, and your device has no voice for that accent. Voices can be added in the device's speech settings. |

For anything else, press F12 in the browser, open **Console**, and read the red lines.

## Staying free

| Firestore, free every day | How the app uses it |
|---|---|
| 1 GB stored | One entry takes roughly 5 to 10 KB, and a cover image under 150 KB. |
| 50,000 reads | A sync costs about 8 reads plus whatever changed. |
| 20,000 writes | Adding a word costs about 1 per meaning. An answered flashcard costs 1 or 2. |

These are the limits published in December 2026: <https://firebase.google.com/pricing>. On the Spark plan, reaching one means waiting for the reset, not paying.

## Changing things later

- **Update the app:** follow [UPDATE.md](UPDATE.md). Your words are in Firestore, so they are not affected.
- **Edit one file quickly:** open it on GitHub, click the pencil, change it, commit.
- **Back up:** download the JSON backup now and then. It restores everything, on any copy of the app.

## Try it on your computer

The app must be served, not opened by double-clicking. With Python installed, open a terminal in the project folder and run:

```
python3 -m http.server 8000
```

(On Windows: `py -m http.server 8000`.) Then open <http://localhost:8000>. To sign in there, also add `localhost` to the authorized domains in step 4. New Firebase projects do not include it.

## Optional: lock the key to your site

The API key is public, but you can stop other websites from using it.

1. Open <https://console.cloud.google.com/apis/credentials> and select your project.
2. Click **Browser key (auto created by Firebase)**.
3. Under **Application restrictions**, choose **Websites** and add both `https://YOURNAME.github.io/*` and `https://YOURPROJECT.firebaseapp.com/*`. The second one is needed for the Google sign-in window.
4. Save, wait five minutes, and test sign-in. If it fails, set the restriction back to **None**.
