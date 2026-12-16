import { LineBreaker } from "linebreak";
import bidiFactory from "bidi-js";
import {
  type Color,
  type ComputedStyle,
  type ElementNode,
  type Node,
  type Tag,
  type TextNode,
} from "./tree.js";

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface BlockBox extends Rect {
  readonly type: "block";
  readonly children: readonly FlowBox[];
  readonly node: ElementNode;
}

// `bold` and `italic` are synthesized, as the face lacks them
export interface Font {
  readonly name: string;
  readonly bold: boolean;
  readonly italic: boolean;
}

export interface PrintedText {
  readonly text: string;
  readonly font: Font;
}

interface Decoration {
  readonly line: "background" | "underline" | "strike";
  // its middle, below the top of the text
  readonly y: number;
  readonly thickness: number;
  readonly color: Color;
}

interface TextFormat {
  readonly font: Font;
  readonly fontSize: number;
  readonly color: Color;
  readonly decorations?: readonly Decoration[];
}

export interface TextBox extends Pick<Rect, "x" | "y"> {
  readonly type: "text";
  readonly text: string;
  readonly format: TextFormat;
  // none for a hyphen the layout adds
  readonly node?: TextNode;
  // the x of a space after it in the text, which the end of the line took
  readonly spaceX?: number;
  // the room a space is widened by in a justified line
  readonly stretch?: number;
}

interface ImageBox extends Rect {
  readonly type: "image";
  readonly node: ElementNode;
}

// where an element starts, which links can go to
interface AnchorBox extends Pick<Rect, "x" | "y"> {
  readonly type: "anchor";
  readonly node: ElementNode;
}

// a run of a link in a line
interface LinkBox extends Rect {
  readonly type: "link";
  readonly link: ElementNode;
}

type LineChild = TextBox | ImageBox | AnchorBox | LinkBox;

interface LineBox extends Pick<Rect, "y" | "height"> {
  readonly type: "line";
  readonly children: readonly LineChild[];
}

type FlowBox = BlockBox | LineBox;

export type Box = FlowBox | LineChild;

// of a list item, placed on the first line of its content
interface Marker {
  readonly box: Omit<TextBox, "y"> | Omit<ImageBox, "y">;
  readonly ascent: number;
  readonly descent: number;
}

interface LayoutOptions {
  readonly isAnchor: (node: ElementNode) => boolean;
  readonly font: (style: ComputedStyle) => Font;
  // in the font of the style, or another that has its characters
  readonly toPrinted: (style: ComputedStyle, text: string) => PrintedText;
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
    readonly strike: number;
    readonly thickness: number;
  };
  readonly textWidth: (text: string, font: Font, fontSize: number) => number;
  // in text of the font size, which an image made for one scales with
  readonly imageSize: (
    node: ElementNode,
    fontSize: number,
  ) => {
    readonly width: number;
    readonly height: number;
    readonly descent: number;
  };
}

// what an element passes down to its content; scripts in scripts add up
interface Inherited {
  readonly scale: number;
  readonly rise: number;
  readonly decorations: readonly Decoration[];
  readonly link?: ElementNode;
}

// of the font size around a superscript or subscript
const SCRIPT_SIZE = 0.7;
const SUB_DROP = 1 / 6;

