import type * as mdast from "mdast";
import type { VFile } from "vfile";
// @ts-expect-error @types/pdfkit doesn't know `registerStdFonts`
import PDFDocument, { registerStdFonts } from "pdfkit";
import { toBytes } from "pdfkit/output";
import Courier from "pdfkit/standard-fonts/Courier";
import CourierBold from "pdfkit/standard-fonts/CourierBold";
import CourierBoldOblique from "pdfkit/standard-fonts/CourierBoldOblique";
import CourierOblique from "pdfkit/standard-fonts/CourierOblique";
import Helvetica from "pdfkit/standard-fonts/Helvetica";
import HelveticaBold from "pdfkit/standard-fonts/HelveticaBold";
import HelveticaBoldOblique from "pdfkit/standard-fonts/HelveticaBoldOblique";
import HelveticaOblique from "pdfkit/standard-fonts/HelveticaOblique";
import SymbolFont from "pdfkit/standard-fonts/Symbol";
import TimesBold from "pdfkit/standard-fonts/TimesBold";
import TimesBoldItalic from "pdfkit/standard-fonts/TimesBoldItalic";
import TimesItalic from "pdfkit/standard-fonts/TimesItalic";
import TimesRoman from "pdfkit/standard-fonts/TimesRoman";
import ZapfDingbats from "pdfkit/standard-fonts/ZapfDingbats";
import SVGtoPDF from "@pdfmake/svg-to-pdfkit";
import type * as hast from "hast";
import {
  defaultHandlers,
  toHast,
  type Handler,
  type State,
} from "mdast-util-to-hast";
import { Parser } from "htmlparser2";
import { imageSize } from "image-size";
import { CONTINUE, EXIT, SKIP, visit } from "unist-util-visit";
import { toString } from "mdast-util-to-string";
import type { InlineMath, Math } from "mdast-util-math";
import GithubSlugger from "github-slugger";
import { create as openFont } from "fontkit";
import type { ToPngFn } from "./shared.js";
import {
  CONTROLS,
  layout,
  paginate,
  type Box,
  type FramedRect,
  type TextBox,
  type Font,
  type Page,
  type PrintedText,
} from "./layout.js";
import {
  buildTree,
  collapseWhiteSpace,
  hasBorder,
  isHidden,
  toColor,
  type Color,
  type ComputedStyle,
  type Style,
  type StyleOf,
  type Styles,
  type Tag,
  type TextStyle,
} from "./tree.js";

// pdfkit's browser build requires standard fonts to be registered. Registering them also keeps
// the Node build working when it is bundled. https://github.com/foliojs/pdfkit/issues/1801
const STANDARD_FONTS = [
  Courier,
  CourierBold,
  CourierBoldOblique,
  CourierOblique,
  Helvetica,
  HelveticaBold,
  HelveticaBoldOblique,
  HelveticaOblique,
  SymbolFont,
  TimesBold,
  TimesBoldItalic,
  TimesItalic,
  TimesRoman,
  ZapfDingbats,
];
registerStdFonts(...STANDARD_FONTS);

type StandardFontType =
  "Courier" | "Helvetica" | "Symbol" | "Times" | "ZapfDingbats";

type FontBuffer = ArrayBuffer | Uint8Array;

type RegisteredFont = {
  normal: string;
  bold?: string;
  italic?: string;
  bolditalic?: string;
};

const STANDARD_FAMILIES: Readonly<Record<StandardFontType, RegisteredFont>> = {
  Courier: {
    normal: "Courier",
    bold: "Courier-Bold",
    italic: "Courier-Oblique",
    bolditalic: "Courier-BoldOblique",
  },
  Helvetica: {
    normal: "Helvetica",
    bold: "Helvetica-Bold",
    italic: "Helvetica-Oblique",
    bolditalic: "Helvetica-BoldOblique",
  },
  Symbol: { normal: "Symbol" },
  Times: {
    normal: "Times-Roman",
    bold: "Times-Bold",
    italic: "Times-Italic",
    bolditalic: "Times-BoldItalic",
  },
  ZapfDingbats: { normal: "ZapfDingbats" },
};

