import { LineBreaker } from "linebreak";
import bidiFactory from "bidi-js";
import type { TNode } from "@native-html/transient-render-engine";

// https://github.com/native-html/render/blob/main/packages/css-processor/src/makepropertiesValidators.ts
export interface Style {
  fontFamily?: string;
  fontSize?: number;
  fontWeight?:
    | "normal"
    | "bold"
    | "100"
    | "200"
    | "300"
    | "400"
    | "500"
    | "600"
    | "700"
    | "800"
    | "900";
  fontStyle?: "normal" | "italic";
  color?: string;
  whiteSpace?: "normal" | "pre";
  textAlign?: "auto" | "left" | "right" | "center" | "justify";
  textDecorationLine?:
    "none" | "underline" | "line-through" | "underline line-through";
  listStyleType?: "disc" | "decimal" | "none" | (string & {});
  flexDirection?: "row" | "column" | "row-reverse" | "column-reverse";
  flexGrow?: number;
  flexBasis?: number;
  marginTop?: number;
  marginRight?: number;
  marginBottom?: number;
  marginLeft?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  borderTopWidth?: number;
  borderRightWidth?: number;
  borderBottomWidth?: number;
  borderLeftWidth?: number;
  borderTopColor?: string;
  borderRightColor?: string;
  borderBottomColor?: string;
  borderLeftColor?: string;
  backgroundColor?: string;
}

type ComputedStyle = Style & { readonly fontSize: number };

// getNativeStyles of a block lacks the text styles it passes down
const computedStyleOf = (node: TNode): ComputedStyle => {
  const styles = node.styles;
  return {
    ...styles.nativeTextFlow,
    ...styles.webTextFlow,
    ...styles.nativeBlockFlow,
    ...styles.nativeTextRet,
    ...styles.nativeBlockRet,
    ...styles.webBlockRet,
  } as ComputedStyle;
};

type ColorProp =
  | "color"
  | "borderTopColor"
  | "borderRightColor"
  | "borderBottomColor"
  | "borderLeftColor"
  | "backgroundColor";

const colorOf = (
  node: TNode,
  prop: ColorProp,
  style = computedStyleOf(node),
): string => {
  // a border without a color has that of its element's text, as in CSS
  const value = style[prop]?.trim().toLowerCase() ?? "currentcolor";
  if (value === "currentcolor" && prop !== "color") {
    return colorOf(node, "color", style);
  }
  if (value === "currentcolor" || value === "inherit") {
    return node.parent ? colorOf(node.parent, prop) : "black";
  }
  return value;
};

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

type Sides<T> = readonly [top: T, right: T, bottom: T, left: T];

interface Frame {
  readonly background: string | undefined;
  readonly widths: Sides<number>;
  readonly colors: Sides<string>;
}

interface BlockBox extends Rect {
  readonly type: "block";
  // a row stretches its items to its height
  height: number;
  readonly children: readonly FlowBox[];
  readonly frame?: Frame;
  readonly row: boolean;
  readonly node: TNode;
}

type FramedBox = BlockBox & { readonly frame: Frame };

// `bold` and `italic` are synthesized, as the face lacks them
export interface Font {
  readonly name: string;
  readonly bold: boolean;
  readonly italic: boolean;
}

interface TextFormat {
  readonly font: Font;
  readonly fontSize: number;
  readonly color: string;
  readonly decorations: readonly ("underline" | "line-through")[];
}

// the height of a text or an image and the part of it below the baseline of
// its line
interface Metrics {
  readonly height: number;
  readonly descent: number;
}

const ascentOf = ({ height, descent }: Metrics): number => height - descent;

interface TextBox extends Pick<Rect, "x" | "y"> {
  readonly type: "text";
  readonly text: string;
  readonly format: TextFormat;
  // the text node it prints, or the item it marks; none for a hyphen the
  // layout adds
  readonly node?: TNode;
}

interface ImageBox extends Rect {
  readonly type: "image";
  readonly src: string;
  readonly node: TNode;
}

// where an element starts, which links can go to
interface AnchorBox extends Pick<Rect, "x" | "y" | "height"> {
  readonly type: "anchor";
  readonly node: TNode;
}

// a run of a link in a line
interface LinkBox extends Rect {
  readonly type: "link";
  readonly link: TNode;
}

