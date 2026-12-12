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
  alignItems?: "flex-end";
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

interface Decoration {
  readonly line: "underline" | "line-through";
  // its middle, below the top of the text
  readonly y: number;
  readonly thickness: number;
  readonly color: string;
}

interface TextFormat {
  readonly font: Font;
  readonly fontSize: number;
  readonly color: string;
  readonly decorations?: readonly Decoration[];
}

export interface TextBox extends Pick<Rect, "x" | "y"> {
  readonly type: "text";
  readonly text: string;
  readonly format: TextFormat;
  // the text node it prints, or the item it marks; none for a hyphen the
  // layout adds
  readonly node?: TNode;
  // the x of a space after it in the text, which the end of the line took
  readonly spaceX?: number;
  // the room a space is widened by in a justified line
  readonly stretch?: number;
}

interface ImageBox extends Rect {
  readonly type: "image";
  readonly src: string;
  readonly node: TNode;
}

// where an element starts, which links can go to
interface AnchorBox extends Pick<Rect, "x" | "y"> {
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

interface Marker {
  readonly item: TNode;
  readonly text: string;
  readonly format: TextFormat;
  readonly x: number;
  readonly ascent: number;
  readonly descent: number;
}

interface LayoutOptions {
  readonly isAnchor: (node: TNode) => boolean;
  readonly font: (style: Style) => Font;
  // lineHeight with the font's line gap, which ascent and descent are without
  readonly metrics: (
    font: Font,
    fontSize: number,
  ) => {
    readonly ascent: number;
    readonly descent: number;
    readonly lineHeight: number;
    // below the baseline, the middles of the lines
    readonly underline: number;
    readonly "line-through": number;
    readonly thickness: number;
  };
  readonly textWidth: (text: string, font: Font, fontSize: number) => number;
  readonly imageSize: (src: string) => {
    readonly width: number;
    readonly height: number;
    readonly descent?: number;
    readonly fontSize?: number;
  };
  readonly keepWithNext: (node: TNode) => boolean;
}

// of the font size around a superscript or subscript
const SCRIPT_SIZE = 0.7;
const SUB_DROP = 1 / 6;

export const layout = (
  root: TNode,
  x: number,
  width: number,
  pageHeight: number,
  {
    isAnchor,
    font: resolveFont,
    metrics: resolveMetrics,
    textWidth: resolveTextWidth,
    imageSize,
    keepWithNext,
  }: LayoutOptions,
): BlockBox => {
  // what the first line laid out takes, leaving none: the markers of the
  // items and the anchors of the elements it starts
  let leadMarkers: Marker[] = [];
  let leadAnchors: TNode[] = [];
  // the top of what stays on a page with it, as headings do
  let leadTop: number | undefined;
  const takeLead = (
    startX: number,
    y: number,
    baseline: number,
  ): LineChild[] => {
    const boxes: LineChild[] = leadMarkers.map(
      ({ item, text, format, x, ascent }) => ({
        type: "text",
        x,
        y: baseline - ascent,
        text,
        format,
        node: item,
      }),
    );
    for (const node of leadAnchors) {
      boxes.push({ type: "anchor", node, x: startX, y });
    }
    leadMarkers = [];
    leadAnchors = [];
    leadTop = undefined;
    return boxes;
  };
  // what an element passes down to its content; scripts in scripts add up
  const placementOf = (
    node: TNode,
  ): {
    readonly scale: number;
    readonly fontSize: number;
    readonly rise: number;
    readonly decorations: readonly Decoration[];
  } => {
    let { scale, rise, decorations } = node.parent
      ? placementOf(node.parent)
      : { scale: 1, rise: 0, decorations: [] };
    const style = computedStyleOf(node);
    const fontSize = style.fontSize * scale;
    const metrics = resolveMetrics(resolveFont(style), fontSize);
    if (node.tagName === "sup" || node.tagName === "sub") {
      // a superscript is as high as the text around it
      rise +=
        node.tagName === "sup"
          ? metrics.ascent * (1 - SCRIPT_SIZE)
          : -fontSize * SUB_DROP;
      scale *= SCRIPT_SIZE;
    }
    // of every ancestor, as CSS propagates them: TRE passes down only the nearest
    // https://github.com/meliorence/react-native-render-html/issues/529
    for (const line of ["underline", "line-through"] as const) {
      if (
        style.textDecorationLine?.includes(line) &&
        !decorations.some((d) => d.line === line)
      ) {
        decorations = [
          ...decorations,
          {
            line,
            y: metrics[line] - rise,
            thickness: metrics.thickness,
            color: colorOf(node, "color", style),
          },
        ];
      }
    }
    return { scale, fontSize: style.fontSize * scale, rise, decorations };
  };
  const layoutBlock = (
    node: TNode,
    x: number,
    y: number,
    width: number,
    // the most it can have on a page
    height: number,
    style: ComputedStyle,
  ): BlockBox => {
    const top = leadTop ?? y;
    if (isAnchor(node)) {
      leadAnchors.push(node);
    }
    const {
      fontSize,
      whiteSpace,
      textAlign,
      listStyleType,
      flexDirection,
      alignItems,
      backgroundColor,
      borderTopWidth = 0,
      borderRightWidth = 0,
      borderBottomWidth = 0,
      borderLeftWidth = 0,
      paddingTop = 0,
      paddingRight = 0,
      paddingBottom = 0,
      paddingLeft = 0,
    } = style;
    const pre = whiteSpace === "pre";
    const { tagName, children: childNodes } = node;
    const childStyles = childNodes.map(computedStyleOf);
    const font = resolveFont(style);
    const { ascent, descent, lineHeight } = resolveMetrics(font, fontSize);
    // a line is of the block's font; its pieces and the lead's markers only extend it, where they don't fit
    const lineOf = (
      top: number,
      pieces: readonly Piece[],
    ): { readonly baseline: number; readonly height: number } => {
      const metrics = [...pieces, ...leadMarkers];
      const above = Math.max(ascent, ...metrics.map((m) => m.ascent));
      const below = Math.max(
        lineHeight - ascent,
        ...metrics.map((m) => m.descent),
      );
      return { baseline: top + above, height: above + below };
    };
    // a list's markers, right-aligned in its left padding widened to fit them;
    // the items with one are counted with all, as CSS does
    const decimal = listStyleType === "decimal";
    // mdast-util-to-hast gives a list a start only when it isn't 1
    let number = Number(node.attributes["start"] ?? 1);
    const markers =
      tagName === "ul" || tagName === "ol"
        ? childNodes.map((child, i) => {
            if (child.tagName !== "li") {
              return;
            }
            const marker = decimal ? `${number++}. ` : "\u2022";
            return childStyles[i]!.listStyleType === "none"
              ? undefined
              : marker;
          })
        : [];
    // a bullet is set off by half an em, as in LaTeX and Typst, to center it
    // about where a number is
    const gap = decimal ? 0 : fontSize / 2;
    const widest = markers.findLast((text) => text);
    const left = Math.max(
      borderLeftWidth + paddingLeft,
      widest
        ? Math.ceil(
            resolveTextWidth(widest.replace(/\d/g, "0"), font, fontSize) + gap,
          )
        : 0,
    );
    const contentX = x + left;
    const contentWidth = width - left - borderRightWidth - paddingRight;
    let contentHeight =
      height - borderTopWidth - paddingTop - paddingBottom - borderBottomWidth;
    let nextY = y + borderTopWidth + paddingTop;
    const children: FlowBox[] = [];

    const row = flexDirection === "row";
    if (row) {
      const free =
        contentWidth -
        childStyles.reduce((acc, { flexBasis = 0 }) => acc + flexBasis, 0);
      const grow = childStyles.reduce(
        (acc, { flexGrow = 0 }) => acc + flexGrow,
        0,
      );
      let nextX = contentX;
      const rowTop = leadTop;
      const boxes = childNodes.map((item, i) => {
        const itemStyle = childStyles[i]!;
        const { flexGrow = 0, flexBasis = 0 } = itemStyle;
        const itemWidth = flexBasis + (grow ? (free * flexGrow) / grow : 0);
        leadTop = rowTop;
        const box = layoutBlock(
          item,
          nextX,
          nextY,
          itemWidth,
          contentHeight,
          itemStyle,
        );
        nextX += itemWidth;
        return box;
      });
      const height = boxes.reduce((acc, b) => Math.max(acc, b.height), 0);
      // a row stretches its items to its height, or puts them at its bottom
      children.push(
        ...boxes.map((b) =>
          alignItems === "flex-end"
            ? lower(b, height - b.height)
            : { ...b, height },
        ),
      );
      nextY += height;
    } else {
      // the margins between the last box and the next, which collapse
      let pending: number[] = [];
      // the child whose top margin the parent has added with this block's
      const first = adjoined(node, style, "Top");
      childNodes.forEach((child, i) => {
        // TRE wraps the inline content between blocks in one node
        if (child.type !== "block") {
          nextY += collapse(pending);
          pending = [];

          // of an image in a line; whole, as sums of fractions may exceed the page
          const maxHeight = Math.floor(
            roomBeside(nextY - (leadTop ?? nextY), contentHeight) -
              (lineHeight - ascent),
          );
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
            if (inline.type !== "text") {
              inline.children.forEach((child) => visit(child, link));
              return;
            }
            // TRE makes br and img text too
            switch (inline.tagName) {
              case "br":
                paragraph += "\n";
                break;
              case "img": {
                const src = inline.attributes["src"]!;
                const image = imageSize(src);
                const inlineStyle = computedStyleOf(inline);
                const { fontSize, rise } = placementOf(inline);
                const zoom = image.fontSize ? fontSize / image.fontSize : 1;
                const natural = {
                  width: image.width * zoom,
                  height: image.height * zoom,
                };
                // html's size: in CSS px, which are 0.75pt, or a percentage of
                // the width, a height having none as its block's is auto
                const [, attrWidth, percent] =
                  inline.attributes["width"]?.match(DIMENSION) ?? [];
                const [, attrHeight, auto] =
                  inline.attributes["height"]?.match(DIMENSION) ?? [];
                const givenWidth =
                  attrWidth == null
                    ? undefined
                    : Number(attrWidth) * (percent ? contentWidth / 100 : 0.75);
                const givenHeight =
                  attrHeight == null || auto
                    ? undefined
                    : Number(attrHeight) * 0.75;
                // one given scales the other as the image, both stretch it
                const ratio = natural.width / natural.height;
                const size = {
                  width: givenWidth ?? (givenHeight ?? natural.height) * ratio,
                  height: givenHeight ?? (givenWidth ?? natural.width) / ratio,
                };
                // as HTML's 0 is not for the reader
                if (!size.width || !size.height) {
                  return;
                }
                const scale = Math.min(
                  1,
                  contentWidth / size.width,
                  maxHeight / size.height,
                );
                const height = size.height * scale;
                const descent = ((image.descent ?? 0) * height) / image.height;
                const { marginLeft = 0, marginRight = 0 } = inlineStyle;
                pieces.push({
                  type: "image",
                  start,
                  end: start + 1,
                  src,
                  width: size.width * scale,
                  marginLeft,
                  marginRight,
                  ascent: height - descent + rise,
                  descent: descent - rise,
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
                const { fontSize, rise, decorations } = placementOf(inline);
                if (!fontSize || !text) {
                  return;
                }
                const font = resolveFont(inlineStyle);
                const metrics = resolveMetrics(font, fontSize);
                const ascent = metrics.ascent + rise;
                pieces.push({
                  type: "text",
                  start,
                  end: start + text.length,
                  font,
                  fontSize,
                  ascent,
                  descent: metrics.descent - rise,
                  color: colorOf(inline, "color", inlineStyle),
                  decorations: decorations.map((d) => ({
                    ...d,
                    y: ascent + d.y,
                  })),
                  node: inline,
                  link,
                });
                paragraph += text;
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
              : resolveTextWidth(text, piece.font, piece.fontSize);
          // as a line, which prints a hyphen for a soft one at its end
          const widthOf = (from: number, end: number): number =>
            piecesIn(from, end).reduce(
              (acc, { piece, from, to }) =>
                acc +
                partWidth(
                  piece,
                  paragraph.slice(from, to).replaceAll(SOFT_HYPHEN, "") +
                    (to === end && paragraph[end - 1] === SOFT_HYPHEN
                      ? "-"
                      : ""),
                ),
              0,
            );

          // the lines by UAX #14; a forced break ending one isn't printed
          const breakLines = (): {
            readonly from: number;
            readonly end: number;
            readonly breakEnd: number;
            readonly hyphenated: boolean;
            // the last of the text or before a forced break, not justified
            readonly last: boolean;
          }[] => {
            const lines: ReturnType<typeof breakLines> = [];
            let lineFrom = 0;
            const breakLine = (
              to: number,
              hyphenated = false,
              breakEnd = to,
              forced = false,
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
              lines.push({
                from: lineFrom,
                end,
                breakEnd,
                hyphenated,
                last: forced || breakEnd === paragraph.length,
              });
              lineFrom = breakEnd;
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
              if (widthOf(lineFrom, visibleEnd) > contentWidth) {
                if (to > from && from > lineFrom) {
                  breakLine(from, paragraph[from - 1] === SOFT_HYPHEN);
                }
                for (const { index, segment } of graphemes.segment(
                  paragraph.slice(from, visibleEnd),
                )) {
                  const start = from + index;
                  if (
                    start > lineFrom &&
                    widthOf(lineFrom, start + segment.length) > contentWidth
                  ) {
                    breakLine(start);
                  }
                }
              }
              if (required) {
                breakLine(to, false, position, true);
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
            last,
          } of breakLines()) {
            const line = piecesIn(lineFrom, end);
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
            const justified = textAlign === "justify" && !last;
            // the parts in reading order, each at the visual place of its first
            // character, and the x it is placed at
            const atoms: {
              readonly piece: Piece;
              readonly text: string;
              width: number;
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
                  // spaces are parts of their own in a justified line; a word
                  // ends at an odd level
                  (/\s/.test(paragraph[i - 1]!) !== /\s/.test(paragraph[i]!) &&
                    (justified || (odd && /\s/.test(paragraph[i - 1]!))))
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
                      place: order.indexOf(start),
                      x: 0,
                    });
                  }
                  start = i;
                }
              }
            }
            let extent = atoms.reduce((acc, { width }) => acc + width, 0);
            const tail = atoms.at(-1);
            const piece = line.at(-1)?.piece;
            if (hyphenated && tail && piece?.type === "text") {
              const width = widthOf(lineFrom, end) - extent;
              atoms.push({
                piece,
                text: "-",
                width,
                added: true,
                place: tail.place + 0.5,
                x: 0,
              });
              extent += width;
            }
            const rtl =
              embedding.paragraphs.find((p) => lineFrom <= p.end)?.level === 1;
            // the spaces share the room left, as CSS's inter-word justification
            const spaces = new Set(
              justified
                ? atoms.filter(
                    ({ piece, text }) =>
                      piece.type === "text" && /^\s+$/.test(text),
                  )
                : [],
            );
            const stretch = spaces.size
              ? Math.max(0, contentWidth - extent) / spaces.size
              : 0;
            for (const atom of spaces) {
              atom.width += stretch;
              extent += stretch;
            }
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
            const { baseline, height } = lineOf(
              nextY,
              line.map(({ piece }) => piece),
            );
            const boxes = takeLead(contentX, nextY, baseline);
            for (const atom of atoms) {
              const { piece, text, added, x: partX } = atom;
              const y = baseline - piece.ascent;
              boxes.push(
                piece.type === "image"
                  ? {
                      type: "image",
                      src: piece.src,
                      node: piece.node,
                      x: partX + piece.marginLeft,
                      y,
                      width: piece.width,
                      height: piece.ascent + piece.descent,
                    }
                  : {
                      type: "text",
                      x: partX,
                      y,
                      text,
                      format: piece,
                      node: added ? undefined : piece.node,
                      spaceX:
                        atom === tail && breakEnd > end
                          ? partX + atom.width
                          : undefined,
                      stretch: spaces.has(atom) ? stretch : undefined,
                    },
              );
            }
            for (const { link, atoms: run } of links) {
              const first = run[0]!;
              const last = run.at(-1)!;
              const metrics = run.map(({ piece }) => piece);
              const top = baseline - Math.max(...metrics.map((m) => m.ascent));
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
        const childStyle = childStyles[i]!;
        if (child !== first) {
          nextY += collapse([
            ...pending,
            ...marginsAt(child, childStyle, "Top"),
          ]);
        }
        const marker = markers[i];
        if (marker) {
          leadMarkers.push({
            item: child,
            text: marker,
            format: { font, fontSize, color: colorOf(node, "color", style) },
            x: contentX - gap - resolveTextWidth(marker, font, fontSize),
            ascent,
            descent,
          });
        }
        const lead = leadTop;
        const box = layoutBlock(
          child,
          contentX,
          nextY,
          contentWidth,
          contentHeight,
          childStyle,
        );
        if (child.tagName === "thead") {
          // repeated on every page of the rows below
          contentHeight = roomBeside(box.height, contentHeight);
          // a heading above the table stays with the first row too
          leadTop = lead == null ? lead : lead + box.height;
        }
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
    if (tagName === "li" && leadMarkers.length) {
      const { baseline, height } = lineOf(y, []);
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

    if (keepWithNext(node)) {
      leadTop = top;
    } else if (!children.length) {
      leadTop = undefined;
    }

    return {
      type: "block",
      x,
      y,
      width,
      height: nextY - y + borderBottomWidth + paddingBottom,
      children,
      frame:
        backgroundColor ||
        borderTopWidth ||
        borderRightWidth ||
        borderBottomWidth ||
        borderLeftWidth
          ? {
              background:
                backgroundColor && colorOf(node, "backgroundColor", style),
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
  return layoutBlock(root, x, 0, width, pageHeight, computedStyleOf(root));
};

// the height left on a page by what stays on it too, unless that takes more than a quarter, as CSS limits the heads of tables
// https://drafts.csswg.org/css-tables-3/#repeated-headers
const roomBeside = (kept: number, height: number): number =>
  kept <= height / 4 ? height - kept : height;

// a box and all it holds, moved down by dy
const lower = (box: BlockBox, dy: number): BlockBox => ({
  ...box,
  y: box.y + dy,
  children: box.children.map((child) =>
    child.type === "block"
      ? lower(child, dy)
      : {
          ...child,
          y: child.y + dy,
          children: child.children.map((c) => ({ ...c, y: c.y + dy })),
        },
  ),
});

type Side = "Top" | "Bottom";

// the largest positive margin and the most negative one, as CSS collapses them
const collapse = (margins: readonly number[]): number =>
  Math.max(0, ...margins) + Math.min(0, ...margins);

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
const marginsAt = (node: TNode, style: ComputedStyle, side: Side): number[] => {
  const own = style[`margin${side}`] ?? 0;
  const child = adjoined(node, style, side);
  return child
    ? [own, ...marginsAt(child, computedStyleOf(child), side)]
    : [own];
};

const SOFT_HYPHEN = "\u00ad";

const NEWLINES = /[\r\n\u2028\u2029]+$/;

// HTML's rules for parsing dimension values: a number, a percentage if "%"
// follows, ignoring anything else after it
// https://html.spec.whatwg.org/multipage/common-microsyntaxes.html#rules-for-parsing-dimension-values
const DIMENSION = /^[\t\n\f\r ]*(\d+(?:\.\d+)?)(%)?/;

// bidi-js types an ESM default export but ships CJS whose module.exports is the factory
const bidi = (bidiFactory as unknown as typeof bidiFactory.default)();

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

// The runs fontkit shapes right to left, by their first script: pdfkit passes
// it no direction.
const SHAPED_RTL =
  /^[\p{Script=Common}\p{Script=Inherited}\p{Script=Unknown}]*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Cypriot}\p{Script=Kharoshthi}\p{Script=Phoenician}\p{Script=Nko}\p{Script=Lydian}\p{Script=Avestan}\p{Script=Imperial_Aramaic}\p{Script=Inscriptional_Pahlavi}\p{Script=Inscriptional_Parthian}\p{Script=Old_South_Arabian}\p{Script=Old_Turkic}\p{Script=Samaritan}\p{Script=Mandaic}\p{Script=Meroitic_Cursive}\p{Script=Meroitic_Hieroglyphs}\p{Script=Manichaean}\p{Script=Mende_Kikakui}\p{Script=Nabataean}\p{Script=Old_North_Arabian}\p{Script=Palmyrene}\p{Script=Psalter_Pahlavi}]/u;

type Piece = {
  // its range of the paragraph
  readonly start: number;
  readonly end: number;
  // above and below the baseline
  readonly ascent: number;
  readonly descent: number;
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
  const collect = (
    box: FlowBox,
    breakBefore: boolean,
    header?: BlockBox,
  ): void => {
    // a row keeps together, unless it is taller than a page
    if (
      box.type !== "block" ||
      box.children.length === 0 ||
      (box.row && box.height <= contentHeight)
    ) {
      breakables.push({
        box,
        top: box.y,
        bottom: box.y + box.height,
        breakBefore: breakBefore && !kept,
        header,
        order: order++,
      });
      kept = false;
    } else {
      const start = breakables.length;
      if (box.row) {
        const keptRow = kept;
        const cells = box.children.map((cell) => {
          kept = keptRow;
          if (cell.type === "block") {
            cell.children.forEach((child) => collect(child, true, header));
          }
          return breakables.splice(start);
        });
        kept = false;
        // a page breaks where all the cells can
        const sorted = cells.flat().sort((a, b) => a.top - b.top);
        const breaks = sorted.map(({ top }) =>
          cells.every(
            (cell) => cell.find((b) => b.top >= top)?.breakBefore ?? true,
          ),
        );
        sorted.forEach((breakable, i) => {
          breakable.breakBefore = breaks[i]!;
          breakables.push(breakable);
        });
      } else {
        // a table's head, repeated on the pages its body continues on
        let head: BlockBox | undefined;
        const isLine = (i: number): boolean => box.children[i]?.type === "line";
        box.children.forEach((child, i) => {
          collect(
            child,
            // a paragraph breaks with at least two lines on each side
            !isLine(i) || !isLine(i - 1) || (isLine(i - 2) && isLine(i + 1)),
            head ?? header,
          );
          if (child.type === "block" && child.node.tagName === "thead") {
            head = child;
            // which stays with the body
            kept = true;
          }
        });
      }
      if (breakables.length > start) {
        breakables[start]!.top = box.y;
        breakables.at(-1)!.bottom = box.y + box.height;
      }
    }
    kept ||= box.type === "block" && keepWithNext(box.node);
  };
  collect(root, true);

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
  const breaksAt = (i: number): boolean => {
    const box = breakables[i]?.box;
    return box?.type === "block" && isPageBreak(box.node);
  };

  const pages: Page[] = [];
  for (let from = 0; from <= breakables.length;) {
    const first = breakables[from];
    // after a page break, another one or the end leaves a page blank
    if (!first || breaksAt(from)) {
      pages.push([]);
      from++;
      continue;
    }
    const { top } = first;
    // the head of the table the page continues, if it fits with the first box
    const header =
      first.header && first.header.height + first.bottom - top <= contentHeight
        ? first.header
        : undefined;
    const headerHeight = header?.height ?? 0;
    const room = contentHeight - headerHeight;
    let end = from + 1;
    while (
      end < breakables.length &&
      !breaksAt(end) &&
      breakables[end]!.bottom - top <= room
    ) {
      end++;
    }
    const overflows = end < breakables.length && !breaksAt(end);
    if (overflows) {
      // at the last box a page may break before, or else where it overflows
      let at = end;
      while (at > from && !breakables[at]!.breakBefore) {
        at--;
      }
      end = at > from ? at : end;
    }
    // a frame shows up to where the next page with content starts
    let next = end;
    while (breaksAt(next)) {
      next++;
    }
    const bottom = Math.min(top + room, breakables[next]?.top ?? Infinity);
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
      boxes: breakables
        .slice(from, end)
        .sort((a, b) => a.order - b.order)
        .map((u) => u.box),
      frames: framesIn(top, bottom),
      offsetY: top - contentTop - headerHeight,
      top: contentTop + headerHeight,
      height: bottom - top,
      repeated: false,
    });
    pages.push(slices);
    from = overflows ? end : end + 1;
  }
  return pages;
};