const splitFamilies = (families: string): string[] =>
  families.split(",").map((f) => f.trim().replace(/^(["'])(.*)\1$/, "$2"));

// the characters no glyph is painted for
const GLYPHLESS = /[\p{Cc}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/u;

// the hyphens and spaces no line breaks after
const NO_BREAK = /[\u00a0\u2007\u2011\u202f\u2212]/;

// isn't printed, and keeps a line from breaking there
const WORD_JOINER = "\u2060";

// in em; below the baseline, the middles of the lines
interface Face {
  readonly descent: number;
  readonly underline: number;
  readonly strike: number;
  readonly thickness: number;
  readonly hasGlyph: (char: string) => boolean;
}

/**
 * Custom font definition.
 */
export interface CustomFont {
  name: string;
  normal: FontBuffer;
  bold?: FontBuffer;
  italic?: FontBuffer;
  bolditalic?: FontBuffer;
}

export type TextStyleMatcher = [pattern: RegExp, style: Partial<TextStyle>];

interface StyleOption {
  head1: Partial<TextStyle>;
  head2: Partial<TextStyle>;
  head3: Partial<TextStyle>;
  head4: Partial<TextStyle>;
  head5: Partial<TextStyle>;
  head6: Partial<TextStyle>;
  link: Partial<TextStyle>;
  inlineCode: Partial<TextStyle>;
  code: Partial<TextStyle>;
  blockquote: Partial<TextStyle>;
}

export type PdfImageData = Readonly<
  {
    // the natural size, as shown, in pt
    width: number;
    height: number;
    // how far it goes below the baseline, in pt
    descent?: number;
    // the font size it is made for, to scale with the text around it
    fontSize?: number;
    // what it shows, if it is math
    mathml?: string;
  } & (
    | {
        type: "png" | "jpg";
        data: ArrayBuffer;
      }
    | {
        type: "svg";
        data: string;
      }
  )
>;

type KnownNodeType = mdast.RootContent["type"];

export type Context = Readonly<{
  render: (nodes: readonly mdast.RootContent[]) => hast.ElementContent[];
}>;

export type NodeBuilder<T extends KnownNodeType> = (
  node: Extract<mdast.RootContent, { type: T }>,
  ctx: Context,
) => hast.ElementContent | hast.ElementContent[] | null;

export type NodeBuilders = {
  [K in KnownNodeType]?: NodeBuilder<K>;
};

export type WarnFn = (reason: string, node?: mdast.Nodes | hast.Nodes) => void;

export type RemarkPdfPlugin = (
  ctx: Readonly<{
    root: mdast.Root;
    file: VFile;
    warn: WarnFn;
    images: Map<string, PdfImageData | null>;
    readImage: (
      data: ArrayBuffer | Uint8Array,
      name: string,
    ) => Promise<PdfImageData | undefined>;
  }>,
) => Promise<NodeBuilders>;

/**
 * How thematic break (`---`) is rendered.
 */
export type ThematicBreakStyle = "line" | "pagebreak";

type LoadFn = (url: string, file: VFile) => Promise<ArrayBuffer | Uint8Array>;

const loadWithFetch: LoadFn = async (url) => {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText}`);
  }
  return res.arrayBuffer();
};

export interface ImageOptions {
  /**
   * A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.
   * @default {@link loadWithFetch}
   */
  load?: LoadFn;
  /**
   * A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
   * On browser, you can use {@link browserToPng}.
   */
  toPng?: ToPngFn;
}

// the natural size of an image is in CSS px, which is 1/96 in
const PX_TO_PT = 72 / 96;

// NUL can't be in urls of Markdown, so the keys don't conflict with images in the document.
const CHECKBOX = "\0checkbox\0";
const CHECKED_CHECKBOX = "\0checkbox\0checked";

const checkboxSvg = (checked: boolean, color: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round"><rect x="1.5" y="1.5" width="13" height="13" rx="2" stroke-width="1.2"/>${checked ? '<path d="M4.5 8.2 7 10.8 11.8 5.2" stroke-width="1.6"/>' : ""}</svg>`;

const toArrayBuffer = (data: ArrayBuffer | Uint8Array): ArrayBuffer =>
  // copies a view, as Node.js Buffer may be one of a shared pool
  new Uint8Array(data).buffer;

const PDF_A_STANDARDS = ["PDF/A-2a", "PDF/A-3a"] as const;

export type PdfStandard = (typeof PDF_A_STANDARDS)[number] | "PDF/UA-1";

export interface PdfOptions {
  /**
   * Title of the document.
   */
  title?: string;
  /**
   * Author of the document.
   */
  author?: string;
  /**
   * Language of the document, as a BCP 47 language tag (e.g. `"en"`, `"ja"`).
   */
  lang?: string;
  /**
   * Standards to declare the document conforms to, one of PDF/A at most.
   * They require all `fonts` to be custom fonts, and PDF/UA-1 requires `title` and `lang`.
   * PDF/UA-1 isn't declared, with a warning, for headings that don't start at h1 or skip levels.
   */
  standards?: PdfStandard[];
  /**
   * Standard fonts or provided custom fonts.
   * The first is the default. A character that a font doesn't have is printed in the first of the others that has it.
   * @default "Helvetica"
   */
  fonts?: (StandardFontType | CustomFont)[];
  /**
   * Page size: a paper size, or the width and height in pt.
   * https://pdfkit.org/docs/paper_sizes.html
   * @default A4
   */
  size?:
    | [width: number, height: number]
    | "LETTER"
    | "LEGAL"
    | "TABLOID"
    | "EXECUTIVE"
    | "FOLIO"
    | "A0"
    | "A1"
    | "A2"
    | "A3"
    | "A4"
    | "A5"
    | "A6"
    | "A7"
    | "A8"
    | "A9"
    | "A10"
    | "B0"
    | "B1"
    | "B2"
    | "B3"
    | "B4"
    | "B5"
    | "B6"
    | "B7"
    | "B8"
    | "B9"
    | "B10"
    | "C0"
    | "C1"
    | "C2"
    | "C3"
    | "C4"
    | "C5"
    | "C6"
    | "C7"
    | "C8"
    | "C9"
    | "C10";
  /**
   * Page margin.
   * @default 2.5 / 21 of the shorter side of the page, which is 2.5cm on A4
   */
  margin?:
    number | { top?: number; left?: number; bottom?: number; right?: number };
  /**
   * Page orientation.
   * @default "portrait"
   */
  orientation?: "portrait" | "landscape";
  /**
   * Print the number of each page at the bottom center, in the default style.
   * @default false
   */
  pageNumbers?: boolean;
  /**
   * Treat the contents before the first thematic break (`---`) as a cover page, followed by a page break.
   * It has no page number, the next page being page 1, and its headings are not listed in the table of contents.
   * @default false
   */
  cover?: boolean;
  /**
   * Put a table of contents at the start, or after the cover page, followed by
   * a page break: the headings down to `depth`, with their page numbers.
   * @default false
   */
  toc?: boolean | { title?: string; depth?: 1 | 2 | 3 | 4 | 5 | 6 };
  /**
   * Spacing between blocks, such as paragraphs.
   * @default half of the default font size
   */
  spacing?: number;
  /**
   * How thematic break (`---`) is rendered.
   * - `"line"`: a horizontal line.
   * - `"pagebreak"`: a page break.
   * @default "pagebreak"
   */
  thematicBreak?: ThematicBreakStyle;
  /**
   * Where footnotes are printed.
   * - `"footnote"`: at the bottom of the page.
   * - `"endnote"`: at the end of the document.
   * @default "footnote"
   */
  footnotes?: "footnote" | "endnote";
  /**
   * Styles that override the defaults.
   */
  styles?: Partial<StyleOption> & { default?: Partial<TextStyle> };
  /**
   * An option to find text and apply style (e.g. font to emoji)
   */
  textStyle?: TextStyleMatcher[];
  /**
   * Embed images of `image` / `imageReference` nodes and of html. `png`, `jpg` and `svg` are supported.
   * Images are not embedded if not set.
   */
  image?: boolean | ImageOptions;
  /**
   * Plugins to customize how mdast nodes are compiled.
   */
  plugins?: RemarkPdfPlugin[];
}

export async function mdastToPdf(
  root: mdast.Root,
  {
    title,
    author,
    lang,
    standards = [],
    fonts = ["Helvetica"],
    size: pageSize = "A4",
    margin,
    orientation,
    thematicBreak = "pagebreak",
    footnotes = "footnote",
    styles: {
      default: {
        fontSize: baseFontSize = 12,
        color: defaultColor = "black",
        ...defaultStyle
      } = {},
      ...style
    } = {},
    spacing = baseFontSize / 2,
    image,
    plugins = [],
    textStyle = [],
    pageNumbers = false,
    toc = false,
    cover = false,
  }: PdfOptions = {},
  file: VFile,
): Promise<Uint8Array> {
  const pdfUA = standards.includes("PDF/UA-1");
  const [pdfA, ...others] = standards.filter(
    (standard) => standard !== "PDF/UA-1",
  );
  if (others.length || (pdfA && !PDF_A_STANDARDS.includes(pdfA))) {
    throw new Error(
      `The standards can be PDF/UA-1 and one of ${PDF_A_STANDARDS.join(" and ")}: ${standards.join(", ")}`,
    );
  }
  if (standards.length && fonts.some((font) => typeof font === "string")) {
    throw new Error(
      `${standards.join(" and ")} ${standards.length > 1 ? "require" : "requires"} custom fonts, which can be embedded`,
    );
  }
  if (pdfUA && !(title && lang)) {
    throw new Error("PDF/UA-1 requires the title and lang options");
  }
  let language: string | undefined;
  try {
    language = lang ? Intl.getCanonicalLocales(lang)[0] : undefined;
  } catch {
    throw new Error(
      `The lang option isn't a language tag such as "en": ${lang}`,
    );
  }

  const warn: WarnFn = (reason, node) => {
    file.message(reason, { place: node?.position, source: "remark-pdf" });
  };
  const { load = loadWithFetch, toPng } =
    typeof image === "object" ? image : {};
  const readImage = async (
    data: ArrayBuffer,
    name: string,
    node?: hast.Element,
  ): Promise<PdfImageData | undefined> => {
    let size: ReturnType<typeof imageSize>;
    try {
      size = imageSize(new Uint8Array(data));
    } catch (e) {
      warn(`Failed to detect image type: ${name} ${e}`, node);
      return;
    }
    const type = size.type!;
    let { width, height } = size;
    if (!width || !height) {
      // an svg without a size of its own
      warn(`Failed to load image: ${name} has no size`, node);
      return;
    }
    if (type === "png" || type === "jpg") {
      if (type === "jpg" && size.orientation != null && size.orientation > 4) {
        // pdfkit applies EXIF orientation of jpeg only, drawing it rotated by 90 degrees
        [width, height] = [height, width];
      }
      return {
        type,
        width: width * PX_TO_PT,
        height: height * PX_TO_PT,
        data,
      };
    }
    if (type === "svg") {
      return {
        type,
        width: width * PX_TO_PT,
        height: height * PX_TO_PT,
        data: new TextDecoder().decode(data),
      };
    }
    if (!toPng) {
      warn(`toPng option is required to embed ${type}: ${name}`, node);
      return;
    }
    let png: ArrayBuffer;
    try {
      png = toArrayBuffer(await toPng({ buffer: data, width, height }));
    } catch (e) {
      warn(`Failed to convert image to png: ${name} ${e}`, node);
      return;
    }
    return {
      type: "png",
      width: width * PX_TO_PT,
      height: height * PX_TO_PT,
      data: png,
    };
  };
  const images = new Map<string, PdfImageData | null>();
  const pluginBuilders = await Promise.all(
    plugins.map((p) =>
      p({
        root,
        file,
        warn,
        images,
        readImage: (data, name) => readImage(toArrayBuffer(data), name),
      }),
    ),
  );
  const slugger = new GithubSlugger();
  const hastRoot = toHast(root, {
    allowDangerousHtml: true,
    // printed footnotes need no links back, whose "↩" standard fonts lack
    footnoteBackContent: () => [],
    handlers: composeHandlers(pluginBuilders, {
      heading: (state, node: mdast.Heading) => {
        const element = defaultHandlers.heading(state, node);
        // Like GitHub, slug the rendered text; without one, a name no slug has
        element.properties["id"] =
          slugger.slug(
            toString(node, { includeHtml: false, includeImageAlt: false }),
          ) || "#heading";
        return element;
      },
      // images are keyed by their urls as written, which mdast-util-to-hast
      // percent-encodes
      image: (state, node: mdast.Image) => {
        const element = defaultHandlers.image(state, node);
        element.properties["src"] = node.url;
        return element;
      },
      imageReference: (state, node: mdast.ImageReference) => {
        const element = defaultHandlers.imageReference(
          state,
          node,
        ) as hast.Element;
        element.properties["src"] = state.definitionById.get(
          node.identifier.toUpperCase(),
        )!.url;
        return element;
      },
      listItem: (state, node: mdast.ListItem, parent) => {
        const element = defaultHandlers.listItem(state, node, parent);
        const items = (parent as mdast.List).children;
        if ((parent as mdast.List).spread || items.some((i) => i.spread)) {
          // spaced like paragraphs, also an item without one
          element.data = { style: { marginBottom: spacing } };
        }
        // a task's checkbox is its marker, with the space after it
        if (node.checked != null) {
          element.data = {
            ...element.data,
            marker: node.checked
              ? { src: CHECKED_CHECKBOX, alt: "checked" }
              : { src: CHECKBOX, alt: "unchecked" },
          };
          visit(element, "element", (input, index, container) => {
            if (input.tagName !== "input") {
              return CONTINUE;
            }
            container!.children.splice(index!, 2);
            return EXIT;
          });
        }
        return element;
      },
      footnoteReference: (state, node: mdast.FootnoteReference) => {
        const element = defaultHandlers.footnoteReference(state, node);
        element.data = { structure: "Reference" };
        return element;
      },
      // a pre, not a p, which a tight list item unwraps
      math: (_, node: Math) => ({
        type: "element",
        tagName: "pre",
        properties: {},
        children: [fallBackToText(node, warn)],
      }),
      inlineMath: (_, node: InlineMath) => fallBackToText(node, warn),
      yaml: (_, node) => dropUnsupported(node, warn),
      toml: (_, node) => dropUnsupported(node, warn),
    }),
  }) as hast.Root;
  const notes = hastRoot.children.at(-1);
  if (notes?.type === "element" && notes.properties["dataFootnotes"]) {
    // the heading mdast-util-to-hast gives them is for screen readers
    notes.children.shift();
    // smaller, to tell them from the text
    const fontSize = baseFontSize * 0.85;
    const floats = new Map<unknown, hast.Element>();
    // it lists them, but they are notes, not items
    visit(notes, "element", (element) => {
      const isNote = element.tagName === "li";
      element.data = { structure: isNote ? "Note" : null };
      if (!isNote) {
        return CONTINUE;
      }
      floats.set(`#${element.properties["id"]}`, {
        type: "element",
        tagName: "ol",
        properties: { start: floats.size + 1 },
        data: { structure: null, style: { fontSize, float: "footnote" } },
        children: [element],
      });
      return SKIP;
    });
    if (footnotes === "endnote") {
      notes.data!.style = { fontSize, marginTop: spacing * 2 };
    } else {
      hastRoot.children.pop();
      // each beside its first call, also one in another
      visit(hastRoot, "element", ({ properties }, index, parent) => {
        const href = properties["href"];
        const float = floats.get(href);
        if (float && properties["dataFootnoteRef"] != null) {
          parent!.children.splice(index! + 1, 0, float);
          floats.delete(href);
        }
      });
    }
  }
  // markdown's thematic breaks, as html isn't parsed yet; the first in the
  // root ends the cover
  const coverBreak = toPageBreak();
  coverBreak.properties[COVER_END] = true;
  let coverEnds = cover;
  visit(hastRoot, "element", (element, index, parent) => {
    if (element.tagName !== "hr") {
      return;
    }
    if (coverEnds && parent === hastRoot) {
      parent.children[index!] = coverBreak;
      coverEnds = false;
    } else if (thematicBreak === "pagebreak") {
      parent!.children[index!] = toPageBreak();
    }
  });
  // Markdown splits html into a node per tag, with markdown between them: what
  // is between tags becomes the content of the element open there.
  visit(hastRoot, "raw", (_, __, parent) => {
    const container = parent as hast.Element;
    const { children } = container;
    container.children = [];
    const stack = [container];
    const append = (child: hast.ElementContent): void => {
      stack.at(-1)!.children.push(child);
    };
    let position: hast.Element["position"];
    const parser = new Parser({
      onopentag(name, { class: _, id, ...properties }) {
        stack.push({
          type: "element",
          tagName: name,
          properties,
          children: [],
          position,
        });
      },
      ontext(value) {
        append({ type: "text", value });
      },
      onclosetag() {
        // also called for a tag the html ends in, which hasn't opened
        if (stack.length === 1) {
          return;
        }
        append(stack.pop()!);
      },
    });
    for (const child of children) {
      if (child.type === "raw") {
        position = child.position;
        parser.write(child.value);
      } else {
        append(child);
      }
    }
    parser.end();
    return 0;
  });
  // what isn't printed is neither linked to nor in the table of contents
  const sources = new Map<string, hast.Element>();
  visit(hastRoot, "element", (element, index, parent) => {
    const { tagName, properties } = element;
    if (["script", "style", "svg"].includes(tagName) || isHidden(element)) {
      parent!.children.splice(index!, 1);
      return index;
    }
    const { src } = properties;
    // those of plugins take precedence
    if (image && tagName === "img" && src && !images.has(src)) {
      sources.set(src, element);
    }
    return CONTINUE;
  });
  await Promise.all(
    Array.from(sources, async ([url, element]) => {
      let data: ArrayBuffer;
      try {
        data = toArrayBuffer(await load(url, file));
      } catch (e) {
        warn(`Failed to load image: ${url} ${e}`, element);
        return;
      }
      const loaded = await readImage(data, url, element);
      if (loaded) {
        images.set(url, loaded);
      }
    }),
  );

  // none in an element of html that isn't closed before it
  const coverIndex = hastRoot.children.indexOf(coverBreak);
  const hasCover = coverIndex >= 0;
  if (cover && !hasCover) {
    warn("No cover page because there is no thematicBreak after it.");
  }

  // The headings as printed, titled by their text, and a table of contents of
  // them, nested as the outline is
  const { title: caption, depth = 3 } = typeof toc === "object" ? toc : {};
  const entries: hast.ElementContent[] = [];
  const levels: { level: number; children: hast.ElementContent[] }[] = [];
  let inCover = hasCover;
  visit(hastRoot, "element", (element, index, parent) => {
    if (element === coverBreak) {
      inCover = false;
    }
    const { tagName, properties } = element;
    const { id, src, alt = "" } = properties;
    // an image that isn't loaded is its alt text
    if (tagName === "img" && !(src && images.get(src))) {
      parent!.children[index!] = { type: "text", value: alt };
    }
    const level = headingLevel(tagName);
    // markdown's, which have ids
    if (id == null || !level) {
      return;
    }
    const title = collapseWhiteSpace(titleOf(element)).trim();
    properties[TITLE] = title;
    if (toc && !inCover && title && level <= depth) {
      while ((levels.at(-1)?.level ?? 0) >= level) {
        levels.pop();
      }
      const children: hast.ElementContent[] = [];
      (levels.at(-1)?.children ?? entries).push(
        toTocEntry(id, title, children, baseFontSize),
      );
      levels.push({ level, children });
    }
  });
  if (entries.length) {
    if (caption) {
      entries.unshift({
        type: "element",
        tagName: "p",
        properties: {},
        data: {
          structure: "Caption",
          style: {
            // as a section's
            fontSize: baseFontSize * 1.44,
            bold: true,
            marginBottom: spacing,
          },
        },
        children: [{ type: "text", value: caption }],
      });
    }
    hastRoot.children.splice(
      coverIndex + 1,
      0,
      {
        type: "element",
        tagName: "nav",
        properties: {},
        data: { structure: "TOC" },
        children: entries,
      },
      toPageBreak(),
    );
  }

  const info: PDFKit.DocumentInfo = { Creator: "remark-pdf" };
  if (title) {
    info.Title = title;
  }
  if (author) {
    info.Author = author;
  }

  // pdfkit knows the sizes by name
  const { page } = new PDFDocument({ size: pageSize, layout: orientation });
  // as Typst's: 2.5cm on A4, less on a smaller page
  const defaultMargin = (Math.min(page.width, page.height) * 2.5) / 21;
  const marginOf = (side: "top" | "left" | "bottom" | "right"): number =>
    typeof margin === "number" ? margin : (margin?.[side] ?? defaultMargin);
  const doc = new PDFDocument({
    size: pageSize,
    margins: {
      top: marginOf("top"),
      left: marginOf("left"),
      bottom: marginOf("bottom"),
      right: marginOf("right"),
    },
    layout: orientation,
    info,
    displayTitle: !!title,
    lang: language,
    compress: true,
    objectStreams: true,
    // https://github.com/foliojs/pdfkit/issues/369#issuecomment-2545904551
    tagged: true,
    pdfVersion: "1.7",
    subset: pdfA,
  });
  if (resolveLinks(hastRoot)) {
    doc.addNamedDestination(TOP, "XYZ", null, 0, null);
  }

  const defaultFont = fonts[0]!;
  const defaultFontName =
    typeof defaultFont === "string" ? defaultFont : defaultFont.name;

  const fontFiles = new Map<string, FontBuffer>();
  const registerFont = (name: string, file: FontBuffer): string => {
    doc.registerFont(name, file);
    fontFiles.set(name, file);
    return name;
  };
  // a custom font's read once used, as pdfkit reads it
  const faces = new Map<string, Face>(
    STANDARD_FONTS.map((font) => [
      font.name,
      // the AFM files' underline
      {
        descent: -font.descender / 1000,
        underline: 0.1,
        strike: -font.xHeight / 2000,
        thickness: 0.05,
        // pdfkit documents no coverage of standard fonts; a character they
        // lack measures 0
        hasGlyph: (char) => doc.font(font.name).widthOfString(char) > 0,
      },
    ]),
  );
  const faceOf = (name: string): Face => {
    let face = faces.get(name);
    if (!face) {
      const file = openFont(new Uint8Array(fontFiles.get(name)!));
      if ("fonts" in file) {
        throw new Error(`Font "${name}" is a font collection`);
      }
      const em = file.unitsPerEm;
      const thickness = file.underlineThickness / em;
      const strike =
        // undefined if the font has no OS/2 table (e.g. AppleGothic), though fontkit's type says otherwise
        file["OS/2"]?.yStrikeoutPosition ?? (file.ascent + file.descent) / 2;
      face = {
        descent: -file.descent / em,
        // the font's are the tops of the lines
        underline: -file.underlinePosition / em + thickness / 2,
        strike: -strike / em + thickness / 2,
        thickness,
        hasGlyph: (char) => file.hasGlyphForCodePoint(char.codePointAt(0)!),
      };
      faces.set(name, face);
    }
    return face;
  };
  const fontMap = new Map<string, RegisteredFont>();
  for (const font of fonts) {
    if (typeof font !== "string") {
      const { name, normal, bold, italic, bolditalic } = font;
      fontMap.set(name, {
        normal: registerFont(name, normal),
        bold: bold && registerFont(`${name}-Bold`, bold),
        italic: italic && registerFont(`${name}-Italic`, italic),
        bolditalic:
          bolditalic && registerFont(`${name}-BoldItalic`, bolditalic),
      });
    } else {
      fontMap.set(font, STANDARD_FAMILIES[font] ?? STANDARD_FAMILIES.Helvetica);
    }
  }

  // the first of a font-family in the fonts, whose names CSS matches in any
  // case, or else the first of the fonts, the default
  const resolveFont = (families: string): string =>
    splitFamilies(families)
      .map((family) =>
        Array.from(fontMap.keys()).find(
          (name) => name.toLowerCase() === family.toLowerCase(),
        ),
      )
      .find((name) => name != null) ?? defaultFontName;

  const baseColor = toColor(defaultColor) ? defaultColor : "black";
  const rootStyle: ComputedStyle = {
    ...defaultStyle,
    display: "block",
    font: resolveFont(defaultStyle.font ?? defaultFontName),
    fontSize: baseFontSize,
    color: toColor(baseColor)!,
    listStyleType: "disc",
  };
  const familyOf = (font: string): RegisteredFont => fontMap.get(font)!;
  const fontOf = ({
    font,
    bold = false,
    italic = false,
  }: Pick<ComputedStyle, "font" | "bold" | "italic">): Font => {
    const family = familyOf(font);
    const face =
      (bold && italic && family.bolditalic) ||
      (bold && family.bold) ||
      (italic && family.italic) ||
      family.normal;
    return {
      name: face,
      bold: bold && face !== family.bold && face !== family.bolditalic,
      italic: italic && face !== family.italic && face !== family.bolditalic,
    };
  };
  // tried after a style's own font; Symbol and ZapfDingbats print other
  // characters than the text's
  const fallbacks = Array.from(fontMap.keys()).filter(
    (name) => name !== "Symbol" && name !== "ZapfDingbats",
  );
  // kept, as it's asked for each grapheme cluster
  const printedTexts = new Map<string, PrintedText>();
  const missingGlyphs = new Set<string>();
  // in the first font with the glyphs of the text, or else the style's own
  const toPrinted = (
    style: Pick<ComputedStyle, "font" | "bold" | "italic">,
    source: string,
  ): PrintedText => {
    const key = [style.font, style.bold, style.italic, source].join("\0");
    const known = printedTexts.get(key);
    if (known) {
      return known;
    }
    // pdfkit composes nothing in a standard font. Not a character alone, as
    // normalize replaces some, such as \uFA19, with others
    let chars = Array.from(source);
    if (chars.length > 1) {
      chars = Array.from(source.normalize());
    }
    const font =
      [style.font, ...fallbacks]
        .flatMap((font) => [
          fontOf({ ...style, font }),
          // a face may have fewer characters than its family's normal one
          {
            name: familyOf(font).normal,
            bold: !!style.bold,
            italic: !!style.italic,
          },
        ])
        .find(({ name }) =>
          chars.every(
            (char) => GLYPHLESS.test(char) || faceOf(name).hasGlyph(char),
          ),
        ) ?? fontOf(style);
    const { hasGlyph } = faceOf(font.name);
    const text = chars
      .map((char) => {
        if (char.match(CONTROLS) || hasGlyph(char)) {
          return char;
        }
        const plain = char
          .replace(/[\u2010\u2011\u2212]/, "-")
          .replace(/\p{Zs}/u, " ");
        if (hasGlyph(plain)) {
          return NO_BREAK.test(char) ? plain + WORD_JOINER : plain;
        }
        const message = `Font "${font.name}" has no glyph for "${char}"`;
        if (!GLYPHLESS.test(char) && !missingGlyphs.has(message)) {
          missingGlyphs.add(message);
          warn(message);
        }
        // pdfkit writes a character a standard font lacks as other characters
        return fontFiles.has(font.name) ? char : WORD_JOINER;
      })
      .join("");
    const result = { text, font };
    printedTexts.set(key, result);
    return result;
  };
  const metrics = (font: Font, fontSize: number) => {
    const face = faceOf(font.name);
    doc.font(font.name).fontSize(fontSize);
    const descent = face.descent * fontSize;
    return {
      ascent: doc.currentLineHeight() - descent,
      descent,
      lineHeight: fontSize * 1.3,
      underline: face.underline * fontSize,
      strike: face.strike * fontSize,
      thickness: face.thickness * fontSize,
    };
  };
  const { descent } = metrics(fontOf(rootStyle), baseFontSize);
  // as large and as low as the text of its item
  const checkbox = {
    type: "svg",
    width: baseFontSize,
    height: baseFontSize,
    descent,
    fontSize: baseFontSize,
  } as const;
  images.set(CHECKBOX, { ...checkbox, data: checkboxSvg(false, baseColor) });
  images.set(CHECKED_CHECKBOX, {
    ...checkbox,
    data: checkboxSvg(true, baseColor),
  });

  const cellStyle: Style = {
    display: "table-cell",
    paddingTop: baseFontSize / 4,
    paddingRight: baseFontSize / 2,
    paddingBottom: baseFontSize / 4,
    paddingLeft: baseFontSize / 2,
  };
  const cellBorders: Style = {
    borderTopWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderLeftWidth: 1,
  };
  const block: Style = { display: "block" };
  const blockSpacing: Style = { ...block, marginBottom: spacing };
  const headingBlock: Style = {
    ...blockSpacing,
    // nearer to the text it heads than to the text before it
    marginTop: spacing * 2,
    marginBreak: "discard",
    breakAfter: "avoid",
  };
  const toListStyle =
    (listStyleType: Style["listStyleType"]): StyleOf =>
    (element, ancestors) => {
      const parent = ancestors.at(-1);
      const endsItem =
        parent?.tagName === "li" &&
        element === parent.children.findLast((c) => c.type === "element");
      return {
        ...blockSpacing,
        listStyleType,
        // the layout widens it to fit the markers
        paddingLeft: baseFontSize * 2,
        marginBottom: endsItem ? 0 : spacing,
      };
    };
  // the tables without the default borders
  const bordered = new Set<hast.Element | undefined>();
  const toCellStyle: StyleOf = (_, ancestors) =>
    bordered.has(ancestors.findLast((e) => e.tagName === "table"))
      ? cellStyle
      : { ...cellStyle, ...cellBorders };
  const styles: Styles = {
    p: blockSpacing,
    // upright in emphasis, to be told from it, as `em em` of CSS
    em: (_, ancestors) => ({
      italic: !ancestors.some((e) => e.tagName === "em"),
    }),
    strong: { bold: true },
    del: { strike: true },
    // in steps of 1.2, down to the size of text
    h1: { fontSize: "1.728em", bold: true, ...style.head1, ...headingBlock },
    h2: { fontSize: "1.44em", bold: true, ...style.head2, ...headingBlock },
    h3: { fontSize: "1.2em", bold: true, ...style.head3, ...headingBlock },
    h4: { fontSize: "1em", bold: true, ...style.head4, ...headingBlock },
    h5: { fontSize: "1em", bold: true, ...style.head5, ...headingBlock },
    h6: { fontSize: "1em", bold: true, ...style.head6, ...headingBlock },
    a: { color: "#0000FF", underline: true, ...style.link },
    pre: {
      color: "#333",
      ...style.code,
      whiteSpace: "pre",
      ...blockSpacing,
    },
    figure: blockSpacing,
    // the line tells it from what a list indents
    blockquote: {
      ...block,
      ...style.blockquote,
      borderLeftWidth: 1,
      paddingLeft: baseFontSize,
    },
    code: (_, ancestors) =>
      ancestors.some((e) => e.tagName === "pre")
        ? {}
        : { color: "#333", ...style.inlineCode },
    table: (element) => {
      visit(element, "element", (child) => {
        if (!hasBorder(child)) {
          return CONTINUE;
        }
        bordered.add(element);
        return EXIT;
      });
      return { ...blockSpacing, display: "table" };
    },
    thead: { display: "table-header-group" },
    tbody: { display: "table-row-group" },
    tfoot: { display: "table-footer-group" },
    tr: { display: "table-row" },
    td: toCellStyle,
    th: toCellStyle,
    hr: {
      ...block,
      borderTopWidth: 1,
      marginTop: baseFontSize / 2,
      marginBreak: "discard",
      marginBottom: baseFontSize / 2,
    },
    li: { display: "list-item" },
    ul: toListStyle("disc"),
    ol: toListStyle("decimal"),
    // of html
    center: { ...block, textAlign: "center" },
    b: { bold: true },
    i: { italic: true },
    s: { strike: true },
    strike: { strike: true },
    u: { underline: true },
    ins: { underline: true },
    sup: { verticalAlign: "super", fontSize: "0.7em" },
    sub: { verticalAlign: "sub", fontSize: "0.7em" },
    ...Object.fromEntries(
      [
        "address",
        "article",
        "aside",
        "body",
        "caption",
        "dd",
        "details",
        "div",
        "dl",
        "dt",
        "figcaption",
        "footer",
        "header",
        "hgroup",
        "main",
        "menu",
        "nav",
        "section",
        "summary",
      ].map((tagName) => [tagName, block]),
    ),
  };
  const tree = buildTree(
    hastRoot.children,
    rootStyle,
    resolveFont,
    styles,
    textStyle.map(([{ source, flags }, style]) => [
      new RegExp(source, flags.includes("g") ? flags : flags + "g"),
      style,
    ]),
  );
  const footnoteArea = buildTree(
    [
      {
        type: "element",
        tagName: "hr",
        properties: {},
        children: [],
        data: {
          style: {
            display: "block",
            width: "33.3%",
            borderTopWidth: 0.5,
            marginTop: spacing * 2,
            marginBottom: spacing,
          },
        },
      },
    ],
    rootStyle,
    resolveFont,
    {},
    [],
  );

  const textWidth = (
    text: string,
    font: Font,
    fontSize: number,
    letterSpacing = 0,
  ): number =>
    doc.font(font.name).fontSize(fontSize).widthOfString(text) +
    Array.from(text).length * letterSpacing;

  const { width, height, margins } = doc.page;
  const contentHeight = height - margins.top - margins.bottom;

  const flow = layout(
    tree,
    footnoteArea,
    margins.left,
    margins.top,
    width - margins.left - margins.right,
    contentHeight,
    {
      // the elements links and the outline go to
      isAnchor: (node) => !!(node.properties.id || node.properties[TITLE]),
      font: fontOf,
      toPrinted,
      metrics,
      textWidth,
      imageSize: (node, fontSize) => {
        const image = images.get(node.properties.src!)!;
        const zoom = image.fontSize ? fontSize / image.fontSize : 1;
        return {
          width: image.width * zoom,
          height: image.height * zoom,
          descent: (image.descent ?? 0) * zoom,
        };
      },
    },
  );

  const pages = paginate(flow, contentHeight);
  const coverPages = hasCover
    ? pages.findIndex((slices) =>
        slices.some(({ boxes }) =>
          boxes.some(
            (box) => box.type === "block" && box.node.properties[COVER_END],
          ),
        ),
      ) + 1
    : 0;
  if (coverPages) {
    // the numbers viewers show: i, ii... for the cover, then those printed
    doc.addPageLabel(0, { style: "lowerRoman" });
    if (coverPages < pages.length) {
      doc.addPageLabel(coverPages, { style: "decimal" });
    }
  }
  // centered in the bottom margin
  const numbers = pageNumbers
    ? pages.map((_, i): TextBox | undefined => {
        if (i < coverPages) {
          return;
        }
        const { text, font } = toPrinted(rootStyle, String(i + 1 - coverPages));
        const { ascent, descent } = metrics(font, baseFontSize);
        const textExtent = textWidth(text, font, baseFontSize);
        return {
          type: "text",
          x: (width - textExtent) / 2,
          width: textExtent,
          y: height - (margins.bottom + ascent + descent) / 2,
          text,
          format: { font, fontSize: baseFontSize, color: rootStyle.color },
        };
      })
    : [];
  // the table of contents' page numbers, in place of their placeholders
  const pageTexts = new Map<TextBox, Pick<TextBox, "text" | "x">>();
  if (toc) {
    const pageOfId = new Map<string, number>();
    const placeholders: { box: TextBox; id: string }[] = [];
    const collect = (box: Box, page: number): void => {
      if (box.type === "anchor") {
        pageOfId.set(box.node.properties.id!, page);
      } else if (box.type === "text") {
        const id = box.node?.parent.properties[PAGE_OF];
        if (id != null) {
          placeholders.push({ box, id });
        }
      } else if (box.type === "block" || box.type === "line") {
        box.children.forEach((child) => collect(child, page));
      }
    };
    pages.forEach((slices, i) => {
      for (const { boxes } of slices) {
        boxes.forEach((box) => collect(box, i + 1 - coverPages));
      }
    });
    for (const { box, id } of placeholders) {
      const { font, fontSize, letterSpacing } = box.format;
      const text = String(pageOfId.get(id) ?? "");
      pageTexts.set(box, {
        text,
        // right-aligned as the placeholder
        x: box.x + box.width - textWidth(text, font, fontSize, letterSpacing),
      });
    }
  }
  const { headings, hidden } = paintPages(
    doc,
    pages,
    numbers,
    pageTexts,
    images,
    // the first font with the glyphs of all the svg's text, from its
    // font-family, as svg-to-pdfkit takes a font for a text element, not for a
    // glyph
    (families, bold, italic, text) =>
      toPrinted({ font: resolveFont(families), bold, italic }, text).font,
  );

  if (hidden) {
    warn(
      `Images without alt text are skipped by screen readers, as decoration: ${hidden}`,
    );
  }
  if (pdfUA) {
    const nested = headings.every(
      (level, i) => level <= (headings[i - 1] ?? 0) + 1,
    );
    if (!nested) {
      warn("Not declared PDF/UA-1: headings don't start at h1 or skip levels");
    } else {
      doc.appendXML(`
<rdf:Description xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/" rdf:about="">
  <pdfuaid:part>1</pdfuaid:part>
</rdf:Description>`);
      if (pdfA) {
        // PDF/A allows properties of other schemas only with their descriptions
        doc.appendXML(`<rdf:Description xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#" rdf:about="">
  <pdfaExtension:schemas>
    <rdf:Bag>
      <rdf:li rdf:parseType="Resource">
        <pdfaSchema:schema>PDF/UA Universal Accessibility Schema</pdfaSchema:schema>
        <pdfaSchema:namespaceURI>http://www.aiim.org/pdfua/ns/id/</pdfaSchema:namespaceURI>
        <pdfaSchema:prefix>pdfuaid</pdfaSchema:prefix>
        <pdfaSchema:property>
          <rdf:Seq>
            <rdf:li rdf:parseType="Resource">
              <pdfaProperty:name>part</pdfaProperty:name>
              <pdfaProperty:valueType>Integer</pdfaProperty:valueType>
              <pdfaProperty:category>internal</pdfaProperty:category>
              <pdfaProperty:description>Indicates, which part of ISO 14289 standard is followed</pdfaProperty:description>
            </rdf:li>
          </rdf:Seq>
        </pdfaSchema:property>
      </rdf:li>
    </rdf:Bag>
  </pdfaExtension:schemas>
</rdf:Description>`);
      }
    }
  }

  // the bytes the document streams, which it keeps until they are read
  const bytes = toBytes(doc);
  doc.end();
  return bytes;
}

// as printed: images by their alt, breaks as spaces, without footnotes
const titleOf = (node: hast.ElementContent): string =>
  node.type === "text"
    ? node.value
    : node.type !== "element" ||
        node.properties["dataFootnoteRef"] != null ||
        node.data?.style?.float
      ? ""
      : node.tagName === "img"
        ? (node.properties["alt"] ?? "")
        : node.tagName === "br"
          ? " "
          : node.children.map(titleOf).join("");

const dropUnsupported = (node: mdast.Nodes, warn: WarnFn): undefined => {
  warn(`${node.type} node is not supported without plugins.`, node);
};

const fallBackToText = (node: Math | InlineMath, warn: WarnFn): hast.Text => {
  warn(
    `${node.type} node is not supported without plugins, falling back to text.`,
    node,
  );
  return { type: "text", value: node.value };
};

// of a heading by its name, as a tag or a structure type: 0 for another
const headingLevel = (name: string): number =>
  Number(/^h([1-6])$/i.exec(name)?.[1] ?? 0);

// The properties of elements that are the printer's own: the title of a
// heading, the id of the heading whose page an element shows, the text of a
// link, and what ends the cover
const TITLE = "dataTitle";
const PAGE_OF = "dataPageOf";
const CONTENTS = "dataContents";
const COVER_END = "dataCoverEnd";

// laid out with a placeholder, which the page number replaces: one character,
// which text styles don't split
const PAGE_PLACEHOLDER = "0";

// as printed ones: a title and its page number at the right, with the entries
// nested in it indented
const toTocEntry = (
  slug: string,
  title: string,
  nested: hast.ElementContent[],
  fontSize: number,
): hast.Element => ({
  type: "element",
  tagName: "div",
  properties: {},
  data: { structure: "TOCI", style: { marginBottom: fontSize / 4 } },
  children: [
    {
      type: "element",
      tagName: "div",
      properties: {},
      data: {
        structure: null,
        style: { display: "table-row" },
      },
      children: [
        {
          type: "element",
          tagName: "div",
          properties: {},
          data: { style: { display: "table-cell", verticalAlign: "bottom" } },
          children: [
            {
              type: "element",
              tagName: "a",
              properties: { href: "#" + slug },
              data: { style: { color: undefined, underline: false } },
              children: [{ type: "text", value: title }],
            },
          ],
        },
        {
          type: "element",
          tagName: "div",
          properties: { [PAGE_OF]: slug },
          data: {
            style: {
              display: "table-cell",
              width: fontSize * 3,
              // on the last line of its title
              verticalAlign: "bottom",
              textAlign: "right",
            },
          },
          children: [{ type: "text", value: PAGE_PLACEHOLDER }],
        },
      ],
    },
    {
      type: "element",
      tagName: "div",
      properties: {},
      data: {
        structure: "TOC",
        style: { marginTop: fontSize / 4, paddingLeft: fontSize },
      },
      children: nested,
    },
  ],
});

// an empty block where pages break
const toPageBreak = (): hast.Element => ({
  type: "element",
  tagName: "div",
  properties: {},
  data: { style: { breakAfter: "page" } },
  children: [],
});

const composeHandlers = (
  layers: readonly NodeBuilders[],
  handlers: Readonly<Record<string, Handler>>,
): Record<string, Handler> => {
  const composed = { ...handlers };
  for (const type of new Set(layers.flatMap((layer) => Object.keys(layer)))) {
    const base =
      handlers[type] ?? (defaultHandlers as Record<string, Handler>)[type];
    composed[type] = (state: State, node, parent) => {
      const ctx: Context = {
        render: (nodes) =>
          state.all({ type: "root", children: nodes as mdast.RootContent[] }),
      };
      for (const layer of layers) {
        const builder = layer[type as KnownNodeType] as
          NodeBuilder<KnownNodeType> | undefined;
        const result = builder?.(node, ctx);
        if (result != null) {
          return result;
        }
      }
      return base?.(state, node, parent);
    };
  }
  return composed;
};

// The destination of the top of the document. Slugs never contain `#`.
const TOP = "#top";

// Links without a destination become their content; returns whether one goes
// to the top
const resolveLinks = (root: hast.Root): boolean => {
  const ids = new Set<string>();
  const links: [link: hast.Element, href: string, parent: hast.Parents][] = [];
  visit(root, "element", (element, _, parent) => {
    const { tagName, properties, children } = element;
    const { id } = properties;
    if (id != null) {
      // an id names its first element; nothing links to a footnote reference
      if (ids.has(id) || properties["dataFootnoteRef"] != null) {
        delete properties["id"];
      } else {
        ids.add(id);
      }
    }
    if (tagName === "a") {
      const href = properties["href"] ?? "";
      properties[CONTENTS] =
        collapseWhiteSpace(children.map(titleOf).join("")).trim() || href;
      if (!href || href[0] === "#") {
        links.push([element, href, parent!]);
      }
    }
  });
  let toTop = false;
  // those in a link before it, which its content may take the place of
  for (const [link, href, parent] of links.toReversed()) {
    // HTML's rule: the id as written, then decoded, then `#` and `#top` the
    // top
    const fragment = href.slice(1);
    let decoded = fragment;
    try {
      decoded = decodeURIComponent(fragment);
    } catch {
      // a malformed escape
    }
    const target = href
      ? ([fragment, decoded].find((id) => ids.has(id)) ??
        (/^(top)?$/i.test(decoded) ? TOP : undefined))
      : undefined;
    if (target == null) {
      parent.children.splice(
        parent.children.indexOf(link),
        1,
        ...link.children,
      );
    } else {
      toTop ||= target === TOP;
      link.properties["href"] = `#${target}`;
    }
  }
  return toTop;
};

const paintPages = (
  doc: PDFKit.PDFDocument,
  pages: readonly Page[],
  // of the pages, if they are numbered
  numbers: readonly (TextBox | undefined)[],
  // the text and x some text boxes are painted with in place of their own
  pageTexts: ReadonlyMap<TextBox, Pick<TextBox, "text" | "x">>,
  images: ReadonlyMap<string, PdfImageData | null>,
  svgFont: (
    families: string,
    bold: boolean,
    italic: boolean,
    text: string,
  ) => Font,
): {
  // the levels of the headings that are in the structure
  readonly headings: readonly number[];
  readonly hidden: number;
} => {
  let fill = "";

  // pdfkit embeds an image given as a string once, however often it's drawn:
  // a data URI of each
  const toDataUri = (data: ArrayBuffer): string => {
    const bytes = new Uint8Array(data);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return "data:image;base64," + btoa(binary);
  };
  const outline: {
    readonly level: number;
    readonly item: PDFKit.PDFOutline;
  }[] = [];

  // The structure, of the tags of the tree: an element is made when its first
  // content is painted, as pdfkit keeps the order they are added in.
  const elements = new Map<Tag, PDFKit.PDFStructureElement>();
  let notes = 0;
  // the images without alt text, which screen readers don't read
  let hidden = 0;
  // of the images and the tables that are on one page
  const bboxes = new Map<Tag, PDFKit.Mixins.StructureElementOptions["bbox"]>();
  const mathmls = new Map<Tag, string | undefined>();
  const elementOf = (tag: Tag): PDFKit.PDFStructureElement => {
    const { type, parent, children, alt, attributes } = tag;
    const container = parent && elementOf(parent);
    // looked up after its container, as a table makes its cells too
    const made = elements.get(tag);
    if (made) {
      return made;
    }
    const element = doc.struct(type, {
      alt,
      bbox: bboxes.get(tag),
      // a block by default with a bbox
      placement: alt ? "Inline" : undefined,
      // the header cells of a GFM table are the first row
      scope: type === "TH" ? "Column" : undefined,
    });
    elements.set(tag, element);
    if (attributes) {
      element.dictionary.data["A"] = attributes;
    }
    if (type === "Note") {
      // PDF/UA requires it
      element.dictionary.data["ID"] = new String(`note-${notes++}`);
    }
    const mathml = mathmls.get(tag);
    // PDF/A-2 embeds only PDF/A files
    if (mathml && doc.options.subset !== "PDF/A-2a") {
      element.dictionary.data["AF"] = [
        doc.file(new TextEncoder().encode(mathml), {
          name: "formula.mml",
          type: "application/mathml+xml",
          relationship: "Supplement",
          hidden: true,
        }),
      ];
    }
    if (container) {
      container.add(element);
    } else {
      doc.addStructure(element);
    }
    // in their order, the rows and cells without content too, which a table
    // has to have
    if (type === "Table" || type === "TR") {
      children.forEach(elementOf);
    }
    return element;
  };

  // `repeated`: painted again, which isn't content of the document
  const paintBox = (box: Box, offsetY: number, repeated = false): void => {
    const y = box.y - offsetY;
    switch (box.type) {
      case "text": {
        const {
          font,
          fontSize,
          color,
          letterSpacing = 0,
          decorations = [],
        } = box.format;
        // set only on change, as pdfkit writes it out on every call
        const colorKey = String(color);
        if (colorKey !== fill) {
          fill = colorKey;
          doc.fillColor(...color);
        }
        if (font.bold) {
          // synthesized bold, stroking glyph outlines
          doc.save();
          doc.strokeColor(...color).lineWidth(fontSize / 30);
        }
        doc.font(font.name).fontSize(fontSize);
        const { text, x } = pageTexts.get(box) ?? box;
        const { width, stretch = 0 } = box;
        for (const { y: lineY, thickness, color } of decorations) {
          doc
            .save()
            .strokeColor(...color)
            .lineWidth(thickness)
            .moveTo(x, y + lineY)
            .lineTo(x + width, y + lineY)
            .stroke()
            .restore();
        }
        // no wrapping nor page breaking by pdfkit
        doc.text(text, x, y, {
          lineBreak: false,
          // a justified space
          horizontalScaling: stretch ? (100 * width) / (width - stretch) : 100,
          characterSpacing: letterSpacing,
          stroke: font.bold,
          fill: true,
          oblique: font.italic,
        });
        if (font.bold) {
          doc.restore();
        }
        if (box.spaced) {
          // Tagged PDF separates words by spaces, also where a line ends:
          // one that takes no room
          doc.text(" ", x + width, y, {
            lineBreak: false,
            characterSpacing: -doc.widthOfString(" "),
          });
        }
        break;
      }
      case "image": {
        const data = images.get(box.node.properties.src!)!;
        if (data.type === "svg") {
          // svg-to-pdfkit takes the width and height attributes of the svg,
          // in px, unless given preserveAspectRatio, which replaces the svg's
          // own, so that is passed on
          let svg: Record<string, string> | undefined;
          // what its text elements print
          let text = "";
          let depth = 0;
          new Parser(
            {
              onopentag(name, attributes) {
                svg ??= attributes;
                if (name === "text") depth++;
              },
              onclosetag(name) {
                if (name === "text") depth--;
              },
              ontext(value) {
                if (depth) text += value;
              },
            },
            { xmlMode: true },
          ).end(data.data);
          SVGtoPDF(doc, data.data, box.x, y, {
            width: box.width,
            height: box.height,
            preserveAspectRatio:
              svg?.["preserveAspectRatio"] || "xMidYMid meet",
            fontCallback: (families, bold, italic, faux) => {
              const font = svgFont(families, bold, italic, text);
              faux.fauxBold = font.bold;
              faux.fauxItalic = font.italic;
              return font.name;
            },
            // only data URIs, in the form pdfkit matches: pdfkit reads any other link as a file path, without the image `load` option
            imageCallback: (link) => {
              const uri = link.replace(/\s+/g, "");
              if (/^data:.+?;base64,/.test(uri)) {
                return uri;
              }
              // pdfkit opens bytes too, though its types take only a string
              return new Uint8Array() as unknown as string;
            },
          });
        } else {
          doc.image(toDataUri(data.data), box.x, y, {
            width: box.width,
            height: box.height,
          });
        }
        break;
      }
      case "frame":
        if (!repeated) {
          doc.markContent("Artifact");
        }
        doc.save();
        paintFrame(box, y);
        doc.restore();
        if (!repeated) {
          doc.endMarkedContent();
        }
        break;
      case "anchor": {
        const { id, [TITLE]: title } = box.node.properties;
        if (id != null) {
          doc.addNamedDestination(id, "XYZ", box.x, y, null);
        }
        if (title) {
          const level = headingLevel(box.node.tagName);
          while ((outline.at(-1)?.level ?? 0) >= level) {
            outline.pop();
          }
          const parent = outline.at(-1)?.item ?? doc.outline;
          const item = parent.addItem(title, {
            expanded: true,
            top: y,
            // pdfkit takes left from the right edge of the page
            left: doc.page.width - box.x,
          });
          outline.push({ level, item });
        }
        break;
      }
      case "link": {
        const { x, width, height, link } = box;
        const href = link.properties.href!;
        const options = {
          structParent: elementOf(link.tag),
          // pdfkit writes a String object as text
          Contents: new String(link.properties[CONTENTS]) as string,
        };
        if (href.startsWith("#")) {
          doc.goTo(x, y, width, height, href.slice(1), options);
        } else {
          doc.link(x, y, width, height, href, options);
        }
        break;
      }
      case "block":
      case "line":
        for (const child of box.children) {
          if (repeated || (child.type !== "text" && child.type !== "image")) {
            paintBox(child, offsetY, repeated);
            continue;
          }
          const tag = child.node?.tag;
          if (tag && tag.type !== "Artifact") {
            if (child.type === "image") {
              const top = child.y - offsetY;
              bboxes.set(tag, [
                child.x,
                top,
                child.x + child.width,
                top + child.height,
              ]);
              mathmls.set(tag, images.get(child.node.properties.src!)?.mathml);
            }
            // pdfkit marks what a function added to an element paints as
            // its content
            elementOf(tag).add(() => paintBox(child, offsetY));
          } else {
            // not content: an image without a description, and a hyphen the
            // layout adds, so that copying joins the word
            if (child.type === "image") {
              hidden++;
            }
            doc.markContent("Artifact");
            paintBox(child, offsetY);
            doc.endMarkedContent();
          }
        }
        break;
    }
  };

  // a side of a frame, a line inside its box
  const strokeSide = (
    width: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: Color,
  ): void => {
    if (width > 0) {
      doc.strokeColor(...color);
      doc.lineWidth(width).moveTo(x1, y1).lineTo(x2, y2).stroke();
    }
  };

  const paintFrame = (
    { node, borders, x, width, height }: FramedRect,
    y: number,
  ): void => {
    const {
      backgroundColor,
      color,
      borderTopColor: topColor = color,
      borderRightColor: rightColor = color,
      borderBottomColor: bottomColor = color,
      borderLeftColor: leftColor = color,
    } = node.style;
    const { Top: t, Right: r, Bottom: b, Left: l } = borders;
    if (backgroundColor) {
      doc
        .fillColor(...backgroundColor)
        .rect(x, y, width, height)
        .fill();
    }
    const right = x + width - r / 2;
    const bottom = y + height - b / 2;
    strokeSide(t, x, y + t / 2, x + width, y + t / 2, topColor);
    strokeSide(r, right, y, right, y + height, rightColor);
    strokeSide(b, x, bottom, x + width, bottom, bottomColor);
    strokeSide(l, x + l / 2, y, x + l / 2, y + height, leftColor);
  };

  pages.forEach((slices, i) => {
    if (i > 0) {
      doc.addPage();
      // a new page starts with the default graphics state
      fill = "";
    }
    for (const { boxes, frames, offsetY, top, height, repeated } of slices) {
      if (frames.length) {
        doc.markContent("Artifact");
        doc.save();
        doc.rect(0, top, doc.page.width, height).clip();
        for (const { box, continues } of frames) {
          const { x, width, height, node, borders } = box;
          const y = box.y - offsetY;
          // a table that continues on the next page has no single box
          if (
            node.style.display === "table" &&
            node.tag.type === "Table" &&
            !continues
          ) {
            bboxes.set(node.tag, [x + borders.Left, y, x + width, y + height]);
          }
          paintFrame(box, y);
        }
        doc.restore();
        doc.endMarkedContent();
      }
      if (repeated) {
        doc.markContent("Artifact");
      }
      for (const box of boxes) {
        paintBox(box, offsetY, repeated);
      }
      if (repeated) {
        doc.endMarkedContent();
      }
    }
    const number = numbers[i];
    if (number) {
      doc.markContent("Artifact", { type: "Pagination", attached: ["Bottom"] });
      paintBox(number, 0);
      doc.endMarkedContent();
    }
  });
  return {
    headings: Array.from(elements.keys(), ({ type }) =>
      headingLevel(type),
    ).filter(Boolean),
    hidden,
  };
};
