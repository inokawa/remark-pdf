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
const toTag = (
  element: hast.Element,
  { listStyleType }: ComputedStyle,
  parent: Tag,
): Tag => {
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
        ? addTag(type, parent, { alt })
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
                ListNumbering: {
                  none: "None",
                  disc: "Disc",
                  decimal: "Decimal",
                }[listStyleType ?? "none"],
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

// the keywords of CSS it takes

const TEXT_ALIGNS = ["left", "right", "center", "justify", "start"] as const;

const LIST_STYLE_TYPES = ["none", "disc", "decimal"] as const;

const DISPLAYS = [
  "none",
  "inline",
  "block",
  "list-item",
  "table",
  "table-header-group",
  "table-row-group",
  "table-footer-group",
  "table-row",
  "table-cell",
] as const;

const VERTICAL_ALIGNS = [
  "baseline",
  "super",
  "sub",
  "top",
  "middle",
  "bottom",
] as const;

const BREAKS = ["auto", "avoid", "page"] as const;

const MARGIN_TRIMS: ReadonlyMap<string, Style["marginTrim"]> = new Map([
  ["none", []],
  ["block", ["Top", "Bottom"]],
  ["block-start", ["Top"]],
  ["block-end", ["Bottom"]],
]);

export const SIDES = ["Top", "Right", "Bottom", "Left"] as const;

export type Side = (typeof SIDES)[number];

// in the terms of CSS
export interface Style extends Partial<Omit<TextStyle, "fontSize">> {
  fontSize?: number | `${number}em`;
  backgroundColor?: string;
  letterSpacing?: number;
  whiteSpace?: "normal" | "pre";
  textAlign?: (typeof TEXT_ALIGNS)[number];
  listStyleType?: (typeof LIST_STYLE_TYPES)[number];
  display?: (typeof DISPLAYS)[number];
  // to the bottom of the page: https://drafts.csswg.org/css-gcpm-3/#footnotes
  float?: "footnote";
  verticalAlign?: (typeof VERTICAL_ALIGNS)[number];
  breakBefore?: (typeof BREAKS)[number];
  breakAfter?: (typeof BREAKS)[number];
  width?: number | `${number}%`;
  height?: number;
  marginTop?: number | "auto";
  marginRight?: number | "auto";
  marginBottom?: number | "auto";
  marginLeft?: number | "auto";
  // whose edges drop the margins of its children
  marginTrim?: readonly ("Top" | "Bottom")[];
  // "discard": none above it at the top of a page after a page break, or a cell
  marginBreak?: "auto" | "discard";
  padding?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  borderTopWidth?: number;
  borderRightWidth?: number;
  borderBottomWidth?: number;
  borderLeftWidth?: number;
  borderTopColor?: Color;
  borderRightColor?: Color;
  borderBottomColor?: Color;
  borderLeftColor?: Color;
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
  Omit<Style, "fontSize" | "color" | "backgroundColor"> &
    Pick<TextStyle, "font" | "fontSize"> & {
      color: Color;
      backgroundColor?: Color;
    }
>;

// the attributes read after the tree is built, as strings
type Attributes = Readonly<
  Partial<Record<"id" | "href" | "src" | "start" | `data${string}`, string>>
>;

// with the style CSS computes for it, and the tag its content is in
export interface ElementNode {
  type: "block" | "inline" | "image" | "break" | "float";
  readonly tagName: string;
  readonly properties: Attributes;
  style: ComputedStyle;
  readonly tag: Tag;
  parent?: ElementNode;
  // of a list item
  readonly marker?: TextNode | ElementNode;
  readonly children: Node[];
}

export interface TextNode {
  readonly type: "text";
  readonly text: string;
  readonly style: ComputedStyle;
  readonly tag: Tag;
  parent: ElementNode;
}

export type Node = ElementNode | TextNode;

// The styled tree of the elements, with white space collapsed as CSS does
// https://www.w3.org/TR/css-text-3/#white-space-processing
export const buildTree = (
  contents: readonly hast.RootContent[],
  rootStyle: ComputedStyle,
  resolveFont: (families: string) => string,
  styles: Styles,
  // later ones win
  textStyles: readonly (readonly [pattern: RegExp, style: Style])[],
): ElementNode => {
  // with what CSS passes down, also in place of an invalid color
  const computeStyle = (
    style: Style,
    parent: ComputedStyle,
  ): ComputedStyle => ({
    ...style,
    display: style.display ?? "inline",
    font: style.font != null ? resolveFont(style.font) : parent.font,
    fontSize: toFontSize(style.fontSize, parent),
    color: (style.color != null && toColor(style.color)) || parent.color,
    backgroundColor:
      style.backgroundColor != null
        ? toColor(style.backgroundColor)
        : undefined,
    letterSpacing: style.letterSpacing ?? parent.letterSpacing,
    bold: style.bold ?? parent.bold,
    italic: style.italic ?? parent.italic,
    whiteSpace: style.whiteSpace ?? parent.whiteSpace,
    textAlign: style.textAlign ?? parent.textAlign,
    listStyleType: style.listStyleType ?? parent.listStyleType,
  });
  const toAnonymousBlock = (
    parent: ElementNode,
    children: Node[],
    style: Style,
  ): ElementNode => ({
    type: "block",
    tagName: "div",
    properties: {},
    style: computeStyle({ display: "block", ...style }, parent.style),
    tag: parent.tag,
    parent,
    children,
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
    const { display, listStyleType, fontSize } = style;
    if (display !== "list-item") {
      return;
    }
    // those with an image are counted too, as CSS does; a list has a start
    // only when it isn't 1
    const number = numbers.get(list) ?? Number(list.properties.start ?? 1);
    numbers.set(list, number + 1);
    if (listStyleType === "none") {
      return;
    }
    const ordered = listStyleType === "decimal";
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
    // what is not collapsed stands as a character
    const sources = line.map((node) =>
      node.type === "text" && node.style.whiteSpace !== "pre"
        ? node.text
        : "\ufffc",
    );
    const collapsed = markWhiteSpace(sources.join(""));
    let end = 0;
    for (const [i, node] of line.entries()) {
      const from = end;
      end += sources[i]!.length;
      if (node.type !== "text") {
        continue;
      }
      const value =
        node.style.whiteSpace === "pre"
          ? node.text
          : collapsed.slice(from, end).replaceAll("\0", "");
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
  // the children that are, or aren't, parts of some kinds of a table, in boxes
  const wrap = (
    node: ElementNode,
    display: Style["display"],
    isKind: (display: Style["display"]) => boolean,
    isOf: boolean,
  ): void => {
    const boxes = new Set<ElementNode>();
    let box: ElementNode | undefined;
    const children = node.children.map((child) => {
      // outside the rows of a table
      const isCaption = child.type !== "text" && child.tagName === "caption";
      if (
        (child.type === "block" && isKind(child.style.display)) !== isOf ||
        isCaption
      ) {
        box = undefined;
        return child;
      }
      box ??= toAnonymousBlock(node, [], { display });
      box.children.push(child);
      child.parent = box;
      boxes.add(box);
      return box;
    });
    node.children.splice(0, Infinity, ...new Set(children));
    boxes.forEach(fixTable);
  };
  // the boxes CSS makes around parts of a table for it to be of groups of rows
  // of cells, and its borders
  // https://www.w3.org/TR/CSS22/tables.html#anonymous-boxes
  const fixTable = (node: ElementNode): void => {
    const { display } = node.style;
    if (display !== "table" && !isTablePart(display)) {
      wrap(node, "table-row", isCell, true);
      wrap(node, "table", isTablePart, true);
      return;
    }
    const shown = node.children.filter(
      (child) => child.type !== "text" || /\S/.test(child.text),
    );
    node.children.splice(0, Infinity, ...shown);
    if (display === "table") {
      wrap(node, "table-row", isTablePart, false);
    } else if (display === "table-row") {
      wrap(node, "table-cell", isCell, false);
    } else {
      wrap(node, "table-row", (display) => display === "table-row", false);
    }
    passBorders(node);
  };
  // the boxes of CSS: lines, of which white space is collapsed, and tables
  const normalize = (node: ElementNode): void => {
    const { type, children } = node;
    if (type !== "inline") {
      endLine();
    }
    for (const child of [...children]) {
      if (child.type === "text" || child.type === "image") {
        line.push(child);
      } else if (child.type === "float") {
        // out of the line it is in
        const outer = line;
        line = [];
        normalize(child);
        line = outer;
      } else {
        normalize(child);
      }
    }
    if (type !== "inline") {
      endLine();
    }
    fixTable(node);
  };
  const append = (
    parent: ElementNode,
    content: hast.RootContent,
    ancestors: readonly hast.Element[],
  ): void => {
    if (content.type === "text") {
      const { style, tag } = parent;
      parent.children.push({
        type: "text",
        text: content.value,
        style,
        tag,
        parent,
      });
    }
    if (content.type !== "element") {
      return;
    }
    const { tagName, properties, children } = content;
    // a footnote is in nothing its call is in
    const isFloat = !!content.data?.style?.float;
    const outer = isFloat ? root : parent;
    const path = isFloat ? [] : ancestors;
    const rule = Object.hasOwn(styles, tagName) && styles[tagName];
    const base: Style = {
      ...(typeof rule === "function" ? rule(content, path) : rule),
      ...content.data?.style,
    };
    // html's alignment, under the style attribute
    const align = oneOf(TEXT_ALIGNS, (properties["align"] ?? "").toLowerCase());
    if (align) {
      base.textAlign = align;
    }
    const isImage = tagName === "img";
    if (isImage) {
      // html's size: in CSS px, which are 0.75pt, or a percentage of the
      // width, a height having none as its block's is auto
      const [, width, percent] =
        DIMENSION.exec(String(properties["width"])) ?? [];
      if (width) {
        base.width = percent ? `${Number(width)}%` : Number(width) * 0.75;
      }
      const [, height, auto] =
        DIMENSION.exec(String(properties["height"])) ?? [];
      if (height && !auto) {
        base.height = Number(height) * 0.75;
      }
    }
    const style: Style = {
      ...base,
      ...parseStyle(
        properties["style"] ?? "",
        toFontSize(base.fontSize, outer.style),
        outer.style.fontSize,
      ),
    };
    // as HTML's 0 is not for the reader
    if (
      isImage &&
      (parseFloat(String(style.width)) === 0 || style.height === 0)
    ) {
      return;
    }
    if (isImage && style.display?.startsWith("table")) {
      // https://www.w3.org/TR/css-display-3/#layout-specific-display
      style.display = style.display === "table" ? "block" : "inline";
    }
    const computed = computeStyle(dropInapplicable(style), outer.style);
    const tag = toTag(content, computed, outer.tag);
    const node: ElementNode = {
      type: isImage
        ? "image"
        : tagName === "br"
          ? "break"
          : isFloat
            ? "float"
            : computed.display === "inline"
              ? "inline"
              : "block",
      tagName,
      properties: Object.fromEntries(
        Object.entries(properties).flatMap(([name, value]) =>
          value == null ? [] : [[name, String(value)]],
        ),
      ),
      style: computed,
      tag,
      parent,
      marker: isImage ? undefined : toMarker(content, computed, tag, parent),
      children: [],
    };
    for (const child of children) {
      append(node, child, [...path, content]);
    }
    // a block breaks the inline elements around it, which are blocks then
    if (
      node.type === "inline" &&
      node.children.some((child) => child.type === "block")
    ) {
      node.type = "block";
    }
    if (isImage && /^(block|list-item)$/.test(computed.display!)) {
      const {
        marginTop,
        marginRight,
        marginBottom,
        marginLeft,
        breakBefore,
        breakAfter,
        ...imageStyle
      } = computed;
      // a line of it alone, as high as it, with its margins
      parent.children.push(
        toAnonymousBlock(parent, [{ ...node, style: imageStyle }], {
          fontSize: 0,
          textAlign:
            marginLeft !== "auto"
              ? "left"
              : marginRight === "auto"
                ? "center"
                : "right",
          marginTop,
          marginRight,
          marginBottom,
          marginLeft,
          breakBefore,
          breakAfter,
        }),
      );
    } else {
      parent.children.push(node);
    }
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
  normalize(root);
  return root;
};

export const blocksIn = (node: ElementNode): ElementNode[] =>
  node.children.filter((child): child is ElementNode => child.type === "block");

// the cells of each row
export const rowsOf = (node: ElementNode): ElementNode[][] =>
  node.style.display === "table-row"
    ? [blocksIn(node)]
    : blocksIn(node).flatMap(rowsOf);

const isCell = (display: Style["display"]): boolean => display === "table-cell";

// a row or a group of them
const isTablePart = (display: Style["display"]): boolean =>
  !!display?.startsWith("table-") && !isCell(display);

// without what CSS doesn't apply to the parts of a table, nor, as their borders
// collapse, to the table
// https://www.w3.org/TR/CSS22/box.html
const dropInapplicable = (style: Style): Style => {
  const { display } = style;
  const isPart = isTablePart(display);
  const names = [
    ...(isPart || isCell(display) ? SIDES.map((side) => `margin${side}`) : []),
    ...(isPart || display === "table"
      ? ["padding", ...SIDES.map((side) => `padding${side}`)]
      : []),
    ...(isPart ? ["width"] : []),
    // which CSS leaves open
    ...(isPart && display !== "table-row" ? ["height"] : []),
  ];
  return {
    ...style,
    ...Object.fromEntries(names.map((name) => [name, undefined])),
  };
};

// the borders of a table, a group or a row are those of the cells along them,
// unless the cell's is as wide
// https://www.w3.org/TR/CSS22/tables.html#border-conflict-resolution
const passBorders = (node: ElementNode): void => {
  const rows = rowsOf(node);
  if (!rows.length && node.style.display === "table") {
    return;
  }
  const edges = {
    Top: rows[0] ?? [],
    Right: rows.flatMap((cells) => cells.slice(-1)),
    Bottom: rows.at(-1) ?? [],
    Left: rows.flatMap((cells) => cells.slice(0, 1)),
  };
  for (const side of SIDES) {
    const width = `border${side}Width` as const;
    const { style } = node;
    if (!style[width]) {
      continue;
    }
    for (const cell of edges[side]) {
      if (style[width] > (cell.style[width] ?? 0)) {
        cell.style = {
          ...cell.style,
          [width]: style[width],
          [`border${side}Color`]: style[`border${side}Color`] ?? style.color,
        };
      }
    }
    node.style = { ...style, [width]: undefined };
  }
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

const oneOf = <T extends string>(
  keywords: readonly T[],
  value: string,
): T | undefined => keywords.find((keyword) => keyword === value);

const toFontSize = (
  fontSize: Style["fontSize"] = "1em",
  parent: ComputedStyle,
): number =>
  typeof fontSize === "string"
    ? parseFloat(fontSize) * parent.fontSize
    : fontSize;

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
  if (Number(number) === 0) {
    return 0;
  }
  const scale = unit === "em" ? fontSize : UNITS.get(unit);
  return number && scale ? Number(number) * scale : undefined;
};

const BORDER_WIDTHS: ReadonlyMap<string, number> = new Map([
  ["thin", 0.75],
  ["medium", 2.25],
  ["thick", 3.75],
]);

// all printed solid
const BORDER_STYLE = /^(solid|dashed|dotted|double|groove|ridge|inset|outset)$/;

// the declarations of a style attribute that are printed, undefined for the
// parent's
const parseStyle = (
  css: string,
  fontSize: number,
  parentFontSize: number,
): Style => {
  const style: Style = {};
  const declarations = css.toLowerCase();
  const set = <K extends keyof Style>(
    key: K,
    value: Style[K] | undefined,
  ): void => {
    if (value !== undefined) {
      style[key] = value;
    }
  };
  // read first, as the em of the others is of it
  for (const [, size = ""] of declarations.matchAll(
    /(?:^|;)\s*font-size\s*:([^;!]*)/g,
  )) {
    const length = toLength(
      size.trim().replace(/^([\d.]+)%$/, (_, percent) => `${percent / 100}em`),
      parentFontSize,
    );
    if (length != null) {
      style.fontSize = fontSize = length;
    }
  }
  for (const declaration of declarations.split(";")) {
    const [name, value = ""] = declaration
      .replace(/!\s*important\s*$/, "")
      .split(":")
      .map((s) => s.trim());
    if (!value || value.includes("var(") || value === "currentcolor") {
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
        if (value === "inherit") {
          style.textAlign = undefined;
        }
        set("textAlign", oneOf(TEXT_ALIGNS, value));
        break;
      case "white-space":
        set(
          "whiteSpace",
          value === "pre-wrap" ? "pre" : oneOf(["normal", "pre"], value),
        );
        break;
      case "display":
        set("display", oneOf(DISPLAYS, value));
        break;
      case "list-style":
      case "list-style-type":
        set(
          "listStyleType",
          LIST_STYLE_TYPES.find((type) => value.split(/\s+/).includes(type)),
        );
        break;
      case "break-before":
      case "page-break-before":
      case "break-after":
      case "page-break-after":
        set(
          name.endsWith("before") ? "breakBefore" : "breakAfter",
          value === "always" ? "page" : oneOf(BREAKS, value),
        );
        break;
      case "font-family":
        style.font = value;
        break;
      case "letter-spacing":
        set("letterSpacing", toLength(value, fontSize));
        break;
      case "vertical-align":
        set("verticalAlign", oneOf(VERTICAL_ALIGNS, value));
        break;
      case "width":
      case "height": {
        const length = toLength(value, fontSize);
        if (value === "auto" || (name === "height" && value.endsWith("%"))) {
          style[name] = undefined;
        } else if (name === "width" && /^[\d.]+%$/.test(value)) {
          style.width = `${parseFloat(value)}%`;
        } else if (length != null) {
          style[name] = length;
        }
        break;
      }
      case "border":
      case "border-top":
      case "border-right":
      case "border-bottom":
      case "border-left": {
        const parts = value.match(/[^\s(]+(\([^)]*\))?/g) ?? [];
        const lengths = parts.map(
          (part) => BORDER_WIDTHS.get(part) ?? toLength(part, fontSize),
        );
        const color = parts.find(
          (part, i) =>
            lengths[i] == null &&
            !BORDER_STYLE.test(part) &&
            part !== "currentcolor",
        );
        const width = parts.some((part) => BORDER_STYLE.test(part))
          ? (lengths.find((length) => length != null) ??
            BORDER_WIDTHS.get("medium"))
          : 0;
        const borderColor = color ? toColor(color) : undefined;
        for (const side of SIDES) {
          if (name === "border" || name === `border-${side.toLowerCase()}`) {
            style[`border${side}Width`] = width;
            style[`border${side}Color`] = borderColor;
          }
        }
        break;
      }
      case "margin":
      case "margin-top":
      case "margin-right":
      case "margin-bottom":
      case "margin-left":
      case "padding":
      case "padding-top":
      case "padding-right":
      case "padding-bottom":
      case "padding-left": {
        const [box, only] = name.split("-") as ["margin" | "padding", string?];
        const lengths = value
          .split(/\s+/)
          .map((v) =>
            box === "margin" && v === "auto" ? v : toLength(v, fontSize),
          );
        if (lengths.length > (only ? 1 : 4) || lengths.includes(undefined)) {
          break;
        }
        const [top, right = top, bottom = top, left = right] = lengths;
        for (const [i, length] of [top, right, bottom, left].entries()) {
          const side = SIDES[i]!;
          if (!only || only === side.toLowerCase()) {
            // a padding has no "auto"
            style[`${box}${side}`] = length as number;
          }
        }
        if (style.marginTop != null) {
          // one that is written is kept, for the layout of cover pages
          style.marginBreak = "auto";
        }
        break;
      }
      case "margin-trim":
        set("marginTrim", MARGIN_TRIMS.get(value));
        break;
    }
  }
  return style;
};

const declaredIn = ({ properties }: hast.Element): Style =>
  parseStyle(properties["style"] ?? "", 0, 0);

export const isHidden = (element: hast.Element): boolean =>
  declaredIn(element).display === "none";

export const hasBorder = (element: hast.Element): boolean => {
  const style = declaredIn(element);
  return SIDES.some((side) => style[`border${side}Width`] != null);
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
