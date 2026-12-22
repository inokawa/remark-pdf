import { LineBreaker } from "linebreak";
import bidiFactory from "bidi-js";
import {
  SIDES,
  type Color,
  type ComputedStyle,
  type ElementNode,
  type Node,
  type Side,
  type Style,
  type Tag,
  type TextNode,
} from "./tree.js";

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

// the widths
type Borders = Record<Side, number>;

// painted with the background and the borders of an element
export interface FramedRect extends Rect {
  readonly node: ElementNode;
  readonly borders: Readonly<Borders>;
}

interface BlockBox extends FramedRect {
  readonly type: "block";
  readonly children: readonly FlowBox[];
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
  readonly line: "underline" | "strike";
  // its middle, below the top of the text
  readonly y: number;
  readonly thickness: number;
  readonly color: Color;
}

interface TextFormat {
  readonly font: Font;
  readonly fontSize: number;
  readonly color: Color;
  readonly letterSpacing?: number;
  readonly decorations?: readonly Decoration[];
}

export interface TextBox extends Omit<Rect, "height"> {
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

// the part of an inline element or an image in a line
interface FrameBox extends FramedRect {
  readonly type: "frame";
}

type LineChild = TextBox | ImageBox | AnchorBox | LinkBox | FrameBox;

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
  readonly textWidth: (
    text: string,
    font: Font,
    fontSize: number,
    letterSpacing?: number,
  ) => number;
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
  readonly rise: number;
  readonly decorations: readonly Decoration[];
  readonly link?: ElementNode;
}

