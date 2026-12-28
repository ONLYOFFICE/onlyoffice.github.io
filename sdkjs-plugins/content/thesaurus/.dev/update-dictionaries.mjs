/*
 * Builds scripts/dictionaries-data.js and licenses/{libreoffice,omw,sudachi}/
 * from pinned commits of the repositories the plugin downloads from:
 *
 *   libreoffice - https://github.com/LibreOffice/dictionaries: MyThes
 *                 thesauri, and the Hunspell dictionaries used to find
 *                 base forms
 *   omw         - https://github.com/omwn/omw-data: wordnets of the Open
 *                 Multilingual Wordnet, for languages LibreOffice has no
 *                 thesaurus of
 *   sudachi     - https://github.com/WorksApplications/SudachiDict: the
 *                 Sudachi synonym dictionary, for Japanese
 *
 * The plugin downloads the files from raw.githubusercontent.com at those
 * commits, so they never change under it. This script records their paths,
 * sizes and SHA-256, which the plugin checks every download against (a
 * mirror or anything on the way could change a file), and copies the
 * license and readme files into the plugin. It downloads every file once
 * for that: about 280 MB.
 *
 * Usage (from the plugin folder):
 *   node .dev/update-dictionaries.mjs [libreoffice=<sha>] [omw=<sha>] [sudachi=<sha>]
 * A source not named keeps its commit from scripts/dictionaries-data.js.
 */

