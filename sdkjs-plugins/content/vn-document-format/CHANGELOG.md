<!--
SPDX-License-Identifier: Apache-2.0
SPDX-FileCopyrightText: 2026 Desktiny contributors
-->

# Change Log

## 0.1.1

* Fixed: font sizes and font names set in a style were read as missing, so the national title and motto were reported as "0 pt" (#56). The plugin now resolves them from the run's character style, the paragraph style (following its base styles), the default paragraph style and the document defaults.
* Fixed: a size that still cannot be determined is skipped and counted in a note, never treated as 0 pt. An unknown font is still a note, not a wrong-font error.
* ONLYOFFICE 10 has no `ApiStyle.GetBasedOn`: what a style inherits from its base style is treated as unknown and skipped, instead of being filled from the document defaults (which reported a wrong font). Checked in Document Server 10.0.0.1.

## 0.1.0

* Initial release.
* Checks paper size, margins, font family and legacy Vietnamese font encodings, text colour, font sizes, and the national title and motto against Decree 30/2020/ND-CP, Appendix I.
* Reports a note instead of a result when the editor cannot supply a value (for example page margins in ONLYOFFICE 8.3.3).
