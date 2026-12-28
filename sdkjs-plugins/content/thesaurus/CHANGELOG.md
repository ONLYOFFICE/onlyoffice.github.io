# Change Log

## 1.0.0

* Initial release.

## 1.0.1

* Change working for viewer mode.

## 1.0.2

* Add "pdf" to the supported editors.

## 1.0.3

* Update jquery version.

## 2.0.0

* Synonyms and antonyms for 36 languages: 28 from the LibreOffice thesauri; Chinese, Dutch, Finnish, Greek, Hebrew, Malay and Portuguese (Brazil) from the Open Multilingual Wordnet; Arabic from both its LibreOffice thesaurus and the Arabic WordNet; Japanese from both the Sudachi synonym dictionary and the Japanese WordNet. The dictionary of a language is downloaded when it is selected and kept in the browser; it works offline after that.
* Inflected words are found by their base form (Hunspell): "casas" finds "casa".
* Synonyms and antonyms online: German from Wiktionary, French from JeuxDeMots and Wiktionnaire, Italian from Wikizionario, Spanish from Wikcionario, Simplified Chinese from the Chinese thesaurus of the English Wiktionary. Online answers are kept in the browser for a month.
* UI improvements.
* Spreadsheet editor: replacing a word inside a cell being edited no longer leaves the editor unable to edit the cell.
* PDF editor: a word can be replaced in text being edited (Edit PDF, then Edit Text); for text of the page the plugin says how to make it editable instead of pasting a new text box.
* A synonym replaces only selected text: with nothing selected the plugin asks to select the word, instead of pasting it at the cursor or, in presentations, as a new text box.
* Presentation editor: with the cells of a table selected as a whole, the plugin asks to select the word instead of pasting it onto the slide as a new text box.
* Spreadsheet editor: before a synonym replaces a formula selected in a cell being edited, the plugin asks in a warning window (Replace, Cancel, "Don't show again").
* Online thesauri: no word is sent before the user allows the service that receives it, once per service; the plugin names the receiver and links its privacy policy.
* Online thesauri: a selection is sent by itself only when it is one plain word; the value of a selected cell, text with digits or signs, and several words are sent only by the Lookup button.
* Every downloaded file (dictionaries, Chinese conversion tables) is checked against the SHA-256 it was released with; a file with other bytes is not used.
* A Content Security Policy limits what the plugin windows load and where they connect: the dictionaries and the online thesauri only.
