/*
 * (c) Copyright Ascensio System SIA 2010-2026
 *
 * This program is a free software product. You can redistribute it and/or
 * modify it under the terms of the GNU Affero General Public License (AGPL)
 * version 3 as published by the Free Software Foundation. In accordance with
 * Section 7(a) of the GNU AGPL its Section 15 shall be amended to the effect
 * that Ascensio System SIA expressly excludes the warranty of non-infringement
 * of any third-party rights.
 *
 * This program is distributed WITHOUT ANY WARRANTY; without even the implied
 * warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR  PURPOSE. For
 * details, see the GNU AGPL at: http://www.gnu.org/licenses/agpl-3.0.html
 *
 * You can contact Ascensio System SIA at 20A-6 Ernesta Birznieka-Upish
 * street, Riga, Latvia, EU, LV-1050.
 *
 * The  interactive user interfaces in modified source and object code versions
 * of the Program must display Appropriate Legal Notices, as required under
 * Section 5 of the GNU AGPL version 3.
 *
 * Pursuant to Section 7(b) of the License you must retain the original Product
 * logo when distributing the program. Pursuant to Section 7(e) we decline to
 * grant you any rights under trademark law for use of our trademarks.
 *
 * All the Product's GUI elements, including illustrations and icon sets, as
 * well as technical writing content are licensed under the terms of the
 * Creative Commons Attribution-ShareAlike 4.0 International. See the License
 * terms at http://creativecommons.org/licenses/by-sa/4.0/legalcode
 *
 */

// @ts-check

/// <reference path="../../shared/types-global.js" />
/// <reference path="../zotero/types.js" />

import { translate } from "../services";

const MY_LIBRARY = "my_library";
const GROUP_LIBRARIES = "group_libraries";

/**
 * What the plugin calls the nodes Zotero has no names for.
 * @type {Object<string, string>}
 */
const NAMES = {
    [MY_LIBRARY]: "My Library",
    [GROUP_LIBRARIES]: "Group Libraries",
};

/**
 * The user library and the given groups as tree nodes, their collections to
 * be loaded when opened.
 * @param {Array<UserGroupInfo>} groups
 * @returns {Array<CheckTreeNodeSpec>}
 */
function buildLibraryNodes(groups) {
    /** @type {Array<CheckTreeNodeSpec>} */
    const nodes = [
        {
            id: MY_LIBRARY,
            text: translate(NAMES[MY_LIBRARY]),
            holds: "all",
            lazy: true,
            data: { groupId: null, collectionKey: null },
        },
    ];
    if (groups.length) {
        nodes.push({
            id: GROUP_LIBRARIES,
            text: translate(NAMES[GROUP_LIBRARIES]),
            holds: "children",
            children: groups.map(function (group) {
                return {
                    id: String(group.id),
                    text: group.name,
                    holds: "all",
                    lazy: true,
                    data: { groupId: String(group.id), collectionKey: null },
                };
            }),
        });
    }
    return nodes;
}

/**
 * Names the nodes of a tree anew: it may have been built before the
 * translations came.
 * @param {import("@shared/components").CheckTree} tree
 */
function translateLibraryNodes(tree) {
    Object.keys(NAMES).forEach(function (id) {
        const node = tree.getNode(id);
        if (node) node.text = translate(NAMES[id]);
    });
}

/**
 * The collections of a library as tree nodes, sorted by name in each branch
 * as Zotero shows them.
 * @param {CheckTreeNode} library
 * @param {Array<ZoteroCollection>} collections
 * @returns {Array<CheckTreeNodeSpec>} nodes with "<library>:<collection key>"
 *  for the id
 */
function buildCollectionNodes(library, collections) {
    /** @type {Map<string, CheckTreeNodeSpec & {children: Array<CheckTreeNodeSpec>}>} */
    const byKey = new Map();
    collections.forEach(function (collection) {
        byKey.set(collection.key, {
            id: library.id + ":" + collection.key,
            text: collection.name,
            children: [],
            data: {
                groupId: library.data.groupId,
                collectionKey: collection.key,
                numItems: collection.numItems,
            },
        });
    });
    /** @type {Array<CheckTreeNodeSpec>} */
    const roots = [];
    collections.forEach(function (collection) {
        const spec = byKey.get(collection.key);
        const parent = collection.parentCollection
            ? byKey.get(collection.parentCollection)
            : null;
        if (spec) {
            (parent ? parent.children : roots).push(spec);
        }
    });
    /** @param {Array<CheckTreeNodeSpec>} specs */
    const sort = function (specs) {
        specs.sort(function (a, b) {
            return a.text.localeCompare(b.text, undefined, {
                numeric: true,
                sensitivity: "base",
            });
        });
        specs.forEach(function (spec) {
            if (spec.children) sort(spec.children);
        });
    };
    sort(roots);
    return roots;
}

export {
    MY_LIBRARY,
    GROUP_LIBRARIES,
    buildLibraryNodes,
    translateLibraryNodes,
    buildCollectionNodes,
};
