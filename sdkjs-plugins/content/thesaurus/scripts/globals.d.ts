/*
 * The global Api inside callCommand. Only the spreadsheet command uses it:
 * the command is sent to the editor as text, where a comment in it, a type
 * cast too, breaks it, so the type is given here.
 */
import type { Cell } from "@onlyoffice/doceditor-plugin-types";

declare global {
    var Api: Cell.Api;
}
