## Overview

Find synonyms and antonyms of a word and replace it with the one you pick.

The plugin works with the thesauri of [LibreOffice](https://github.com/LibreOffice/dictionaries), the wordnets of the [Open Multilingual Wordnet](https://github.com/omwn/omw-data) and the [Sudachi](https://github.com/WorksApplications/SudachiDict) synonym dictionary for Japanese: 36 languages in all. A language's dictionary is downloaded the first time it is selected, and kept in the browser: after that it works without a connection. Inflected words are found by their base form with [Hunspell](https://github.com/hunspell/hunspell): "casas" finds "casa", "домами" finds "дом".

Online thesauri can be used instead: [Big Huge Thesaurus](https://words.bighugelabs.com/) for English, with your own API key, [Wiktionary](https://de.wiktionary.org/) for German, [Wikizionario](https://it.wiktionary.org/) for Italian, the Chinese thesaurus of the [English Wiktionary](https://en.wiktionary.org/) for Simplified Chinese (its Traditional characters converted with [OpenCC](https://github.com/BYVoid/OpenCC)), [JeuxDeMots](https://www.jeuxdemots.org/) and [Wiktionnaire](https://fr.wiktionary.org/) for French, and [Wikcionario](https://es.wiktionary.org/) for Spanish. Their answers are kept in the browser for a month, so a word is asked only once.

It is called Thesaurus in the interface and is installed by default in cloud, [self-hosted](https://github.com/ONLYOFFICE/DocumentServer) and [desktop version](https://github.com/ONLYOFFICE/DesktopEditors) of ONLYOFFICE editors.

## How to use

1. Open the Plugins tab and press Thesaurus.
2. Choose the language in the list. The first time, its dictionary is downloaded (from 0.1 to 36 MB).
3. Select a word in the document, or type it in the field and press Lookup.
4. Click a synonym or an antonym to replace the selected word with it.

To use Big Huge Thesaurus, choose "English — Big Huge Thesaurus (online)", get a free API key from the link in the panel and save it in the field. "Deutsch — Wiktionary (online)", "Italiano — Wikizionario (online)", "中文（简体）— Wiktionary (online)", "Français — JeuxDeMots (online)", "Français — Wiktionnaire (online)" and "Español — Wikcionario (online)" need no key; the page of the word is linked under the results.

A downloaded dictionary can be removed with "Delete the dictionary" under the results.

## Languages

Arabic, Bulgarian, Catalan, Chinese (Simplified), Czech, Danish, Dutch, English, Esperanto, Finnish, French, Galician, German, Greek, Guarani, Hebrew, Hungarian, Icelandic, Indonesian, Italian, Japanese, Malay, Marathi, Nepali, Norwegian Bokmål, Polish, Portuguese (Brazil), Portuguese (Portugal), Romanian, Russian, Slovak, Slovenian, Spanish, Swedish, Thai, Ukrainian.

Arabic and Japanese have two dictionaries in one, downloaded together and merged: Arabic the LibreOffice thesaurus and the Arabic WordNet, Japanese the Sudachi synonym dictionary and the Japanese WordNet (about 32 MB to download). In Arabic, vowel marks are ignored when a word is looked up, and a broken plural the Arabic WordNet knows ("بيوت") finds its singular. The wordnets give synonyms only, no antonyms. Words of Chinese, Finnish, Greek, Hebrew, Japanese and Malay are looked up as they are written, without finding the base form.

Each dictionary has its own authors and license; they are listed in [licenses/libreoffice/README.md](licenses/libreoffice/README.md), [licenses/omw/README.md](licenses/omw/README.md) and [licenses/sudachi/README.md](licenses/sudachi/README.md), and shown under the results.

## Development

The plugin runs as it is, with no build step: `index.html` loads `scripts/index.js` as an ES module. The interface components in `scripts/components/` and their styles in `resources/css/components.css` come from the Zotero plugin.

`package.json` is only for development; nothing from it goes into the plugin:

```sh
npm install
npm test           # unit tests
npm run typecheck
```

The list of languages and the license files come from pinned commits of the three repositories. To move one of them to another commit:

```sh
node .dev/update-dictionaries.mjs libreoffice=<sha> omw=<sha> sudachi=<sha>
```

If you need more information about how to use or write your own plugin, please see this https://api.onlyoffice.com/docs/plugin-and-macros/get-started/overview/