type LineChild = TextBox | ImageBox | AnchorBox | LinkBox;

interface LineBox extends Pick<Rect, "y" | "height"> {
  readonly type: "line";
  readonly children: readonly LineChild[];
}

type FlowBox = BlockBox | LineBox;

export type Box = FlowBox | LineChild;

interface Marker extends Metrics {
  readonly item: TNode;
  readonly text: string;
  readonly format: TextFormat;
  readonly x: number;
  readonly lineHeight: number;
}

interface LayoutOptions {
  readonly isAnchor: (node: TNode) => boolean;
  readonly font: (style: Style) => Font;
  // with the font's line gap, which textHeight is without
  readonly lineHeight: (font: Font, fontSize: number) => number;
  readonly textHeight: (font: Font, fontSize: number) => number;
  // the part of textHeight below the baseline
  readonly descent: (font: Font, fontSize: number) => number;
  readonly textWidth: (text: string, font: Font, fontSize: number) => number;
  readonly imageSize: (src: string) => {
    readonly width: number;
    readonly height: number;
  };
  readonly maxImageHeight: number;
}

// of the font size around a superscript or subscript
const SCRIPT_SIZE = 0.7;
const SUB_DROP = 1 / 6;

export const layoutBlock = (
  root: TNode,
  x: number,
  width: number,
  opts: LayoutOptions,
): BlockBox => {
  // what the first line laid out takes, leaving none: the markers of the
  // items and the anchors of the elements it starts
  let leadMarkers: Marker[] = [];
  let leadAnchors: TNode[] = [];
  const takeLead = (
    startX: number,
    y: number,
    baseline: number,
  ): LineChild[] => {
    const boxes: LineChild[] = leadMarkers.map(
      ({ item, text, format, x, ...metrics }) => ({
        type: "text",
        x,
        y: baseline - ascentOf(metrics),
        text,
        format,
        node: item,
      }),
    );
    for (const node of leadAnchors) {
      boxes.push({ type: "anchor", node, x: startX, y, height: 0 });
    }
    leadMarkers = [];
    leadAnchors = [];
    return boxes;
  };
  // the first or last child whose margin collapses with the block's, as in
  // CSS: no border or padding between them, and not the root nor a flex row
  // or its item, which lay out their children on their own
  const adjoined = (
    node: TNode,
    style: ComputedStyle,
    side: Side,
  ): TNode | undefined => {
    const child = side === "Top" ? node.children[0] : node.children.at(-1);
    return node.parent &&
      child?.type === "block" &&
      !style[`border${side}Width`] &&
      !style[`padding${side}`] &&
      style.flexDirection !== "row" &&
      computedStyleOf(node.parent).flexDirection !== "row"
      ? child
      : undefined;
  };
  // a block's margin with those of the children it collapses with
  const marginsAt = (
    node: TNode,
    style: ComputedStyle,
    side: Side,
  ): number[] => {
    const own = style[`margin${side}`] ?? 0;
    const child = adjoined(node, style, side);
    return child
      ? [own, ...marginsAt(child, computedStyleOf(child), side)]
      : [own];
  };
  const layout = (
    node: TNode,
    x: number,
    y: number,
    width: number,
    style: ComputedStyle,
  ): BlockBox => {
    if (opts.isAnchor(node)) {
      leadAnchors.push(node);
    }
    const {
      borderTopWidth = 0,
      borderRightWidth = 0,
      borderBottomWidth = 0,
      borderLeftWidth = 0,
      paddingTop = 0,
      paddingRight = 0,
      paddingBottom = 0,
      paddingLeft = 0,
    } = style;
    // a list's markers, right-aligned in its left padding widened to fit them;
    // the items with one are counted with all, as CSS does
    let left = borderLeftWidth + paddingLeft;
    const markers = new Map<TNode, Marker>();
    if (node.tagName === "ul" || node.tagName === "ol") {
      const { fontSize } = style;
      const font = opts.font(style);
      // mdast-util-to-hast gives a list a start only when it isn't 1
      const start = Number(node.attributes["start"] ?? 1);
      // a bullet is set off by half an em, as in LaTeX and Typst, to center it
      // about where a number is
      const decimal = style.listStyleType === "decimal";
      const gap = decimal ? 0 : fontSize / 2;
      const marked: { readonly item: TNode; readonly text: string }[] = [];
      node.children.forEach((item, i) => {
        if (computedStyleOf(item).listStyleType !== "none") {
          marked.push({
            item,
            text: decimal ? `${start + i}. ` : "\u2022",
          });
        }
      });
      const widest = marked.at(-1)?.text;
      if (widest != null) {
        left = Math.max(
          left,
          Math.ceil(
            opts.textWidth(widest.replace(/\d/g, "0"), font, fontSize) + gap,
          ),
        );
        const format: TextFormat = {
          font,
          fontSize,
          color: colorOf(node, "color", style),
          decorations: [],
        };
        const height = opts.textHeight(font, fontSize);
        const descent = opts.descent(font, fontSize);
        const lineHeight = opts.lineHeight(font, fontSize);
        for (const { item, text } of marked) {
          markers.set(item, {
            item,
            text,
            format,
            x: x + left - gap - opts.textWidth(text, font, fontSize),
            height,
            descent,
            lineHeight,
          });
        }
      }
    }
    const contentX = x + left;
    const contentWidth = width - left - borderRightWidth - paddingRight;
    let nextY = y + borderTopWidth + paddingTop;
    const children: FlowBox[] = [];

    const row = style.flexDirection === "row";
    if (row) {
      const items = node.children;
      const styles = items.map(computedStyleOf);
      const free =
        contentWidth -
        styles.reduce((acc, { flexBasis = 0 }) => acc + flexBasis, 0);
      const grow = styles.reduce((acc, { flexGrow = 0 }) => acc + flexGrow, 0);
      let nextX = contentX;
      const boxes = items.map((item, i) => {
        const itemStyle = styles[i]!;
        const { flexGrow = 0, flexBasis = 0 } = itemStyle;
        const itemWidth = flexBasis + (grow ? (free * flexGrow) / grow : 0);
        const box = layout(item, nextX, nextY, itemWidth, itemStyle);
        nextX += itemWidth;
        return box;
      });
      const height = boxes.reduce((acc, b) => Math.max(acc, b.height), 0);
      for (const b of boxes) {
        b.height = height;
      }
      children.push(...boxes);
      nextY += height;
    } else {
      // the margins between the last box and the next, which collapse
      let pending: number[] = [];
      // the child whose top margin the parent has added with this block's
      const first = adjoined(node, style, "Top");
      node.children.forEach((child) => {
        // TRE wraps the inline content between blocks in one node
        if (child.type !== "block") {
          nextY += collapse(pending);
          pending = [];
          const { whiteSpace, textAlign } = style;
          const pre = whiteSpace === "pre";

          const pieces: Piece[] = [];
          let paragraph = "";
          let column = 0;
          const visit = (inline: TNode, outerLink: TNode | undefined): void => {
            const start = paragraph.length;
            // TRE merges a text-only anchor into its text node
            const link =
              inline.tagName === "a" && inline.attributes["href"]
                ? inline
                : outerLink;
            switch (inline.type) {
              case "phrasing":
                inline.children.forEach((child) => visit(child, link));
                break;
              // text, as TRE makes br and img too
              case "text":
                switch (inline.tagName) {
                  case "br":
                    paragraph += "\n";
                    break;
                  case "img": {
                    const src = inline.attributes["src"]!;
                    const size = opts.imageSize(src);
                    const scale = Math.min(
                      1,
                      contentWidth / size.width,
                      opts.maxImageHeight / size.height,
                    );
                    const height = size.height * scale;
                    const { marginLeft = 0, marginRight = 0 } =
                      computedStyleOf(inline);
                    pieces.push({
                      type: "image",
                      start,
                      end: start + 1,
                      src,
                      width: size.width * scale,
                      marginLeft,
                      marginRight,
                      height,
                      // at the bottom of its block's text, as CSS's text-bottom
                      descent: opts.descent(opts.font(style), style.fontSize),
                      lineHeight: height,
                      node: inline,
                      link,
                    });
                    paragraph += "\ufffc";
                    break;
                  }
                  default: {
                    const inlineStyle = computedStyleOf(inline);
                    let text = inline.data;
                    if (pre) {
                      text = "";
                      for (const ch of inline.data) {
                        if (ch === "\t") {
                          const spaces = 8 - (column % 8);
                          text += " ".repeat(spaces);
                          column += spaces;
                        } else {
                          text += ch;
                          column = NEWLINES.test(ch) ? 0 : column + 1;
                        }
                      }
                    }
                    const { fontSize } = inlineStyle;
                    if (!fontSize || !text) {
                      return;
                    }
                    const font = opts.font(inlineStyle);
                    // every ancestor's, as CSS propagates them: TRE passes down
                    // only the nearest
                    // https://github.com/meliorence/react-native-render-html/issues/529
                    let declared = "";
                    let script: string | undefined;
                    for (let n: TNode | null = inline; n; n = n.parent) {
                      declared += ` ${computedStyleOf(n).textDecorationLine ?? ""}`;
                      if (n.tagName === "sup" || n.tagName === "sub") {
                        script ??= n.tagName;
                      }
                    }
                    // A superscript or subscript is smaller, with its baseline moved: a superscript as high as the text around it, a subscript lowered.
                    const size = script ? fontSize * SCRIPT_SIZE : fontSize;
                    const height = opts.textHeight(font, size);
                    const descent = opts.descent(font, size);
                    const rise =
                      script === "sup"
                        ? (height - descent) * (1 / SCRIPT_SIZE - 1)
                        : script === "sub"
                          ? -fontSize * SUB_DROP
                          : 0;
                    pieces.push({
                      type: "text",
                      start,
                      end: start + text.length,
                      font,
                      fontSize: size,
                      height,
                      descent: descent - rise,
                      lineHeight: opts.lineHeight(font, size),
                      color: colorOf(inline, "color", inlineStyle),
                      decorations: (
                        ["underline", "line-through"] as const
                      ).filter((line) => declared.includes(line)),
                      node: inline,
                      link,
                    });
                    paragraph += text;
                  }
                }
            }
          };
          visit(child, undefined);

          const embedding = bidi.getEmbeddingLevels(paragraph);
          const { levels } = embedding;

          const piecesIn = (
            from: number,
            to: number,
          ): {
            readonly piece: Piece;
            readonly from: number;
            readonly to: number;
          }[] => {
            let i = 0;
            let hi = pieces.length;
            while (i < hi) {
              const mid = (i + hi) >> 1;
              if (pieces[mid]!.end <= from) {
                i = mid + 1;
              } else {
                hi = mid;
              }
            }
            const found: ReturnType<typeof piecesIn> = [];
            for (; i < pieces.length && pieces[i]!.start < to; i++) {
              const piece = pieces[i]!;
              found.push({
                piece,
                from: Math.max(from, piece.start),
                to: Math.min(to, piece.end),
              });
            }
            return found;
          };
          const partWidth = (piece: Piece, text: string): number =>
            piece.type === "image"
              ? piece.marginLeft + piece.width + piece.marginRight
              : opts.textWidth(text, piece.font, piece.fontSize);
          const widthOf = (from: number, to: number): number =>
            piecesIn(from, to).reduce(
              (acc, { piece, from, to }) =>
                acc +
                partWidth(
                  piece,
                  paragraph.slice(from, to).replaceAll(SOFT_HYPHEN, ""),
                ),
              0,
            );

          // the lines by UAX #14; a forced break ending one counts for its height but isn't printed
          const breakLines = (): {
            readonly from: number;
            readonly end: number;
            readonly breakEnd: number;
            readonly hyphenated: boolean;
          }[] => {
            const lines: ReturnType<typeof breakLines> = [];
            let lineFrom = 0;
            let lineWidth = 0;
            const breakLine = (
              to: number,
              hyphenated = false,
              breakEnd = to,
            ): void => {
              // spaces at the end don't count, nor, in pre, the ones past the line
              let end = to;
              while (
                end > lineFrom &&
                /\s/.test(paragraph[end - 1]!) &&
                (!pre || widthOf(lineFrom, end) > contentWidth)
              ) {
                end--;
              }
              lines.push({ from: lineFrom, end, breakEnd, hyphenated });
              lineFrom = breakEnd;
              lineWidth = 0;
            };
            const breaker = new LineBreaker(paragraph);
            let from = 0;
            let opportunity;
            while ((opportunity = breaker.nextBreak())) {
              const { position, required } = opportunity;
              const to =
                from +
                paragraph.slice(from, position).replace(NEWLINES, "").length;
              const visibleEnd =
                from + paragraph.slice(from, to).trimEnd().length;
              const visibleWidth = widthOf(from, visibleEnd);
              if (
                to > from &&
                lineWidth + visibleWidth > contentWidth &&
                from > lineFrom
              ) {
                breakLine(from, paragraph[from - 1] === SOFT_HYPHEN);
              }
              let at = from;
              if (visibleWidth > contentWidth) {
                const ends = Array.from(
                  graphemes.segment(paragraph.slice(from, visibleEnd)),
                  ({ index, segment }) => from + index + segment.length,
                );
                let next = 0;
                while (at < visibleEnd) {
                  let cut = at;
                  while (
                    next < ends.length &&
                    widthOf(at, ends[next]!) <= contentWidth
                  ) {
                    cut = ends[next++]!;
                  }
                  if (cut === visibleEnd) {
                    break;
                  }
                  if (cut === at) {
                    cut = ends[next++]!;
                  }
                  breakLine(cut);
                  at = cut;
                }
              }
              lineWidth += widthOf(at, to);
              if (required) {
                breakLine(to, false, position);
              }
              from = position;
            }
            if (from > lineFrom) {
              breakLine(from);
            }
            return lines;
          };
          for (const {
            from: lineFrom,
            end,
            breakEnd,
            hyphenated,
          } of breakLines()) {
            const line = piecesIn(lineFrom, end);
            // with the spaces dropped at its end; an empty line of the
            // block's font
            const spanned = piecesIn(lineFrom, breakEnd);
            // placed in visual order, painted in reading order, by the
            // embedding levels of the paragraph and UAX #9's rules for a line.
            // pdfkit shapes each word with fontkit, which turns a right-to-left
            // one: words at an odd level are parts of their own, and other text
            // there is turned here. The line's own order, by reversing its
            // segments: getReorderedIndices orders the whole paragraph for each
            // line.
            const order = Array.from(
              { length: end - lineFrom },
              (_, i) => lineFrom + i,
            );
            for (const segment of bidi.getReorderSegments(
              paragraph,
              embedding,
              lineFrom,
              end - 1,
            )) {
              const at = segment[0]! - lineFrom;
              const reversed = order
                .slice(at, segment[1]! - lineFrom + 1)
                .reverse();
              order.splice(at, reversed.length, ...reversed);
            }
            const places = new Map(order.map((index, place) => [index, place]));
            // the parts in reading order, each at the visual place of its first
            // character, and the x it is placed at
            const atoms: {
              readonly piece: Piece;
              readonly text: string;
              readonly width: number;
              // a hyphen the layout adds
              readonly added?: boolean;
              readonly place: number;
              x: number;
            }[] = [];
            for (const { piece, from, to } of line) {
              // soft hyphens take the level of the character before them (BN)
              for (let i = from, start = from; i <= to; i++) {
                const level = levels[start]!;
                const odd = level % 2 === 1;
                if (
                  i === to ||
                  levels[i] !== level ||
                  // a word ends at an odd level
                  (odd &&
                    i > start &&
                    /\s/.test(paragraph[i - 1]!) &&
                    !/\s/.test(paragraph[i]!))
                ) {
                  const chars = Array.from(
                    paragraph.slice(start, i).replaceAll(SOFT_HYPHEN, ""),
                    (c) => (odd && bidi.getMirroredCharacter(c)) || c,
                  );
                  if (chars.length) {
                    const run = chars.join("");
                    const text =
                      odd && !SHAPED_RTL.test(run)
                        ? chars.reverse().join("")
                        : run;
                    atoms.push({
                      piece,
                      text,
                      width: partWidth(piece, text),
                      place: places.get(start)!,
                      x: 0,
                    });
                  }
                  start = i;
                }
              }
            }
            let extent = atoms.reduce((acc, { width }) => acc + width, 0);
            const tail = atoms.at(-1);
            if (hyphenated && tail?.piece.type === "text") {
              const { piece } = tail;
              const hyphenWidth =
                opts.textWidth(tail.text + "-", piece.font, piece.fontSize) -
                tail.width;
              if (extent + hyphenWidth <= contentWidth) {
                atoms.push({
                  piece,
                  text: "-",
                  width: hyphenWidth,
                  added: true,
                  place: tail.place + 0.5,
                  x: 0,
                });
                extent += hyphenWidth;
              }
            }
            const rtl =
              embedding.paragraphs.find((p) => lineFrom <= p.end)?.level === 1;
            let pen = contentX;
            if (textAlign === "center") {
              pen += (contentWidth - extent) / 2;
            } else if (textAlign === "right" || (textAlign !== "left" && rtl)) {
              pen += contentWidth - extent;
            }
            const links: {
              readonly link: TNode;
              readonly atoms: typeof atoms;
            }[] = [];
            let previous: TNode | undefined;
            for (const atom of atoms.toSorted((a, b) => a.place - b.place)) {
              atom.x = pen;
              pen += atom.width;
              const { link } = atom.piece;
              if (link) {
                if (link === previous) {
                  links.at(-1)!.atoms.push(atom);
                } else {
                  links.push({ link, atoms: [atom] });
                }
              }
              previous = link;
            }
            const placed = [...atoms.map(({ piece }) => piece), ...leadMarkers];
            const baseline = nextY + Math.max(0, ...placed.map(ascentOf));
            const height = Math.max(
              baseline + Math.max(0, ...placed.map((p) => p.descent)) - nextY,
              spanned.length
                ? 0
                : opts.lineHeight(opts.font(style), style.fontSize),
              ...spanned.map(({ piece }) => piece.lineHeight),
              ...leadMarkers.map((m) => m.lineHeight),
            );
            const boxes = takeLead(contentX, nextY, baseline);
            for (const { piece, text, added, x: partX } of atoms) {
              const y = baseline - ascentOf(piece);
              boxes.push(
                piece.type === "image"
                  ? {
                      type: "image",
                      src: piece.src,
                      node: piece.node,
                      x: partX + piece.marginLeft,
                      y,
                      width: piece.width,
                      height: piece.height,
                    }
                  : {
                      type: "text",
                      x: partX,
                      y,
                      text,
                      format: piece,
                      node: added ? undefined : piece.node,
                    },
              );
            }
            for (const { link, atoms: run } of links) {
              const first = run[0]!;
              const last = run.at(-1)!;
              const metrics = run.map(({ piece }) => piece);
              const top = baseline - Math.max(...metrics.map(ascentOf));
              boxes.push({
                type: "link",
                link,
                x: first.x,
                y: top,
                width: last.x + last.width - first.x,
                height:
                  baseline + Math.max(...metrics.map((m) => m.descent)) - top,
              });
            }
            children.push({ type: "line", y: nextY, height, children: boxes });
            nextY += height;
          }
          return;
        }
        const childStyle = computedStyleOf(child);
        if (child !== first) {
          nextY += collapse([
            ...pending,
            ...marginsAt(child, childStyle, "Top"),
          ]);
        }
        const marker = markers.get(child);
        if (marker) {
          leadMarkers.push(marker);
        }
        const box = layout(child, contentX, nextY, contentWidth, childStyle);
        children.push(box);
        nextY = box.y + box.height;
        pending = marginsAt(child, childStyle, "Bottom");
      });
      // unless the parent adds them with this block's
      if (!adjoined(node, style, "Bottom")) {
        nextY += collapse(pending);
      }
    }
    // an item without lines is a line of its markers
    if (node.tagName === "li" && leadMarkers.length) {
      const height = Math.max(
        opts.lineHeight(opts.font(style), style.fontSize),
        ...leadMarkers.map((m) => m.lineHeight),
      );
      const baseline = y + Math.max(...leadMarkers.map(ascentOf));
      children.unshift({
        type: "line",
        y,
        height,
        children: takeLead(contentX, y, baseline),
      });
      nextY = Math.max(nextY, y + height);
    }
    // the anchors no line has taken are at the end of the document
    if (node === root && leadAnchors.length) {
      children.push({
        type: "line",
        y: nextY,
        height: 0,
        children: takeLead(contentX, nextY, nextY),
      });
    }

    return {
      type: "block",
      x,
      y,
      width,
      height: nextY - y + borderBottomWidth + paddingBottom,
      children,
      frame:
        style.backgroundColor ||
        borderTopWidth ||
        borderRightWidth ||
        borderBottomWidth ||
        borderLeftWidth
          ? {
              background:
                style.backgroundColor &&
                colorOf(node, "backgroundColor", style),
              widths: [
                borderTopWidth,
                borderRightWidth,
                borderBottomWidth,
                borderLeftWidth,
              ],
              colors: [
                colorOf(node, "borderTopColor", style),
                colorOf(node, "borderRightColor", style),
                colorOf(node, "borderBottomColor", style),
                colorOf(node, "borderLeftColor", style),
              ],
            }
          : undefined,
      row,
      node,
    };
  };
  return layout(root, x, 0, width, computedStyleOf(root));
};