import { createHash } from "node:crypto";
import { writeFile, mkdir, rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = resolve(import.meta.dirname, "..");
const OUT_DATA = resolve(ROOT, "scripts/dictionaries-data.js");
const OUT_LICENSES = resolve(ROOT, "licenses");

/** path prefix: OMW keeps the wordnets under wns/ */
const SOURCES = {
    libreoffice: { repository: "LibreOffice/dictionaries", title: "LibreOffice dictionaries", prefix: "" },
    omw: { repository: "omwn/omw-data", title: "Open Multilingual Wordnet", prefix: "wns/" },
    sudachi: { repository: "WorksApplications/SudachiDict", title: "Sudachi synonym dictionary", prefix: "" },
};

/**
 * One entry per language the plugin offers.
 * id      - the plugin's language id (BCP 47)
 * name    - the language's own name, shown in the list
 * locales - editor UI languages that pick this dictionary by default
 * th      - a MyThes thesaurus of LibreOffice, or
 * omw     - a wordnet of OMW (wn-data-*.tab, under wns/), or
 * sudachi - the Sudachi synonym file;
 *           th or sudachi with omw: the wordnet is a second thesaurus,
 *           merged with the first when the language is installed; omwLicense
 *           and omwSource are its license and makers (ar: Arabic WordNet,
 *           ja: Japanese WordNet)
 * aff/dic - the LibreOffice Hunspell dictionary used to find base forms;
 *           none where the language has none, its words do not inflect, or
 *           the dictionary lists every form as a word of its own and so
 *           gives no base forms (el_GR, he_IL)
 * license - short license line of the thesaurus, shown under the results
 * source  - who made the thesaurus
 * docs    - files copied into licenses/libreoffice/ (thesaurus and
 *           Hunspell dictionary licenses and readmes)
 * omwDocs, sudachiDocs - the same for licenses/omw/ and licenses/sudachi/
 * stemEndings - endings added to the stems Hunspell gives, which are bare
 *           roots where the thesaurus has whole words: eo "abel" -> "abelo"
 * stripMarks - remove Hebrew and Arabic vowel marks from the wordnet: it
 *           writes them, the text people type has none
 */
const LANGUAGES = [
    { id: "ar", name: "العربية", locales: ["ar"], th: "ar/th_ar.dat", aff: "ar/ar.aff", dic: "ar/ar.dic",
        license: "GPL 2+ / LGPL 2.1+ / MPL 1.1+", source: "Ayaspell, Taha Zerrouki",
        docs: ["ar/COPYING.txt", "ar/README_ar.txt", "ar/AUTHORS.txt"],
        omw: "arb/wn-data-arb.tab", omwLicense: "CC BY-SA 3.0", omwSource: "Arabic WordNet", stripMarks: true,
        omwDocs: ["arb/LICENSE", "arb/README", "arb/citation.bib"] },
    { id: "bg", name: "Български", locales: ["bg"], th: "bg_BG/th_bg_BG_v2.dat", aff: "bg_BG/bg_BG.aff", dic: "bg_BG/bg_BG.dic",
        license: "GPL 2", source: "Radostin Radnev",
        docs: ["bg_BG/COPYING", "bg_BG/README_th_bg_BG_v2.txt"] },
    { id: "ca", name: "Català", locales: ["ca"], th: "ca/dictionaries/th_ca_ES_v3.dat", aff: "ca/dictionaries/ca.aff", dic: "ca/dictionaries/ca.dic",
        license: "CC BY 4.0", source: "Softcatalà",
        docs: ["ca/LICENSES-en.txt", "ca/README_ca.txt", "ca/README_thes_ca.txt"] },
    { id: "cs", name: "Čeština", locales: ["cs"], th: "cs_CZ/thes_cs_CZ.dat", aff: "cs_CZ/cs_CZ.aff", dic: "cs_CZ/cs_CZ.dic",
        license: "GFDL 1.1+", source: "svobodneslovniky.cz",
        docs: ["cs_CZ/README_en.txt", "cs_CZ/README_cs.txt"] },
    { id: "da", name: "Dansk", locales: ["da"], th: "da_DK/th_da_DK.dat", aff: "da_DK/da_DK.aff", dic: "da_DK/da_DK.dic",
        license: "GPL 2 / LGPL 2.1 / MPL 1.1", source: "Stavekontrolden",
        docs: ["da_DK/README_da_DK.txt"] },
    { id: "de", name: "Deutsch", locales: ["de"], th: "de/th_de_DE_v2.dat", aff: "de/de_DE_frami.aff", dic: "de/de_DE_frami.dic",
        license: "LGPL 2.1+", source: "OpenThesaurus, Daniel Naber",
        docs: ["de/README_thesaurus.txt", "de/README_de_DE_frami.txt", "de/COPYING_LGPL_v2.1.txt", "de/COPYING_GPLv2", "de/COPYING_GPLv3"] },
    { id: "en", name: "English", locales: ["en"], th: "en/th_en_US_v2.dat", aff: "en/en_US.aff", dic: "en/en_US.dic",
        license: "WordNet License", source: "WordNet, Princeton University",
        docs: ["en/WordNet_license.txt", "en/README_en_US.txt", "en/license.txt"] },
    { id: "eo", name: "Esperanto", locales: ["eo"], th: "eo/th_eo.dat", aff: "eo/eo.aff", dic: "eo/eo.dic",
        license: "GPL 3", source: "Esperanto thesaurus", stemEndings: ["o", "a", "i", "e"],
        docs: ["eo/license-en.txt", "eo/desc_en.txt"] },
    { id: "es", name: "Español", locales: ["es"], th: "es/th_es_v2.dat", aff: "es/es_ES.aff", dic: "es/es_ES.dic",
        license: "LGPL 2.1", source: "OpenThesaurus Tesauro Español, Marcelo Garrone",
        docs: ["es/README_th_es.txt", "es/README_hunspell_es.txt", "es/LICENSE.md"] },
    { id: "fr", name: "Français", locales: ["fr"], th: "fr_FR/dictionaries/thes_fr.dat", aff: "fr_FR/dictionaries/fr.aff", dic: "fr_FR/dictionaries/fr.dic",
        license: "LGPL 2.1+", source: "Frédéric Labbé, Dicollecte",
        docs: ["fr_FR/dictionaries/README_thes_fr.txt", "fr_FR/dictionaries/README_dict_fr.txt"] },
    { id: "gl", name: "Galego", locales: ["gl"], th: "gl/thesaurus_gl.dat", aff: "gl/gl_ES.aff", dic: "gl/gl_ES.dic",
        license: "GPL 3 / LGPL", source: "Thesaurus da lingua galega",
        docs: ["gl/README_th_gl.txt", "gl/COPYING_th_gl", "gl/README"] },
    { id: "gn", name: "Avañe'ẽ", locales: ["gn", "gug"], th: "gug/th_gug_PY.dat", aff: "gug/gug.aff", dic: "gug/gug.dic",
        license: "GFDL 1.2", source: "Giovanni Caligaris",
        docs: ["gug/README_th_gug_PY.txt"] },
    { id: "hu", name: "Magyar", locales: ["hu"], th: "hu_HU/th_hu_HU_v2.dat", aff: "hu_HU/hu_HU.aff", dic: "hu_HU/hu_HU.dic",
        license: "GPL 2", source: "László Németh",
        docs: ["hu_HU/README_th_hu_HU_v2.txt", "hu_HU/README_hu_HU.txt"] },
    { id: "id", name: "Bahasa Indonesia", locales: ["id"], th: "id/th_id_ID_v2.dat", aff: "id/id_ID.aff", dic: "id/id_ID.dic",
        license: "LGPL", source: "Pusat Bahasa, Ali Ahmadi",
        docs: ["id/README-thes", "id/LICENSE-thes", "id/LICENSE-dict"] },
    { id: "is", name: "Íslenska", locales: ["is"], th: "is/th_is.dat", aff: "is/is.aff", dic: "is/is.dic",
        license: "CC BY-SA 3.0", source: "Icelandic Wiktionary",
        docs: ["is/license.txt"] },
    { id: "it", name: "Italiano", locales: ["it"], th: "it_IT/th_it_IT_v2.dat", aff: "it_IT/it_IT.aff", dic: "it_IT/it_IT.dic",
        license: "GPL 3", source: "LibreItalia",
        docs: ["it_IT/README_th_it_IT.txt", "it_IT/README_it_IT.txt"] },
    { id: "mr", name: "मराठी", locales: ["mr"], th: "mr_IN/th_mr_IN_v2.dat", aff: "mr_IN/mr_IN.aff", dic: "mr_IN/mr_IN.dic",
        license: "GPL 2", source: "Marathi thesaurus",
        docs: ["mr_IN/COPYING"] },
    { id: "ne", name: "नेपाली", locales: ["ne"], th: "ne_NP/th_ne_NP_v2.dat", aff: "ne_NP/ne_NP.aff", dic: "ne_NP/ne_NP.dic",
        license: "LGPL 2.1", source: "Nepali Thesaurus",
        docs: ["ne_NP/README_th_ne_NP_v2.txt", "ne_NP/README_ne_NP.txt"] },
    { id: "nb", name: "Norsk bokmål", locales: ["nb", "no"], th: "no/th_nb_NO_v2.dat", aff: "no/nb_NO.aff", dic: "no/nb_NO.dic",
        license: "GPL 2", source: "The spell-norwegian project",
        docs: ["no/README_NO.txt", "no/COPYING", "no/README"] },
    { id: "pl", name: "Polski", locales: ["pl"], th: "pl_PL/th_pl_PL_v2.dat", aff: "pl_PL/pl_PL.aff", dic: "pl_PL/pl_PL.dic",
        license: "LGPL 2.1", source: "Marcin Miłkowski, Dobry słownik",
        docs: ["pl_PL/README_en.txt", "pl_PL/README_pl_PL.txt"] },
    { id: "pt-PT", name: "Português (Portugal)", locales: ["pt-PT", "pt"], th: "pt_PT/th_pt_PT.dat", aff: "pt_PT/pt_PT.aff", dic: "pt_PT/pt_PT.dic",
        license: "GPL 2+ / CC BY 3.0", source: "Tiago F. Santos",
        docs: ["pt_PT/README_th_pt_PT.txt", "pt_PT/LICENSES.txt", "pt_PT/README_pt_PT.txt"] },
    { id: "ro", name: "Română", locales: ["ro"], th: "ro/th_ro_RO_v2.dat", aff: "ro/ro_RO.aff", dic: "ro/ro_RO.dic",
        license: "GPL 2+ / LGPL 2.1+ / MPL 1.1+", source: "Rospell Team",
        docs: ["ro/README_EN.txt", "ro/COPYING.GPL", "ro/COPYING.LGPL", "ro/COPYING.MPL"] },
    { id: "ru", name: "Русский", locales: ["ru"], th: "ru_RU/th_ru_RU_M_aot_and_v2.dat", aff: "ru_RU/ru_RU.aff", dic: "ru_RU/ru_RU.dic",
        license: "LGPL", source: "AOT, M. Korolyov (Abramov's dictionary)",
        docs: ["ru_RU/README_thes_ru_RU_M_aot_and_v2.txt", "ru_RU/README_ru_RU.txt"] },
    { id: "sk", name: "Slovenčina", locales: ["sk"], th: "sk_SK/th_sk_SK_v2.dat", aff: "sk_SK/sk_SK.aff", dic: "sk_SK/sk_SK.dic",
        license: "MIT", source: "OpenThesaurus-SK, Tibor Bako",
        docs: ["sk_SK/README_th_sk_SK_v2.txt", "sk_SK/LICENSE.txt", "sk_SK/README_en.txt"] },
    { id: "sl", name: "Slovenščina", locales: ["sl"], th: "sl_SI/th_sl_SI_v2.dat", aff: "sl_SI/sl_SI.aff", dic: "sl_SI/sl_SI.dic",
        license: "GPL 3 / LGPL 2.1", source: "Slovenian thesaurus",
        docs: ["sl_SI/README_th_sl_SI.txt", "sl_SI/README_sl_SI.txt"] },
    { id: "sv", name: "Svenska", locales: ["sv"], th: "sv_SE/th_sv_SE.dat", aff: "sv_SE/dictionaries/sv_SE.aff", dic: "sv_SE/dictionaries/sv_SE.dic",
        license: "Synlex", source: "Synlex, Viggo Kann (KTH)",
        docs: ["sv_SE/README_th_sv_SE.txt", "sv_SE/LICENSE_en_US.txt"] },
    { id: "th", name: "ไทย", locales: ["th"], th: "th_TH/th_th_TH_v2.dat", aff: "th_TH/th_TH.aff", dic: "th_TH/th_TH.dic",
        license: "CC0 1.0", source: "PyThaiNLP thai-synonym",
        docs: ["th_TH/README_thes_th_TH.txt", "th_TH/README_th_TH.txt"] },
    { id: "uk", name: "Українська", locales: ["uk"], th: "uk_UA/th_uk_UA.dat", aff: "uk_UA/uk_UA.aff", dic: "uk_UA/uk_UA.dic",
        license: "GPL / LGPL / MPL", source: "Andriy Rysin",
        docs: ["uk_UA/README_th_uk_UA.txt", "uk_UA/README_uk_UA.txt"] },
    { id: "el", name: "Ελληνικά", locales: ["el"], omw: "ell/wn-data-ell.tab",
        license: "Apache 2.0", source: "Greek Wordnet, Open Knowledge Greece",
        omwDocs: ["ell/LICENSE", "ell/README"] },
    { id: "fi", name: "Suomi", locales: ["fi"], omw: "fin/wn-data-fin.tab",
        license: "CC BY 3.0", source: "FinnWordNet, University of Helsinki",
        omwDocs: ["fin/LICENSE", "fin/citation.bib"] },
    { id: "he", name: "עברית", locales: ["he"], omw: "heb/wn-data-heb.tab",
        license: "Hebrew WordNet License", source: "Hebrew WordNet, Noam Ordan, Shuly Wintner", stripMarks: true,
        omwDocs: ["heb/LICENSE", "heb/README", "heb/citation.bib"] },
    { id: "ja", name: "日本語", locales: ["ja"], sudachi: "src/main/text/synonyms.txt",
        license: "Apache 2.0", source: "Sudachi, Works Applications",
        sudachiDocs: ["LICENSE-2.0.txt", "LEGAL", "docs/synonyms.md"],
        omw: "jpn/wn-data-jpn.tab", omwLicense: "Japanese WordNet License", omwSource: "Japanese WordNet, NICT",
        omwDocs: ["jpn/LICENSE", "jpn/README", "jpn/citation.bib"] },
    { id: "ms", name: "Bahasa Melayu", locales: ["ms"], omw: "msa/wn-data-zsm.tab",
        license: "MIT", source: "Wordnet Bahasa, Francis Bond et al.",
        omwDocs: ["msa/LICENSE", "msa/README", "msa/citation.bib"] },
    { id: "nl", name: "Nederlands", locales: ["nl"], omw: "nld/wn-data-nld.tab", aff: "nl_NL/nl_NL.aff", dic: "nl_NL/nl_NL.dic",
        license: "CC BY-SA 4.0", source: "Open Dutch WordNet",
        docs: ["nl_NL/LICENSE.txt", "nl_NL/README.md"], omwDocs: ["nld/LICENSE", "nld/citation.bib"] },
    { id: "pt-BR", name: "Português (Brasil)", locales: ["pt-BR"], omw: "por/wn-data-por.tab", aff: "pt_BR/pt_BR.aff", dic: "pt_BR/pt_BR.dic",
        license: "CC BY-SA 3.0", source: "OpenWN-PT",
        docs: ["pt_BR/README_en.txt", "pt_BR/README_pt_BR.txt"], omwDocs: ["por/LICENSE", "por/README", "por/citation.bib"] },
    { id: "zh", name: "中文（简体）", locales: ["zh", "zh-CN", "zh-Hans"], omw: "cow/wn-data-cmn.tab",
        license: "Chinese Open Wordnet License", source: "Chinese Open Wordnet, Francis Bond, Shan Wang",
        omwDocs: ["cow/LICENSE", "cow/citation.bib"] },
];

async function getJson(url) {
    const headers = { "User-Agent": "onlyoffice-thesaurus-build" };
    if (process.env.GITHUB_TOKEN) headers.Authorization = "Bearer " + process.env.GITHUB_TOKEN;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(url + ": " + res.status);
    return res.json();
}

/**
 * The commits to use: from the command line, else from dictionaries-data.js.
 * @returns {Promise<Record<string, string>>}
 */
async function commits() {
    /** @type {Record<string, string>} */
    const out = {};
    try {
        const old = (await import(pathToFileURL(OUT_DATA).href)).default;
        if (old.sources) {
            for (const [name, s] of Object.entries(old.sources)) out[name] = s.commit;
        } else if (old.commit) {
            out.libreoffice = old.commit;
        }
    } catch (e) {
        // No file yet.
    }
    for (const arg of process.argv.slice(2)) {
        const m = /^(\w+)=([0-9a-f]{40})$/.exec(arg);
        if (!m || !(m[1] in SOURCES)) throw new Error("bad argument: " + arg);
        out[m[1]] = m[2];
    }
    for (const name of Object.keys(SOURCES)) {
        if (!out[name]) throw new Error("no commit for " + name + ": pass " + name + "=<sha>");
    }
    return out;
}

/**
 * A function giving the size of a file of a source at a commit; it throws
 * for a file that is not there.
 * @param {keyof typeof SOURCES} name
 * @param {string} sha
 * @returns {Promise<(path: string) => number>}
 */
async function fileSizes(name, sha) {
    const { repository, prefix } = SOURCES[name];
    const tree = await getJson(`https://api.github.com/repos/${repository}/git/trees/${sha}?recursive=1`);
    if (tree.truncated) throw new Error(repository + ": tree listing truncated");
    /** @type {Map<string, number>} */
    const sizes = new Map(tree.tree.filter((x) => x.type === "blob").map((x) => [x.path, x.size]));
    return (path) => {
        const s = sizes.get(prefix + path);
        if (s === undefined) throw new Error(`missing in ${repository}@${sha}: ${prefix}${path}`);
        return s;
    };
}

/**
 * Downloads a file of a source at a commit and gives its SHA-256, checking
 * its size against the one GitHub lists.
 * @param {keyof typeof SOURCES} name
 * @param {string} sha - the commit
 * @param {string} path - with the source's prefix
 * @param {number} size
 * @returns {Promise<string>} hex
 */
async function sha256Of(name, sha, path, size) {
    const url = `https://raw.githubusercontent.com/${SOURCES[name].repository}/${sha}/${path}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(url + ": " + res.status);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length !== size) throw new Error(`${url}: ${bytes.length} bytes, GitHub lists ${size}`);
    console.log("sha256", path);
    return createHash("sha256").update(bytes).digest("hex");
}

async function main() {
    const sha = await commits();
    /** @type {Record<string, (path: string) => number>} */
    const size = {};
    for (const name of Object.keys(SOURCES)) {
        size[name] = await fileSizes(name, sha[name]);
    }

    /**
     * Path, size and SHA-256 of a file of a source.
     * @param {keyof typeof SOURCES} name
     * @param {string} file - without the source's prefix
     */
    const fileOf = async (name, file) => {
        const path = SOURCES[name].prefix + file;
        const bytes = size[name](file);
        return { path, size: bytes, sha256: await sha256Of(name, sha[name], path, bytes) };
    };

    const languages = [];
    for (const l of LANGUAGES) {
        const kind = l.th ? "libreoffice" : l.sudachi ? "sudachi" : "omw";
        const file = l.th || l.sudachi || l.omw;
        const folder = kind === "sudachi" ? "sudachi" : kind + "/" + file.split("/")[0];
        const second = !!((l.th || l.sudachi) && l.omw);
        const out = {
            id: l.id,
            name: l.name,
            locales: l.locales,
            license: second ? l.license + "; " + l.omwLicense : l.license,
            source: second ? l.source + "; " + l.omwSource : l.source,
            licenseFolder: "licenses/" + folder,
            thesaurus: {
                source: kind,
                format: kind === "libreoffice" ? "mythes" : kind,
                ...(await fileOf(kind, file)),
            },
        };
        if (second) {
            const more = {
                source: "omw",
                format: "omw",
                ...(await fileOf("omw", l.omw)),
                license: l.omwLicense,
                author: l.omwSource,
            };
            if (l.stripMarks) more.stripMarks = true;
            out.moreThesauri = [more];
        } else if (l.stripMarks) {
            out.thesaurus.stripMarks = true;
        }
        if (l.aff) {
            out.hunspell = {
                source: "libreoffice",
                aff: await fileOf("libreoffice", l.aff),
                dic: await fileOf("libreoffice", l.dic),
            };
            if (l.stemEndings) out.hunspell.stemEndings = l.stemEndings;
        }
        languages.push(out);
    }
    languages.sort((a, b) => (a.id < b.id ? -1 : 1));

    /** @type {Record<string, {repository: string, commit: string}>} */
    const sources = {};
    for (const name of Object.keys(SOURCES)) {
        sources[name] = { repository: SOURCES[name].repository, commit: sha[name] };
    }
    await mkdir(dirname(OUT_DATA), { recursive: true });
    // A module rather than JSON: the plugin runs unbuilt, and a browser
    // imports JSON as a module only from Chromium 123 on.
    await writeFile(
        OUT_DATA,
        "// Generated by .dev/update-dictionaries.mjs: the languages the plugin offers\n" +
            "// and the pinned commits their files are downloaded from.\n\n" +
            "export default " +
            JSON.stringify({ sources, languages }, null, 4) +
            ";\n",
    );

    for (const name of Object.keys(SOURCES)) {
        const { repository, prefix, title } = SOURCES[name];
        const docsKey = name === "libreoffice" ? "docs" : name + "Docs";
        const root = resolve(OUT_LICENSES, name);
        await rm(root, { recursive: true, force: true });
        for (const l of LANGUAGES) {
            for (const doc of l[docsKey] || []) {
                size[name](doc);
                const res = await fetch(`https://raw.githubusercontent.com/${repository}/${sha[name]}/${prefix}${doc}`);
                if (!res.ok) throw new Error(doc + ": " + res.status);
                const target = resolve(root, doc);
                await mkdir(dirname(target), { recursive: true });
                await writeFile(target, Buffer.from(await res.arrayBuffer()));
            }
        }
        const rows = languages
            .map((l) => {
                const first = LANGUAGES.find((x) => x.id === l.id);
                if (l.thesaurus.source === name) {
                    return `| ${l.name} | ${l.thesaurus.path} | thesaurus | ${first.license} | ${first.source} |`;
                }
                const more = (l.moreThesauri || []).find((t) => t.source === name);
                if (more) {
                    return `| ${l.name} | ${more.path} | second thesaurus | ${more.license} | ${more.author} |`;
                }
                if (l.hunspell && l.hunspell.source === name) {
                    return `| ${l.name} | ${l.hunspell.dic.path} | Hunspell dictionary | see its readme | |`;
                }
                return "";
            })
            .filter(Boolean);
        await writeFile(
            resolve(root, "README.md"),
            `# ${title}\n\n` +
                `The plugin downloads the files below from https://github.com/${repository}\n` +
                `at commit ${sha[name]}. The license and readme files of each are\n` +
                `copied here from the same commit.\n\n` +
                `| Language | File | Used as | License | Source |\n` +
                `| :--- | :--- | :--- | :--- | :--- |\n` +
                rows.join("\n") +
                "\n",
        );
    }
    console.log(languages.length + " languages", sha);
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
