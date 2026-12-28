// What is stored, in plain words. If you change what the app saves, change this page too.

import { h } from '../core/util.js';
import { isConfigured } from '../firebase/config.js';

export function privacyPage() {
  const cloud = isConfigured();
  return h('div.page.narrow.privacy', h('h1', 'Privacy'),
    h('p.lead', 'awesomeVocab has no advertising, no analytics and no trackers. It stores what it needs to be your dictionary.'),
    h('h2', 'While you are signed out'),
    h('p', 'Your words, notes, categories, exercise sets, progress, quiz results and settings are saved in this browser only. Clearing the browser\u2019s data deletes them.'),
    cloud ? [
      h('h2', 'When you sign in'),
      h('p', 'Google tells this website your name, email address, profile picture and an account ID. Your password never reaches it. The same things as above, and your search history, are then also saved in a database at Google Firebase, so they appear on your other devices.'),
      h('p', 'For the daily limit, the database also keeps a list of the new words you added each day, and your time zone, so that the day begins at your midnight.'),
      h('h2', 'Who can read it'),
      h('p', 'Other people who use this website cannot see, change or delete anything in your account. The person who runs the website can technically see the database in Google\u2019s console, as with any website, so do not put passwords or other secrets in your notes.')] : null,
    h('h2', 'Looking words up'),
    h('p', 'The words you search for are sent to Wiktionary, which is run by the Wikimedia Foundation, to fetch their meanings. No account details are sent with them.'),
    h('h2', 'Deleting your data'),
    h('p', 'Settings has a button named Delete all my data. It removes your words, notes, categories, exercise sets, progress and settings from this browser', cloud ? ', and from the database when you are signed in. The lists of new words from the last two days stay, because without them the daily limit could be reset. To have those and the sign-in record removed as well, ask the person who runs this website.' : '.'),
    h('a.btn', { href: '#/settings' }, 'Open settings'));
}
