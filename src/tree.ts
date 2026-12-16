import type * as hast from "hast";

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

declare module "hast" {
  interface ElementData {
    // in place of its tag's, null for none
    structure?: StructureType | null;
    // the image that is a list item's marker, in place of a bullet or number
    marker?: { readonly src: string; readonly alt: string };
    // over its tag's
    style?: Style;
  }
}

// an element of the logical structure of the PDF
export interface Tag {
  // an artifact isn't in the structure
  readonly type: StructureType | "Artifact";
  readonly parent?: Tag;
  readonly children: Tag[];
  readonly alt?: string;
  // those pdfkit has no options for
  readonly attributes?: Readonly<Record<string, string>>;
}

const addTag = (
  type: StructureType,
  parent: Tag,
  options?: Pick<Tag, "alt" | "attributes">,
): Tag => {
  const tag: Tag = { type, parent, children: [], ...options };
  parent.children.push(tag);
  return tag;
};

// the structure type of a tag, unless the element has its own
const STRUCTURE_TYPES: ReadonlyMap<string, StructureType> = new Map([
  ["p", "P"],
  ["pre", "P"],
  ["figure", "P"],
  ["div", "P"],
  ["center", "P"],
  ["details", "P"],
  ["summary", "P"],
  ["code", "Code"],
  ["h1", "H1"],
  ["h2", "H2"],
  ["h3", "H3"],
  ["h4", "H4"],
  ["h5", "H5"],
  ["h6", "H6"],
  ["blockquote", "BlockQuote"],
  ["ul", "L"],
  ["ol", "L"],
  ["li", "LBody"],
  ["table", "Table"],
  ["caption", "Caption"],
  ["tr", "TR"],
  ["th", "TH"],
  ["td", "TD"],
  ["del", "Span"],
  ["a", "Link"],
  ["img", "Figure"],
]);

// the tag the content of an element is in: the parent's, unless it has its own
const toTag = (element: hast.Element, parent: Tag): Tag => {
  const { tagName, properties, data } = element;
  const type =
    data?.structure !== undefined
      ? data.structure
      : STRUCTURE_TYPES.get(tagName);
  if (!type) {
    return parent;
  }
  switch (type) {
    case "LBody":
      return addTag(type, addTag("LI", parent));
    case "BlockQuote":
      // Tagged PDF has no quote right in a quote
      return addTag(
        type,
        parent.type === type ? addTag("Sect", parent) : parent,
      );
    case "Figure":
    case "Formula": {
      // an image without a description is decoration, as in HTML
      const alt = properties["alt"];
      return alt
        ? addTag(type, parent, { alt: String(alt) })
        : { type: "Artifact", children: [] };
    }
    case "L":
      return addTag(type, parent, {
        // a task list, by the class from mdast-util-to-hast, has its own labels
        attributes:
          String(properties["className"]) === "contains-task-list"
            ? undefined
            : {
                O: "List",
                ListNumbering: tagName === "ol" ? "Decimal" : "Disc",
              },
      });
    case "Span":
      return addTag(type, parent, {
        attributes: { O: "Layout", TextDecorationType: "LineThrough" },
      });
    default:
      return addTag(type, parent);
  }
};

export interface TextStyle {
  fontSize: number;
  font: string;
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
}

const TEXT_ALIGNS = ["left", "right", "center", "justify", "start"] as const;

type TextAlign = (typeof TEXT_ALIGNS)[number];

// in the terms of CSS
export interface Style extends Partial<TextStyle> {
  backgroundColor?: string;
  whiteSpace?: "pre";
  textAlign?: TextAlign;
  // of a table and its parts
  display?: "table" | "table-header-group" | "table-row";
  // of a cell in its row, or of a superscript or subscript
  verticalAlign?: "bottom" | "super" | "sub";
  breakAfter?: "avoid" | "page";
  // of an image or a cell
  width?: number | `${number}%`;
  height?: number;
  marginTop?: number;
  marginRight?: number;
  marginBottom?: number;
  marginLeft?: number;
  padding?: number;
  // over the padding
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  borderTopWidth?: number;
  borderRightWidth?: number;
  borderBottomWidth?: number;
  borderLeftWidth?: number;
}

