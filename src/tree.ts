import type * as hast from "hast";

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
  listStyleType?: "none";
  flexDirection?: "row";
  alignItems?: "flex-end";
  breakAfter?: "avoid" | "page";
  flexBasis?: number;
  marginTop?: number;
  marginRight?: number;
  marginBottom?: number;
  marginLeft?: number;
  padding?: number;
  paddingLeft?: number;
  borderTopWidth?: number;
  borderRightWidth?: number;
  borderBottomWidth?: number;
  borderLeftWidth?: number;
}

export type ComputedStyle = Readonly<
  Style & Pick<TextStyle, "font" | "fontSize" | "color">
>;

// the attributes read after the tree is built, as strings
type Attributes = Readonly<
  Partial<
    Record<
      | "id"
      | "role"
      | "className"
      | "href"
      | "src"
      | "alt"
      | "width"
      | "height"
      | "start"
      | "dataTitle"
      | "dataPageOf",
      string
    >
  >
>;

// with the style CSS computes for it
export interface ElementNode {
  readonly type: "block" | "inline" | "image" | "break";
  readonly tagName: string;
  readonly properties: Attributes;
  readonly style: ComputedStyle;
  readonly parent?: ElementNode;
  readonly children: Node[];
}

export interface TextNode {
  readonly type: "text";
  readonly text: string;
  readonly style: ComputedStyle;
  readonly parent: ElementNode;
}

export type Node = ElementNode | TextNode;

export const elementsOf = (node: ElementNode): ElementNode[] =>
  node.children.filter((child) => child.type !== "text");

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
  styleOf: (element: hast.Element, ancestors: readonly hast.Element[]) => Style,
  // later ones win
  textStyles: readonly (readonly [pattern: RegExp, style: Style])[],
): ElementNode => {
  // a space before, which a space collapses into: none at the line's start
  let spaced = true;
  const collapse = (value: string): string => {
    const text = value
      .replace(/[ \t]*[\r\n\f]+[ \t]*/g, "\n")
      .replace(UNSPACED_BREAK, "")
      .replace(/[ \t\n]+/g, " ");
    return spaced && text[0] === " " ? text.slice(1) : text;
  };
  const append = (
    parent: ElementNode,
    content: hast.RootContent,
    ancestors: readonly hast.Element[],
  ): void => {
    if (content.type === "text") {
      const { value } = content;
      const pre = parent.style.whiteSpace === "pre";
      const matches = textStyles.flatMap(([pattern, style]) =>
        Array.from(value.matchAll(pattern), (match) => ({
          start: match.index,
          end: match.index + match[0].length,
          style,
        })),
      );
      const cuts = new Set([0, ...matches.flatMap((m) => [m.start, m.end])]);
      const starts = Array.from(cuts).sort((a, b) => a - b);
      starts.forEach((start, i) => {
        const part = value.slice(start, starts[i + 1]);
        const text = pre ? part : collapse(part);
        if (!text) {
          return;
        }
        parent.children.push({
          type: "text",
          style: computeStyle(
            Object.assign(
              {},
              ...matches
                .filter((m) => m.start <= start && start < m.end)
                .map((m) => m.style),
            ),
            parent.style,
          ),
          parent,
          text,
        });
        spaced = !pre && text.endsWith(" ");
      });
    }
    if (content.type !== "element") {
      return;
    }
    const { tagName, properties, children } = content;
    const style = styleOf(content, ancestors);
    // html's alignment, under the style attribute
    const align = toTextAlign(String(properties["align"]));
    if (align) {
      style.textAlign = align;
    }
    const type = typeOf(content, parent.type);
    const node: ElementNode = {
      type,
      tagName,
      properties: Object.fromEntries(
        Object.entries(properties).flatMap(([name, value]) =>
          value == null ? [] : [[name, String(value)]],
        ),
      ),
      style: computeStyle(
        { ...style, ...parseStyle(String(properties["style"]), parent.style) },
        parent.style,
      ),
      parent,
      children: [],
    };
    switch (type) {
      case "block":
      case "break":
        spaced = true;
        break;
      case "image":
        spaced = false;
        break;
    }
    for (const child of children) {
      append(node, child, [...ancestors, content]);
    }
    if (type === "block") {
      spaced = true;
    }
    parent.children.push(node);
  };
  const root: ElementNode = {
    type: "block",
    tagName: "html",
    properties: {},
    style: rootStyle,
    children: [],
  };
  for (const content of contents) {
    append(root, content, []);
  }
  return root;
};

// with what CSS passes down
const computeStyle = (style: Style, parent: ComputedStyle): ComputedStyle => ({
  ...style,
  font: style.font ?? parent.font,
  fontSize: style.fontSize ?? parent.fontSize,
  color: style.color ?? parent.color,
  bold: style.bold ?? parent.bold,
  italic: style.italic ?? parent.italic,
  whiteSpace: style.whiteSpace ?? parent.whiteSpace,
  textAlign: style.textAlign ?? parent.textAlign,
});

// a line break that isn't a space: between characters of East Asian scripts,
// which use no spaces, or by a zero width space
const EAST_ASIAN =
  "[\\p{scx=Han}\\p{scx=Hiragana}\\p{scx=Katakana}\\p{scx=Bopomofo}\\p{scx=Yi}\\u3000-\\u303F\\uFF00-\\uFFEF]";
const UNSPACED_BREAK = new RegExp(
  `(?<=\\u200B)\\n|\\n(?=\\u200B)|(?<=${EAST_ASIAN})\\n(?=${EAST_ASIAN})`,
  "gu",
);

// none for another value
const toTextAlign = (value: string): TextAlign | undefined =>
  TEXT_ALIGNS.find((align) => align === value.toLowerCase());

// the declarations of a style attribute that are printed
const parseStyle = (css: string, parent: ComputedStyle): Style => {
  const style: Style = {};
  for (const declaration of css.toLowerCase().split(";")) {
    const [name, value = ""] = declaration.split(":").map((s) => s.trim());
    if (!value || /var\(|currentcolor/.test(value)) {
      continue;
    }
    switch (name) {
      case "color":
        style.color = value === "inherit" ? parent.color : value;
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
        style.textAlign = toTextAlign(value) ?? parent.textAlign;
        break;
    }
  }
  return style;
};
