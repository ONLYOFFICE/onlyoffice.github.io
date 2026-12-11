# OnlyMath

Do the maths inside the document you are writing.

OnlyMath turns an ONLYOFFICE text document into a CAS-calculator.

Insert an equation field (a mathematical field), type an expression the way you would write it on paper (i.e. 2+2), and press Alt+C to calculate it. The result is written straight back into the document as a real equation (i.e. 2+2=4).

**Watch it:** [OnlyMath in action — 2+2](https://www.youtube.com/shorts/kOxe0qzAUoc) · [OnlyMath on YouTube](https://www.youtube.com/@OnlyMathPlugin)

Runs locally. OnlyMath is free. There is no service to sign up for, no account, no API key, and nothing leaves the machine.

## What it can do

- Calculate (Alt+C) — OnlyMath calculates arithmetic and symbolic expressions like: `2+2`, `sin(60)`, `f(1)`, `f'(1)`, `√18`. Alt+C never solves an equation: `2x-4=6` is left alone (use Alt+L), while `f(1)=1²+2-2` has its right-hand side calculated and the value added: `f(1)=1²+2-2=1`.
- Solve equations like `2x-4=6` — press Alt+L — OnlyMath will respond: `x=5`.
- Works in a sentence too — an equation field can sit inside a line of text. Put the cursor in it (or select it) and press Alt+C or Alt+L: only the field is replaced and the sentence around it is left alone.
- Define your own functions — write `f(x):=2x²+3` (and press Alt+C). Then write `f(1)` in a new math field (and press Alt+C). OnlyMath will respond: `f(1)=5`.
- Differentiate — define a function and then write `f'(x)` Alt+C and OnlyMath will respond `f'(x)=4x`
- Integrate — define a function and then write `F(x)` Alt+C and OnlyMath will respond `F(x)=(2/3)x³+3x+c`. You can also integrate directly: `∫2x dx` gives `∫2x dx=x²+c`.
- Roots of any index — `√`, `∛`, `∜` and a root with a typed index, for example `∛27=3`.
- Limits — `lim` with `x→a`, `x→∞` or one-sided `x→2⁺`, for example `lim_(x→∞) (3x−2)/(2x+1)` Alt+C gives `=1,5`. If the limit does not exist, OnlyMath says why (for example different limits from the left and the right).
- Vectors in 2D and 3D — define a vector with `a⃗:=(2;3)` (type `a\vec`, space, `:=`, space, `(2;3)`) and press Alt+C; it is shown as a tall column vector. Then calculate `a⃗+b⃗`, `2·a⃗`, the dot product `a⃗·b⃗`, the length `|a⃗|`, the cross product `a⃗×b⃗` (3D), `det(a⃗,b⃗)`, the perpendicular vector `a⃗̂` and the projection `b⃗_a⃗`. Points work the same way: with `P:=(1;2)` and `Q:=(4;6)`, `PQ⃗` gives the vector from P to Q.
- Equations with vectors (Alt+L) — find an unknown that makes two vectors orthogonal (`a⃗·b⃗=0`) or parallel (`det(a⃗,b⃗)=0`, `a⃗×b⃗=o⃗`), where two lines meet (`(1;2)+t·(3;4)=(0;1)+s·(1;1)`), whether a point is on a line, and the angle between two vectors (`cos(v)=a⃗·b⃗/(|a⃗|·|b⃗|)` gives v between 0° and 180°). Alt+C on a plane equation such as `n⃗·((x;y;z)−P⃗)=0` multiplies it out to `ax+by+cz+d=0`.
- Regression from a table — put the cursor in a table with x-values and y-values (in two rows or two columns; a first row or column of text labels is fine) and choose Regression… from the OnlyMath menu or the right-click menu. Linear, exponential, power, polynomial (degree 2–6), logarithmic, sine and logistic regression; OnlyMath writes the function `f(x)=…` and R² below the table, and `f` can then be used in calculations. The number of significant digits can be set in the panel.

## Written for Danish high school students (A-levels, upper-secondary maths)

Output follows the conventions students are expected to use: decimal comma,
`c` as the integration constant, and Scandinavian solution notation.

## Using it

Insert an equation field, type into it, then evaluate.

**Keyboard**

| Shortcut | Action                                                                            |
| -------- | --------------------------------------------------------------------------------- |
| `Alt+M`  | Insert a new **m**athematics field                                                |
| `Alt+C`  | **C**alculate the expression in the math field the cursor is in                    |
| `Alt+L`  | Solve the equation in the math field the cursor is in (Danish: **l**øs ligningen)  |

**Example (normal flow in an OnlyMath exercise)**

*The function f is defined by*  `f(x)=x²-4x+3`

*Calculate* `f(4)` *and find the x-coordinate of the vertex (Danish: Toppunkt).*

The student defines the function by typing: "Alt+M   f(x):=x^2-4x+3   Alt+C" (and OnlyMath replies by writing `f(x)=x²-4x+3`)

To get the result, on the next line the student types: "Alt+M   f(4)   Alt+C" (and OnlyMath replies by writing `f(4)=3` )

To find the x-coordinate of the vertex, the student solves the equation f'(x)=0 by typing: "Alt+M   f'(x)=0   Alt+L" (and OnlyMath replies by writing `x=2,000` )

**Symbols while you type** — inside an equation field, `*` becomes `·` and `'` becomes `′` as you type it (press space after `f′` and the editor draws the raised prime). This only happens at the end of what you are typing, never in ordinary text. (`<=` becoming `≤` and `+-` becoming `±` are done by ONLYOFFICE itself.)

**Where results go** — Alt+C replaces the field with the result and leaves the cursor inside it, ready to edit. Alt+L writes the solution directly below the equation.

**Toolbar**

As an alternative to the shortcuts, open the Plugins tab of ONLYOFFICE, click OnlyMath (the blue icon) and choose your command.

**Right-click in math field** — with the cursor inside a math field, the context menu offers Calculate, Solve and OnlyMath Settings.

### Settings

OnlyMath Settings — from the toolbar menu or the right-click menu — opens the OnlyMath Panel (tabs Settings and Regression) where you set the output precision and choose which parameter to solve for, or whether to solve in the real domain or in the complex domain. The panel also lists the functions and vectors you have defined in the document.

Defined functions and vectors can be cleared in the OnlyMath settings by pushing the "Undefine all" button.

## How it works

Expressions are evaluated by Giac/Xcas, a mature open-source computer algebra system, compiled to WebAssembly and run in a background worker so the editor stays responsive. The engine ships inside the plugin, which is why OnlyMath needs no connection of any kind.

**Limitations**

OnlyMath cannot draw a graph (use GeoGebra for that — you can copy your math field directly into GeoGebra).

OnlyMath doesn't do statistics beyond regression, probability calculations or triangle-solve (please use GeoGebra for that).

## Requirements

ONLYOFFICE Docs 10.0 or newer. Text documents only. The panel and messages follow the editor's language: Danish or English (English for all other languages).

## Licence

OnlyMath is free software under the GNU General Public License v3.0 or later
(see [LICENSE](./LICENSE)), because it bundles and links the GPL-licensed
Giac/Xcas engine. Bundled third-party components and their licences are listed in
[3rd-Party.txt](./3rd-Party.txt).