export const layout = (
  root: ElementNode,
  x: number,
  y: number,
  width: number,
  pageHeight: number,
  {
    isAnchor,
    font: resolveFont,
    toPrinted,
    metrics: resolveMetrics,
    textWidth: resolveTextWidth,
    imageSize,
  }: LayoutOptions,
): BlockBox => {
  // what the first line laid out takes, leaving none: the markers of the
  // items and the anchors of the elements it starts
  let leadMarkers: Marker[] = [];
  let leadAnchors: ElementNode[] = [];
  // the top of what stays on a page with it, as headings do
  let leadTop: number | undefined;
  const takeLead = (
    startX: number,
    y: number,
    baseline: number,
  ): LineChild[] => {
    const boxes: LineChild[] = leadMarkers.map(({ box, ascent }) => ({
      ...box,
      y: baseline - ascent,
    }));
    for (const node of leadAnchors) {
      boxes.push({ type: "anchor", node, x: startX, y });
    }
    leadMarkers = [];
    leadAnchors = [];
    leadTop = undefined;
    return boxes;
  };
  // right-aligned at the x of the content
  const toMarker = (node: TextNode | ElementNode, contentX: number): Marker => {
    const { fontSize, color, marginRight = 0 } = node.style;
    const end = contentX - marginRight;
    if (node.type === "text") {
      const { text, font } = toPrinted(node.style, node.text);
      const { ascent, descent } = resolveMetrics(font, fontSize);
      const x = end - resolveTextWidth(text, font, fontSize);
      const format = { font, fontSize, color };
      return { box: { type: "text", node, text, format, x }, ascent, descent };
    }
    const { width, height, descent } = imageSize(node, fontSize);
    return {
      box: { type: "image", node, x: end - width, width, height },
      ascent: height - descent,
      descent,
    };
  };
  const enter = (node: Node, outer: Inherited): Inherited => {
    let { scale, rise, decorations } = outer;
    const { style } = node;
    const { verticalAlign } = style;
    const fontSize = style.fontSize * scale;
    const metrics = resolveMetrics(resolveFont(style), fontSize);
    if (verticalAlign === "super" || verticalAlign === "sub") {
      // a superscript is as high as the text around it
      rise +=
        verticalAlign === "super"
          ? metrics.ascent * (1 - SCRIPT_SIZE)
          : -fontSize * SUB_DROP;
      scale *= SCRIPT_SIZE;
    }
    if (node.type === "inline" && style.backgroundColor) {
      const { ascent, descent } = resolveMetrics(
        resolveFont(style),
        style.fontSize * scale,
      );
      decorations = [
        ...decorations,
        {
          line: "background",
          y: (descent - ascent) / 2 - rise,
          thickness: ascent + descent,
          color: style.backgroundColor,
        },
      ];
    }
    // of every ancestor, as CSS propagates them
    for (const line of ["underline", "strike"] as const) {
      if (style[line] && !decorations.some((d) => d.line === line)) {
        decorations = [
          ...decorations,
          {
            line,
            y: metrics[line] - rise,
            thickness: metrics.thickness,
            color: style.color,
          },
        ];
      }
    }
    const link =
      node.type !== "text" && node.tagName === "a" ? node : outer.link;
    return { scale, rise, decorations, link };
  };
  // a line is of the block's font; its pieces and the lead's markers only extend it, where they don't fit
  const lineOf = (
    style: ComputedStyle,
    top: number,
    pieces: readonly Piece[],
  ): { readonly baseline: number; readonly height: number } => {
    const { ascent, lineHeight } = resolveMetrics(
      resolveFont(style),
      style.fontSize,
    );
    const metrics = [...pieces, ...leadMarkers];
    const above = Math.max(ascent, ...metrics.map((m) => m.ascent));
    const below = Math.max(
      lineHeight - ascent,
      ...metrics.map((m) => m.descent),
    );
    return { baseline: top + above, height: above + below };
  };
  // the lines of a run of inline content
  const layoutInline = (
    inlines: readonly Node[],
    style: ComputedStyle,
    inherited: Inherited,
    x: number,
    y: number,
    width: number,
    // of an image in a line
    maxHeight: number,
  ): LineBox[] => {
    const pre = style.whiteSpace === "pre";
    const { textAlign } = style;
    const lines: LineBox[] = [];
    let nextY = y;
    const pieces: Piece[] = [];
    let paragraph = "";
    let column = 0;
    const visit = (inline: Node, outer: Inherited): void => {
      const inherited = enter(inline, outer);
      const { scale, rise, decorations, link } = inherited;
      const fontSize = inline.style.fontSize * scale;
      switch (inline.type) {
        case "break":
          paragraph += "\n";
          break;
        case "image": {
          const natural = imageSize(inline, fontSize);
          const { width: ownWidth, height: givenHeight } = inline.style;
          const givenWidth = ownWidth && lengthOf(ownWidth, width);
          // one given scales the other as the image, both stretch it
          const ratio = natural.width / natural.height;
          const size = {
            width: givenWidth ?? (givenHeight ?? natural.height) * ratio,
            height: givenHeight ?? (givenWidth ?? natural.width) / ratio,
          };
          if (!size.width) {
            return;
          }
          const scale = Math.min(
            1,
            width / size.width,
            maxHeight / size.height,
          );
          const height = size.height * scale;
          const descent = (natural.descent * height) / natural.height;
          pieces.push({
            type: "image",
            start: paragraph.length,
            end: paragraph.length + 1,
            width: size.width * scale,
            ascent: height - descent + rise,
            descent: descent - rise,
            node: inline,
            link,
          });
          paragraph += "\ufffc";
          break;
        }
        case "text": {
          let text = inline.text;
          if (pre) {
            text = "";
            for (const ch of inline.text) {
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
          if (!fontSize) {
            return;
          }
          // a piece per run of grapheme clusters in one font
          const runs: { text: string; readonly font: Font }[] = [];
          for (const { segment } of graphemes.segment(text)) {
            const { text, font } = toPrinted(inline.style, segment);
            const run = runs.at(-1);
            if (run?.font.name === font.name) {
              run.text += text;
            } else {
              runs.push({ text, font });
            }
          }
          for (const { text, font } of runs) {
            const metrics = resolveMetrics(font, fontSize);
            const ascent = metrics.ascent + rise;
            const start = paragraph.length;
            paragraph += text;
            pieces.push({
              type: "text",
              start,
              end: paragraph.length,
              font,
              fontSize,
              ascent,
              descent: metrics.descent - rise,
              color: inline.style.color,
              decorations: decorations.map((d) => ({
                ...d,
                y: ascent + d.y,
              })),
              node: inline,
              link,
            });
          }
          break;
        }
        default:
          inline.children.forEach((child) => visit(child, inherited));
      }
    };
    inlines.forEach((inline) => visit(inline, inherited));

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
        ? piece.width
        : resolveTextWidth(text, piece.font, piece.fontSize);
    // as a line, which prints a hyphen for a soft one at its end
    const widthOf = (from: number, end: number): number =>
      piecesIn(from, end).reduce(
        (acc, { piece, from, to }) =>
          acc +
          partWidth(
            piece,
            paragraph.slice(from, to).replace(CONTROLS, "") +
              (to === end && paragraph[end - 1] === SOFT_HYPHEN ? "-" : ""),
          ),
        0,
      );

    // the lines by UAX #14; a forced break ending one isn't printed
    let lineFrom = 0;
    const breakLine = (to: number, breakEnd = to, forced = false): void => {
      // spaces at the end don't count, nor, in pre, the ones past the line
      let end = to;
      while (
        end > lineFrom &&
        /\s/.test(paragraph[end - 1]!) &&
        (!pre || widthOf(lineFrom, end) > width)
      ) {
        end--;
      }
      // the last of the text or before a forced break, not justified
      const last = forced || breakEnd === paragraph.length;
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
        const reversed = order.slice(at, segment[1]! - lineFrom + 1).reverse();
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
              paragraph.slice(start, i).replace(CONTROLS, ""),
              (c) => (odd && bidi.getMirroredCharacter(c)) || c,
            );
            if (chars.length) {
              const run = chars.join("");
              const text =
                odd && !SHAPED_RTL.test(run) ? chars.reverse().join("") : run;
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
      if (
        !last &&
        paragraph[breakEnd - 1] === SOFT_HYPHEN &&
        tail &&
        piece?.type === "text"
      ) {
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
              ({ piece, text }) => piece.type === "text" && /^\s+$/.test(text),
            )
          : [],
      );
      const stretch = spaces.size
        ? Math.max(0, width - extent) / spaces.size
        : 0;
      for (const atom of spaces) {
        atom.width += stretch;
        extent += stretch;
      }
      let pen = x;
      if (textAlign === "center") {
        pen += (width - extent) / 2;
      } else if (textAlign === "right" || (textAlign !== "left" && rtl)) {
        pen += width - extent;
      }
      const links: {
        readonly link: ElementNode;
        readonly atoms: typeof atoms;
      }[] = [];
      let previous: ElementNode | undefined;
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
        style,
        nextY,
        line.map(({ piece }) => piece),
      );
      const boxes = takeLead(x, nextY, baseline);
      for (const atom of atoms) {
        const { piece, text, added, x: partX } = atom;
        const y = baseline - piece.ascent;
        boxes.push(
          piece.type === "image"
            ? {
                type: "image",
                node: piece.node,
                x: partX,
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
                  atom === tail && breakEnd > end && breakEnd < paragraph.length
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
          height: baseline + Math.max(...metrics.map((m) => m.descent)) - top,
        });
      }
      lines.push({ type: "line", y: nextY, height, children: boxes });
      nextY += height;
      lineFrom = breakEnd;
    };
    const breaker = new LineBreaker(paragraph);
    let from = 0;
    let opportunity;
    while ((opportunity = breaker.nextBreak())) {
      const { position, required } = opportunity;
      const to =
        from + paragraph.slice(from, position).replace(NEWLINES, "").length;
      const visibleEnd = from + paragraph.slice(from, to).trimEnd().length;
      if (widthOf(lineFrom, visibleEnd) > width) {
        if (to > from && from > lineFrom) {
          breakLine(from);
        }
        for (const { index, segment } of graphemes.segment(
          paragraph.slice(from, visibleEnd),
        )) {
          const start = from + index;
          if (
            start > lineFrom &&
            widthOf(lineFrom, start + segment.length) > width
          ) {
            breakLine(start);
          }
        }
      }
      if (required) {
        breakLine(to, position, true);
      }
      from = position;
    }
    if (from > lineFrom) {
      breakLine(from);
    }
    return lines;
  };
  const layoutBlock = (
    node: ElementNode,
    x: number,
    y: number,
    width: number,
    // the most it can have on a page
    height: number,
    outer: Inherited,
  ): BlockBox => {
    const top = leadTop ?? y;
    if (isAnchor(node)) {
      leadAnchors.push(node);
    }
    const {
      display,
      borderTopWidth = 0,
      borderRightWidth = 0,
      borderBottomWidth = 0,
      borderLeftWidth = 0,
      padding = 0,
      paddingTop = padding,
      paddingRight = padding,
      paddingBottom = padding,
      paddingLeft = padding,
    } = node.style;
    const { tagName, children: childNodes } = node;
    // the left padding, widened to fit the markers, numbers of as many digits
    // being as wide
    const left = childNodes.reduce((acc, child) => {
      const marker = child.type === "text" ? undefined : child.marker;
      if (!marker) {
        return acc;
      }
      const widest =
        marker.type === "text"
          ? { ...marker, text: marker.text.replace(/\d/g, "0") }
          : marker;
      return Math.max(acc, Math.ceil(-toMarker(widest, 0).box.x));
    }, borderLeftWidth + paddingLeft);
    const contentX = x + left;
    const contentWidth = Math.max(
      0,
      width - left - borderRightWidth - paddingRight,
    );
    let contentHeight = Math.max(
      0,
      height - borderTopWidth - paddingTop - paddingBottom - borderBottomWidth,
    );
    let nextY = y + borderTopWidth + paddingTop;
    const children: FlowBox[] = [];
    const inherited = enter(node, outer);

    if (display === "table-row") {
      const cells = childNodes.filter((child) => child.type !== "text");
      // the cells without a width share what the others leave
      const widths = cells.map(
        ({ style }) => style.width && lengthOf(style.width, contentWidth),
      );
      const free = widths.reduce<number>(
        (acc, w) => acc - (w || 0),
        contentWidth,
      );
      const auto = widths.filter((w) => !w).length;
      let nextX = contentX;
      const rowTop = leadTop;
      const boxes = cells.map((cell, i) => {
        const cellWidth = widths[i] || free / auto;
        leadTop = rowTop;
        const box = layoutBlock(
          cell,
          nextX,
          nextY,
          cellWidth,
          contentHeight,
          inherited,
        );
        nextX += cellWidth;
        return box;
      });
      const height = boxes.reduce((acc, b) => Math.max(acc, b.height), 0);
      // a row stretches its cells to its height, or puts them at its bottom
      children.push(
        ...boxes.map((b) =>
          b.node.style.verticalAlign === "bottom"
            ? lower(b, height - b.height)
            : { ...b, height },
        ),
      );
      nextY += height;
    } else {
      // the margins between the last box and the next, which collapse
      let pending: number[] = [];
      // the child whose top margin the parent has added with this block's
      const first = adjoined(node, "Top");
      childNodes.forEach((child, i) => {
        if (child.type !== "block") {
          // a run of inline content, laid out at its first
          if (i > 0 && childNodes[i - 1]!.type !== "block") {
            return;
          }
          nextY += collapse(pending);
          pending = [];

          const { ascent, lineHeight } = resolveMetrics(
            resolveFont(node.style),
            node.style.fontSize,
          );
          // whole, as sums of fractions may exceed the page
          const maxHeight = Math.floor(
            roomBeside(nextY - (leadTop ?? nextY), contentHeight) -
              (lineHeight - ascent),
          );
          const end = childNodes.findIndex(
            (c, j) => j > i && c.type === "block",
          );
          const lines = layoutInline(
            childNodes.slice(i, end < 0 ? undefined : end),
            node.style,
            inherited,
            contentX,
            nextY,
            contentWidth,
            maxHeight,
          );
          for (const line of lines) {
            children.push(line);
            nextY += line.height;
          }
          return;
        }
        if (child !== first) {
          nextY += collapse([...pending, ...marginsAt(child, "Top")]);
        }
        if (child.marker) {
          leadMarkers.push(
            toMarker(child.marker, contentX + (child.style.marginLeft ?? 0)),
          );
        }
        const lead = leadTop;
        const { marginLeft = 0, marginRight = 0 } = child.style;
        const box = layoutBlock(
          child,
          contentX + marginLeft,
          nextY,
          Math.max(0, contentWidth - marginLeft - marginRight),
          contentHeight,
          inherited,
        );
        if (child.style.display === "table-header-group") {
          // repeated on every page of the rows below
          contentHeight = roomBeside(box.height, contentHeight);
          // a heading above the table stays with the first row too
          leadTop = lead == null ? lead : lead + box.height;
        }
        children.push(box);
        nextY = box.y + box.height;
        pending = marginsAt(child, "Bottom");
      });
      // unless the parent adds them with this block's
      if (!adjoined(node, "Bottom")) {
        nextY += collapse(pending);
      }
    }
    // an item without lines is a line of its markers
    if (tagName === "li" && leadMarkers.length) {
      const { baseline, height } = lineOf(node.style, y, []);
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

    if (node.style.breakAfter === "avoid") {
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
      node,
    };
  };
  return layoutBlock(root, x, y, width, pageHeight, {
    scale: 1,
    rise: 0,
    decorations: [],
  });
};

// the height left on a page by what stays on it too, unless that takes more than a quarter, as CSS limits the heads of tables
// https://drafts.csswg.org/css-tables-3/#repeated-headers
const roomBeside = (kept: number, height: number): number =>
  kept <= height / 4 ? height - kept : height;

// in pt, a percentage being of the width
const lengthOf = (length: number | `${number}%`, width: number): number =>
  typeof length === "string" ? (parseFloat(length) * width) / 100 : length;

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
// CSS: no border or padding between them, and not the root nor a row or its
// cell, which lay out their children on their own
const adjoined = (node: ElementNode, side: Side): ElementNode | undefined => {
  const child = side === "Top" ? node.children[0] : node.children.at(-1);
  return node.parent &&
    child?.type === "block" &&
    !node.style[`border${side}Width`] &&
    !(node.style[`padding${side}`] ?? node.style.padding) &&
    node.style.display !== "table-row" &&
    node.parent.style.display !== "table-row"
    ? child
    : undefined;
};

// a block's margin with those of the children it collapses with
const marginsAt = (node: ElementNode, side: Side): number[] => {
  const own = node.style[`margin${side}`] ?? 0;
  const child = adjoined(node, side);
  return child ? [own, ...marginsAt(child, side)] : [own];
};

const SOFT_HYPHEN = "\u00ad";

// what only breaks and orders the text of lines, and isn't printed
export const CONTROLS =
  /[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}\u00ad\u200b\u2060\ufeff]/gu;

