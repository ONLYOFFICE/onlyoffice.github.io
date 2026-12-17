/*
 * (c) Copyright Ascensio System SIA 2010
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

/// <reference path="../types.js" />

const MarketplaceStorage = {
    /** @type {'' | EditorType} */
    editorType: '',
    /** @type {number} */
    editorVersion: 0,
    /** @type {'' | EditorType} the editor whose plugins the catalog shows, empty for all. Not saved: a forgotten filter would hide plugins */
    editorFilter: '',
    /** @type {CategoryFilter} */
    categoryFilter: "onlyoffice",
    /** @type {string} */
    searchQuery: "",
    isSidebarVisible: (localStorage.getItem('sidebar-visible') === 'true') || (window.parent === window),
    /** @type {Map<string, number>} */
    _categories: new Map(),

    /** @type {Array<AvailablePluginInfo>} */
    _availablePlugins: [], // list of installed and custom plugins
    /** @type {Array<PluginInfo>} */
    _marketplacePlugins: [], // list of plugins from config
    /** @type {Array<PluginInfo>} */
    _installedPlugins: [], // list of installed plugins
    /** @type {Array<PluginInfo>} */
    _allPlugins: [], // list of all plugins


    /** @param {AvailablePluginInfo} plugin */
    addAvailablePlugin: function(plugin) {
        this._availablePlugins.push(plugin);
        if (!plugin.removed) {
            this._installedPlugins.push(plugin.obj);
        }

        const index = this._allPlugins.findIndex(function(p) { return p.guid === plugin.guid; });
        if (index === -1) {
            plugin.obj.local = true;
            this._allPlugins.push(plugin.obj);
        }

        this._sortPlugins(this._allPlugins, 'name');
    },
    /** @param {PluginInfo} plugin */
    addInstalledPlugin: function(plugin) {
        this._installedPlugins.push(plugin);
    },
    /**
     * In 10.0.0 AI Tools was moved to the core
     * Remove from everywhere to avoid an incorrect plugin count in the interface.
     */
    excludeAiPluginIfNeeded: function() {
        const AI_TOOLS_GUID = 'asc.{9DC93CDB-B576-4F0C-B55E-FCC9C48DD007}';
        const AI_TOOLS_MIN_PLUGIN_VERSION = 3003000;
        
        let plugin = this.findPlugin(AI_TOOLS_GUID);
        if (!plugin) {
            return;
        }
        let installedPlugin = this.findInstalledPlugin(AI_TOOLS_GUID);
        if (installedPlugin) {
            const version = Utils.convertPluginVersionToNumber(installedPlugin.version || '');
            if (version < AI_TOOLS_MIN_PLUGIN_VERSION) {
                return;
            }
        }
        return this.removePluginEverywhere(AI_TOOLS_GUID);
    },
    /**
     * Whether the selected category is narrowed by the editor filter:
     * what is installed or has updates is shown whatever editor it is for.
     * @returns {boolean}
     */
    isEditorFilterApplied: function() {
        return this.categoryFilter !== 'installed' && this.categoryFilter !== 'updates';
    },
    /** 
     * @param {Array<PluginInfo>} plugins 
     * @returns {Array<PluginInfo>}
     */
    _filterPluginsByEditor: function(plugins) {
        const editorType = this.editorFilter;

        if (editorType) {
            return plugins.filter(function(plugin) {
                /** @type {VariationConfig[]} */
                let variations = /** @type {VariationConfig[]} */(plugin.variations);
                if (!variations) {
                    return true;
                }
                let variation = variations[0];
                if (!variation) {
                    return true;
                }
                let editorsSupport = variation.store && variation.EditorsSupport;
                if (!editorsSupport) {
                    return true;
                }
                if (Array.isArray(editorsSupport)) {
                    return editorsSupport.indexOf(editorType) !== -1;
                }
                return true;
            });
        }
        return plugins;
    },
    /**
     * @param {string} guid 
     * @returns {AvailablePluginInfo | undefined}
     */
    findAvailablePlugin: function(guid) {
        return this._availablePlugins.find(function(el){return el.guid === guid});
    },
    /**
     * @param {string} guid 
     * @returns {PluginInfo | undefined}
     */
    findInstalledPlugin: function(guid) {
        return this._installedPlugins.find(function(el){return el.guid === guid});
    },
    /**
     * @param {string} guid 
     * @returns {PluginInfo | undefined}
     */
    findPlugin: function(guid) {
        let res = this._allPlugins.find(function(el){return el.guid === guid});
        return res;
    },
    /**
     * @param {string} guid 
     * @returns {PluginInfo | undefined}
     */
    findMarketplacePlugin: function(guid) {
        let res = this._marketplacePlugins.find(function(el){return el.guid === guid});
        return res;
    },
    /** @returns {Array<PluginInfo>} */
    getAllPlugins: function() {
        return this._filterPluginsByEditor(this._allPlugins);
    },
    getCategories: function() {
        return this._categories;
    },
    /**
     * @param {function(PluginInfo, boolean): {names: string[], keywords: string[]}} getSearchTexts
     * @returns {Array<PluginInfo>}
     */
    getFilteredPlugins: function(getSearchTexts) {
        const category = this.categoryFilter;
        const searchQuery = this.searchQuery;

        /** @type {Array<PluginInfo>} */
        let filteredPlugins = this._allPlugins.slice();
        if (category === 'installed') {
            filteredPlugins = this._installedPlugins;
        } else if (category === 'updates') {
            filteredPlugins = this.getPluginsWithNewVersion();
        } else if (category === "onlyoffice") {
            filteredPlugins = filteredPlugins.filter(function(plugin) {
                if (!plugin) {
                    return false;
                }
                const offered = String(plugin.offered || "").trim();
                return offered.toUpperCase() === 'ASCENSIO SYSTEM SIA';
            });
        } else if (category != "all") {
            filteredPlugins = filteredPlugins.filter(function(plugin) {
                /** @type {VariationConfig[]} */
                let variations = /** @type {VariationConfig[]} */(plugin.variations);
                let variation = variations[0];
                let arrCat = (variation.store && variation.store.categories) ? variation.store.categories : [];
                return arrCat.includes(category);
            });
        }

        if (this.isEditorFilterApplied()) {
            filteredPlugins = this._filterPluginsByEditor(filteredPlugins);
        }

        if (searchQuery.trim() === "") {
            return filteredPlugins;
        }
        // A query typed in Latin letters is also looked up among the English names and keywords.
        const withEnglish = /^[\x00-\x7F]*$/.test(searchQuery);
        /** @param {string} text */
        const matches = function(text) {
            return String(text).toLowerCase().includes(searchQuery);
        };
        /** @type {Array<PluginInfo>} */
        let byName = [];
        /** @type {Array<PluginInfo>} */
        let byKeyword = [];
        filteredPlugins.forEach(function(plugin) {
            const texts = getSearchTexts(plugin, withEnglish);
            if (texts.names.some(matches)) {
                byName.push(plugin);
            } else if (texts.keywords.some(matches)) {
                byKeyword.push(plugin);
            }
        });
        return byName.concat(byKeyword);

    },
    /** @returns {Array<PluginInfo>} */
    getInstalledPlugins: function() {
        return this._installedPlugins;
    },
    /** @returns {number} */
    getNumOfInstalledPlugins: function() {
        return this._installedPlugins.length;
    },
    /**
     * @param {PluginInfo} config
     * @returns {boolean}
     */
    isSupportedByEditor: function(config) {
        return !config.minVersion || Utils.convertPluginVersionToNumber(config.minVersion) <= this.editorVersion;
    },
    /**
     * Whether the catalog has a newer version than the copy the editor has. A removed copy has none.
     * @param {string} guid
     * @returns {boolean}
     */
    _hasNewVersion: function(guid) {
        const plugin = this.findMarketplacePlugin(guid);
        const available = this.findAvailablePlugin(guid);
        return !!plugin && !!available && !available.removed
            && Utils.convertPluginVersionToNumber(plugin.version || '') > Utils.convertPluginVersionToNumber(available.obj.version || '');
    },
    /**
     * @param {string} guid
     * @returns {boolean} the catalog has a newer version and this editor can run it
     */
    hasUpdate: function(guid) {
        return this._hasNewVersion(guid) && this.isSupportedByEditor(/** @type {PluginInfo} */(this.findMarketplacePlugin(guid)));
    },
    /**
     * @param {string} guid
     * @returns {boolean} the catalog has a newer version, but this editor cannot run it: listed under Updates, Update all leaves it alone
     */
    hasUpdateForNewerEditor: function(guid) {
        return this._hasNewVersion(guid) && !this.isSupportedByEditor(/** @type {PluginInfo} */(this.findMarketplacePlugin(guid)));
    },
    /** @returns {number} */
    getNumOfPluginsToUpdate: function() {
        return this.getPluginsToUpdate().length;
    },
    /** @returns {Array<PluginInfo>} */
    getPluginsToUpdate: function() {
        const self = this;
        return this._allPlugins.filter(function(el) {
            return self.hasUpdate(el.guid);
        });
    },
    /** @returns {number} the updates to install now and those that wait for a newer editor */
    getNumOfPluginsWithNewVersion: function() {
        return this.getPluginsWithNewVersion().length;
    },
    /** @returns {Array<PluginInfo>} the updates to install now and those that wait for a newer editor */
    getPluginsWithNewVersion: function() {
        const self = this;
        return this._allPlugins.filter(function(el) {
            return self._hasNewVersion(el.guid);
        });
    },

    hasAllPlugins: function() {
        return this._allPlugins.length > 0;
    },
    /**
     * Whether the catalog has loaded; hasAllPlugins is true with installed plugins alone.
     * @returns {boolean}
     */
    hasMarketplacePlugins: function() {
        return this._marketplacePlugins.length > 0;
    },
    /** @returns {boolean} */
    hasAvailablePlugins: function() {
        return this._availablePlugins.length > 0;
    },

    /** @param {string} guid */
    removePluginEverywhere: function(guid) {
        this._availablePlugins = this._availablePlugins.filter(function(p) {
            return p.guid !== guid;
        });
        this._installedPlugins = this._installedPlugins.filter(function(p) {
            return p.guid !== guid;
        });
        this._allPlugins = this._allPlugins.filter(function(p) {
            return p.guid !== guid;
        });
        this._marketplacePlugins = this._marketplacePlugins.filter(function(p) {
            return p.guid !== guid;
        });
    },

    /** @param {string} guid */
    removeInstalledPlugin: function(guid) {
        this._installedPlugins = this._installedPlugins.filter(function(p) {
            return p.guid !== guid;
        });
    },

    /**
     * @param {Array<AvailablePluginInfo>} plugins
     * @returns {Array<AvailablePluginInfo>}
     */
    setAvailablePlugins: function(plugins) {
        this._sortPlugins(plugins, 'start');
        this._availablePlugins = plugins.slice();
        this._installedPlugins = plugins.filter(function(plugin) {
            return !plugin.removed;
        }).map(function(plugin) {
            return plugin.obj;
        });

        for (let i = 0; i < plugins.length; i++) {
            const plugin = plugins[i];
            const index = this._allPlugins.findIndex(function(p) { return p.guid === plugin.guid; });
            if (index === -1) {
                this._allPlugins.push(plugin.obj);
            }
            /*if (!plugin.canRemoved) {
                plugin.obj.local = true;
            }*/
        }
        this._markLocalPlugins();
		this._sortPlugins(this._allPlugins, 'name');

        return plugins;
    },
    /**
     * @param {Array<PluginInfo>} plugins
     */
    setMarketplacePlugins: function(plugins) {
        const self = this;
        /** @type {string[]} */
        const oldMarketplacePluginsGuids = this._marketplacePlugins.map(function(p) { return p.guid; });
        this._marketplacePlugins = plugins.slice();

        this._allPlugins = this._allPlugins.filter(function(p) { return !oldMarketplacePluginsGuids.includes(p.guid); });

        for (let i = 0; i < plugins.length; i++) {
            const plugin = plugins[i];
            const indexAll = this._allPlugins.findIndex(function(p) { return p.guid === plugin.guid; });
            if (indexAll === -1) {
                this._allPlugins.push(plugin);
            } else {
                this._allPlugins[indexAll] = plugin;
            }
        }
        this._markLocalPlugins();
		this._sortPlugins(this._allPlugins, 'name');
    },
    _markLocalPlugins: function() {
        const self = this;
        if (!this._marketplacePlugins || this._marketplacePlugins.length === 0) {
            return;
        }
        this._allPlugins.forEach(function(plugin, index) {
            let marketIndex = self._marketplacePlugins.findIndex(function(p) { return p.guid === plugin.guid; });
            if (marketIndex === -1) {
                self._allPlugins[index].local = true;
            }
        });
    },
    /**
     * @param {PluginInfo[] | AvailablePluginInfo[]} arrPlugins 
     * @param {"rating" | "installations" | "start" | "name"} type 
     */
    _sortPlugins: function(arrPlugins, type) {
        if (!arrPlugins || !arrPlugins.length) {
            return arrPlugins;
        }
        /** @type {Array<AvailablePluginInfo>} */
        let installedPluginsToSort = [];
        /** @type {Array<PluginInfo>} */
        let allPluginsToSort = [];
        if (Object.hasOwnProperty.call(arrPlugins[0], 'obj')) {
            installedPluginsToSort = /** @type {Array<AvailablePluginInfo>} */(arrPlugins);
        } else {
            allPluginsToSort = /** @type {Array<PluginInfo>} */(arrPlugins);
        }
        switch (type) {
            case 'rating':
                // todo
                break;
            case 'installations':
                // todo
                break;
            case 'start':
                if (installedPluginsToSort.length) {
                    /** @type {Array<AvailablePluginInfo>} */
                    let guarded = [];
                    /** @type {Array<AvailablePluginInfo>} */
                    let removed = [];
                    /** @type {Array<AvailablePluginInfo>} */
                    let arr = [];
                    installedPluginsToSort.forEach(function(pl) {
                        if (!pl.canRemoved)
                            guarded.push(pl);
                        else if (pl.removed)
                            removed.push(pl);
                        else
                            arr.push(pl);
                    });
                    return guarded.concat(arr, removed);
                }
                break;
            case 'name':
                if (allPluginsToSort.length) {
                    return allPluginsToSort.sort(function(a, b) {
                        return a.name.localeCompare(b.name);
                    });
                } else {
                    return installedPluginsToSort.sort(function(a, b) {
                        return a.obj.name.localeCompare(b.obj.name);
                    });
                }
                break;
            default:
                break;
        }
    },

    updateCategories: function() {
        const self = this;
	    this._resetCategories();
        this._filterPluginsByEditor(this._allPlugins).forEach(function(/** @type {PluginInfo} */ plugin) {
            self._addPluginCategory(plugin);
        });
    },
    /** @param {PluginInfo} config */
    _addPluginCategory: function(config) {
        const self = this;
        let num = Number(this._categories.get('all'));
		this._categories.set('all', num + 1);
        const plugin = this.findPlugin(config.guid);
        const installed = this.findAvailablePlugin(config.guid);

        const variations = config.variations || (plugin && plugin.variations) || (installed && installed.obj && installed.obj.variations);
        if (!variations) {
            return;
        }
        let offered = '';
        if (config.offered) {
            offered = String(config.offered).trim();
        } else if (plugin && plugin.offered) {
            offered = String(plugin.offered).trim();
        } else if (installed && installed.obj && installed.obj.offered) {
            offered = String(installed.obj.offered).trim();
        }
		if (offered.toUpperCase() === 'ASCENSIO SYSTEM SIA') {
			let category = 'onlyoffice';
			if (this._categories.has(category)) {
				let num = Number(this._categories.get(category));
				this._categories.set(category, num + 1);
			}
		}
		variations.forEach(function(variation) {
			if (!variation.store || !variation.store.categories) {
				return;
			}
			variation.store.categories.forEach(function(/** @type {string} */category) {
				if (self._categories.has(category)) {
					let num = Number(self._categories.get(category));
					self._categories.set(category, num + 1);
				} else {
					self._categories.set(category, 1);
				}
			})
		});
    },
    _resetCategories: function() {
        this._categories = new Map();
        this._categories.set('all', 0);
        this._categories.set('onlyoffice', 0);
    },
    /** @param {boolean} isVisible */
    saveSidebarVisibleState: function(isVisible) {
        localStorage.setItem('sidebar-visible', isVisible.toString());
    }
};
