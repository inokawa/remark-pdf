# remark-pdf

![npm](https://img.shields.io/npm/v/remark-pdf) ![npm](https://img.shields.io/npm/dw/remark-pdf) ![check](https://github.com/inokawa/remark-pdf/workflows/check/badge.svg) ![demo](https://github.com/inokawa/remark-pdf/workflows/demo/badge.svg)

> [remark](https://github.com/remarkjs/remark) plugin to compile markdown to PDF.

- Uses [pdfkit](https://github.com/foliojs/pdfkit) for compilation, to avoid issues with puppeteer or headless chromium.
- Works in any environment (e.g. browser, Node.js, CLI).
- Renders standard [CommonMark](https://commonmark.org/), styled with options or [HTML and CSS](#html), and extensible with [plugins](#plugins).
- Has options for what a finished document needs, such as a [cover page](#cover-page), table of contents and page numbers.
- Generates [accessible PDFs](#accessibility): Tagged PDF that screen readers can read, with bookmarks from headings, and optionally PDF/UA and PDF/A.

### Supported [mdast](https://github.com/syntax-tree/mdast) nodes

- [x] paragraph
- [x] heading
- [x] thematicBreak
- [x] blockquote
- [x] list / listItem (task lists require [remark-gfm](https://github.com/remarkjs/remark-gfm))
- [x] table / tableRow / tableCell (requires [remark-gfm](https://github.com/remarkjs/remark-gfm))
- [x] definition
- [x] text
- [x] emphasis
- [x] strong
- [x] delete (requires [remark-gfm](https://github.com/remarkjs/remark-gfm))
- [x] inlineCode
- [x] break
- [x] link / linkReference (links to headings like `[text](#heading-text)` are resolved by [github-slugger](https://github.com/Flet/github-slugger))
- [x] footnoteReference / footnoteDefinition (requires [remark-gfm](https://github.com/remarkjs/remark-gfm))
- [x] image / imageReference (requires [`image` option](#image))
- [x] html ([supported tags and CSS](#html))
- [x] code
- [x] math / inlineMath (requires [remark-math](https://github.com/remarkjs/remark-math) and [plugin](#math))

## Demo

https://inokawa.github.io/remark-pdf/

## Install

```sh
npm install remark-pdf
```

## Usage

The result is a `Uint8Array` in [`file.value`](https://github.com/unifiedjs/unified#processorprocessfile-done). Warnings are reported in [`file.messages`](https://github.com/vfile/vfile#filemessages).

### Browser

```ts
import { unified } from "unified";
import markdown from "remark-parse";
import pdf from "remark-pdf";
import { saveAs } from "file-saver";

const processor = unified().use(markdown).use(pdf);

const text = "# hello world";

(async () => {
  const file = await processor.process(text);
  const uint8Array = file.value;
  saveAs(
    new Blob([uint8Array as BlobPart], { type: "application/pdf" }),
    "example.pdf",
  );
})();
```

### Node.js

```ts
import { unified } from "unified";
import markdown from "remark-parse";
import pdf from "remark-pdf";
import * as fs from "fs";

const processor = unified().use(markdown).use(pdf);

const text = "# hello world";

(async () => {
  const file = await processor.process(text);
  const uint8Array = file.value;
  fs.writeFileSync("example.pdf", uint8Array);
})();
```

### CLI

See [remark-cli](https://github.com/remarkjs/remark/tree/main/packages/remark-cli) for usage.

```sh
npm install remark-cli
npx remark input.md --use remark-pdf --output output.pdf
```

To embed local images, use [remark-embed-images](https://github.com/remarkjs/remark-embed-images) with `image` option.

```sh
npx remark input.md --use remark-embed-images --use remark-pdf=image:true --output output.pdf
```

## Custom fonts

[Standard fonts](https://pdfkit.org/docs/text.html#fonts) (`"Helvetica"` by default, `"Times"` and `"Courier"`) are built in, but only have characters for Western European languages such as English. For other characters such as Japanese, set a custom font that has them to `fonts` option.

```javascript
const processor = unified()
  .use(markdown)
  .use(pdf, {
    fonts: [
      { name: "IPAex", normal: fs.readFileSync("/path/to/fonts/ipaexg.ttf") },
    ],
  });
```

If you set multiple fonts, the first one is the default, and characters it doesn't have are printed in the next font that has them.

You can also use the fonts by name in your `styles` configurations; the font file will be autoselected based on the chosen `bold` and `italic` style specifications.

For a variable font, set only `normal`. Bold and italic are synthesized from it.

```javascript
import { unified } from "unified";
import markdown from "remark-parse";
import pdf from "remark-pdf";
import * as fs from "fs";

const processor = unified()
  .use(markdown)
  .use(pdf, {
    fonts: [
      {
        name: "Merriweather Sans",
        normal: fs.readFileSync("/path/to/fonts/merriweathersans-light.ttf"),
        bold: fs.readFileSync("/path/to/fonts/merriweathersans-bold.ttf"),
        italic: fs.readFileSync("/path/to/fonts/merriweathersans-italic.ttf"),
        bolditalic: fs.readFileSync(
          "/path/to/fonts/merriweathersans-bolditalic.ttf",
        ),
      },
      {
        name: "National Park",
        normal: fs.readFileSync("/path/to/fonts/nationalpark-variablevf.ttf"),
      },
    ],
    styles: {
      default: { italic: true },
      head1: {
        bold: true,
        font: "National Park",
        fontSize: 24,
      },
    },
  });

const text = `
# Header in National Park bold

Body text in Merriweather Sans Italic
`;

(async () => {
  const file = await processor.process(text);
  const uint8Array = file.value;
  fs.writeFileSync("example.pdf", uint8Array);
})();
```

## Image

Set `image` option to embed `png`, `jpg` and `svg` images.

```javascript
const processor = unified().use(markdown).use(pdf, { image: true });
```

Images are fetched with [fetch API](https://developer.mozilla.org/docs/Web/API/Fetch_API) by default. You can customize it with `load` option, which also receives the processed file to resolve relative urls.

```javascript
import * as fs from "node:fs/promises";
import { pathToFileURL } from "node:url";

const processor = unified()
  .use(markdown)
  .use(pdf, {
    image: {
      load: (url, file) => fs.readFile(new URL(url, pathToFileURL(file.path))),
    },
  });
```

To embed other images such as `gif` and `webp`, also set `toPng` option to convert them to `png`. On browser, you can use `browserToPng`, which converts images that the browser can show.

```javascript
import pdf, { browserToPng } from "remark-pdf";

const processor = unified()
  .use(markdown)
  .use(pdf, { image: { toPng: browserToPng } });
```

On other environments like Node.js, implement it by yourself.

```javascript
import sharp from "sharp";

const processor = unified()
  .use(markdown)
  .use(pdf, {
    image: {
      toPng: ({ buffer }) => sharp(buffer).png().toBuffer(),
    },
  });
```

Images that are not embedded are replaced with their alt text.

## HTML

The following tags and attributes are supported.

|        | Tag (attribute)                                                                                                                                                                                                                          |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blocks | `h1` `h2` `h3` `h4` `h5` `h6` `p` `div` (`align`), `center` `blockquote` `pre` `hr` `figure` `figcaption` `details` `summary` `address` `article` `aside` `body` `dd` `dl` `dt` `footer` `header` `hgroup` `main` `menu` `nav` `section` |
| Lists  | `ul`, `ol` (`start`), `li`                                                                                                                                                                                                               |
| Tables | `table` `thead` `tbody` `tfoot` `tr`, `th` `td` (`align`)                                                                                                                                                                                |
| Text   | `a` (`href`), `b` `strong` `i` `em` `u` `ins` `s` `strike` `del` `sup` `sub` `code` `span` `br`                                                                                                                                          |
| Images | `img` (`src` `alt` `width` `height`) (requires [`image` option](#image))                                                                                                                                                                 |

The following CSS properties are supported in `style` attribute.

| CSS property                                                                                                                               | Value                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `color` `background-color`                                                                                                                 | Color                                                                                                                                               |
| `font-family`                                                                                                                              | List of names in `fonts` option or of these: `helvetica` `arial` `sans-serif` `times` `times new roman` `serif` `courier` `courier new` `monospace` |
| `font-size`                                                                                                                                | Length, percentage                                                                                                                                  |
| `font-weight`                                                                                                                              | `normal` `bold` `100`-`900` (bold from `600`)                                                                                                       |
| `font-style`                                                                                                                               | `normal` `italic`                                                                                                                                   |
| `text-decoration`                                                                                                                          | `none` `underline` `line-through`                                                                                                                   |
| `letter-spacing`                                                                                                                           | Length                                                                                                                                              |
| `white-space`                                                                                                                              | `normal` `pre`                                                                                                                                      |
| `text-align`                                                                                                                               | `left` `center` `right` `justify`                                                                                                                   |
| `vertical-align`                                                                                                                           | `baseline` `top` `middle` `bottom` `super` `sub`                                                                                                    |
| `list-style-type`                                                                                                                          | `none` `disc` `decimal`                                                                                                                             |
| `display`                                                                                                                                  | `none` `inline` `block` `list-item` `table` `table-header-group` `table-row-group` `table-footer-group` `table-row` `table-cell`                    |
| `width` `height`                                                                                                                           | Length, `auto`, percentage (`width` only)                                                                                                           |
| `margin` `margin-top` `margin-right` `margin-bottom` `margin-left` `padding` `padding-top` `padding-right` `padding-bottom` `padding-left` | Length, `auto` (`margin` only)                                                                                                                      |
| `border` `border-top` `border-right` `border-bottom` `border-left`                                                                         | Width (length, `thin` `medium` `thick`), style (`none` `solid`), color                                                                              |
| `break-before` `break-after`                                                                                                               | `auto` `avoid` `page`                                                                                                                               |

- Color: CSS color names, `transparent`, `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()`, `hsl()`, `hsla()`
- Length: `0` and positive numbers in `px`, `pt`, `in`, `cm`, `mm`, `em`

The table of contents and bookmarks are made of markdown headings.

## Cover page

Write the cover page in HTML to set its layout, and place `---` after it, which is rendered as a page break by default.

```markdown
<h1 style="margin-top: 180pt; font-size: 32pt; font-weight: bold; color: #1f3864">Annual Report 2026</h1>

<p style="font-size: 16pt; color: #595959; border-bottom: 2pt solid #1f3864; padding-bottom: 12pt">Growth, Resilience and Innovation</p>

<p style="margin-top: 200pt">Example Inc.<br>Corporate Planning Division<br>January 1, 2027</p>

---

# Introduction

The body starts on the second page.
```

Set `cover` option to place the table of contents after the cover page, to omit the page number from it, and to number the next page from 1. Its headings are not listed in the table of contents.

```javascript
const processor = unified()
  .use(markdown)
  .use(pdf, { cover: true, toc: true, pageNumbers: true });
```

## Plugins

### Math

Render LaTeX with [MathJax](https://github.com/mathjax/MathJax).

```javascript
import { unified } from "unified";
import markdown from "remark-parse";
import math from "remark-math";
import pdf from "remark-pdf";
import { latexPlugin } from "remark-pdf/plugins/latex";

const processor = unified()
  .use(markdown)
  .use(math)
  .use(pdf, { plugins: [latexPlugin()] });
```

### Code

#### Syntax highlight

Syntax highlighting with [shiki](https://github.com/shikijs/shiki).

```javascript
import { unified } from "unified";
import markdown from "remark-parse";
import pdf from "remark-pdf";
import { shikiPlugin } from "remark-pdf/plugins/shiki";

const processor = unified()
  .use(markdown)
  .use(pdf, { plugins: [shikiPlugin({ theme: "dark-plus" })] });
```

#### Mermaid

Render [Mermaid](https://mermaid.js.org/) in code blocks with `mermaid` language, with [pele](https://github.com/obsidianmd/pele).

```javascript
import { unified } from "unified";
import markdown from "remark-parse";
import pdf from "remark-pdf";
import { mermaidPlugin } from "remark-pdf/plugins/mermaid";

const processor = unified()
  .use(markdown)
  .use(pdf, { plugins: [mermaidPlugin()] });
```

#### Image

Render code blocks as images with `codeToImagePlugin`. `render` returns image data such as PNG and SVG, or `null` to leave the code block to the next plugins.

##### Graphviz

Render [Graphviz](https://graphviz.org/) in code blocks with `dot` language.

```javascript
import { unified } from "unified";
import markdown from "remark-parse";
import pdf from "remark-pdf";
import { codeToImagePlugin } from "remark-pdf/plugins/code-to-image";
import { instance } from "@viz-js/viz";

const viz = await instance();
const processor = unified()
  .use(markdown)
  .use(pdf, {
    plugins: [
      codeToImagePlugin({
        render: ({ lang, value }) =>
          lang === "dot"
            ? new TextEncoder().encode(
                viz.renderString(value, { format: "svg" }),
              )
            : null,
      }),
    ],
  });
```

## Accessibility

PDFs are accessible by default.

- Screen readers can read the structure of the document: headings, lists, tables, links, footnotes, code and images ([Tagged PDF](https://en.wikipedia.org/wiki/PDF#Logical_structure_and_accessibility)).
- Headings become bookmarks.

What only you can tell:

| Set                                | Why                                              |
| ---------------------------------- | ------------------------------------------------ |
| `lang`, e.g. `"en"`                | Screen readers choose the voice by it.           |
| `title`                            | Shown and read instead of the file name.         |
| Alt text, `![alt text](image.png)` | Images without it are skipped by screen readers. |

### PDF/UA and PDF/A

Set `standards` only if you are asked for a PDF in one of these standards.

| You are asked for                                                                                     | Set                                                        |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| An accessible PDF ([PDF/UA](https://en.wikipedia.org/wiki/PDF/UA))                                    | `standards: ["PDF/UA-1"]`, `title`, `lang` and `fonts`     |
| A PDF for long-term archiving ([PDF/A](https://en.wikipedia.org/wiki/PDF/A)), e.g. to submit a thesis | `standards: ["PDF/A-2a"]` (or `"PDF/A-3a"`) and `fonts`    |
| Both                                                                                                  | `standards: ["PDF/A-2a", "PDF/UA-1"]` and all of the above |

For PDF/A-2b or 2u, set `"PDF/A-2a"`, which meets them too (and `"PDF/A-3a"` for 3b or 3u).

If you are asked for the author in the metadata, set `author`.

```javascript
import { unified } from "unified";
import markdown from "remark-parse";
import pdf from "remark-pdf";
import * as fs from "fs";

const processor = unified()
  .use(markdown)
  .use(pdf, {
    standards: ["PDF/A-2a", "PDF/UA-1"],
    title: "Title of the document",
    lang: "en",
    fonts: [
      { name: "Noto Sans", normal: fs.readFileSync("/path/to/NotoSans.ttf") },
    ],
  });
```

`fonts` have to be [custom fonts](#custom-fonts): the standards require fonts to be inside the PDF, which the built-in fonts can't be.

A missing or wrong option is an error. Headings that don't start at h1 or skip levels are reported in the [messages of the file](https://github.com/vfile/vfile#filemessages), and the PDF isn't marked as PDF/UA.

A PDF marked as a standard isn't checked for everything, such as whether the fonts have every character or whether alt texts describe their images. Check it with [veraPDF](https://verapdf.org/) or [PAC](https://pac.pdf-accessibility.org/) if you have to prove it.

## Documentation

- [API reference](./docs/API.md)

## Contribute

All contributions are welcome.
If you find a problem, feel free to create an [issue](https://github.com/inokawa/remark-pdf/issues) or a [PR](https://github.com/inokawa/remark-pdf/pulls).

### Making a Pull Request

1. Fork this repo.
2. Run `npm install`.
3. Commit your fix.
4. Add tests to cover the fix.
5. Make a PR and confirm all the CI checks passed.

## Related projects

- [remark-slate-transformer](https://github.com/inokawa/remark-slate-transformer)
- [remark-docx](https://github.com/inokawa/remark-docx)
