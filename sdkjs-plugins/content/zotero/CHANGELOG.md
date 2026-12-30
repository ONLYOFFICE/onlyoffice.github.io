# Change Log

## 1.0.0

* Initial release.

## 1.0.1

* Add translations for Japanese and Chinese languages.
* Add ability to work with fields instead of text.
* Add ability to update links and bibliography.

## 1.0.2

* Fix the problem with IE.

## 1.0.4

* Update jquery version.

## 1.0.5

* Offline mode support for the Desktop Editors.
* Ability for users to upload custom citation styles.
* Add support for styles that inherit behavior from parent styles.
* Fix bibliography sorting issues.
* Fix citation numbering issues.
* Improved compatibility with MS Word.
* Remove extra blank lines in bibliography.

## 1.0.6

* Refreshed interface for better usability.
* The ability to choose which library to search in.
* Ability to add prefix and suffix.
* "Omit Author" feature.
* Citation locators support: Added ability to include page numbers, chapters, sections, and other location references in citations.

## 1.0.7

* Formatting text when inserting a bibliography using the Zotero plugin.
* Preserve formatting and editing of manual citations.
* Sorting bibliography according to style.
* Do not show attached files in search results.
* Support for styles with footnotes and endnotes.
* Ability to edit citations via the context menu.
* Improved handling of repeated citations (e.g., automatic `Ibid.` support).
* Added bibliography formatting feature. Starting from version 9.4.0, this feature will be fully supported.

## 1.0.8

* Added the ability to edit citations by adding new sources to them.

## 1.0.9

* Fixed a bibliography formatting issue.

## 1.1.0

* Improved the styling of the bibliography.
* Add MEDLINE journal title abbreviation option.
* Add option to include URLs of paper articles.
* Add bibliography preview to the settings page.
* Fix incorrect "(Version N)" appearing in bibliographies (e.g. APA 7th edition) for items with no real citable version.

## 1.1.1

* Fix loading more search results when scrolling: further pages of group libraries never loaded, and they stopped your own library from loading more too.
* Fix scrolling the search results: a touchpad swipe jumped to the end of the list, and the scroll bar kept following the pointer after the mouse button was released outside the plugin.
* Fix inserting a citation inside a footnote or endnote, which created a note within the note.
* Fix the formatting of citations inside footnotes and endnotes.
* Speed up inserting and refreshing citations.
* Show sources already cited in the document first in the search results.
* Keep the citation style in the document, so it stays available offline and on other computers.
* Add settings to stop inserting a citation from updating the other citations and the bibliography.
* Add a button to the settings that restores citations turned into plain text, for example by copying them from another document.

## 1.2.0

* Replace an editor API call deprecated starting from version 10.0.3.
* Add drag-and-drop reordering of sources in the citation editing window.
* Store the citation style in the document properties the way the Zotero plugin for Word does, so the style is kept when the document is opened in Word and restored when it is opened here.
* Refresh re-reads the cited items from Zotero, so changes made in the library reach the document. The items are fetched before the document is locked, with progress shown, so the editor stays usable meanwhile, and up to 50 at a time instead of one request per item.
* Add the missing contributors (editors, translators, series editors and others) and item fields (DOI, ISBN, ISSN, container and collection titles) to citations.
* Keep an item's abstract in the document only when the citation style uses it.
* Search in drop-down lists matches items that contain all the typed words.
* Reload the group libraries after reconnecting to Zotero, for example with another account.
* Load search results through the Zotero desktop app page by page while scrolling, as with the web API, instead of all at once.
* Search through the Zotero desktop app up to five times faster: one request per page instead of two, and only top-level items are searched.
* Search results and the list of recent items show only top-level items: notes and attachments inside an item cannot be cited and no longer fill the pages of results. Group libraries skip standalone attachments too, as your own library already did.
* Load further search results only when the list is scrolled to its end, one library at a time: your own library first, then the groups in the order of the library filter.
* Show the loading indicator while further search results load, and keep it until every library has answered.
* Send requests to the Zotero web API one at a time and wait when Zotero asks to slow down, instead of several at once that ran into its rate limit. A new search drops the requests the previous one still had waiting.

## 2.0.0

