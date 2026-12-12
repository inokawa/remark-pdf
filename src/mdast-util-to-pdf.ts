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
import {
  defaultHTMLElementModels,
  Document,
  Element,
  HTMLContentModel,
  Text,
  TRenderEngine,
  type StylesConfig,
  type TNode,
} from "@native-html/transient-render-engine";
import { imageSize } from "image-size";
import { definitions } from "mdast-util-definitions";
import { CONTINUE, SKIP, visit } from "unist-util-visit";
import { toString } from "mdast-util-to-string";
import type { InlineMath, Math } from "mdast-util-math";
import GithubSlugger from "github-slugger";
import { create as openFont } from "fontkit";
import { toArrayBuffer, warn, type ToPngFn } from "./utils.js";
import {
  BLOCK_CLASS,
  FOOTNOTE_REFERENCE_ROLE,
  FOOTNOTE_ROLE,
  INLINE_CODE_CLASS,
  MATH_ROLE,
  TASK_CHECKBOX_CLASS,
  TEXT_STYLE_CLASS,
  TOC_CAPTION_ROLE,
  TOC_ENTRY_CLASS,
  TOC_NESTED_CLASS,
  TOC_ENTRY_ROLE,
  TASK_LIST_ROLE,
  TOC_LINK_CLASS,
  TOC_PAGE_CLASS,
  TOC_ROLE,
  TOC_TEXT_CLASS,
  TOC_CAPTION_CLASS,
} from "./styles.js";
import {
  layout,
  paginate,
  type Box,
  type TextBox,
  type Font,
  type Page,
  type Style,
} from "./layout.js";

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
  readonly "line-through": number;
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

interface TextStyle {
  fontSize: number;
  font: string;
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
}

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

type MdastNode<T extends KnownNodeType> = Extract<
  mdast.RootContent,
  { type: T }
>;

export type Context = Readonly<{
  render: (nodes: readonly mdast.RootContent[]) => hast.ElementContent[];
}>;