export type StyleOf = (
  element: hast.Element,
  ancestors: readonly hast.Element[],
) => Style;

// as a style sheet, by tag name
export type Styles = Readonly<Record<string, Style | StyleOf>>;

// red, green and blue up to 255, or a name
export type Color = readonly [
  color: [red: number, green: number, blue: number] | string,
  opacity: number,
];

export type ComputedStyle = Readonly<
  Omit<Style, "color" | "backgroundColor"> &
    Pick<TextStyle, "font" | "fontSize"> & {
      color: Color;
      backgroundColor?: Color;
    }
>;

// the attributes read after the tree is built, as strings
type Attributes = Readonly<
  Partial<
    Record<"id" | "href" | "src" | "alt" | "start" | `data${string}`, string>
  >
>;

// with the style CSS computes for it, and the tag its content is in
export interface ElementNode {
  readonly type: "block" | "inline" | "image" | "break";
  readonly tagName: string;
  readonly properties: Attributes;
  readonly style: ComputedStyle;
  readonly tag: Tag;
  readonly parent?: ElementNode;
  // of a list item
  readonly marker?: TextNode | ElementNode;
  readonly children: Node[];
}

export interface TextNode {
  readonly type: "text";
  readonly text: string;
  readonly style: ComputedStyle;
  readonly tag: Tag;
  readonly parent: ElementNode;
}

export type Node = ElementNode | TextNode;

// how an element is laid out, by HTML's phrasing content
// https://html.spec.whatwg.org/multipage/dom.html#phrasing-content
const typeOf = (
  { tagName, children }: hast.Element,
  parent?: ElementNode["type"],
): ElementNode["type"] => {
  switch (tagName) {
    case "br":
      return "break";
    case "img":
      return "image";
    case "address":
    case "article":
    case "aside":
    case "blockquote":
    case "body":
    case "center":
    case "dd":
    case "details":
    case "div":
    case "dl":
    case "dt":
    case "figcaption":
    case "figure":
    case "footer":
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6":
    case "header":
    case "hgroup":
    case "hr":
    case "li":
    case "main":
    case "menu":
    case "nav":
    case "ol":
    case "p":
    case "pre":
    case "section":
    case "summary":
    case "table":
    case "tbody":
    case "td":
    case "tfoot":
    case "th":
    case "thead":
    case "tr":
    case "ul":
      return "block";
    default:
      // a block breaks the inline elements around it, which are blocks then
      return parent !== "inline" &&
        children.some((c) => c.type === "element" && typeOf(c) === "block")
        ? "block"
        : "inline";
  }
};

