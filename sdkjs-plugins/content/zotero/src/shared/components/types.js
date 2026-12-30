/**
 * @typedef {Object} InputOptionsType
 * @property {"text"|"search"|"email"|"password"|"number"|"tel"|"url"|"date"|string} [type]
 * @property {string} [placeholder]
 * @property {string|number} [value]
 * @property {boolean} [autofocus]
 * @property {boolean} [disabled]
 * @property {boolean} [readonly]
 * @property {boolean} [required]
 * @property {boolean} [showSearchIcon]
 * @property {number} [maxLength]
 * @property {number} [minLength]
 * @property {number} [minLength]
 * @property {string} [pattern]
 * @property {boolean} [showCounter]
 * @property {boolean} [showClear]
 * @property {function} [validation]
 * @property {AutoFill} [autocomplete]
 */

/**
 * @typedef {Object} InputEventType
 * @property {string} type
 * @property {{value: string, originalEvent?: Event}} detail
 */

/**
 * @typedef {Object} InputBoundHandlesType
 * @property {(ev: Event) => void} focus
 * @property {(ev: Event) => void} blur
 * @property {(ev: Event) => void} input
 * @property {(ev: KeyboardEvent) => void} keydown
 * @property {() => void} [search]
 * @property {() => void} clear
 * @property {() => void} validate
 */

/** ********************** */

/**
 * @typedef {Object} CheckboxOptionsType
 * @property {boolean} [checked]
 * @property {boolean} [disabled]
 * @property {boolean} [indeterminate]
 * @property {string} [label]
 * @property {string} [name]
 * @property {string} [value]
 * @property {string} [id]
 * @property {boolean} [title]
 */

/**
 * @typedef {Object} CheckboxEventType
 * @property {string} type
 * @property {Event} [originalEvent]
 * @property {{value: string, disabled: boolean, checked: boolean}} detail
 */

/** ********************** */

/**
 * @typedef {Object} RadioOptionsType
 * @property {boolean} [checked]
 * @property {boolean} [disabled]
 * @property {string} [label]
 * @property {string} [name]
 * @property {string} [value]
 * @property {string} [id]
 */

/**
 * @typedef {Object} RadioEventType
 * @property {string} type
 * @property {Event} [originalEvent]
 * @property {{value: string, disabled: boolean, checked: boolean}} detail
 */

/** ********************** */

/**
 * @typedef {Object} ButtonOptionsType
 * @property {string} [text]
 * @property {"button"|"submit"|"reset"} [type]
 * @property {"primary"|"secondary"|"success"|"danger"|"secondary-icon"|"icon-only"} [variant]
 * @property {"small"|"medium"|"large"} [size]
 * @property {boolean} [disabled]
 * @property {boolean} [loading]
 * @property {string} [icon]
 * @property {"left"|"right"} [iconPosition]
 * @property {string} [badge]
 * @property {string} [tooltip]
 */

/**
 * @typedef {Object} ButtonEventType
 * @property {string} type
 * @property {{button: import("./button.js").Button, originalEvent?: Event, key?: string | number}} detail
 */

/**
 * @typedef {Object} ButtonBoundHandlesType
 * @property {(event: Event) => void} click
 * @property {() => void} mouseenter
 * @property {() => void} mouseleave
 * @property {() => void} focus
 * @property {() => void} blur
 * @property {(event: KeyboardEvent) => void} keydown
 */

/** ********************** */
/**
 * @typedef {Object} SelectboxOptionsType
 * @property {string} placeholder
 * @property {boolean} [searchable]
 * @property {boolean} [multiple]
 * @property {string} [description]
 * @property {boolean} [sortable]
 * @property {(string) => string} [translate]
 * @property {boolean} [usePortal] - Appends the dropdown menu to document.body to prevent it from being clipped by parent containers.
 */

/**
 * @typedef {Object} SelectboxEventType
 * @property {string} type
 * @property {SelectboxEventDetail} detail
 */

/**
 * @typedef {Object} SelectboxEventDetail
 * @property {Array<string|number>} values
 * @property {string|number} current
 * @property {boolean} enabled
 * @property {Array<SelectboxItem>} [items]
 */

/** ********************** */

/**
 * @typedef {Object} MessageOptionsType
 * @property {"error"|"warning"|"info"|"success"} type
 * @property {string} [title]
 * @property {string} [text]
 * @property {number} [duration]
 * @property {boolean} [closeButton]
 * @property {boolean} [autoClose]
 * @property {boolean} [closeOnClickOutside]
 */

/** ********************** */

/**
 * @typedef {"checked"|"unchecked"|"indeterminate"} CheckState
 */

/**
 * What a node of a CheckTree holds: things of its own, next to its children;
 * all that is in its children too, so that it is not checked without one of
 * them; or its children only, so that it is checked when all of them are.
 * @typedef {"own"|"all"|"children"} CheckTreeNodeContent
 */

/**
 * @typedef {Object} CheckTreeNodeSpec
 * @property {string} id
 * @property {string} text
 * @property {CheckTreeNodeContent} [holds] - "own" by default
 * @property {Array<CheckTreeNodeSpec>} [children]
 * @property {boolean} [lazy] - the children are loaded when needed
 * @property {any} [data] - kept with the node for its owner
 */

/**
 * @typedef {Object} CheckTreeNode
 * @property {string} id
 * @property {string} text
 * @property {any} data
 * @property {CheckTreeNodeContent} holds
 * @property {CheckTreeNode|null} parent
 * @property {Array<CheckTreeNode>|null} children - null until loaded
 * @property {boolean} checked - the node's own mark; one that holds its
 *  children only takes its state from them
 */

/**
 * @typedef {Object} TreeViewOptionsType
 * @property {() => {loading: string, only: string}} getTexts - in the
 *  language of the page: shown while the children load, and the name of the
 *  button that unchecks all other nodes
 * @property {(id: string) => Promise<Array<CheckTreeNodeSpec>>} [loadChildren]
 *  - the children of a lazy node
 */

/**
 * @typedef {Object} TreeViewEventType
 * @property {"treeview:change"} type
 */