type Side = "Top" | "Bottom";

// the largest positive margin and the most negative one, as CSS collapses them
const collapse = (margins: readonly number[]): number =>
  Math.max(0, ...margins) + Math.min(0, ...margins);

const SOFT_HYPHEN = "\u00ad";

const NEWLINES = /[\r\n\u2028\u2029]+$/;

const bidi = bidiFactory();

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

// The runs fontkit shapes right to left, by their first script: pdfkit passes
// it no direction.
const SHAPED_RTL =
  /^[\p{Script=Common}\p{Script=Inherited}\p{Script=Unknown}]*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Cypriot}\p{Script=Kharoshthi}\p{Script=Phoenician}\p{Script=Nko}\p{Script=Lydian}\p{Script=Avestan}\p{Script=Imperial_Aramaic}\p{Script=Inscriptional_Pahlavi}\p{Script=Inscriptional_Parthian}\p{Script=Old_South_Arabian}\p{Script=Old_Turkic}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Meroitic_Cursive}\p{Script=Meroitic_Hieroglyphs}\p{Script=Manichaean}\p{Script=Mende_Kikakui}\p{Script=Nabataean}\p{Script=Old_North_Arabian}\p{Script=Palmyrene}\p{Script=Psalter_Pahlavi}]/u;

type Piece = {
  // its range of the paragraph
  readonly start: number;
  readonly end: number;
  // of the text, or the image; lineHeight adds a font's line gap
  readonly height: number;
  readonly descent: number;
  readonly lineHeight: number;
  readonly node: TNode;
  readonly link: TNode | undefined;
} & (
  | ({ readonly type: "text" } & TextFormat)
  | {
      readonly type: "image";
      readonly src: string;
      readonly width: number;
      readonly marginLeft: number;
      readonly marginRight: number;
    }
);