// The styled tree of the elements, with white space collapsed as CSS does
// https://www.w3.org/TR/css-text-3/#white-space-processing
export const buildTree = (
  contents: readonly hast.RootContent[],
  rootStyle: ComputedStyle,
  hasFont: (font: string) => boolean,
  styles: Styles,
  // later ones win
  textStyles: readonly (readonly [pattern: RegExp, style: Style])[],
): ElementNode => {
  // with what CSS passes down, also in place of a font not registered and of
  // an invalid color
  const computeStyle = (
    style: Style,
    parent: ComputedStyle,
  ): ComputedStyle => ({
    ...style,
    font: style.font != null && hasFont(style.font) ? style.font : parent.font,
    fontSize: style.fontSize ?? parent.fontSize,
    color: (style.color != null && toColor(style.color)) || parent.color,
    backgroundColor:
      style.backgroundColor != null
        ? toColor(style.backgroundColor)
        : undefined,
    bold: style.bold ?? parent.bold,
    italic: style.italic ?? parent.italic,
    whiteSpace: style.whiteSpace ?? parent.whiteSpace,
    textAlign: style.textAlign ?? parent.textAlign,
  });
  // the texts and images of a line, as white space collapses across elements
  let line: Node[] = [];
  // of the next item of each list
  const numbers = new Map<ElementNode, number>();
  const toMarker = (
    item: hast.Element,
    style: ComputedStyle,
    tag: Tag,
    list: ElementNode,
  ): ElementNode["marker"] => {
    const ordered = list.tagName === "ol";
    if (item.tagName !== "li" || !(ordered || list.tagName === "ul")) {
      return;
    }
    // those with an image are counted too, as CSS does; a list has a start
    // only when it isn't 1
    const number = numbers.get(list) ?? Number(list.properties.start ?? 1);
    numbers.set(list, number + 1);
    const { fontSize } = style;
    // beside the body of its item, or in its note
    const label = addTag("Lbl", tag.type === "LBody" ? tag.parent! : tag);
    const image = item.data?.marker;
    if (image) {
      return {
        type: "image",
        tagName: "img",
        properties: image,
        style: { ...style, marginRight: fontSize / 4 },
        tag: addTag("Figure", label, { alt: image.alt }),
        parent: list,
        children: [],
      };
    }
    return {
      type: "text",
      text: ordered ? `${number}. ` : "\u2022",
      // a bullet is set off by half an em, as in LaTeX and Typst, to center it
      // about where a number is
      style: { ...style, marginRight: ordered ? 0 : fontSize / 2 },
      tag: label,
      parent: list,
    };
  };
  const endLine = (): void => {
    const source = line
      .map((node) => (node.type === "text" ? node.text : "\ufffc"))
      .join("");
    const pre = line[0]?.parent!.style.whiteSpace === "pre";
    const collapsed = pre ? source : markWhiteSpace(source);
    let end = 0;
    for (const node of line) {
      const from = end;
      if (node.type !== "text") {
        end++;
        continue;
      }
      end += node.text.length;
      const value = collapsed.slice(from, end).replaceAll("\0", "");
      const matches = textStyles.flatMap(([pattern, style]) =>
        Array.from(value.matchAll(pattern), (match) => ({
          start: match.index,
          end: match.index + match[0].length,
          style,
        })),
      );
      const cuts = new Set([0, ...matches.flatMap((m) => [m.start, m.end])]);
      const starts = Array.from(cuts).sort((a, b) => a - b);
      // a node per style
      const texts = starts.flatMap((start, i) => {
        const text = value.slice(start, starts[i + 1]);
        const style = Object.assign(
          {},
          ...matches
            .filter((m) => m.start <= start && start < m.end)
            .map((m) => m.style),
        );
        return text
          ? { ...node, text, style: computeStyle(style, node.style) }
          : [];
      });
      const { children } = node.parent;
      children.splice(children.indexOf(node), 1, ...texts);
    }
    line = [];
  };
  const append = (
    parent: ElementNode,
    content: hast.RootContent,
    ancestors: readonly hast.Element[],
  ): void => {
    if (content.type === "text") {
      const { style, tag } = parent;
      const text: TextNode = {
        type: "text",
        text: content.value,
        style,
        tag,
        parent,
      };
      parent.children.push(text);
      line.push(text);
    }
    if (content.type !== "element") {
      return;
    }
    const { tagName, properties, children } = content;
    const rule = Object.hasOwn(styles, tagName) && styles[tagName];
    const style: Style = {
      ...(typeof rule === "function" ? rule(content, ancestors) : rule),
      ...content.data?.style,
    };
    // html's alignment, under the style attribute
    const align = toTextAlign(String(properties["align"]));
    if (align) {
      style.textAlign = align;
    }
    const type = typeOf(content, parent.type);
    if (type === "image") {
      // html's size: in CSS px, which are 0.75pt, or a percentage of the
      // width, a height having none as its block's is auto
      const [, width, percent] =
        DIMENSION.exec(String(properties["width"])) ?? [];
      if (width) {
        style.width = percent ? `${Number(width)}%` : Number(width) * 0.75;
      }
      const [, height, auto] =
        DIMENSION.exec(String(properties["height"])) ?? [];
      if (height && !auto) {
        style.height = Number(height) * 0.75;
      }
      // as HTML's 0 is not for the reader
      if (Number(width) === 0 || style.height === 0) {
        return;
      }
    }
    const computed = computeStyle(
      {
        ...style,
        ...parseStyle(
          String(properties["style"]),
          style.fontSize ?? parent.style.fontSize,
        ),
      },
      parent.style,
    );
    const tag = toTag(content, parent.tag);
    const node: ElementNode = {
      type,
      tagName,
      properties: Object.fromEntries(
        Object.entries(properties).flatMap(([name, value]) =>
          value == null ? [] : [[name, String(value)]],
        ),
      ),
      style: computed,
      tag,
      parent,
      marker: toMarker(content, computed, tag, parent),
      children: [],
    };
    if (type === "image") {
      line.push(node);
    } else if (type !== "inline") {
      endLine();
    }
    const path = [...ancestors, content];
    for (const child of children) {
      append(node, child, path);
    }
    if (type === "block") {
      endLine();
    }
    if (computed.display === "table-row") {
      // what isn't a block is in a cell with what is next to it, as in CSS
      const cells: Node[] = [];
      let cell: ElementNode | undefined;
      for (const child of node.children) {
        if (child.type === "block") {
          cell = undefined;
          cells.push(child);
        } else if (cell) {
          cell.children.push(child);
        } else {
          cell = {
            type: "block",
            tagName: "div",
            properties: {},
            style: computeStyle({}, computed),
            tag,
            parent: node,
            children: [child],
          };
          cells.push(cell);
        }
      }
      node.children.splice(0, Infinity, ...cells);
    }
    parent.children.push(node);
  };
  const root: ElementNode = {
    type: "block",
    tagName: "html",
    properties: {},
    style: rootStyle,
    tag: { type: "Document", children: [] },
    children: [],
  };
  for (const content of contents) {
    append(root, content, []);
  }
  endLine();
  return root;
};

