# Sources and licenses

awesomeVocab combines open data and open-source code. This file must stay in the project, because several of these licenses require attribution.

## Fetched live

| Source | Used for | License |
|---|---|---|
| [English Wiktionary](https://en.wiktionary.org/) | Meanings, etymology, IPA, labels, examples, idioms, forms | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Every entry links to its page. Text is shortened and rearranged. If you publish it elsewhere, use the same license. |
| [Wikimedia Commons](https://commons.wikimedia.org/) | Pronunciation recordings (streamed, never copied) | Varies by file. Each recording links to its page with speaker and license. On the IPA page, for example: consonants by Peter Isotalo (CC BY-SA 3.0), American words by Dvortygirl (CC BY-SA 3.0), British words by Vealhurl via Lingua Libre (CC BY 4.0) and by Judith Franck for Shtooka (CC BY 3.0 US). "Recording credits" beneath each sound links to every file. |

## Bundled in `data/`

These files were built for awesomeVocab by merging and shortening the sources below. The combined files are shared under CC BY-SA 4.0.

| Source | Used for | License |
|---|---|---|
| [Open English WordNet](https://en-word.net/) (development version of December 2026), derived from Princeton WordNet | Offline definitions, synonyms, verb patterns, phrases, some IPA | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and the WordNet license |
| CEFR-J Wordlist 1.5, compiled by Yukio Tono, Tokyo University of Foreign Studies, via [Open Language Profiles](https://github.com/openlanguageprofiles/olp-en-cefrj) | CEFR levels A1 to B2 | Free for research and commercial use with citation |
| Octanove Vocabulary Profile C1/C2 1.0, [Octanove Labs](http://www.octanove.com/) | CEFR levels C1 and C2 | CC BY-SA 4.0 |
| [VarCon](http://wordlist.aspell.net/varcon/) by Kevin Atkinson and Benjamin Titze | American and British spellings | Permissive, notice below |
| [ipa-dict](https://github.com/open-dict-data/ipa-dict), en_US, based on CMUdict | Backup American IPA | MIT |
| [Britfone](https://github.com/JoseLlarena/Britfone) by Jose Llarena | Backup British IPA. Stress marks were moved to the start of the syllable | MIT |
| [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer | Word frequency, estimated levels | CC BY-SA 4.0 |
| [English Wiktionary](https://en.wiktionary.org/), etymologies as extracted by [Wiktextract](https://github.com/tatuylonen/wiktextract) and collected in [williamrrob/Claude_apps](https://github.com/williamrrob/Claude_apps) | Which parts a word has, short meanings and original forms of the parts, in `morphology.json` | CC BY-SA 4.0. The texts are not included, only what they say, shortened and rearranged |
| Wikipedia, [List of Greek and Latin roots in English](https://en.wikipedia.org/wiki/List_of_Greek_and_Latin_roots_in_English) and [List of medical roots and affixes](https://en.wikipedia.org/wiki/List_of_medical_roots_and_affixes), partly through the [word roots deck by jupsh](https://github.com/jupsh/anki-word-roots) and [latin-greek-word-roots by stevencaro](https://github.com/stevencaro/latin-greek-word-roots) | Forms, meanings and origins of roots and affixes, in `morphology.json` | CC BY-SA 4.0. Shortened, merged and corrected |
| [MorphyNet](https://github.com/kbatsuren/MorphyNet) by Khuyagbaatar Batsuren, Gábor Bella and Fausto Giunchiglia | Regular endings and prefixes, in `morphology.json` | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Bigram list from [SymSpell](https://github.com/wolfgarbe/SymSpell) by Wolf Garbe | Collocations | MIT |

## Bundled in `scripts/ipa/words.js`

| Source | Used for | License |
|---|---|---|
| [CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict) | American transcriptions of the 128 example words, rewritten in IPA | Permissive, notice below |
| [Britfone](https://github.com/JoseLlarena/Britfone) by Jose Llarena | British transcriptions of the same words | MIT |

## Notices

Princeton WordNet: Copyright 2006 by Princeton University. All rights reserved. The name of Princeton University may not be used in advertising or publicity relating to distribution of the database. The software and database are provided "as is".

VarCon: Copyright 2000-2020 by Kevin Atkinson. Copyright 2000 by Benjamin Titze. Permission to use, copy, modify, distribute and sell the array, the associated software and its documentation for any purpose is granted without fee, provided that the copyright notice and permission notice appear in all copies and supporting documentation. Provided "as is" without express or implied warranty.

CMU Pronouncing Dictionary: Copyright (C) 1993-2015 Carnegie Mellon University. All rights reserved. Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met: 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer. The contents of this file are deemed to be source code. 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution. This work was supported in part by funding from the Defense Advanced Research Projects Agency, the Office of Naval Research and the National Science Foundation of the United States of America, and by member companies of the Carnegie Mellon Sphinx Speech Consortium. We acknowledge the contributions of many volunteers to the expansion and improvement of this dictionary. THIS SOFTWARE IS PROVIDED BY CARNEGIE MELLON UNIVERSITY "AS IS" AND ANY EXPRESSED OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL CARNEGIE MELLON UNIVERSITY NOR ITS EMPLOYEES BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## Code in `vendor/`

| Package | Version | License |
|---|---|---|
| [Firebase JavaScript SDK](https://github.com/firebase/firebase-js-sdk) (app, auth, firestore-lite) | 13.5.1 | Apache 2.0 |
| [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) | 5.4.2 | MIT |

The only changes: import paths point to the local files, and source-map comments were removed.

## Fonts in `assets/fonts/`

[Gentium Book Plus](https://software.sil.org/gentium/) by SIL International and [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/) by the Braille Institute, both under the SIL Open Font License 1.1.

## MIT license text (ts-fsrs, ipa-dict, Britfone, SymSpell)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
