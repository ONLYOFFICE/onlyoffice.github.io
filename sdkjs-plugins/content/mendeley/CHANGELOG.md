# Change Log

## 1.0.0

* Initial release.

## 1.0.1

* Add translations for Japan and Chine languages.
* Other improvements.

## 1.0.2

* Change resources for locales files.

## 1.0.3

* Add notification that this plugin doesn't work into desktop.

## 1.0.4

* Refreshed interface for better usability
* Fix issue with author name.
* Ability for users to upload custom citation styles.
* Add support for styles that inherit behavior from parent styles.
* Improved compatibility with MS Word.
* Ability to add prefix and suffix
* "Omit Author" feature
* Citation locators support: Added ability to include page numbers, chapters, sections, and other location references in citations
* Preserve formatting and editing of manual citations.
* Support for styles with footnotes and endnotes
* Improved handling of repeated citations (e.g., automatic `Ibid.` support).
* Ability to edit citations via the context menu
* Added bibliography formatting feature.

## 1.1.0

* Improved the styling of the bibliography.
* Add MEDLINE journal title abbreviation option.
* Add option to include URLs of paper articles.
* Add bibliography preview to the settings page.

## 2.0.0

* Fix the journal name being printed twice in citations and the bibliography: the journal and the series of a source now go to separate fields.
* Fix page numbers of journal articles missing from citations and the bibliography.
* Fix the plugin not opening in browsers and Desktop Editors without modern JavaScript support.
* Offer Serbian in Cyrillic and in Latin script instead of one Serbian entry.
* Fix switching a note style between footnotes and endnotes leaving the citations where they were.
* Fix the plugin asking whether to keep manual edits of citations nobody edited after a style change.
* Update the built-in citation styles and locales.
* Fix a built-in citation style failing to load when zotero.org cannot be reached: the copy shipped with the plugin is used.
* Fix scrolling the found sources: a touchpad scrolls them smoothly, the list stops following the pointer when the button is released outside the plugin, and further pages are requested only when you scroll.
* Open a found source and clear the selection with the keyboard.
* Translate the prefix, suffix and locator fields and the "Omit Author" option of a found source.
* Reorder the sources of a citation by dragging them in the citation editing window, and add "Keep sources sorted" to keep the order set by hand.
* Fix the other citations and the bibliography not being updated after sources were added to a citation, removed from it or reordered.
* Show the sources the document already cites first in the search results.
* Fix results of an earlier search appearing in the list after a new search was started.
* Settings: the preview follows the language chosen before it is saved, the plugin opens without waiting for the list of styles, and more citation languages are offered, such as Armenian, Galician, Hindi and Malay.

## 2.1.0

* Sign in to Mendeley in Desktop Editors: the sign-in runs in the system browser, which then opens the editors again. The secret is required there.
* Add an optional secret to the sign-in: with it, the plugin renews access by itself instead of asking to sign in again every hour.
* Add "Public catalog only": search the public Mendeley catalog without signing in to a Mendeley account, with the application ID and secret.
* Fix the search results not loading more when scrolled to the end, and show a loader while they load.
* Fix a citation in a footnote or an endnote of the user: in a note style, inserting or updating it put one more number into the note.
* Close the "Edit citation" window with Escape; in a field, the first press leaves the field.
* Fix the "Edit citation" window opening without the focus: what was typed went into the citation in the document.
* Add "Keyboard shortcut for citations" to the settings, none by default: with the cursor in a citation it opens the citation for editing, elsewhere it opens the panel with the cursor in the search field.
* DOIs in the bibliography are links to https://doi.org/, in the document's hyperlink style, as in Word.
* Add "Link citations to the bibliography" to the settings, off by default: each source in a citation is a link to its entry in the bibliography. The citations keep their look, and turning the option off removes the links.
* Fix the insert button not telling how many sources are selected when there are several.
* "Insert/Edit Citation" works with no source selected while the cursor is in a citation: it opens the citation for editing.
* Fix a citation losing a source it names twice, such as for two pages: Refresh and the "Edit citation" window kept only the last one.
* Fix editing a copy of a citation: the changes, or the sources added, went to the original.
* Fix documents open at the same time sharing the style: with another style chosen in one, Refresh failed in the others or gave them that style.
* Fix a style without a bibliography, such as "Chicago Manual of Style (notes without bibliography)": an empty bibliography was left in the document, not to be seen. "{Bibliography}" now stands in its place, as with Zotero in Word, until a style with a bibliography is chosen.
* Fix the plugin with several people in the document: over a network, it hung when a style with notes was chosen.
* Start faster, without the editor standing still for seconds with a large style, such as Chicago or APA: the preview and the options of the style are worked out when the settings are opened.
* Insert and edit citations faster, above all in footnotes and endnotes: the other citations are formatted again only when their text changes, and the document is read fewer times.