// of the ascent and the font size around it
const SUPER_RISE = 0.3;
const SUB_DROP = 1 / 6;
// half the height of an x
const MIDDLE_RISE = 1 / 4;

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
  // of the tables and their cells
  const tableParts = new Map<ElementNode, TablePart>();
  const partOf = (node: ElementNode): TablePart =>
    tableParts.get(node) ?? { ...node.style, borders: bordersOf(node) };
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
    const { fontSize, color, marginRight } = node.style;
    const end = contentX - marginOf(marginRight);
    if (node.type === "text") {
      const { text, font } = toPrinted(node.style, node.text);
      const { ascent, descent } = resolveMetrics(font, fontSize);
      const width = resolveTextWidth(text, font, fontSize);
      const format = { font, fontSize, color };
      return {
        box: { type: "text", node, text, format, x: end - width, width },
        ascent,
        descent,
      };
    }
    const { width, height, descent } = imageSize(node, fontSize);
    return {
      box: { type: "image", node, x: end - width, width, height },
      ascent: height - descent,
      descent,
    };
  };
  const metricsOf = (style: ComputedStyle) =>
    resolveMetrics(resolveFont(style), style.fontSize);
  // how far its vertical-align raises what is in a line
  const shiftOf = (
    { style: { verticalAlign }, parent }: ElementNode,
    { ascent, descent }: { readonly ascent: number; readonly descent: number },
  ): number => {
    const { style } = parent!;
    const { fontSize } = style;
    const around = metricsOf(style);
    switch (verticalAlign) {
      case "super":
        return around.ascent * SUPER_RISE;
      case "sub":
        return -fontSize * SUB_DROP;
      case "middle":
        return fontSize * MIDDLE_RISE - (ascent - descent) / 2;
      // of the text around it, in place of the line
      case "top":
        return around.ascent - ascent;
      case "bottom":
        return descent - around.descent;
      default:
        return 0;
    }
  };
  const enter = (node: Node, outer: Inherited): Inherited => {
    let { rise, decorations } = outer;
    const { style } = node;
    const metrics = metricsOf(style);
    if (node.type === "inline") {
      rise += shiftOf(node, metrics);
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
    return { rise, decorations, link };
  };
  // a line is of the block's font; its pieces and the lead's markers only extend it, where they don't fit
  const lineOf = (
    style: ComputedStyle,
    top: number,
    pieces: readonly Piece[],
  ): { readonly baseline: number; readonly height: number } => {
    const { ascent, lineHeight } = metricsOf(style);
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
    const frames: InlineFrame[] = [];
    let paragraph = "";
    let column = 0;
    const visit = (
      inline: Node,
      outer: Inherited,
      outerFrames: readonly InlineFrame[],
    ): void => {
      const inherited = enter(inline, outer);
      const { rise, decorations } = inherited;
      const { fontSize } = inline.style;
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
          if (!size.width || !size.height) {
            return;
          }
          const top = edgeOf(inline, "Top");
          const edges = top + edgeOf(inline, "Bottom");
          const sides = edgeOf(inline, "Left") + edgeOf(inline, "Right");
          const scale = Math.max(
            0,
            Math.min(
              1,
              (width - sides) / size.width,
              (maxHeight - edges) / size.height,
            ),
          );
          const height = size.height * scale;
          const below = (natural.descent * height) / natural.height;
          const above = height + edges - below;
          const shift =
            rise + shiftOf(inline, { ascent: above, descent: below });
          const ascent = above + shift;
          const descent = below - shift;
          const start = paragraph.length;
          const end = start + 1;
          const frame = {
            node: inline,
            start,
            end,
            ascent: ascent - marginOf(inline.style.marginTop),
            descent: descent - marginOf(inline.style.marginBottom),
          };
          frames.push(frame);
          pieces.push({
            type: "image",
            start,
            end,
            width: size.width * scale,
            height,
            top,
            ascent,
            descent,
            node: inline,
            frames: [...outerFrames, frame],
          });
          paragraph += "\ufffc";
          break;
        }
        case "text": {
          let text = inline.text;
          if (inline.style.whiteSpace === "pre") {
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
              letterSpacing: inline.style.letterSpacing,
              decorations: decorations.map((d) => ({
                ...d,
                y: ascent + d.y,
              })),
              node: inline,
              frames: outerFrames,
            });
          }
          break;
        }
        default: {
          const { ascent, descent } = metricsOf(inline.style);
          const start = paragraph.length;
          const frame = {
            node: inline,
            start,
            end: start,
            ascent: ascent + rise + insetOf(inline, "Top"),
            descent: descent - rise + insetOf(inline, "Bottom"),
          };
          const sides = edgeOf(inline, "Left") + edgeOf(inline, "Right");
          const isFrame =
            sides > 0 ||
            inline.tagName === "a" ||
            isFramed(inline, bordersOf(inline));
          inline.children.forEach((child) =>
            visit(
              child,
              inherited,
              isFrame ? [...outerFrames, frame] : outerFrames,
            ),
          );
          if (isFrame) {
            if (sides && paragraph.length === start) {
              // a blank as wide as its edges, such as a line to write on
              pieces.push({
                type: "image",
                start,
                end: start + 1,
                width: 0,
                height: 0,
                top: 0,
                ascent: ascent + rise,
                descent: descent - rise,
                node: inline,
                frames: [...outerFrames, frame],
              });
              paragraph += "\ufffc";
            }
            frame.end = paragraph.length;
            frames.push(frame);
          }
        }
      }
    };
    // a link around the block has no ends in it
    const { link } = inherited;
    const outerFrames = link
      ? [{ node: link, start: -1, end: -1, ascent: 0, descent: 0 }]
      : [];
    inlines.forEach((inline) => visit(inline, inherited, outerFrames));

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
        : resolveTextWidth(
            text,
            piece.font,
            piece.fontSize,
            piece.letterSpacing,
          );
    // whether a part of the paragraph has the start or the end of a frame
    const starts = ({ start }: InlineFrame, from: number, to: number) =>
      from <= start && start < to;
    const ends = ({ end }: InlineFrame, from: number, to: number) =>
      from < end && end <= to;
    const edgesIn = (from: number, to: number): number =>
      frames.reduce(
        (acc, frame) =>
          acc +
          (starts(frame, from, to) ? edgeOf(frame.node, "Left") : 0) +
          (ends(frame, from, to) ? edgeOf(frame.node, "Right") : 0),
        0,
      );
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
        edgesIn(from, end),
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
      let extent = atoms.reduce(
        (acc, { width }) => acc + width,
        edgesIn(lineFrom, end),
      );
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
      // of each frame, what is next to each other
      const fragments: {
        readonly frame: InlineFrame;
        readonly x: number;
        width: number;
        readonly pieces: Piece[];
      }[] = [];
      const visual = atoms.toSorted((a, b) => a.place - b.place);
      visual.forEach((atom, i) => {
        const { piece } = atom;
        const previous = visual[i - 1]?.piece.frames;
        const next = visual[i + 1]?.piece.frames;
        for (const frame of piece.frames) {
          if (!previous?.includes(frame)) {
            const isStart = starts(frame, lineFrom, end);
            pen += isStart ? marginOf(frame.node.style.marginLeft) : 0;
            fragments.push({ frame, x: pen, width: 0, pieces: [] });
            pen += isStart ? insetOf(frame.node, "Left") : 0;
          }
        }
        atom.x = pen;
        pen += atom.width;
        for (const frame of piece.frames.toReversed()) {
          const fragment = fragments.findLast((f) => f.frame === frame)!;
          fragment.pieces.push(piece);
          if (!next?.includes(frame)) {
            const isEnd = ends(frame, lineFrom, end);
            pen += isEnd ? insetOf(frame.node, "Right") : 0;
            fragment.width = pen - fragment.x;
            pen += isEnd ? marginOf(frame.node.style.marginRight) : 0;
          }
        }
      });
      const { baseline, height } = lineOf(
        style,
        nextY,
        line.map(({ piece }) => piece),
      );
      const boxes = takeLead(x, nextY, baseline);
      for (const { frame, x, width } of fragments) {
        const { node, ascent, descent } = frame;
        const borders = bordersOf(node);
        if (node.type !== "block" && isFramed(node, borders)) {
          boxes.push({
            type: "frame",
            node,
            x,
            y: baseline - ascent,
            width,
            height: ascent + descent,
            borders: {
              ...borders,
              Left: starts(frame, lineFrom, end) ? borders.Left : 0,
              Right: ends(frame, lineFrom, end) ? borders.Right : 0,
            },
          });
        }
      }
      for (const atom of atoms) {
        const { piece, text, added, x: partX } = atom;
        if (piece.type === "image" && !piece.width) {
          continue;
        }
        const y = baseline - piece.ascent;
        boxes.push(
          piece.type === "image"
            ? {
                type: "image",
                node: piece.node,
                x: partX,
                y: y + piece.top,
                width: piece.width,
                height: piece.height,
              }
            : {
                type: "text",
                x: partX,
                y,
                width: atom.width,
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
      for (const { frame, x, width, pieces } of fragments) {
        if (frame.node.tagName === "a") {
          const top = baseline - Math.max(...pieces.map((p) => p.ascent));
          boxes.push({
            type: "link",
            link: frame.node,
            x,
            y: top,
            width,
            height: baseline + Math.max(...pieces.map((p) => p.descent)) - top,
          });
        }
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
        // not after spaces alone, as the indent of code, which isn't full
        if (to > from && /\S/.test(paragraph.slice(lineFrom, from))) {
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
    const { children: childNodes, style } = node;
    const { display } = style;
    if (display === "table") {
      resolveTable(node, tableParts);
    }
    const { borders } = partOf(node);
    const inset = (side: Side): number => insetOf(node, side, borders[side]);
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
    }, inset("Left"));
    const contentX = x + left;
    const contentWidth = Math.max(0, width - left - inset("Right"));
    let contentHeight = Math.max(0, height - inset("Top") - inset("Bottom"));
    let nextY = y + inset("Top");
    const children: FlowBox[] = [];
    const inherited = enter(node, outer);
    // the margins between the last box and the next, which collapse
    let pending: number[] = [];

    if (display === "table-row") {
      const cells = blocksIn(node);
      // the cells without a width share what the others leave
      const parts = cells.map(partOf);
      const widths = parts.map(
        ({ width }) => width && lengthOf(width, contentWidth),
      );
      const free = widths.reduce<number>(
        (acc, w) => acc - (w || 0),
        contentWidth,
      );
      const auto = widths.filter((w) => !w).length;
      let nextX = contentX;
      const rowTop = leadTop;
      const boxes = cells.map((cell, i) => {
        // ignored if they leave nothing for the others
        const cellWidth = !auto
          ? (Number(widths[i]) / (contentWidth - free)) * contentWidth
          : free > 0
            ? widths[i] || free / auto
            : contentWidth / cells.length;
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
      const least = Math.max(
        style.height ?? 0,
        ...parts.map((part) => part.height ?? 0),
      );
      const height = Math.max(
        Math.min(least, contentHeight),
        ...boxes.map((b) => b.height),
      );
      // a row stretches its cells to its height
      children.push(
        ...boxes.map((b) => {
          const { verticalAlign } = b.node.style;
          const dy =
            verticalAlign === "bottom"
              ? height - b.height
              : verticalAlign === "middle"
                ? (height - b.height) / 2
                : 0;
          return { ...lower(b, dy), y: b.y, height };
        }),
      );
      nextY += height;
    } else {
      // an item with nothing to show is a line of its markers
      if (node.marker && !shows(node)) {
        const { baseline, height } = lineOf(style, nextY, []);
        children.push({
          type: "line",
          y: nextY,
          height,
          children: takeLead(contentX, nextY, baseline),
        });
        nextY += height;
      }
      // the parent has added the margins of the children it starts with
      let leading = adjoins(node, "Top");
      childNodes.forEach((child, i) => {
        if (child.type !== "block") {
          // a run of inline content, laid out at its first
          if (i > 0 && childNodes[i - 1]!.type !== "block") {
            return;
          }
          const at = nextY + collapse(pending);
          const { ascent, lineHeight } = metricsOf(style);
          // whole, as sums of fractions may exceed the page
          const maxHeight = Math.floor(
            roomBeside(at - (leadTop ?? at), contentHeight) -
              (lineHeight - ascent),
          );
          const end = childNodes.findIndex(
            (c, j) => j > i && c.type === "block",
          );
          const lines = layoutInline(
            childNodes.slice(i, end < 0 ? undefined : end),
            style,
            inherited,
            contentX,
            at,
            contentWidth,
            maxHeight,
          );
          // without lines, it lets the margins around it collapse, as in CSS
          if (!lines.length) {
            return;
          }
          leading = false;
          nextY = at;
          pending = [];
          for (const line of lines) {
            children.push(line);
            nextY += line.height;
          }
          return;
        }
        const {
          breakAfter,
          breakBefore,
          display,
          marginLeft,
          marginRight,
          width: ownWidth,
        } = child.style;
        const left = marginOf(marginLeft);
        if (isEmpty(child)) {
          // with nothing to show, its margins collapse with those around it
          if (!leading) {
            pending.push(...marginsIn(child));
          }
        } else {
          if (!leading) {
            nextY += collapse([
              ...(breakBefore === "page" ? [] : pending),
              ...marginsAt(child, "Top"),
            ]);
          }
          leading = false;
          // a page break takes the margins before it
          pending = breakAfter === "page" ? [] : marginsAt(child, "Bottom");
        }
        if (child.marker) {
          leadMarkers.push(toMarker(child.marker, contentX + left));
        }
        const lead = leadTop;
        const room = Math.max(0, contentWidth - left - marginOf(marginRight));
        const given = ownWidth && lengthOf(ownWidth, contentWidth);
        const width =
          given == null
            ? room
            : display === "table"
              ? // its borders and padding are in it, as in HTML
                Math.min(room, given)
              : given + insetOf(child, "Left") + insetOf(child, "Right");
        const indent =
          marginLeft !== "auto"
            ? left
            : Math.max(0, room - width) / (marginRight === "auto" ? 2 : 1);
        const box = layoutBlock(
          child,
          contentX + indent,
          nextY,
          width,
          contentHeight,
          inherited,
        );
        if (leadMarkers.length && box.height) {
          // a block no line took the markers of is in the middle of their line
          const { baseline, height } = lineOf(style, nextY, []);
          children.push(
            {
              type: "line",
              y: nextY,
              height,
              children: takeLead(contentX, nextY, baseline),
            },
            lower(box, Math.max(0, (height - box.height) / 2)),
          );
          nextY += Math.max(height, box.height);
          return;
        }
        if (display === "table-header-group") {
          // repeated on every page of the rows below
          contentHeight = roomBeside(box.height, contentHeight);
          // a heading above the table stays with the first row too
          leadTop = lead == null ? lead : lead + box.height;
        }
        children.push(box);
        nextY = box.y + box.height;
      });
      // unless the parent adds them with this block's, it ends the document or
      // has a height, which they are in
      if (
        node !== root &&
        !adjoins(node, "Bottom") &&
        (display === "table-cell" || !style.height)
      ) {
        nextY += collapse(pending);
      }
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

    if (style.breakAfter === "avoid") {
      leadTop = top;
    } else if (!children.length) {
      leadTop = undefined;
    }

    return {
      type: "block",
      x,
      y,
      width,
      height: Math.max(
        nextY - y + inset("Bottom"),
        // the least it has; a row aligns a cell by its content, an empty one is a line high
        display === "table-cell"
          ? childNodes.length || style.height != null
            ? 0
            : inset("Top") + metricsOf(style).lineHeight + inset("Bottom")
          : Math.min(
              height,
              inset("Top") + (style.height ?? 0) + inset("Bottom"),
            ),
      ),
      children,
      node,
      borders,
    };
  };
  return layoutBlock(root, x, y, width, pageHeight, {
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

const marginOf = (margin: number | "auto" = 0): number =>
  margin === "auto" ? 0 : margin;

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

const bordersOf = ({ style }: ElementNode): Borders => ({
  Top: style.borderTopWidth ?? 0,
  Right: style.borderRightWidth ?? 0,
  Bottom: style.borderBottomWidth ?? 0,
  Left: style.borderLeftWidth ?? 0,
});

// between the edge of a block and its content
const insetOf = (
  { style }: ElementNode,
  side: Side,
  border = style[`border${side}Width`] ?? 0,
): number => border + (style[`padding${side}`] ?? style.padding ?? 0);

// of an inline element or an image, beside its content
const edgeOf = (node: ElementNode, side: Side): number =>
  marginOf(node.style[`margin${side}`]) + insetOf(node, side);

const isFramed = (
  { style }: ElementNode,
  borders: Readonly<Borders>,
): boolean => !!style.backgroundColor || SIDES.some((side) => borders[side]);

interface TablePart {
  readonly borders: Borders;
  readonly width?: Style["width"];
  readonly height?: number;
}

const blocksIn = (node: ElementNode): ElementNode[] =>
  node.children.filter((child): child is ElementNode => child.type === "block");

const rowsOf = (node: ElementNode): ElementNode[][] =>
  blocksIn(node).flatMap((child) =>
    child.style.display === "table-row" ? [blocksIn(child)] : rowsOf(child),
  );

const resolveTable = (
  table: ElementNode,
  parts: Map<ElementNode, TablePart>,
): void => {
  parts.set(table, { borders: bordersOf(table) });
  const rows = rowsOf(table);
  rows.forEach((cells, i) => {
    cells.forEach((cell, j) => {
      const borders = bordersOf(cell);
      // as in CSS's fixed table layout
      const column = cells.length === rows[0]!.length ? rows[0]![j]! : cell;
      parts.set(cell, {
        borders,
        width: column.style.width,
        // the rows share the table's
        height: Math.max(
          cell.style.height ?? 0,
          (table.style.height ?? 0) / rows.length,
        ),
      });
      const edges = [
        [cells[j - 1], "Right", "Left"],
        [rows[i - 1]?.[j], "Bottom", "Top"],
        [j === 0 && table, "Left", "Left"],
        [i === 0 && table, "Top", "Top"],
        [j === cells.length - 1 && table, "Right", "Right"],
        [i === rows.length - 1 && table, "Bottom", "Bottom"],
      ] as const;
      for (const [neighbor, theirs, ours] of edges) {
        const other = neighbor && parts.get(neighbor)?.borders;
        // the wider one stays, as in CSS
        if (other) {
          if (other[theirs] < borders[ours]) {
            other[theirs] = 0;
          } else {
            borders[ours] = 0;
          }
        }
      }
    });
  });
};

// the largest positive margin and the most negative one, as CSS collapses them
const collapse = (margins: readonly number[]): number =>
  Math.max(0, ...margins) + Math.min(0, ...margins);

// an inline element with nothing in it, which makes no line
const isBare = (node: Node): boolean =>
  node.type === "inline" && node.children.every(isBare);

// a block with nothing to show, no line, border, padding, height nor marker,
// whose margins collapse through it, as in CSS
const isEmpty = (node: Node): boolean =>
  node.type === "block" &&
  !node.marker &&
  !node.style.display?.startsWith("table") &&
  !insetOf(node, "Top") &&
  !insetOf(node, "Bottom") &&
  !node.style.height &&
  node.style.breakBefore !== "page" &&
  node.style.breakAfter !== "page" &&
  !shows(node);

// if a block has a child with something to show
const shows = (node: ElementNode): boolean =>
  node.children.some((child) => !isBare(child) && !isEmpty(child));

// if a block's margin collapses with those of the children at its edge, as in
// CSS: no border, padding, height (below) or line of markers between them,
// and not the root nor a row or its cell, which lay out their children on
// their own
const adjoins = (node: ElementNode, side: Side): boolean =>
  !!node.parent &&
  !insetOf(node, side) &&
  (side === "Top" ? !node.marker || shows(node) : !node.style.height) &&
  node.style.display !== "table-row" &&
  node.parent.style.display !== "table-row";

// all the margins in a block with nothing to show
const marginsIn = (node: ElementNode): number[] => [
  marginOf(node.style.marginTop),
  marginOf(node.style.marginBottom),
  ...blocksIn(node).flatMap(marginsIn),
];

// the margins at an edge of a block that collapse with its own: those of the
// children with nothing to show and of the first one shown
const marginsAt = (node: ElementNode, side: Side): number[] => {
  const margins = [marginOf(node.style[`margin${side}`])];
  if (adjoins(node, side)) {
    const children =
      side === "Top" ? node.children : node.children.toReversed();
    for (const child of children) {
      if (isEmpty(child)) {
        margins.push(...marginsIn(child as ElementNode));
      } else if (!isBare(child)) {
        if (child.type === "block") {
          margins.push(...marginsAt(child, side));
        }
        break;
      }
    }
  }
  return margins;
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

// an inline element or an image
interface InlineFrame {
  readonly node: ElementNode;
  // its range of the paragraph
  readonly start: number;
  readonly end: number;
  // of its borders, above and below the baseline
  readonly ascent: number;
  readonly descent: number;
}

type Piece = {
  // its range of the paragraph
  readonly start: number;
  readonly end: number;
  // above and below the baseline
  readonly ascent: number;
  readonly descent: number;
  // what it is in, from the outermost
  readonly frames: readonly InlineFrame[];
} & (
  | ({ readonly type: "text"; readonly node: TextNode } & TextFormat)
  | {
      readonly type: "image";
      readonly node: ElementNode;
      readonly width: number;
      readonly height: number;
      // the room above it
      readonly top: number;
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
            child.type !== "anchor" &&
            child.type !== "link" &&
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
  // a page ends with it
  breakAfter: boolean;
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
    const start = breakables.length;
    const style = box.type === "block" ? box.node.style : undefined;
    kept ||= style?.breakBefore === "avoid";
    const row = style?.display === "table-row";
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
        breakAfter: false,
        header,
        order: order++,
      });
      kept = false;
    } else {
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
          breakable.breakAfter = false;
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
            // which stays with the body, if any
            kept = i < box.children.length - 1;
          }
        });
      }
      if (breakables.length > start) {
        breakables[start]!.top = box.y;
        breakables.at(-1)!.bottom = box.y + box.height;
      }
    }
    if (style) {
      const { breakBefore, breakAfter } = style;
      if (breakBefore === "page" && start > 0) {
        breakables[start - 1]!.breakAfter = true;
      }
      kept ||= breakAfter === "avoid";
      if (breakAfter === "page" && breakables.length > start) {
        breakables.at(-1)!.breakAfter = true;
      }
    }
  };
  collect(root, true);

  const frames: BlockBox[] = [];
  const collectFrames = (box: FlowBox): void => {
    if (box.type === "block") {
      const { style } = box.node;
      if (
        // for its bbox
        style.display === "table" ||
        isFramed(box.node, box.borders)
      ) {
        frames.push(box);
      }
      box.children.forEach(collectFrames);
    }
  };
  collectFrames(root);
  const framesIn = (top: number, bottom: number): BlockBox[] =>
    frames.filter((f) => f.y < bottom && f.y + f.height > top);
  // a page break alone, which fits on any page and leaves one blank at the end
  const isBreak = ({ box, breakAfter }: BreakableBox): boolean =>
    breakAfter && !box.height;
  // margins after a page break are kept
  const topOf = (i: number): number => {
    const { top } = breakables[i] ?? { top: Infinity };
    const previous = breakables[i - 1];
    return previous?.breakAfter ? Math.min(previous.bottom, top) : top;
  };

  const pages: Page[] = [];
  for (let from = 0; from < breakables.length;) {
    const first = breakables[from]!;
    const { box } = first;
    // but push nothing out of the page
    const top = Math.max(topOf(from), box.y + box.height - contentHeight);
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
      !breakables[end - 1]!.breakAfter &&
      (breakables[end]!.bottom - top <= room || isBreak(breakables[end]!))
    ) {
      end++;
    }
    if (end < breakables.length && !breakables[end - 1]!.breakAfter) {
      // at the last box a page may break before, or else where it overflows
      let at = end;
      while (at > from && !breakables[at]!.breakBefore) {
        at--;
      }
      end = at > from ? at : end;
    }
    // a frame shows up to where the next page starts
    const bottom = Math.min(top + room, topOf(end));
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
    from = end;
  }
  // a page break alone at the end leaves a page blank
  if (breakables.slice(-1).some(isBreak)) {
    pages.push([]);
  }
  return pages;
};
