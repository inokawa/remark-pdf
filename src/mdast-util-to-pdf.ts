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
import { definitions } from "mdast-util-definitions";
import { CONTINUE, EXIT, SKIP, visit } from "unist-util-visit";
import { toString } from "mdast-util-to-string";
import type { InlineMath, Math } from "mdast-util-math";
import GithubSlugger from "github-slugger";
import { create as openFont } from "fontkit";
import { toArrayBuffer, warn, type ToPngFn } from "./utils.js";
import { BLOCK_CLASS, CODE_BLOCK_CLASS, MATH_ROLE } from "./styles.js";
import {
  layout,
  paginate,
  type Box,
  type TextBox,
  type Font,
  type Page,
} from "./layout.js";
import {
  buildTree,
  elementsOf,
  type ComputedStyle,
  type ElementNode,
  type Node,
  type Style,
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

// in em; below the baseline, the middles of the lines
interface FaceMetrics {
  readonly descent: number;
  readonly underline: number;
  readonly strike: number;
  readonly thickness: number;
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

export type RemarkPdfPlugin = (
  ctx: Readonly<{
    root: mdast.Root;
    file: VFile;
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

const readImage = async (
  data: ArrayBuffer,
  toPng: ToPngFn | undefined,
  name: string,
  file: VFile,
  node?: hast.Element,
): Promise<PdfImageData | undefined> => {
  let size: ReturnType<typeof imageSize>;
  try {
    size = imageSize(new Uint8Array(data));
  } catch (e) {
    warn(file, `Failed to detect image type: ${name} ${e}`, node);
    return;
  }
  const type = size.type!;
  let { width, height } = size;
  if (!width || !height) {
    // an svg without a size of its own
    warn(file, `Failed to load image: ${name} has no size`, node);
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
    warn(file, `toPng option is required to embed ${type}: ${name}`, node);
    return;
  }
  let png: ArrayBuffer;
  try {
    png = toArrayBuffer(await toPng({ buffer: data, width, height }));
  } catch (e) {
    warn(file, `Failed to convert image to png: ${name} ${e}`, node);
    return;
  }
  return {
    type: "png",
    width: width * PX_TO_PT,
    height: height * PX_TO_PT,
    data: png,
  };
};

const PAGE_BREAK_CLASS = "remark-pdf-page-break";
const TASK_CHECKBOX_CLASS = "remark-pdf-task-checkbox";
const TOC_ROW_CLASS = "remark-pdf-toc-row";
const TOC_NESTED_CLASS = "remark-pdf-toc-nested";
const TOC_LINK_CLASS = "remark-pdf-toc-link";
const TOC_PAGE_CLASS = "remark-pdf-toc-page";
const FOOTNOTE_ROLE = "remark-pdf-footnote";
const FOOTNOTE_REFERENCE_ROLE = "remark-pdf-noteref";
const TOC_ROLE = "remark-pdf-toc";
const TOC_CAPTION_ROLE = "remark-pdf-toc-caption";
const TOC_ENTRY_ROLE = "remark-pdf-toc-entry";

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
   * @default "Helvetica"
   */
  fonts?: (StandardFontType | CustomFont)[];
  /**
   * Page size.
   * https://pdfkit.org/docs/paper_sizes.html
   * @default A4
   */
  size?:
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
   * @default 40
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
   * Put a table of contents at the start, followed by a page break: the
   * headings down to `depth`, with their page numbers.
   * @default false
   */
  toc?: boolean | { title?: string; depth?: 1 | 2 | 3 | 4 | 5 | 6 };
  /**
   * Spacing after Paragraphs.
   * @default undefined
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
    spacing,
    thematicBreak = "pagebreak",
    styles: {
      default: {
        fontSize: baseFontSize = 12,
        color: baseColor = "black",
        ...defaultStyle
      } = {},
      ...style
    } = {},
    image,
    plugins = [],
    textStyle = [],
    pageNumbers = false,
    toc = false,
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

  const definition = definitions(root);
  const slugger = new GithubSlugger();
  const { load = loadWithFetch, toPng } =
    typeof image === "object" ? image : {};
  const images = new Map<string, PdfImageData | null>();
  const pluginBuilders = await Promise.all(
    plugins.map((p) =>
      p({
        root,
        file,
        images,
        readImage: (data, name) =>
          readImage(toArrayBuffer(data), toPng, name, file),
      }),
    ),
  );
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
        element.properties["src"] = definition(node.identifier)!.url;
        return element;
      },
      // a task's checkbox as an image, set off by its margin instead of the
      // space after it
      listItem: (state, node: mdast.ListItem, parent) => {
        const element = defaultHandlers.listItem(state, node, parent);
        if (node.checked != null) {
          visit(element, "element", (input, index, container) => {
            if (input.tagName !== "input") {
              return CONTINUE;
            }
            container!.children.splice(index!, 2, {
              type: "element",
              tagName: "img",
              properties: {
                src: node.checked ? CHECKED_CHECKBOX : CHECKBOX,
                alt: node.checked ? "checked" : "unchecked",
                className: [TASK_CHECKBOX_CLASS],
              },
              children: [],
            });
            return EXIT;
          });
        }
        return element;
      },
      footnoteReference: (state, node: mdast.FootnoteReference) => {
        const element = defaultHandlers.footnoteReference(state, node);
        element.properties["role"] = FOOTNOTE_REFERENCE_ROLE;
        return element;
      },
      // a block: not a p, which a tight list item unwraps
      math: (_, node: Math) => ({
        type: "element",
        tagName: "div",
        properties: { className: [BLOCK_CLASS] },
        children: [fallBackToText(node, file)],
      }),
      inlineMath: (_, node: InlineMath) => fallBackToText(node, file),
      thematicBreak: (state, node: mdast.ThematicBreak) =>
        thematicBreak === "pagebreak"
          ? toPageBreak()
          : defaultHandlers.thematicBreak(state, node),
      yaml: (_, node) => dropUnsupported(node, file),
      toml: (_, node) => dropUnsupported(node, file),
    }),
  }) as hast.Root;
  const footnotes = hastRoot.children.at(-1);
  if (footnotes?.type === "element" && footnotes.properties["dataFootnotes"]) {
    // the heading mdast-util-to-hast gives them is for screen readers
    footnotes.children.shift();
    // it lists them, but they are notes, not items
    visit(footnotes, "element", (element) => {
      const isNote = element.tagName === "li";
      element.properties["role"] = isNote ? FOOTNOTE_ROLE : "none";
      return isNote ? SKIP : CONTINUE;
    });
  }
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
      onopentag(name, { class: _, id, role, ...properties }) {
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
        const element = stack.pop()!;
        // whose content isn't printed
        if (["script", "style", "svg"].includes(element.tagName)) {
          return;
        }
        append(element);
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

  // The headings as printed, titled by their text, and a table of contents of
  // them, nested as the outline is
  const { title: caption, depth = 3 } = typeof toc === "object" ? toc : {};
  const entries: hast.ElementContent[] = [];
  const levels: { level: number; children: hast.ElementContent[] }[] = [];
  visit(hastRoot, "element", (element) => {
    const { tagName, properties } = element;
    const level = headingLevel(STRUCTURE[tagName]?.type);
    // markdown's, which have ids
    if (properties["id"] == null || !level) {
      return;
    }
    const title = titleOf(element).replace(/\s+/g, " ").trim();
    properties["dataTitle"] = title;
    if (toc && title && level <= depth) {
      while ((levels.at(-1)?.level ?? 0) >= level) {
        levels.pop();
      }
      const children: hast.ElementContent[] = [];
      (levels.at(-1)?.children ?? entries).push(
        toTocEntry(String(properties["id"]), title, children),
      );
      levels.push({ level, children });
    }
    return;
  });
  if (entries.length) {
    if (caption) {
      entries.unshift({
        type: "element",
        tagName: "p",
        properties: { role: TOC_CAPTION_ROLE },
        children: [{ type: "text", value: caption }],
      });
    }
    hastRoot.children.unshift(
      {
        type: "element",
        tagName: "nav",
        properties: { role: TOC_ROLE },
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

  const doc = new PDFDocument({
    size: pageSize,
    margins: {
      top: typeof margin === "number" ? margin : (margin?.top ?? 40),
      left: typeof margin === "number" ? margin : (margin?.left ?? 40),
      bottom: typeof margin === "number" ? margin : (margin?.bottom ?? 40),
      right: typeof margin === "number" ? margin : (margin?.right ?? 40),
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
  const faces = new Map<string, FaceMetrics>(
    STANDARD_FONTS.map((font) => [
      font.name,
      // the AFM files' underline
      {
        descent: -font.descender / 1000,
        underline: 0.1,
        strike: -font.xHeight / 2000,
        thickness: 0.05,
      },
    ]),
  );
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
      fontMap.set(
        font,
        font === "Courier"
          ? {
              normal: "Courier",
              bold: "Courier-Bold",
              italic: "Courier-Oblique",
              bolditalic: "Courier-BoldOblique",
            }
          : font === "Times"
            ? {
                normal: "Times-Roman",
                bold: "Times-Bold",
                italic: "Times-Italic",
                bolditalic: "Times-BoldItalic",
              }
            : font === "Symbol"
              ? { normal: "Symbol" }
              : font === "ZapfDingbats"
                ? { normal: "ZapfDingbats" }
                : {
                    normal: "Helvetica",
                    bold: "Helvetica-Bold",
                    italic: "Helvetica-Oblique",
                    bolditalic: "Helvetica-BoldOblique",
                  },
      );
    }
  }

  // a font not registered is inherited from the parent
  const toStyle = ({
    font,
    ...style
  }: Readonly<Partial<TextStyle>>): Style => ({
    ...style,
    ...(font != null && fontMap.has(font) && { font }),
  });

  // the first font, unless the default style has one registered
  const rootStyle: ComputedStyle = {
    ...defaultStyle,
    font: toStyle(defaultStyle).font ?? defaultFontName,
    fontSize: baseFontSize,
    color: baseColor,
  };

  const fontOf = ({
    font,
    bold = false,
    italic = false,
  }: Pick<ComputedStyle, "font" | "bold" | "italic">): Font => {
    const family = fontMap.get(font)!;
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
  const metrics = (font: Font, fontSize: number) => {
    doc.font(font.name).fontSize(fontSize);
    let face = faces.get(font.name);
    if (!face) {
      const file = openFont(new Uint8Array(fontFiles.get(font.name)!));
      const em = file.unitsPerEm;
      const thickness = file.underlineThickness / em;
      const strike =
        file["OS/2"]?.yStrikeoutPosition ?? (file.ascent + file.descent) / 2;
      face = {
        descent: -file.descent / em,
        // the font's are the tops of the lines
        underline: -file.underlinePosition / em + thickness / 2,
        strike: -strike / em + thickness / 2,
        thickness,
      };
      faces.set(font.name, face);
    }
    const descent = face.descent * fontSize;
    return {
      ascent: doc.currentLineHeight() - descent,
      descent,
      lineHeight: doc.currentLineHeight(true),
      underline: face.underline * fontSize,
      strike: face.strike * fontSize,
      thickness: face.thickness * fontSize,
    };
  };
  const rootFont = fontOf(rootStyle);
  const { ascent, descent } = metrics(rootFont, baseFontSize);
  // as low as the text of its item
  const checkbox = {
    type: "svg",
    width: baseFontSize,
    height: baseFontSize,
    descent,
  } as const;
  images.set(CHECKBOX, { ...checkbox, data: checkboxSvg(false, baseColor) });
  images.set(CHECKED_CHECKBOX, {
    ...checkbox,
    data: checkboxSvg(true, baseColor),
  });
  if (image) {
    const sources = new Map<string, hast.Element>();
    visit(hastRoot, "element", (element) => {
      const { src } = element.properties;
      // those of plugins take precedence
      if (element.tagName === "img" && src && !images.has(String(src))) {
        sources.set(String(src), element);
      }
    });
    await Promise.all(
      Array.from(sources, async ([url, element]) => {
        let data: ArrayBuffer;
        try {
          data = toArrayBuffer(await load(url, file));
        } catch (e) {
          warn(file, `Failed to load image: ${url} ${e}`, element);
          return;
        }
        const loaded = await readImage(data, toPng, url, file, element);
        if (loaded) {
          images.set(url, loaded);
        }
      }),
    );
  }
  // an image that isn't loaded is its alt text
  visit(hastRoot, "element", ({ tagName, properties }, index, parent) => {
    const { src, alt = "" } = properties;
    if (tagName === "img" && !images.get(String(src))) {
      parent!.children[index!] = { type: "text", value: String(alt) };
    }
  });

  const cellStyle: Style = {
    borderRightWidth: 1,
    borderBottomWidth: 1,
    padding: 2,
  };
  const blockSpacing: Style = { marginBottom: spacing };
  const headingBlock: Style = { ...blockSpacing, breakAfter: "avoid" };
  const styles: Readonly<Record<string, Style>> = {
    p: blockSpacing,
    em: { italic: true },
    strong: { bold: true },
    del: { strike: true },
    h1: { ...toStyle({ fontSize: 24, ...style.head1 }), ...headingBlock },
    h2: { ...toStyle({ fontSize: 22, ...style.head2 }), ...headingBlock },
    h3: { ...toStyle({ fontSize: 20, ...style.head3 }), ...headingBlock },
    h4: { ...toStyle({ fontSize: 18, ...style.head4 }), ...headingBlock },
    h5: { ...toStyle({ fontSize: 16, ...style.head5 }), ...headingBlock },
    h6: { ...toStyle({ fontSize: 14, ...style.head6 }), ...headingBlock },
    a: toStyle({ color: "#0000FF", underline: true, ...style.link }),
    pre: {
      ...toStyle({ color: "#333", ...style.code }),
      whiteSpace: "pre",
      ...blockSpacing,
    },
    blockquote: toStyle(style.blockquote ?? {}),
    // its top edge is its first row's cells', which goes with them to their
    // page: a table continued on a page has none there
    table: { borderLeftWidth: 1, ...blockSpacing },
    tr: { flexDirection: "row" },
    td: cellStyle,
    th: cellStyle,
    hr: {
      borderTopWidth: 1,
      marginTop: baseFontSize / 2,
      marginBottom: baseFontSize / 2,
    },
    // a padding the layout widens to fit the markers
    ul: { paddingLeft: baseFontSize * 2, ...blockSpacing },
    ol: { paddingLeft: baseFontSize * 2, ...blockSpacing },
    // of html
    center: { textAlign: "center" },
    b: { bold: true },
    i: { italic: true },
    s: { strike: true },
    strike: { strike: true },
    u: { underline: true },
    ins: { underline: true },
    // by class, or else role
    [BLOCK_CLASS]: { whiteSpace: "pre", ...blockSpacing },
    [CODE_BLOCK_CLASS]: { padding: 8 },
    [PAGE_BREAK_CLASS]: { breakAfter: "page" },
    [TASK_CHECKBOX_CLASS]: {
      // placed where the bullet would be, with a space after it
      marginLeft: -1.25 * baseFontSize,
      marginRight: 0.25 * baseFontSize,
    },
    // from mdast-util-to-hast; a task's checkbox replaces its bullet
    "task-list-item": { listStyleType: "none" },
    // a table of contents, as printed ones: titles, indented by level,
    // and their page numbers at the right
    [TOC_CAPTION_ROLE]: {
      fontSize: baseFontSize * 1.5,
      bold: true,
      marginBottom: baseFontSize,
    },
    [TOC_ROW_CLASS]: {
      flexDirection: "row",
      // the number on the last line of its title
      alignItems: "flex-end",
      marginBottom: baseFontSize / 4,
    },
    [TOC_NESTED_CLASS]: { paddingLeft: baseFontSize },
    [TOC_LINK_CLASS]: { color: baseColor, underline: false },
    [TOC_PAGE_CLASS]: { flexBasis: baseFontSize * 3, textAlign: "right" },
  };
  // the first row of each table
  const firstRows = new Map<hast.Element | undefined, unknown>();
  const tree = buildTree(
    hastRoot.children,
    rootStyle,
    (element, ancestors) => {
      const { tagName, properties } = element;
      const parent = ancestors.at(-1);
      if (tagName === "code" && !ancestors.some((e) => e.tagName === "pre")) {
        return toStyle({ color: "#333", ...style.inlineCode });
      }
      const declared: Style = {
        ...styles[tagName],
        ...styles[String(properties["className"] ?? properties["role"])],
      };
      if (tagName === "td" || tagName === "th") {
        const table = ancestors.findLast((e) => e.tagName === "table");
        if (!firstRows.has(table)) {
          firstRows.set(table, parent);
        }
        declared.borderTopWidth = firstRows.get(table) === parent ? 1 : 0;
      }
      // no gap after a list ending an item
      if (
        (tagName === "ul" || tagName === "ol") &&
        parent?.tagName === "li" &&
        element === parent.children.findLast((c) => c.type === "element")
      ) {
        declared.marginBottom = 0;
      }
      return declared;
    },
    textStyle.map(([{ source, flags }, style]) => [
      new RegExp(source, flags.includes("g") ? flags : flags + "g"),
      toStyle(style),
    ]),
  );

  const textWidth = (text: string, font: Font, fontSize: number): number =>
    doc.font(font.name).fontSize(fontSize).widthOfString(text);

  const { width, height, margins } = doc.page;
  const contentHeight = height - margins.top - margins.bottom;

  const flow = layout(
    tree,
    margins.left,
    width - margins.left - margins.right,
    contentHeight,
    {
      // the elements links and the outline go to
      isAnchor: (node) => !!(node.properties.id || node.properties.dataTitle),
      font: fontOf,
      metrics,
      textWidth,
      imageSize: (node) => images.get(node.properties.src!)!,
    },
  );

  const pages = paginate(flow, contentHeight, margins.top);
  // centered in the bottom margin
  const numbers = pageNumbers
    ? pages.map((_, i): TextBox => {
        const text = String(i + 1);
        return {
          type: "text",
          x: (width - textWidth(text, rootFont, baseFontSize)) / 2,
          y: height - (margins.bottom + ascent + descent) / 2,
          text,
          format: { font: rootFont, fontSize: baseFontSize, color: baseColor },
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
        const id = box.node?.parent?.properties.dataPageOf;
        if (id != null) {
          placeholders.push({ box, id });
        }
      } else if (box.type === "block" || box.type === "line") {
        box.children.forEach((child) => collect(child, page));
      }
    };
    pages.forEach((slices, i) => {
      for (const { boxes } of slices) {
        boxes.forEach((box) => collect(box, i + 1));
      }
    });
    for (const { box, id } of placeholders) {
      const { font, fontSize } = box.format;
      const text = String(pageOfId.get(id) ?? "");
      pageTexts.set(box, {
        text,
        // right-aligned as the placeholder
        x:
          box.x +
          textWidth(box.text, font, fontSize) -
          textWidth(text, font, fontSize),
      });
    }
  }
  const { headings, hidden } = paintPages(
    doc,
    pages,
    numbers,
    pageTexts,
    images,
    // the first font of an svg text's font-family list that is in fonts, or
    // else the default font, which svg-to-pdfkit would replace with a
    // standard font
    (families, bold, italic) =>
      fontOf({
        font:
          families
            .split(",")
            .map((f) => f.trim().replace(/^(["'])(.*)\1$/, "$2"))
            .find((f) => fontMap.has(f)) ?? defaultFontName,
        bold,
        italic,
      }),
  );

  if (hidden) {
    warn(
      file,
      `Images without alt text are skipped by screen readers, as decoration: ${hidden}`,
    );
  }
  if (pdfUA) {
    const nested = headings.every(
      (level, i) => level <= (headings[i - 1] ?? 0) + 1,
    );
    if (!nested) {
      warn(
        file,
        "Not declared PDF/UA-1: headings don't start at h1 or skip levels",
      );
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

// the standard structure types of PDF it makes, of ISO 32000-1 14.8.4
// https://opensource.adobe.com/dc-acrobat-sdk-docs/pdfstandards/PDF32000_2008.pdf#page=591
type StructureType =
  | "Document"
  | "P"
  | "Code"
  | "H1"
  | "H2"
  | "H3"
  | "H4"
  | "H5"
  | "H6"
  | "BlockQuote"
  | "Sect"
  | "L"
  | "LI"
  | "Lbl"
  | "LBody"
  | "Table"
  | "TR"
  | "TH"
  | "TD"
  | "Span"
  | "Link"
  | "Figure"
  | "Formula"
  | "Note"
  | "Reference"
  | "TOC"
  | "TOCI"
  | "Caption";

const STRUCTURE: Readonly<
  Record<
    string,
    {
      readonly type: StructureType;
      // the element it is wrapped in
      readonly group?: StructureType;
      // its attributes, for which pdfkit has no options
      readonly attributes?: Readonly<Record<string, string>>;
      readonly scope?: "Column";
      // pdfkit makes an element with a bbox a block by default
      readonly placement?: "Inline";
    }
  >
> = {
  html: { type: "Document" },
  p: { type: "P" },
  pre: { type: "P" },
  code: { type: "Code" },
  div: { type: "P" },
  center: { type: "P" },
  details: { type: "P" },
  summary: { type: "P" },
  h1: { type: "H1" },
  h2: { type: "H2" },
  h3: { type: "H3" },
  h4: { type: "H4" },
  h5: { type: "H5" },
  h6: { type: "H6" },
  blockquote: { type: "BlockQuote" },
  ul: { type: "L", attributes: { O: "List", ListNumbering: "Disc" } },
  ol: { type: "L", attributes: { O: "List", ListNumbering: "Decimal" } },
  li: { type: "LBody", group: "LI" },
  table: { type: "Table" },
  tr: { type: "TR" },
  // the header cells of a GFM table are the first row
  th: { type: "TH", scope: "Column" },
  td: { type: "TD" },
  del: {
    type: "Span",
    attributes: { O: "Layout", TextDecorationType: "LineThrough" },
  },
  a: { type: "Link" },
  img: { type: "Figure", placement: "Inline" },
  // of an image
  [MATH_ROLE]: { type: "Formula", placement: "Inline" },
  [FOOTNOTE_ROLE]: { type: "Note" },
  // it may be in a link, which can't have a link right in it
  [FOOTNOTE_REFERENCE_ROLE]: { type: "Reference" },
  [TOC_ROLE]: { type: "TOC" },
  [TOC_CAPTION_ROLE]: { type: "Caption" },
  [TOC_ENTRY_ROLE]: { type: "TOCI" },
};

// by its role, or else its tag as HTML gives each a role
const structureOf = (
  node: ElementNode,
): (typeof STRUCTURE)[string] | undefined =>
  STRUCTURE[node.properties.role ?? node.tagName];

// 0 for an element that isn't a heading
const headingLevel = (type: StructureType | undefined): number =>
  (["H1", "H2", "H3", "H4", "H5", "H6"] satisfies StructureType[]).findIndex(
    (heading) => heading === type,
  ) + 1;

const textOf = (node: Node): string =>
  node.type === "text"
    ? node.text
    : node.type === "image"
      ? (node.properties.alt ?? "")
      : node.children.map(textOf).join("");

// as printed: images by their alt, breaks as spaces, without footnote numbers
const titleOf = (node: hast.ElementContent): string =>
  node.type === "text"
    ? node.value
    : node.type !== "element" || node.properties["dataFootnoteRef"] != null
      ? ""
      : node.tagName === "img"
        ? String(node.properties["alt"] ?? "")
        : node.tagName === "br"
          ? " "
          : node.children.map(titleOf).join("");

const dropUnsupported = (node: mdast.Nodes, file: VFile): undefined => {
  warn(file, `${node.type} node is not supported without plugins.`, node);
};

const fallBackToText = (node: Math | InlineMath, file: VFile): hast.Text => {
  warn(
    file,
    `${node.type} node is not supported without plugins, falling back to text.`,
    node,
  );
  return { type: "text", value: node.value };
};

// laid out with a placeholder, which the page number replaces
const PAGE_PLACEHOLDER = "0000";

// with the entries nested in it
const toTocEntry = (
  slug: string,
  title: string,
  nested: hast.ElementContent[],
): hast.Element => ({
  type: "element",
  tagName: "div",
  properties: { role: TOC_ENTRY_ROLE },
  children: [
    {
      type: "element",
      tagName: "div",
      properties: { className: [TOC_ROW_CLASS], role: "none" },
      children: [
        {
          type: "element",
          tagName: "div",
          properties: {},
          children: [
            {
              type: "element",
              tagName: "a",
              properties: { href: "#" + slug, className: [TOC_LINK_CLASS] },
              children: [{ type: "text", value: title }],
            },
          ],
        },
        {
          type: "element",
          tagName: "div",
          properties: { className: [TOC_PAGE_CLASS], dataPageOf: slug },
          children: [{ type: "text", value: PAGE_PLACEHOLDER }],
        },
      ],
    },
    {
      type: "element",
      tagName: "div",
      properties: { className: [TOC_NESTED_CLASS], role: TOC_ROLE },
      children: nested,
    },
  ],
});

// an empty block where pages break
const toPageBreak = (): hast.Element => ({
  type: "element",
  tagName: "div",
  properties: { className: [PAGE_BREAK_CLASS] },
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

// returns whether a link goes to the top
const resolveLinks = (root: hast.Root): boolean => {
  const ids = new Set<string>();
  const links: [link: hast.Element, href: string, parent: hast.Parents][] = [];
  visit(root, "element", (element, _, parent) => {
    const id = element.properties["id"];
    if (id != null) {
      const key = String(id);
      // an id names its first element; nothing links to a footnote reference
      if (ids.has(key) || element.properties["dataFootnoteRef"] != null) {
        delete element.properties["id"];
      } else {
        ids.add(key);
      }
    }
    const href = element.properties["href"];
    if (
      element.tagName === "a" &&
      typeof href === "string" &&
      href[0] === "#"
    ) {
      links.push([element, href, parent!]);
    }
  });
  let toTop = false;
  for (const [link, href, parent] of links) {
    // HTML's rule: the id as written, then decoded, then `#` and `#top` the
    // top
    const fragment = href.slice(1);
    let decoded = fragment;
    try {
      decoded = decodeURIComponent(fragment);
    } catch {
      // a malformed escape
    }
    const target =
      [fragment, decoded].find((id) => ids.has(id)) ??
      (/^(top)?$/i.test(decoded) ? TOP : undefined);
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
  numbers: readonly TextBox[],
  // the text and x some text boxes are painted with in place of their own
  pageTexts: ReadonlyMap<TextBox, Pick<TextBox, "text" | "x">>,
  images: ReadonlyMap<string, PdfImageData | null>,
  svgFont: (families: string, bold: boolean, italic: boolean) => Font,
): { readonly headings: number[]; readonly hidden: number } => {
  let fill: string | undefined;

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

  // The logical structure, of the tree: an element is made when its first
  // content is painted, which is in reading order.
  const elements = new Map<ElementNode, PDFKit.PDFStructureElement>();
  let notes = 0;
  // the levels of the headings that are in it
  const headings: number[] = [];
  // the images without alt text, which screen readers don't read
  let hidden = 0;
  // of the images and the tables that are on one page
  const bboxes = new Map<
    ElementNode,
    PDFKit.Mixins.StructureElementOptions["bbox"]
  >();
  const getElement = (node: Node): PDFKit.PDFStructureElement => {
    if (node.type === "text") {
      return getElement(node.parent);
    }
    const {
      parent,
      properties: { alt },
    } = node;
    const structure = structureOf(node);
    const container =
      node.properties.className === TASK_CHECKBOX_CLASS
        ? addLabel(itemOf(node))
        : parent && (getGroup(node) ?? getElement(parent));
    // looked up after its container, as a table makes its cells too
    const made = elements.get(node);
    if (made) {
      return made;
    }
    if (!structure) {
      return container!;
    }
    const { type } = structure;
    const level = headingLevel(type);
    if (level) {
      headings.push(level);
    }
    const element = doc.struct(type, {
      alt,
      bbox: bboxes.get(node),
      placement: structure.placement,
      scope: structure.scope,
    });
    elements.set(node, element);
    // a task list, by the class from mdast-util-to-hast, has its own labels
    if (
      structure.attributes &&
      node.properties.className !== "contains-task-list"
    ) {
      element.dictionary.data["A"] = structure.attributes;
    }
    if (type === "Note") {
      // PDF/UA requires it
      element.dictionary.data["ID"] = new String(`note-${notes++}`);
    }
    if (container) {
      container.add(element);
    } else {
      doc.addStructure(element);
    }
    // the rows and cells without content too, which a table has to have
    if (type === "Table") {
      for (const section of elementsOf(node)) {
        // html's rows may be right in it
        for (const row of structureOf(section)?.type === "TR"
          ? [section]
          : elementsOf(section)) {
          row.children.forEach(getElement);
        }
      }
    }
    return element;
  };
  const groups = new Map<ElementNode, PDFKit.PDFStructureElement>();
  const getGroup = (
    node: ElementNode,
  ): PDFKit.PDFStructureElement | undefined => {
    let group = groups.get(node);
    // Tagged PDF has no quote right in a quote
    const structure = structureOf(node);
    const type =
      structure?.type === "BlockQuote" &&
      structureOf(node.parent!)?.type === "BlockQuote"
        ? ("Sect" satisfies StructureType)
        : structure?.group;
    if (!group && type) {
      group = doc.struct(type);
      getElement(node.parent!).add(group);
      groups.set(node, group);
    }
    return group;
  };
  // a marker, or the checkbox of a task, of an item
  const addLabel = (item: ElementNode): PDFKit.PDFStructureElement => {
    const label = doc.struct("Lbl" satisfies StructureType);
    (getGroup(item) ?? getElement(item)).add(label);
    return label;
  };
  // the item a checkbox is in the content of
  const itemOf = (node: ElementNode): ElementNode =>
    structureOf(node)?.type === "LBody" ? node : itemOf(node.parent!);

  // `repeated`: painted again, which isn't content of the document
  const paintBox = (box: Box, offsetY: number, repeated: boolean): void => {
    const y = box.y - offsetY;
    switch (box.type) {
      case "text": {
        // the marker of the item a table is in
        if (repeated && box.node?.type === "block") {
          break;
        }
        const { font, fontSize, color, decorations = [] } = box.format;
        // set only on change, as pdfkit writes it out on every call
        if (color !== fill) {
          fill = color;
          doc.fillColor(...toPdfColor(color));
        }
        if (font.bold) {
          // synthesized bold, stroking glyph outlines
          doc.save();
          doc.strokeColor(...toPdfColor(color)).lineWidth(fontSize / 30);
        }
        doc.font(font.name).fontSize(fontSize);
        const { text, x } = pageTexts.get(box) ?? box;
        const { stretch = 0 } = box;
        const textWidth = doc.widthOfString(text);
        for (const { y: lineY, thickness, color } of decorations) {
          doc
            .save()
            .strokeColor(...toPdfColor(color))
            .lineWidth(thickness)
            .moveTo(x, y + lineY)
            .lineTo(x + textWidth + stretch, y + lineY)
            .stroke()
            .restore();
        }
        // no wrapping nor page breaking by pdfkit
        doc.text(text, x, y, {
          lineBreak: false,
          // a justified space
          horizontalScaling: stretch ? 100 * (1 + stretch / textWidth) : 100,
          stroke: font.bold,
          fill: true,
          oblique: font.italic,
        });
        if (font.bold) {
          doc.restore();
        }
        if (box.spaceX != null) {
          // Tagged PDF separates words by spaces, also where a line ends:
          // one that takes no room
          doc.text(" ", box.spaceX, y, {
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
          // image-size has found the tag
          const svgTag = /<svg\b[^>]*>/.exec(data.data)![0];
          SVGtoPDF(doc, data.data, box.x, y, {
            width: box.width,
            height: box.height,
            preserveAspectRatio:
              /\spreserveAspectRatio\s*=\s*["']([^"']*)["']/.exec(
                svgTag,
              )?.[1] || "xMidYMid meet",
            fontCallback: (families, bold, italic, faux) => {
              const font = svgFont(families, bold, italic);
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
      case "anchor": {
        if (repeated) {
          break;
        }
        const { id, dataTitle: title } = box.node.properties;
        if (id != null) {
          doc.addNamedDestination(id, "XYZ", box.x, y, null);
        }
        if (title) {
          const level = headingLevel(structureOf(box.node)?.type);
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
        if (repeated) {
          break;
        }
        const rect = [box.x, y, box.width, box.height] as const;
        const href = box.link.properties.href!;
        const options = {
          structParent: getElement(box.link),
          // pdfkit writes a String object as text
          Contents: new String(textOf(box.link) || href) as string,
        };
        if (href.startsWith("#")) {
          doc.goTo(...rect, href.slice(1), options);
        } else {
          doc.link(...rect, href, options);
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
          const node =
            child.type === "image" && !child.node.properties.alt
              ? undefined
              : child.node;
          if (node) {
            // pdfkit marks what a function added to an element paints as
            // its content
            if (child.type === "image") {
              const top = child.y - offsetY;
              bboxes.set(child.node, [
                child.x,
                top,
                child.x + child.width,
                top + child.height,
              ]);
            }
            (node.type === "block" ? addLabel(node) : getElement(node)).add(
              () => paintBox(child, offsetY, false),
            );
          } else {
            // not content of the document: a hyphen the layout adds, so that
            // copying joins the word, and an image without a description,
            // which is decoration as in HTML
            if (child.type === "image") {
              hidden++;
            }
            doc.markContent("Artifact");
            paintBox(child, offsetY, false);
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
  ): void => {
    if (width > 0) {
      doc.lineWidth(width).moveTo(x1, y1).lineTo(x2, y2).stroke();
    }
  };

  pages.forEach((slices, i) => {
    if (i > 0) {
      doc.addPage();
      // a new page starts with the default graphics state
      fill = undefined;
    }
    for (const { boxes, frames, offsetY, top, height, repeated } of slices) {
      if (frames.length) {
        doc.markContent("Artifact");
        doc.save();
        doc.rect(0, top, doc.page.width, height).clip();
        for (const box of frames) {
          const { x, width, height, node } = box;
          const y = box.y - offsetY;
          const {
            backgroundColor,
            color,
            borderTopWidth: t = 0,
            borderRightWidth: r = 0,
            borderBottomWidth: b = 0,
            borderLeftWidth: l = 0,
          } = node.style;
          // a table that continues on the next page has no single box
          if (
            structureOf(node)?.type === "Table" &&
            !pages[i + 1]?.some((slice) => slice.frames.includes(box))
          ) {
            bboxes.set(node, [x + l, y, x + width, y + height]);
          }
          if (backgroundColor) {
            doc
              .fillColor(...toPdfColor(backgroundColor))
              .rect(x, y, width, height)
              .fill();
          }
          doc.strokeColor(...toPdfColor(color));
          strokeSide(t, x, y + t / 2, x + width, y + t / 2);
          strokeSide(r, x + width - r / 2, y, x + width - r / 2, y + height);
          strokeSide(b, x, y + height - b / 2, x + width, y + height - b / 2);
          strokeSide(l, x + l / 2, y, x + l / 2, y + height);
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
      paintBox(number, 0, false);
      doc.endMarkedContent();
    }
  });
  return { headings, hidden };
};

// pdfkit reads only hex colors without alpha and color names
const toPdfColor = (
  value: string,
): [color: PDFKit.Mixins.ColorValue, opacity: number] => {
  const color = value.trim().toLowerCase();
  if (color === "transparent") {
    return [[0, 0, 0], 0];
  }
  if (color === "rebeccapurple") {
    // the CSS color pdfkit's names lack
    return [[102, 51, 153], 1];
  }
  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.exec(color)?.[1];
  if (hex) {
    const digits = hex.length <= 4 ? hex.replace(/./g, "$&$&") : hex;
    const [r, g, b, a = 255] = digits.match(/../g)!.map((h) => parseInt(h, 16));
    return [[r!, g!, b!], a / 255];
  }
  const fn = /^(rgb|hsl)a?\((.*)\)$/.exec(color);
  if (fn) {
    const args = fn[2]!.split(/[\s,/]+/).filter(Boolean);
    const parseValue = (v: string | undefined, max: number): number =>
      v == null
        ? max
        : v.endsWith("%")
          ? (parseFloat(v) / 100) * max
          : parseFloat(v);
    const alpha = Math.min(1, Math.max(0, parseValue(args[3], 1)));
    if (fn[1] === "rgb") {
      const [r, g, b] = args.map((v) => parseValue(v, 255));
      return [[r!, g!, b!], alpha];
    }
    // https://www.w3.org/TR/css-color-4/#hsl-to-rgb
    const hue = parseFloat(args[0] ?? "0");
    const saturation = parseValue(args[1], 1);
    const lightness = parseValue(args[2], 1);
    const channel = (n: number): number => {
      const k = (n + hue / 30) % 12;
      const a = saturation * Math.min(lightness, 1 - lightness);
      return (lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
    };
    return [[channel(0), channel(8), channel(4)], alpha];
  }
  return [color, 1];
};