const NEWLINES = /[\r\n\u2028\u2029]+$/;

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
  readonly link: ElementNode | undefined;
} & (
  | ({ readonly type: "text"; readonly node: TextNode } & TextFormat)
  | {
      readonly type: "image";
      readonly node: ElementNode;
      readonly width: number;
    }
);

const within = (tag: Tag | undefined, ancestor: Tag): boolean =>
  !!tag && (tag === ancestor || within(tag.parent, ancestor));

// the head of a table as its other pages show it: without what is there once,
// the anchors, the links and the marker of the item the table is in
const repeat = <T extends FlowBox>(box: T, table: Tag): T => ({
  ...box,
  children:
    box.type === "block"
      ? box.children.map((child) => repeat(child, table))
      : box.children.filter(
          (child) =>
            (child.type === "text" || child.type === "image") &&
            (!child.node ||
              child.node.tag.type === "Artifact" ||
              within(child.node.tag, table)),
        ),
});

// A part of the flow shown on a page.
interface Slice {
  readonly boxes: readonly FlowBox[];
  readonly frames: readonly BlockBox[];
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
): readonly Page[] => {
  const contentTop = root.y;
  const breakables: BreakableBox[] = [];
  let order = 0;
  // the next box stays with the one before it
  let kept = false;
  const collect = (
    box: FlowBox,
    breakBefore: boolean,
    header?: BlockBox,
  ): void => {
    const row = box.type === "block" && box.node.style.display === "table-row";
    // a row keeps together, unless it is taller than a page
    if (
      box.type !== "block" ||
      box.children.length === 0 ||
      (row && box.height <= contentHeight)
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
      if (row) {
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
          if (
            child.type === "block" &&
            child.node.style.display === "table-header-group"
          ) {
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
    kept ||= box.type === "block" && box.node.style.breakAfter === "avoid";
  };
  collect(root, true);

  const frames: BlockBox[] = [];
  const collectFrames = (box: FlowBox): void => {
    if (box.type === "block") {
      const { style } = box.node;
      if (
        style.backgroundColor ||
        style.borderTopWidth ||
        style.borderRightWidth ||
        style.borderBottomWidth ||
        style.borderLeftWidth
      ) {
        frames.push(box);
      }
      box.children.forEach(collectFrames);
    }
  };
  collectFrames(root);
  const framesIn = (top: number, bottom: number): BlockBox[] =>
    frames.filter((f) => f.y < bottom && f.y + f.height > top);
  const breaksAt = (i: number): boolean => {
    const box = breakables[i]?.box;
    return box?.type === "block" && box.node.style.breakAfter === "page";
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
    // margins after a page break are kept, but push nothing out of the page
    const { box } = first;
    const before = breaksAt(from - 1) && breakables[from - 1]!.bottom;
    const top = Math.max(
      before === false ? first.top : before,
      box.y + box.height - contentHeight,
    );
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
    // a frame shows up to where the next page with content starts, which is
    // the page break before it, if any
    let next = end;
    while (breaksAt(next)) {
      next++;
    }
    const nextTop =
      next > end ? breakables[next - 1]!.bottom : breakables[next]?.top;
    const bottom = Math.min(top + room, nextTop ?? Infinity);
    const slices: Slice[] = [];
    if (header) {
      slices.push({
        boxes: [repeat(header, header.node.tag)],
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
