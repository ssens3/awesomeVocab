// Pronunciation audio. Two kinds, never mixed up in the interface:
//   recording  a person's voice from Wikimedia Commons (streamed, not stored)
//   voice      the device's own speech synthesis, used when there is no recording

import { toast } from '../core/ui.js';

let player = null;

export const recordingFor = (dict, region) => dict?.pron?.audio?.find((a) => a.region === region) || null;
export const commonsPage = (file) => 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file.replace(/ /g, '_'));

function voices() {
  if (!('speechSynthesis' in window)) return Promise.resolve([]);
  const v = speechSynthesis.getVoices();
  if (v.length) return Promise.resolve(v);
  return new Promise((res) => {
    const t = setTimeout(() => res(speechSynthesis.getVoices()), 1200);
    speechSynthesis.onvoiceschanged = () => { clearTimeout(t); res(speechSynthesis.getVoices()); };
  });
}

/** Speak with the computer voice. `region` is 'us' or 'uk'. */
export async function speak(text, region = 'us') {
  if (!('speechSynthesis' in window)) { toast('This browser has no built-in voice.', 'warn'); return false; }
  const lang = region === 'uk' ? 'en-GB' : 'en-US';
  const all = await voices();
  const norm = (v) => v.lang.replace('_', '-');
  const v = all.find((x) => norm(x) === lang && x.localService) || all.find((x) => norm(x) === lang) || all.find((x) => /^en/.test(x.lang));
  if (!all.length) { toast('No voices are installed on this device.', 'warn'); return false; }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  if (v) u.voice = v;
  u.rate = 0.9;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
  if (v && norm(v) !== lang) toast(`This device has no ${region === 'uk' ? 'British' : 'American'} voice, so another English voice is speaking.`);
  return true;
}

/** Play a recording; if it cannot load, say so and use the computer voice instead. */
export async function playRecording(rec, text, region) {
  try {
    player?.pause();
    player = new Audio(rec.url);
    await player.play();
    return true;
  } catch {
    toast('The recording could not be loaded, so you are hearing the computer voice.', 'warn');
    return speak(text, region);
  }
}

/**
 * Play the first of these addresses that works. Resolves to false when none does; the caller decides
 * what then. (Commons makes an mp3 of every upload; until it has, only the original file exists.)
 */
export async function playFirst(urls) {
  for (const u of urls) {
    try {
      player?.pause();
      globalThis.speechSynthesis?.cancel();
      player = new Audio(u);
      await player.play();
      return true;
    } catch { /* try the next one */ }
  }
  return false;
}
const COMMONS = 'https://upload.wikimedia.org/wikipedia/commons/';
/** Addresses of a Commons recording given as "a/a9/En-us-ship.ogg". */
export const commonsAudio = (path) => { const f = path.split('/').map(encodeURIComponent).join('/'); return [`${COMMONS}transcoded/${f}/${f.split('/').pop()}.mp3`, COMMONS + f]; };

/** Best available audio for a word in a dialect. */
export function pronounce(dict, text, region) {
  const rec = recordingFor(dict, region);
  return rec ? playRecording(rec, text, region) : speak(text, region);
}