export type NodeBuilder<T extends KnownNodeType> = (
  node: MdastNode<T>,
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
  node?: mdast.Nodes,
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

const loadImages = async (
  urls: ReadonlyMap<string, mdast.Nodes>,
  images: Map<string, PdfImageData | null>,
  file: VFile,
  { load = loadWithFetch, toPng }: ImageOptions,
): Promise<void> => {
  await Promise.all(
    Array.from(urls, async ([url, node]) => {
      if (images.has(url)) {
        return;
      }
      let data: ArrayBuffer;
      try {
        data = toArrayBuffer(await load(url, file));
      } catch (e) {
        warn(file, `Failed to load image: ${url} ${e}`, node);
        return;
      }
      const image = await readImage(data, toPng, url, file, node);
      if (!image) {
        return;
      }
      // Plugins may have set this url while loading.
      if (!images.has(url)) {
        images.set(url, image);
      }
    }),
  );
};

const PDF_A_STANDARDS = ["PDF/A-2a", "PDF/A-3a"] as const;

type PdfAStandard = (typeof PDF_A_STANDARDS)[number];

export type PdfStandard = PdfAStandard | "PDF/UA-1";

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
  const urls = new Map<string, mdast.Nodes>();
  const slugger = new GithubSlugger();
  const slugs = new Map<mdast.Heading, string>();
  visit(root, (node) => {
    switch (node.type) {
      case "heading":
        // Like GitHub, slug the rendered text; without one, a name no slug has
        slugs.set(
          node,
          slugger.slug(
            toString(node, { includeHtml: false, includeImageAlt: false }),
          ) || `#heading-${slugs.size}`,
        );
        break;
      case "image":
        urls.set(node.url, node);
        break;
      case "imageReference":
        urls.set(definition(node.identifier)!.url, node);
        break;
      case "html":
        new Parser({
          onopentag: (name, { src }) => {
            if (name === "img" && src) {
              urls.set(src, node);
            }
          },
        }).end(node.value);
        break;
    }
  });

  const imageOptions = image === true ? {} : image || undefined;
  const images = new Map<string, PdfImageData | null>();
  const [pluginBuilders] = await Promise.all([
    Promise.all(
      plugins.map((p) =>
        p({
          root,
          file,
          images,
          readImage: (data, name) =>
            readImage(toArrayBuffer(data), imageOptions?.toPng, name, file),
        }),
      ),
    ),
    // Images set by plugins take precedence.
    imageOptions && loadImages(urls, images, file, imageOptions),
  ]);
  const hastRoot = toHast(root, {
    allowDangerousHtml: true,
    handlers: composeHandlers(pluginBuilders, {
      heading: (state, node: mdast.Heading) => {
        const element = defaultHandlers.heading(state, node);
        element.properties["id"] = slugs.get(node);
        return element;
      },
      // images are keyed by their urls as written, which mdast-util-to-hast
      // percent-encodes
      image: (state, node: mdast.Image) => {
        if (!images.get(node.url)) {
          return altText(state, node);
        }
        const element = defaultHandlers.image(state, node);
        element.properties["src"] = node.url;
        return element;
      },
      imageReference: (state, node: mdast.ImageReference) => {
        const { url } = definition(node.identifier)!;
        if (!images.get(url)) {
          return altText(state, node);
        }
        const element = defaultHandlers.imageReference(
          state,
          node,
        ) as hast.Element;
        element.properties["src"] = url;
        return element;
      },
      // code outside a code block, which TRE's selectors can't tell apart
      inlineCode: (state, node: mdast.InlineCode) => {
        const element = defaultHandlers.inlineCode(state, node);
        element.properties["className"] = [INLINE_CODE_CLASS];
        return element;
      },
      // its checkboxes label its items
      list: (state, node: mdast.List) => {
        const element = defaultHandlers.list(state, node);
        if (node.children.some((item) => item.checked != null)) {
          element.properties["role"] = TASK_LIST_ROLE;
        }
        return element;
      },
      footnoteReference: (state, node: mdast.FootnoteReference) => {
        const element = defaultHandlers.footnoteReference(state, node);
        element.properties["role"] = FOOTNOTE_REFERENCE_ROLE;
        return element;
      },
      math: (_, node: Math) => toRawBlock(fallBackToText(node, file)),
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
    // the tables whose first row, which has their top edge, has ended
    const continued = new Set<hast.Element | undefined>();
    const tableOf = () => stack.findLast((e) => e.tagName === "table");
    const parser = new Parser({
      onopentag(name, { class: _, id, role, align, style, ...properties }) {
        stack.push({
          type: "element",
          tagName: HTML_ELEMENTS.get(name) ?? "span",
          properties: {
            ...properties,
            align: align || (name === "center" ? name : undefined),
            className:
              name === "code" && !stack.some((e) => e.tagName === "pre")
                ? [INLINE_CODE_CLASS]
                : undefined,
            style:
              (name === "td" || name === "th"
                ? `border-top-width: ${continued.has(tableOf()) ? 0 : 1}px;`
                : "") + (style?.match(HTML_STYLES)?.join(";") ?? ""),
          },
          children: [],
        });
      },
      ontext(value) {
        append({ type: "text", value });
      },
      onclosetag(name) {
        const element = stack.pop()!;
        if (name === "tr") {
          continued.add(tableOf());
        }
        const { src, alt = "" } = element.properties;
        append(
          name === "img" && !images.get(String(src))
            ? { type: "text", value: String(alt) }
            : element,
        );
      },
    });
    for (const child of children) {
      if (child.type === "raw") {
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
    if (DROPPED_CONTENT.includes(tagName)) {
      return SKIP;
    }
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
        properties: { className: [TOC_CAPTION_CLASS], role: TOC_CAPTION_ROLE },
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
        "line-through": -font.xHeight / 2000,
        thickness: 0.05,
      },
    ]),
  );
  const faceOf = (name: string): FaceMetrics => {
    let face = faces.get(name);
    if (!face) {
      const file = fontFiles.get(name)!;
      const font = openFont(new Uint8Array(file));
      const em = font.unitsPerEm;
      const thickness = font.underlineThickness / em;
      const strike =
        font["OS/2"]?.yStrikeoutPosition ?? (font.ascent + font.descent) / 2;
      face = {
        descent: -font.descent / em,
        // the font's are the tops of the lines
        underline: -font.underlinePosition / em + thickness / 2,
        "line-through": -strike / em + thickness / 2,
        thickness,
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

  const toStyle = (option: Readonly<Partial<TextStyle>>): Style => {
    const css: Style = {};
    // a font not registered is inherited from the parent
    if (option.font != null && fontMap.has(option.font))
      css.fontFamily = option.font;
    if (option.fontSize != null) css.fontSize = option.fontSize;
    if (option.color != null) css.color = option.color;
    if (option.bold != null) css.fontWeight = option.bold ? "bold" : "normal";
    if (option.italic != null)
      css.fontStyle = option.italic ? "italic" : "normal";
    if (option.underline != null || option.strike != null) {
      css.textDecorationLine =
        option.underline && option.strike
          ? "underline line-through"
          : option.underline
            ? "underline"
            : option.strike
              ? "line-through"
              : "none";
    }
    return css;
  };

  const cellStyle: Style = {
    flexGrow: 1,
    flexBasis: 0,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    paddingTop: 2,
    paddingRight: 2,
    paddingBottom: 2,
    paddingLeft: 2,
  };
  const blockSpacing: Style = { marginBottom: spacing };
  // the first font, unless the default style has one registered
  const rootStyle = {
    fontFamily: defaultFontName,
    ...toStyle({ ...defaultStyle, fontSize: baseFontSize, color: baseColor }),
  };
  const tree = new TRenderEngine({
    // TRE's types of styles come from a package that package.json overrides
    // with an empty one: the styles are typed as remark-pdf's own
    stylesConfig: {
      enableUserAgentStyles: false,
      baseStyle: rootStyle,
      tagsStyles: {
        p: blockSpacing,
        em: { fontStyle: "italic" },
        strong: { fontWeight: "bold" },
        del: { textDecorationLine: "line-through" },
        h1: { ...toStyle({ fontSize: 24, ...style.head1 }), ...blockSpacing },
        h2: { ...toStyle({ fontSize: 22, ...style.head2 }), ...blockSpacing },
        h3: { ...toStyle({ fontSize: 20, ...style.head3 }), ...blockSpacing },
        h4: { ...toStyle({ fontSize: 18, ...style.head4 }), ...blockSpacing },
        h5: { ...toStyle({ fontSize: 16, ...style.head5 }), ...blockSpacing },
        h6: { ...toStyle({ fontSize: 14, ...style.head6 }), ...blockSpacing },
        a: toStyle({ color: "#0000FF", underline: true, ...style.link }),
        pre: {
          ...toStyle({ color: "#333", ...style.code }),
          whiteSpace: "pre",
          ...blockSpacing,
        },
        blockquote: toStyle(style.blockquote ?? {}),
        // the top edge is the header cells', which goes with the header row
        // to its page: a table continued on a page has none there
        table: { borderLeftWidth: 1, ...blockSpacing },
        tr: { flexDirection: "row" },
        td: cellStyle,
        th: { ...cellStyle, borderTopWidth: 1 },
        hr: {
          borderTopWidth: 1,
          marginTop: baseFontSize / 2,
          marginBottom: baseFontSize / 2,
        },
        // a padding the layout widens to fit the markers
        ul: {
          listStyleType: "disc",
          paddingLeft: baseFontSize * 2,
          ...blockSpacing,
        },
        ol: {
          listStyleType: "decimal",
          paddingLeft: baseFontSize * 2,
          ...blockSpacing,
        },
        // the decorations of html
        b: { fontWeight: "bold" },
        i: { fontStyle: "italic" },
        s: { textDecorationLine: "line-through" },
        strike: { textDecorationLine: "line-through" },
        u: { textDecorationLine: "underline" },
        ins: { textDecorationLine: "underline" },
      } satisfies Record<string, Style>,
      classesStyles: {
        [BLOCK_CLASS]: blockSpacing,
        [INLINE_CODE_CLASS]: toStyle({ color: "#333", ...style.inlineCode }),
        [TASK_CHECKBOX_CLASS]: {
          // placed where the bullet would be, with a space after it
          marginLeft: -1.25 * baseFontSize,
          marginRight: 0.25 * baseFontSize,
        },
        // from mdast-util-to-hast; a task's checkbox replaces its bullet
        "task-list-item": { listStyleType: "none" },
        // a table of contents, as printed ones: titles, indented by level,
        // and their page numbers at the right
        [TOC_CAPTION_CLASS]: {
          ...toStyle({ fontSize: baseFontSize * 1.5, bold: true }),
          marginBottom: baseFontSize,
        },
        [TOC_ENTRY_CLASS]: {
          flexDirection: "row",
          // the number on the last line of its title
          alignItems: "flex-end",
          marginBottom: baseFontSize / 4,
        },
        [TOC_NESTED_CLASS]: { paddingLeft: baseFontSize },
        [TOC_TEXT_CLASS]: { flexGrow: 1 },
        [TOC_LINK_CLASS]: toStyle({ color: baseColor, underline: false }),
        [TOC_PAGE_CLASS]: { flexBasis: baseFontSize * 3, textAlign: "right" },
        ...Object.fromEntries(
          textStyle.map(([, s], i): [string, Style] => [
            TEXT_STYLE_CLASS(i),
            toStyle(s),
          ]),
        ),
      } satisfies Record<string, Style>,
    } as unknown as StylesConfig,
    // TRE would split font names on commas and take quotes out of them
    cssProcessorConfig: { skipFontFamilyValidation: true },
    removeLineBreaksAroundEastAsianDiscardSet: true,
    // images in inline flow instead of hoisted out of phrasing
    // https://github.com/meliorence/react-native-render-html/issues/593, as
    // text that isn't void: TRE drops the space after a void text, as after <br>
    customizeHTMLModels: (models) => ({
      ...models,
      img: models.img.extend({
        contentModel: HTMLContentModel.textual,
        isVoid: false,
      }),
    }),
  }).buildTTreeFromDoc(
    new Document(
      toDom(
        hastRoot.children,
        textStyle.map(
          ([{ source, flags }]) =>
            new RegExp(source, flags.includes("g") ? flags : flags + "g"),
        ),
      ),
    ),
  );

  const resolveFont = (name: string, bold: boolean, italic: boolean): Font => {
    const family = fontMap.get(name)!;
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
  // every node inherits a registered font from the base style
  const fontOf = ({ fontFamily, fontWeight, fontStyle }: Style): Font =>
    resolveFont(
      fontFamily!,
      fontWeight === "bold" || Number(fontWeight) >= 600,
      fontStyle === "italic",
    );
  const metrics = (font: Font, fontSize: number) => {
    doc.font(font.name).fontSize(fontSize);
    const face = faceOf(font.name);
    const descent = face.descent * fontSize;
    return {
      ascent: doc.currentLineHeight() - descent,
      descent,
      lineHeight: doc.currentLineHeight(true),
      underline: face.underline * fontSize,
      "line-through": face["line-through"] * fontSize,
      thickness: face.thickness * fontSize,
    };
  };
  // as low as the text of its item
  const { descent } = metrics(fontOf(rootStyle), baseFontSize);
  images.set(CHECKBOX, {
    type: "svg",
    width: baseFontSize,
    height: baseFontSize,
    descent,
    data: checkboxSvg(false, baseColor),
  });
  images.set(CHECKED_CHECKBOX, {
    type: "svg",
    width: baseFontSize,
    height: baseFontSize,
    descent,
    data: checkboxSvg(true, baseColor),
  });
  const textWidth = (text: string, font: Font, fontSize: number): number =>
    doc.font(font.name).fontSize(fontSize).widthOfString(text);

  const { width, height, margins } = doc.page;
  // the number of a page, centered in the bottom margin
  let toPageNumber: ((page: number) => TextBox) | undefined;
  if (pageNumbers) {
    const font = fontOf(rootStyle);
    const { ascent, descent } = metrics(font, baseFontSize);
    const top = height - (margins.bottom + ascent + descent) / 2;
    toPageNumber = (page) => {
      const text = String(page);
      return {
        type: "text",
        x: (width - textWidth(text, font, baseFontSize)) / 2,
        y: top,
        text,
        format: {
          font,
          fontSize: baseFontSize,
          color: baseColor,
        },
      };
    };
  }
  const contentHeight = height - margins.top - margins.bottom;

  const keepWithNext = (node: TNode): boolean =>
    headingLevel(structureOf(node)?.type) > 0;
  const flow = layout(
    tree,
    margins.left,
    width - margins.left - margins.right,
    contentHeight,
    {
      // the elements links and the outline go to
      isAnchor: (node) =>
        !!(node.attributes["dataId"] || node.attributes["dataTitle"]),
      font: fontOf,
      metrics,
      textWidth,
      imageSize: (src) => images.get(src)!,
      keepWithNext,
    },
  );

  const pages = paginate(
    flow,
    contentHeight,
    margins.top,
    (node) => node.attributes["dataPageBreak"] != null,
    keepWithNext,
  );
  // the table of contents' page numbers, in place of their placeholders
  const pageTexts = new Map<TextBox, Pick<TextBox, "text" | "x">>();
  if (toc) {
    const pageOfId = new Map<string, number>();
    const placeholders: { box: TextBox; id: string }[] = [];
    const collect = (box: Box, page: number): void => {
      if (box.type === "anchor") {
        const id = box.node.attributes["dataId"];
        if (id != null) {
          pageOfId.set(id, page);
        }
      } else if (box.type === "text") {
        const id = box.node?.parent?.attributes["dataPageOf"];
        if (id != null) {
          placeholders.push({ box, id });
        }
      } else if (box.type === "block" || box.type === "line") {
        for (const child of box.children) {
          collect(child, page);
        }
      }
    };
    pages.forEach((slices, i) => {
      for (const { boxes } of slices) {
        for (const box of boxes) {
          collect(box, i + 1);
        }
      }
    });
    for (const { box, id } of placeholders) {
      const { font, fontSize } = box.format;
      // right-aligned as the placeholder
      const text = String(pageOfId.get(id) ?? "");
      pageTexts.set(box, {
        text,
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
    toPageNumber,
    pageTexts,
    images,
    // the first font of an svg text's font-family list that is in fonts, or
    // else the default font, which svg-to-pdfkit would replace with a
    // standard font
    (families, bold, italic) =>
      resolveFont(
        families
          .split(",")
          .map((f) => f.trim().replace(/^(["'])(.*)\1$/, "$2"))
          .find((f) => fontMap.has(f)) ?? defaultFontName,
        bold,
        italic,
      ),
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

// the styles of html that are read
const HTML_STYLES =
  /(?<![\w-])(color|background-color|font-weight|font-style|text-decoration|text-align)\s*:[^;]*/gi;

// those whose content TRE drops
const DROPPED_CONTENT: readonly string[] = ["script", "style", "svg"];

// the elements TRE lays out, and those it has to drop the content of
const HTML_ELEMENTS: ReadonlyMap<string, string> = new Map([
  ...Object.values(defaultHTMLElementModels)
    .filter((model) => model.contentModel !== HTMLContentModel.none)
    .map(({ tagName }): [string, string] => [tagName, tagName]),
  ...DROPPED_CONTENT.map((tagName): [string, string] => [tagName, tagName]),
  // the blocks TRE has no model for, and the inline element it has a block for
  ["details", "div"],
  ["summary", "div"],
  ["center", "div"],
  ["picture", "span"],
]);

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
  [TASK_LIST_ROLE]: { type: "L" },
};

// by its role, or else its tag as HTML gives each a role
const structureOf = (node: TNode): (typeof STRUCTURE)[string] | undefined => {
  const role = node.attributes["role"] ?? node.tagName;
  return role == null ? undefined : STRUCTURE[role];
};

// 0 for an element that isn't a heading
const headingLevel = (type: StructureType | undefined): number =>
  (["H1", "H2", "H3", "H4", "H5", "H6"] satisfies StructureType[]).findIndex(
    (heading) => heading === type,
  ) + 1;

const textOf = (node: TNode): string =>
  node.type === "text"
    ? node.tagName === "img"
      ? (node.attributes["alt"] ?? "")
      : node.data
    : node.children.map(textOf).join("");

// as printed: images by their alt, breaks as spaces, without footnote numbers
const titleOf = (node: hast.ElementContent): string =>
  node.type === "text"
    ? node.value
    : node.type !== "element" ||
        DROPPED_CONTENT.includes(node.tagName) ||
        node.properties["dataFootnoteRef"] != null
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

const altText = (
  state: State,
  node: mdast.Image | mdast.ImageReference,
): hast.Text | undefined => {
  if (!node.alt) {
    return undefined;
  }
  const text: hast.Text = { type: "text", value: node.alt };
  // text of the markdown, which textStyle applies to
  state.patch(node, text);
  return text;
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
      properties: { className: [TOC_ENTRY_CLASS], role: "none" },
      children: [
        {
          type: "element",
          tagName: "div",
          properties: { className: [TOC_TEXT_CLASS] },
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
  properties: { dataPageBreak: true },
  children: [],
});

// fallback text that is a block: not a p, which a tight list item unwraps
const toRawBlock = (text: hast.Text): hast.Element => ({
  type: "element",
  tagName: "div",
  properties: { className: [BLOCK_CLASS], style: "white-space: pre" },
  children: [text],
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
  visit(root, "element", (element, index, parent) => {
    // printed footnotes need no links back, whose "↩" standard fonts lack
    if (element.properties["dataFootnoteBackref"] != null) {
      parent!.children.splice(index!, 1);
      return [SKIP, index!];
    }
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
    return;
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

// `patterns`: those of textStyle, global for matchAll
const toDom = (
  children: readonly hast.RootContent[],
  patterns: readonly RegExp[],
  parent?: hast.Element,
): (Element | Text)[] => {
  const results: (Element | Text)[] = [];
  children.forEach((child, i) => {
    switch (child.type) {
      case "text": {
        const { value, position } = child;
        // textStyle only on markdown text; a checkbox's space is its margin
        const previous = children[i - 1];
        if (position || /\S/.test(value)) {
          const matches: {
            readonly start: number;
            readonly end: number;
            readonly index: number;
          }[] = [];
          const bounds = new Set([0, value.length]);
          patterns.forEach((re, index) => {
            for (const m of value.matchAll(re)) {
              if (m[0]) {
                const start = m.index;
                const end = start + m[0].length;
                matches.push({ start, end, index });
                bounds.add(start);
                bounds.add(end);
              }
            }
          });
          const cuts = Array.from(bounds).sort((a, b) => a - b);
          for (let k = 1; k < cuts.length; k++) {
            const start = cuts[k - 1]!;
            const end = cuts[k]!;
            let node: Element | Text = new Text(value.slice(start, end));
            // later patterns nest inside and win; matchAll never overlaps
            for (let j = matches.length - 1; j >= 0; j--) {
              const m = matches[j]!;
              if (m.start <= start && end <= m.end) {
                node = new Element(
                  "span",
                  { class: TEXT_STYLE_CLASS(m.index) },
                  [node],
                );
              }
            }
            results.push(node);
          }
        } else if (
          previous?.type !== "element" ||
          previous.tagName !== "input"
        ) {
          results.push(new Text(value));
        }
        break;
      }
      case "element": {
        const { tagName, properties } = child;
        const attrs: Record<string, string> = {};
        for (const [key, value] of Object.entries(properties)) {
          if (value != null && key !== "className") {
            // TRE looks up styles by id in a plain object, which has "constructor"
            attrs[key === "id" ? "dataId" : key] = String(value);
          }
        }
        const { align } = properties;
        if (typeof align === "string") {
          attrs["style"] = `text-align: ${align};${attrs["style"] ?? ""}`;
        }
        switch (tagName) {
          // a task's checkbox as an image: TRE has no model for input
          // https://github.com/meliorence/react-native-render-html/issues/609
          case "input":
            results.push(
              new Element(
                "img",
                properties["checked"]
                  ? {
                      src: CHECKED_CHECKBOX,
                      alt: "checked",
                      class: TASK_CHECKBOX_CLASS,
                    }
                  : {
                      src: CHECKBOX,
                      alt: "unchecked",
                      class: TASK_CHECKBOX_CLASS,
                    },
              ),
            );
            return;
          case "ul":
          case "ol":
            if (
              parent?.tagName === "li" &&
              child === parent.children.findLast((c) => c.type === "element")
            ) {
              // no gap after a list ending an item; TRE has no :last-child
              attrs["style"] = `margin-bottom: 0;${attrs["style"] ?? ""}`;
            }
            break;
        }
        if (Array.isArray(properties["className"])) {
          attrs["class"] = properties["className"].join(" ");
        }
        results.push(
          new Element(tagName, attrs, toDom(child.children, patterns, child)),
        );
        break;
      }
    }
  });
  return results;
};

const paintPages = (
  doc: PDFKit.PDFDocument,
  pages: readonly Page[],
  toPageNumber: ((page: number) => TextBox) | undefined,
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

  // The logical structure, of TRE's tree: an element is made when its first
  // content is painted, which is in reading order.
  const elements = new Map<TNode, PDFKit.PDFStructureElement>();
  let notes = 0;
  // the levels of the headings that are in it
  const headings: number[] = [];
  // the images without alt text, which screen readers don't read
  let hidden = 0;
  // of the images and the tables that are on one page
  const bboxes = new Map<
    TNode,
    PDFKit.Mixins.StructureElementOptions["bbox"]
  >();
  const getElement = (node: TNode): PDFKit.PDFStructureElement => {
    const { parent } = node;
    const structure = structureOf(node);
    const container =
      node.attributes["class"] === TASK_CHECKBOX_CLASS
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
      alt: node.attributes["alt"],
      bbox: bboxes.get(node),
      placement: structure.placement,
      scope: structure.scope,
    });
    elements.set(node, element);
    // a task list has its own labels
    if (structure.attributes) {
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
      for (const section of node.children) {
        // html's rows may be right in it
        for (const row of structureOf(section)?.type === "TR"
          ? [section]
          : section.children) {
          row.children.forEach(getElement);
        }
      }
    }
    return element;
  };
  const groups = new Map<TNode, PDFKit.PDFStructureElement>();
  const getGroup = (node: TNode): PDFKit.PDFStructureElement | undefined => {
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
  const addLabel = (item: TNode): PDFKit.PDFStructureElement => {
    const label = doc.struct("Lbl" satisfies StructureType);
    (getGroup(item) ?? getElement(item)).add(label);
    return label;
  };
  // the item a checkbox is in the content of
  const itemOf = (node: TNode): TNode =>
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
        const data = images.get(box.src)!;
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
        const { dataId: id, dataTitle: title } = box.node.attributes;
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
        const href = box.link.attributes["href"]!;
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
          const { node } = child;
          if (node && (child.type === "text" || node.attributes["alt"])) {
            // pdfkit marks what a function added to an element paints as
            // its content
            if (child.type === "image") {
              const top = child.y - offsetY;
              bboxes.set(node, [
                child.x,
                top,
                child.x + child.width,
                top + child.height,
              ]);
            }
            (node.type === "text" ? getElement(node) : addLabel(node)).add(() =>
              paintBox(child, offsetY, false),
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
    color: string,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ): void => {
    if (width > 0) {
      doc
        .lineWidth(width)
        .strokeColor(...toPdfColor(color))
        .moveTo(x1, y1)
        .lineTo(x2, y2)
        .stroke();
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
          const { x, width, height, frame, node } = box;
          const y = box.y - offsetY;
          const {
            background,
            widths: [t, r, b, l],
            colors: [ct, cr, cb, cl],
          } = frame;
          // a table that continues on the next page has no single box
          if (
            structureOf(node)?.type === "Table" &&
            !pages[i + 1]?.some((slice) => slice.frames.includes(box))
          ) {
            bboxes.set(node, [x + l, y, x + width, y + height]);
          }
          if (background) {
            doc
              .fillColor(...toPdfColor(background))
              .rect(x, y, width, height)
              .fill();
          }
          strokeSide(t, ct, x, y + t / 2, x + width, y + t / 2);
          strokeSide(
            r,
            cr,
            x + width - r / 2,
            y,
            x + width - r / 2,
            y + height,
          );
          strokeSide(
            b,
            cb,
            x,
            y + height - b / 2,
            x + width,
            y + height - b / 2,
          );
          strokeSide(l, cl, x + l / 2, y, x + l / 2, y + height);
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
    if (toPageNumber) {
      doc.markContent("Artifact", { type: "Pagination", attached: ["Bottom"] });
      paintBox(toPageNumber(i + 1), 0, false);
      doc.endMarkedContent();
    }
  });
  return { headings, hidden };
};

// pdfkit reads only hex colors without alpha and color names
const toPdfColor = (
  color: string,
): [color: PDFKit.Mixins.ColorValue, opacity: number] => {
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