// a line break that isn't a space: between characters of East Asian scripts,
// which use no spaces, or by a zero width space
const EAST_ASIAN =
  "[\\p{scx=Han}\\p{scx=Hiragana}\\p{scx=Katakana}\\p{scx=Bopomofo}\\p{scx=Yi}\\u3000-\\u303F\\uFF00-\\uFFEF]";
const UNSPACED_BREAK = new RegExp(
  `(?<=\\u200B)\\n|\\n(?=\\0*\\u200B)|(?<=${EAST_ASIAN})\\n(?=\\0*${EAST_ASIAN})`,
  "gu",
);

// the white space of a line collapsed as CSS does, as long as it was, with
// NULs, which HTML and markdown have none of, for what is removed
const markWhiteSpace = (value: string): string =>
  value
    .replace(/[ \t\r\n\f]+/g, (run) =>
      (/[\r\n\f]/.test(run) ? "\n" : " ").padEnd(run.length, "\0"),
    )
    .replace(UNSPACED_BREAK, "\0")
    .replace(/^[ \n]/, "\0")
    .replaceAll("\n", " ");

export const collapseWhiteSpace = (value: string): string =>
  markWhiteSpace(value).replaceAll("\0", "");

// HTML's rules for parsing dimension values: a number, a percentage if "%"
// follows, ignoring anything else after it
// https://html.spec.whatwg.org/multipage/common-microsyntaxes.html#rules-for-parsing-dimension-values
const DIMENSION = /^[\t\n\f\r ]*(\d+(?:\.\d+)?)(%)?/;

// none for another value
const toTextAlign = (value: string): TextAlign | undefined =>
  TEXT_ALIGNS.find((align) => align === value.toLowerCase());

// in pt
const UNITS: ReadonlyMap<string, number> = new Map([
  ["px", 0.75],
  ["pt", 1],
  ["in", 72],
  ["cm", 72 / 2.54],
  ["mm", 72 / 25.4],
]);