// A part of the flow shown on a page.
interface Slice {
  readonly boxes: readonly FlowBox[];
  readonly frames: readonly FramedBox[];
  // Painters subtract `offsetY` from each box's y.
  readonly offsetY: number;
  // where it shows on the page
  readonly top: number;
  readonly height: number;
  // a table's head, on a page its body continues on
  readonly repeated: boolean;
}

export type Page = readonly Slice[];

// CSS's initial values
const ORPHANS = 2;
const WIDOWS = 2;

interface BreakableBox {
  readonly box: FlowBox;
  // with the edges of the blocks it starts and ends
  top: number;
  bottom: number;
  breakBefore: boolean;
  // of the table whose body it is in
  readonly header: BlockBox | undefined;
  // in reading order, which pages are painted in
  readonly order: number;
}

export const paginate = (
  root: BlockBox,
  contentHeight: number,
  contentTop: number,
  isPageBreak: (node: TNode) => boolean,
  keepWithNext: (node: TNode) => boolean,
): readonly Page[] => {
  const breakables: BreakableBox[] = [];
  let order = 0;
  // the next box stays with the one before it
  let kept = false;
  const add = (box: FlowBox, breakBefore: boolean, header?: BlockBox): void => {
    breakables.push({
      box,
      top: box.y,
      bottom: box.y + box.height,
      breakBefore: breakBefore && !kept,
      header,
      order: order++,
    });
    kept = false;
  };
  const collect = (box: FlowBox, header?: BlockBox): void => {
    // a row keeps together, unless it is taller than a page
    if (
      box.type !== "block" ||
      box.children.length === 0 ||
      (box.row && box.height <= contentHeight)
    ) {
      add(box, true, header);
    } else {
      const start = breakables.length;
      if (box.row) {
        for (const cell of box.children) {
          if (cell.type === "block") {
            cell.children.forEach((child) => collect(child, header));
          }
        }
        const breakBefore = breakables[start]?.breakBefore;
        breakables
          .splice(start)
          .sort((a, b) => a.top - b.top)
          .forEach((breakable, i) => {
            breakable.breakBefore = i > 0 || !!breakBefore;
            breakables.push(breakable);
          });
      } else {
        const { children } = box;
        // a table's head, repeated on the pages its body continues on
        let head: BlockBox | undefined;
        for (let i = 0; i < children.length;) {
          const child = children[i]!;
          if (child.type !== "line") {
            collect(child, head ?? header);
            if (
              box.node.tagName === "table" &&
              child.node.tagName === "thead"
            ) {
              head = child;
              // which stays with the body
              kept = true;
            }
            i++;
            continue;
          }
          let end = i;
          while (children[end]?.type === "line") {
            end++;
          }
          const count = end - i;
          for (let j = 0; j < count; j++) {
            add(
              children[i + j]!,
              j === 0 || (j >= ORPHANS && count - j >= WIDOWS),
              header,
            );
          }
          i = end;
        }
      }
      if (breakables.length > start) {
        breakables[start]!.top = box.y;
        breakables.at(-1)!.bottom = box.y + box.height;
      }
    }
    kept ||= box.type === "block" && keepWithNext(box.node);
  };
  collect(root);

  const packed: {
    readonly breakables: readonly BreakableBox[];
    readonly header: BlockBox | undefined;
  }[] = [];
  for (let from = 0; from <= breakables.length;) {
    const first = breakables[from];
    // the head of the table the page continues, if it fits with the first box
    const header =
      first?.header &&
      first.header.height + first.bottom - first.top <= contentHeight
        ? first.header
        : undefined;
    const room = contentHeight - (header?.height ?? 0);
    let end = from;
    let overflows = false;
    for (; end < breakables.length; end++) {
      const breakable = breakables[end]!;
      const { box } = breakable;
      if (box.type === "block" && isPageBreak(box.node)) {
        break;
      }
      if (end > from && breakable.bottom - first!.top > room) {
        overflows = true;
        break;
      }
    }
    let next = end + 1;
    if (overflows) {
      // at the last box a page may break before, or else where it overflows
      let at = end;
      while (at > from && !breakables[at]!.breakBefore) {
        at--;
      }
      if (at > from) {
        end = at;
      }
      next = end;
    }
    packed.push({ breakables: breakables.slice(from, end), header });
    from = next;
  }

  const frames: FramedBox[] = [];
  const collectFrames = (box: FlowBox): void => {
    if (box.type === "block") {
      if (box.frame) {
        frames.push(box as FramedBox);
      }
      box.children.forEach(collectFrames);
    }
  };
  collectFrames(root);
  const framesIn = (top: number, bottom: number): FramedBox[] =>
    frames.filter((f) => f.y < bottom && f.y + f.height > top);
  // a frame shows up to where the next page with content starts
  const pages: Page[] = [];
  let nextTop = Infinity;
  for (let i = packed.length - 1; i >= 0; i--) {
    const { breakables: page, header } = packed[i]!;
    const first = page[0];
    if (!first) {
      pages[i] = [];
      continue;
    }
    const { top } = first;
    const headerHeight = header?.height ?? 0;
    const bottom = Math.min(top + contentHeight - headerHeight, nextTop);
    const slices: Slice[] = [];
    if (header) {
      slices.push({
        boxes: [header],
        frames: framesIn(header.y, header.y + header.height),
        offsetY: header.y - contentTop,
        top: contentTop,
        height: headerHeight,
        repeated: true,
      });
    }
    slices.push({
      boxes: page.toSorted((a, b) => a.order - b.order).map((u) => u.box),
      frames: framesIn(top, bottom),
      offsetY: top - contentTop - headerHeight,
      top: contentTop + headerHeight,
      height: bottom - top,
      repeated: false,
    });
    pages[i] = slices;
    nextTop = top;
  }
  return pages;
};