* Search in collections: the library filter shows the collections of each library as a tree, loaded when a library is opened. A checked library or collection is searched whole, subcollections included; a partly checked one only in its checked collections.
* Refresh restores the citations of a document Zotero converted for moving between word processors ("Switch to a Different Word Processor…"): the links become citations again and the document's citation style and language are applied.
* Add "Keep sources sorted" to the citation editing window. Dragging a source unchecks it, so the order set by hand is kept instead of being sorted by the style.
* Keep the changes made to the bibliography with Zotero in Word or LibreOffice: sources added to it or removed from it, and entries whose text was edited.
* Fix the year of a citation when the date in Zotero is written as month/year, such as 11/2022: the citation and the bibliography showed the year 11.
* Fix citations that took the item type, the authors or the date from Zotero's raw item data over its citation data: a source could change its type, list its authors twice or under another role, and repeat name particles such as "van".
* Fix Refresh keeping outdated data of sources already formatted, such as their order in the bibliography or the letters that tell apart works of the same author and year.
* Fix styles that failed to apply, such as AMA 11th edition.
* Fix a citation in the text being doubled when citations are refreshed or edited in a footnote style.
* Fix switching from a footnote style to an in-text style deleting footnotes together with the text and the other citations they held.
* Fix italic or bold formatting left over on footnote citations updated in place.
* Fix a new citation being formatted as the last one in the document when updating the other citations is turned off: footnote styles could show "Ibid." at the first mention, and numeric styles a wrong number.
* Fix inserting a citation into an existing footnote not updating the other citations.
* Fix the version of software and datasets disappearing from citations and the bibliography.
* Keep the abstract of a source in its citation whatever the style, as before. A style that prints abstracts asks Zotero for a missing one once a session instead of on every action.
* Keep Zotero's document preferences set in Word, such as storing citations as bookmarks or delaying citation updates. After the style is changed here, Zotero in Word sets the paragraph style of the bibliography for the new style again.
* Speed up refreshing citations and changing the style in long documents: all citations are formatted in one pass, so a document with hundreds of citations no longer takes minutes.
* Fix a built-in citation style failing to load when zotero.org cannot be reached: the copy shipped with the plugin is used.
* Fix URLs missing from the bibliography in styles that put them in angle brackets, such as ISO-690 (numeric, Slovenčina): "Dostupné na internete: `<URL>`." showed no URL.

## 2.0.1

* Fix Refresh leaving parts of the old bibliography in the document: they could not be seen in the editor, but co-authors saw them and they were saved into the file.
* Fix inserting the bibliography on an empty line adding an empty paragraph above it.
* Add Indonesian translation.

## 2.1.0

* Close the "Edit citation" window with Escape; in a field, the first press leaves the field.
* Fix the "Edit citation" window opening without the focus: what was typed went into the citation in the document.
* Add "Keyboard shortcut for citations" to the settings, none by default: with the cursor in a citation it opens the citation for editing, elsewhere it opens the panel with the cursor in the search field.
* DOIs in the bibliography are links to https://doi.org/, in the document's hyperlink style, as in Word.
* Add "Link citations to the bibliography" to the settings, off by default: each source in a citation is a link to its entry in the bibliography. The citations keep their look, and turning the option off removes the links.
* Browse your libraries by collections: the libraries and their collections are a tree above the list of sources, in place of the filter beside the search field. Check a library or a collection, or several, to see its sources sorted by author, with no search needed; "Only" beside a name unchecks all others. The search looks in what is checked, and the cross in the search field clears it.
* A click on the title of a source checks it, as one on its author does.
* Search by tags too with the tag button beside the search field, off by default: the sources tagged with exactly the text you enter are shown first, under a heading of their own. Zotero reads " || " as "or": "first tag || second tag" finds the sources with either tag.
* With several libraries or collections checked, the list names the one each part of it is from. The sources the document already cites stay first, under a heading of their own.
* The row above the tree names what is checked, each with a cross to uncheck it; the button with a folder at its end shows and hides the tree, hidden at first. In a wide panel the tree stands beside the list, always there and without the row.
* The tree and the selected sources take the room they need, up to a height that is set by dragging the three dots between the tree and the list, or those above the selected sources once these take three lines. Dragged up to the row above the tree, the dots hide the tree.
* "Refresh" is an icon beside "Insert Bibliography", which leaves more room for the list.
* Fix the insert button not telling how many sources are selected when there are several.
* "Insert/Edit Citation" works with no source selected while the cursor is in a citation: it opens the citation for editing.
* Fix a citation losing a source it names twice, such as for two pages: Refresh and the "Edit citation" window kept only the last one.
* Fix editing a copy of a citation: the changes, or the sources added, went to the original.
* Fix documents open at the same time sharing the style: with another style chosen in one, Refresh failed in the others or gave them that style.
* Fix sources cited with Zotero in Word: one cited again with the plugin, or in Word on another computer, was listed twice, such as 2020a and 2020b, and two different ones could turn into one.
* Fix a style without a bibliography, such as "Chicago Manual of Style (notes without bibliography)": Refresh failed, and the citations in the text kept the old style. "{Bibliography}" now stands in its place, as with Zotero in Word, until a style with a bibliography is chosen.
* Fix the note numbers of citations in footnotes and endnotes: with a citation inserted before another one, or footnotes switched to endnotes, Refresh gave them wrong numbers, and styles that refer to an earlier note, such as "(n 1)", named a wrong one. A citation in the text is no longer numbered as in a note where the same words are typed.
* Fix a citation losing its formatting now and then, such as the italics of a title, when the citations of a long document were updated.
* Fix a title in italics with a subscript or a superscript in it, such as "The H2O book": the words after it were not in italics.
* Fix a picture beside a citation in its note being lost when another style, or the other kind of notes, was chosen. The note now stays as it is, as one with your words does.
* Fix the plugin with several people in the document: over a network, it hung when it put in the bibliography, and citations lost their formatting or stayed in the text when a style with notes was chosen.
* Start faster, without the editor standing still for seconds with a large style, such as Chicago or APA: the preview and the options of the style are worked out when the settings are opened.
* Insert and edit citations faster, above all in footnotes and endnotes: the other citations are formatted again only when their text changes, and the document is read fewer times.