// none for another value, such as a percentage or a negative length
const toLength = (value: string, fontSize: number): number | undefined => {
  const [, number, unit = ""] =
    /^\+?(\d+\.?\d*|\.\d+)([a-z]*)$/.exec(value) ?? [];
  if (Number(number) === 0 || value === "auto") {
    return 0;
  }
  const scale = unit === "em" ? fontSize : UNITS.get(unit);
  return number && scale ? Number(number) * scale : undefined;
};

// the declarations of a style attribute that are printed, undefined for the
// parent's
const parseStyle = (css: string, fontSize: number): Style => {
  const style: Style = {};
  for (const declaration of css.toLowerCase().split(";")) {
    const [name, value = ""] = declaration
      .replace(/!\s*important\s*$/, "")
      .split(":")
      .map((s) => s.trim());
    if (!value || /var\(|currentcolor/.test(value)) {
      continue;
    }
    switch (name) {
      case "color":
        style.color = value === "inherit" ? undefined : value;
        break;
      case "background-color":
        style.backgroundColor = value === "inherit" ? undefined : value;
        break;
      case "font-weight":
        style.bold = /^(bold|bolder|[6-9]00)$/.test(value);
        break;
      case "font-style":
        style.italic = /^(italic|oblique)/.test(value);
        break;
      case "text-decoration":
        style.underline = value.includes("underline");
        style.strike = value.includes("line-through");
        break;
      case "text-align":
        if (value === "inherit" || toTextAlign(value)) {
          style.textAlign = toTextAlign(value);
        }
        break;
      case "margin":
      case "padding": {
        const lengths = value.split(/\s+/).map((v) => toLength(v, fontSize));
        if (lengths.length <= 4 && !lengths.includes(undefined)) {
          const [top, right = top, bottom = top, left = right] = lengths;
          style[`${name}Top`] = top;
          style[`${name}Right`] = right;
          style[`${name}Bottom`] = bottom;
          style[`${name}Left`] = left;
        }
        break;
      }
      case "margin-top":
      case "margin-right":
      case "margin-bottom":
      case "margin-left":
      case "padding-top":
      case "padding-right":
      case "padding-bottom":
      case "padding-left": {
        const length = toLength(value, fontSize);
        if (length != null) {
          const [box, side] = name.split("-") as [
            "margin" | "padding",
            "top" | "right" | "bottom" | "left",
          ];
          style[
            `${box}${(side[0]!.toUpperCase() + side.slice(1)) as Capitalize<typeof side>}`
          ] = length;
        }
        break;
      }
    }
  }
  return style;
};

// pdfkit reads only hex colors without alpha and color names; none for a
// color that isn't one
export const toColor = (value: string): Color | undefined => {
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
    const [first = "", second = "", third = "", last = "1"] = fn[2]!
      .split(/[\s,/]+/)
      .filter(Boolean);
    const toNumber = (
      value: string,
      max: number,
      percent = value.endsWith("%"),
    ): number => {
      const number = parseFloat(value);
      return Math.min(
        max,
        Math.max(0, percent ? (number / 100) * max : number),
      );
    };
    const alpha = toNumber(last, 1);
    let rgb: [number, number, number];
    if (fn[1] === "rgb") {
      rgb = [toNumber(first, 255), toNumber(second, 255), toNumber(third, 255)];
    } else {
      // https://www.w3.org/TR/css-color-4/#hsl-to-rgb
      const hue = parseFloat(first);
      const saturation = toNumber(second, 1, true);
      const lightness = toNumber(third, 1, true);
      const channel = (n: number): number => {
        const k = (n + hue / 30) % 12;
        const a = saturation * Math.min(lightness, 1 - lightness);
        return (lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
      };
      rgb = [channel(0), channel(8), channel(4)];
    }
    return [...rgb, alpha].some(Number.isNaN) ? undefined : [rgb, alpha];
  }
  return [color, 1];
};
