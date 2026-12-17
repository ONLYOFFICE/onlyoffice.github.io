import atImport from "postcss-import";
import postcssNested from "postcss-nested";
import autoprefixer from "autoprefixer";
import cssnano from "cssnano";

const BROWSERS = ["ie >= 11", "last 2 versions"];

export default {
    plugins: [
        atImport(),
        postcssNested(),
        autoprefixer({
            overrideBrowserslist: BROWSERS,
        }),
        // The default preset: it removes duplicate and empty rules, merges
        // rules and drops whitespace, and leaves unused font faces,
        // keyframes and counter styles alone. Without the browsers it
        // writes selectors and values, such as :is(), that old ones lack.
        cssnano({ browserslist: { query: BROWSERS } }),
    ],
};
