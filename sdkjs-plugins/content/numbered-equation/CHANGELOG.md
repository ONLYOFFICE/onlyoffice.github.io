# Change Log

## 1.1.0

* New: "Show bookmarks" in the context menu lists the bookmarks intersecting the selection.
* Changed: automatic bookmarks are numbered (`eqo_001`, `eqo_002`...) instead of letters (`eq_aaa`, `eq_aab`...).
* Fixed: all table cells have zero left and right inner margins.
* Fixed: the left cell of a centered equation is center justified, like the equation cell.
* Fixed: a left equation is left justified (before, the equation stayed centered).
* Fixed: bookmark names are compared case-insensitively, like the editor does (before, naming an equation `A` after `a` moved the bookmark of the first equation).
* Fixed: a warning when the title style doesn't exist or no paragraph uses it (before, the number showed "Error! No text of specified style…").

## 1.0.0

* Initial release.
