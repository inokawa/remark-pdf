import { LineBreaker } from "linebreak";
import bidiFactory from "bidi-js";
import {
  SIDES,
  type Color,
  type ComputedStyle,
  type ElementNode,
  type Node,
  type Side,
  type TextNode,
  blocksIn,
  rowsOf,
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
  // where its content ends, if its height leaves room below
  readonly fill?: number;
  // the top of what stays on a page with what follows it
  readonly keptTop?: number;
  readonly kept?: boolean;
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
  // if the end of the line took a space after it in the text
  readonly spaced?: boolean;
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
  // of markers, with the next block beside it
  readonly beside?: boolean;
  readonly type: "line";
  readonly children: readonly LineChild[];
  readonly kept?: boolean;
  // how many footnotes are called up to its end
  readonly calls?: number;
}

type FlowBox = BlockBox | LineBox;

export type Box = FlowBox | LineChild;

type Flows = readonly [
  root: BlockBox,
  footnoteArea: BlockBox,
  ...footnotes: BlockBox[],
];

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
  // lineHeight is of a line, which has more than ascent and descent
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
  footnoteArea: ElementNode,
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
): Flows => {
  const footnotes: ElementNode[] = [];
  // what the first line laid out takes, leaving none: the markers of the
  // items and the anchors of the elements it starts
  let leadMarkers: Marker[] = [];
  let leadAnchors: ElementNode[] = [];
  const tableParts = new Map<ElementNode, TablePart>();
  // of a cell, with the borders as its table resolves them
  const insetIn = (cell: ElementNode, side: Side): number =>
    insetOf(cell, side, tableParts.get(cell)!.borders[side]);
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
  // above and below the text, half of what the line has beyond it, as CSS
  const leadingOf = (m: {
    ascent: number;
    descent: number;
    lineHeight: number;
  }) => (m.lineHeight - m.ascent - m.descent) / 2;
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
    const own = metricsOf(style);
    const leading = leadingOf(own);
    const larger = pieces.map((piece) => {
      if (piece.type !== "text" || piece.fontSize <= style.fontSize) {
        return piece;
      }
      // larger text has the half-leading of its size, as the line has
      const half = leadingOf(resolveMetrics(piece.font, piece.fontSize));
      return { ascent: piece.ascent + half, descent: piece.descent + half };
    });
    const metrics = [...larger, ...leadMarkers];
    const above = Math.max(
      own.ascent + leading,
      ...metrics.map((m) => m.ascent),
    );
    const below = Math.max(
      own.descent + leading,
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
    const callsBefore = footnotes.length;
    const callsAt: number[] = [];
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
        case "float":
          footnotes.push(inline);
          callsAt.push(paragraph.length);
          break;
        case "break":
          paragraph += "\n";
          column = 0;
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
          let text = "";
          for (const ch of inline.text) {
            if (ch === "\t" && inline.style.whiteSpace === "pre") {
              const spaces = 8 - (column % 8);
              text += " ".repeat(spaces);
              column += spaces;
            } else {
              text += ch;
              column = NEWLINES.test(ch) ? 0 : column + 1;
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
            // from its first line with something to its last one
            const inner = paragraph.slice(start).replace(/^\n+/, "");
            frame.start = paragraph.length - inner.length;
            frame.end = frame.start + inner.replace(/\n+$/, "").length;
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
    // whether a frame starts or ends on the line or in the spaces at its breaks
    const starts = ({ start, end }: InlineFrame, to: number) =>
      lastEnd <= start && start < to && lineFrom < end;
    const ends = ({ start, end }: InlineFrame, to: number, breakEnd: number) =>
      start < to && lineFrom < end && end <= breakEnd;
    const edgesIn = (to: number, breakEnd: number): number =>
      frames.reduce(
        (acc, frame) =>
          acc +
          (starts(frame, to) ? edgeOf(frame.node, "Left") : 0) +
          (ends(frame, to, breakEnd) ? edgeOf(frame.node, "Right") : 0),
        0,
      );
    // as a line, which prints a hyphen for a soft one at its end
    const widthOf = (end: number, breakEnd: number): number =>
      piecesIn(lineFrom, end).reduce(
        (acc, { piece, from, to }) =>
          acc +
          partWidth(
            piece,
            paragraph.slice(from, to).replace(CONTROLS, "") +
              (to === end && paragraph[end - 1] === SOFT_HYPHEN ? "-" : ""),
          ),
        edgesIn(end, breakEnd),
      );

    // the lines by UAX #14; a forced break ending one isn't printed
    let lineFrom = 0;
    let lastEnd = 0;
    const breakLine = (to: number, breakEnd = to, forced = false): void => {
      // the last of the text or before a forced break, not justified
      const last = forced || breakEnd === paragraph.length;
      // spaces at the end don't count, but in pre, on a last line, those that fit
      let end = to;
      while (
        end > lineFrom &&
        /\s/.test(paragraph[end - 1]!) &&
        (!pre || !last || widthOf(end, breakEnd) > width)
      ) {
        end--;
      }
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
        edgesIn(end, breakEnd),
      );
      const tail = atoms.at(-1);
      const piece = line.at(-1)?.piece;
      if (
        !last &&
        paragraph[breakEnd - 1] === SOFT_HYPHEN &&
        tail &&
        piece?.type === "text"
      ) {
        const width = widthOf(end, breakEnd) - extent;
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
                piece.type === "text" &&
                piece.node.style.whiteSpace !== "pre" &&
                /^\s+$/.test(text),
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
      // what doesn't fit starts where the line does, as in CSS
      const room = rtl ? width - extent : Math.max(0, width - extent);
      let pen = x;
      if (textAlign === "center") {
        pen += room / 2;
      } else if (textAlign === "right" || (textAlign !== "left" && rtl)) {
        pen += room;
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
            const isStart = starts(frame, end);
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
            const isEnd = ends(frame, end, breakEnd);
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
              Left: starts(frame, end) ? borders.Left : 0,
              Right: ends(frame, end, breakEnd) ? borders.Right : 0,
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
                spaced:
                  atom === tail &&
                  breakEnd > end &&
                  breakEnd < paragraph.length,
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
      lines.push({
        type: "line",
        y: nextY,
        height,
        children: boxes,
        calls: callsBefore + callsAt.filter((at) => at <= breakEnd).length,
      });
      nextY += height;
      lineFrom = breakEnd;
      lastEnd = end;
    };
    const breaker = new LineBreaker(paragraph);
    let from = 0;
    let opportunity;
    while ((opportunity = breaker.nextBreak())) {
      const { position, required } = opportunity;
      const to =
        from + paragraph.slice(from, position).replace(NEWLINES, "").length;
      const visibleEnd = from + paragraph.slice(from, to).trimEnd().length;
      if (widthOf(visibleEnd, position) > width) {
        // not after spaces alone, as the indent of code, which isn't full
        if (to > from && /\S/.test(paragraph.slice(lineFrom, from))) {
          breakLine(from);
        }
        for (const { index, segment } of graphemes.segment(
          paragraph.slice(from, visibleEnd),
        )) {
          const start = from + index;
          // a line that ends before a soft hyphen ends after it, with a hyphen
          const end =
            start +
            segment.length +
            (paragraph[start + segment.length] === SOFT_HYPHEN ? 1 : 0);
          if (
            start > lineFrom &&
            widthOf(end, end === visibleEnd ? position : end) > width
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
    // the top of what stays on a page with it, as headings do
    outerKept?: number,
  ): BlockBox => {
    // of what stays with the next child, and of what would if it asks to
    let keptTop = outerKept;
    let previousTop: number | undefined;
    if (isAnchor(node)) {
      leadAnchors.push(node);
    }
    const { children: childNodes, style } = node;
    const { display } = style;
    if (display === "table") {
      resolveTable(node, tableParts);
    }
    const borders = tableParts.get(node)?.borders ?? bordersOf(node);
    const inset = (side: Side): number => insetOf(node, side, borders[side]);
    // the left padding, widened to fit the markers, numbers of as many digits
    // being as wide, beside the page's margin
    const margin = node === root ? x : 0;
    const left = childNodes.reduce((acc, child) => {
      const marker = child.type === "text" ? undefined : child.marker;
      if (!marker) {
        return acc;
      }
      const widest =
        marker.type === "text"
          ? { ...marker, text: marker.text.replace(/\d/g, "0") }
          : marker;
      return Math.max(acc, Math.ceil(-toMarker(widest, 0).box.x) - margin);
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
      const parts = cells.map((cell) => tableParts.get(cell)!);
      const widths = parts.map(({ column }) => {
        const { width } = column.style;
        // a length is of the content, as in CSS
        return typeof width === "number"
          ? width + insetIn(column, "Left") + insetIn(column, "Right")
          : width && lengthOf(width, contentWidth);
      });
      const free = widths.reduce<number>(
        (acc, w) => acc - (w || 0),
        contentWidth,
      );
      const auto = widths.filter((w) => !w).length;
      let nextX = contentX;
      const boxes = cells.map((cell, i) => {
        // ignored if they leave nothing for the others
        const cellWidth = !auto
          ? (Number(widths[i]) / (contentWidth - free)) * contentWidth
          : free > 0
            ? widths[i] || free / auto
            : contentWidth / cells.length;
        const box = layoutBlock(
          cell,
          nextX,
          nextY,
          cellWidth,
          contentHeight,
          inherited,
          outerKept,
        );
        nextX += cellWidth;
        return box;
      });
      const least = Math.max(
        style.height ?? 0,
        ...parts.map((part) => part.height),
        // of the content, as in CSS
        ...cells.map(
          (cell) =>
            (cell.style.height ?? 0) +
            insetIn(cell, "Top") +
            insetIn(cell, "Bottom"),
        ),
      );
      const height = Math.max(least, ...boxes.map((b) => b.height));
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
      keptTop = undefined;
    } else {
      // an item with nothing to show is a line of its markers
      if (node.marker && !shows(node)) {
        const { baseline, height } = lineOf(style, nextY, []);
        children.push({
          type: "line",
          y: nextY,
          height,
          children: takeLead(contentX, nextY, baseline),
          kept: keptTop != null,
        });
        nextY += height;
        keptTop = undefined;
      }
      // the parent has added the margins of the children it starts with, or
      // they are trimmed
      let leading = adjoins(node, "Top") || trims(node, "Top");
      // at the top of the document, a cell or a page after a page break
      let atTop = !node.parent || display === "table-cell";
      childNodes.forEach((child, i) => {
        if (child.type !== "block") {
          // a run of inline content, laid out at its first
          if (i > 0 && childNodes[i - 1]!.type !== "block") {
            return;
          }
          const at = nextY + collapse(pending);
          const metrics = metricsOf(style);
          // whole, as sums of fractions may exceed the page
          const maxHeight = Math.floor(
            roomBeside(at - (keptTop ?? at), contentHeight) -
              (metrics.descent + leadingOf(metrics)),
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
          atTop = false;
          nextY = at;
          pending = [];
          const kept = keptTop != null;
          previousTop = keptTop ?? at;
          keptTop = undefined;
          lines.forEach((line, j) => {
            children.push(j ? line : { ...line, kept });
            nextY += line.height;
          });
          return;
        }
        const {
          display,
          marginLeft,
          marginRight,
          width: ownWidth,
        } = child.style;
        const left = marginOf(marginLeft);
        const breakBefore = breakOf(child, "Before");
        if (isEmpty(child)) {
          // with nothing to show, its margins collapse with those around it
          if (!leading) {
            pending.push(...marginsIn(child));
          }
        } else {
          if (!leading) {
            nextY += collapse(marginsAt(child, "Top", pending, atTop));
          }
          leading = false;
          atTop = false;
          pending = marginsAt(child, "Bottom");
        }
        const room = Math.max(0, contentWidth - left - marginOf(marginRight));
        const given = ownWidth && lengthOf(ownWidth, contentWidth);
        // within what it is in, as images are
        const width = Math.min(
          room,
          given == null
            ? room
            : display === "table"
              ? // its borders and padding are in it, as in HTML
                given
              : given + insetOf(child, "Left") + insetOf(child, "Right"),
        );
        const indent =
          marginLeft !== "auto"
            ? left
            : Math.max(0, room - width) / (marginRight === "auto" ? 2 : 1);
        if (child.marker) {
          leadMarkers.push(toMarker(child.marker, contentX + indent));
        }
        const kept =
          breakBefore === "page"
            ? undefined
            : (keptTop ?? (breakBefore === "avoid" ? previousTop : undefined));
        const box = layoutBlock(
          child,
          contentX + indent,
          nextY,
          width,
          contentHeight,
          inherited,
          kept,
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
              beside: true,
              kept: box.kept,
            },
            lower(box, Math.max(0, (height - box.height) / 2)),
          );
          previousTop = kept ?? nextY;
          nextY += Math.max(height, box.height);
          keptTop = undefined;
          return;
        }
        if (display === "table-header-group") {
          // repeated on every page of the rows below
          contentHeight = roomBeside(box.height, contentHeight);
          // and stays with the first row, as does a heading above it
          keptTop = (keptTop ?? box.y) + box.height;
        } else if (breakOf(child, "After") === "page") {
          atTop = true;
          keptTop = undefined;
          previousTop = undefined;
        } else if (box.height) {
          keptTop = box.keptTop;
          previousTop = kept ?? box.y;
        }
        children.push(box);
        nextY = box.y + box.height;
      });
      // unless the parent adds them with this block's, or it has a height,
      // which they are in
      if (
        !adjoins(node, "Bottom") &&
        !trims(node, "Bottom") &&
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
          : inset("Top") + (style.height ?? 0) + inset("Bottom"),
      ),
      kept: outerKept != null || breakOf(node, "Before") === "avoid",
      keptTop:
        style.breakAfter === "avoid"
          ? (outerKept ?? y)
          : display === "table" || !children.some((child) => child.height)
            ? undefined
            : keptTop,
      ...(style.height && y + inset("Top") + style.height - nextY > ROUNDING
        ? { fill: nextY }
        : {}),
      children,
      node,
      borders,
    };
  };
  const place = (node: ElementNode): BlockBox => {
    const box = layoutBlock(node, x, y, width, pageHeight, {
      rise: 0,
      decorations: [],
    });
    y += box.height;
    return box;
  };
  const body = place(root);
  // further than any page of the body goes
  y += pageHeight;
  // the footnotes called in others are added on the way
  return [body, place(footnoteArea), ...Array.from(footnotes, place)];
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
  ...(box.fill != null ? { fill: box.fill + dy } : {}),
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
  // the cell its width is of
  readonly column: ElementNode;
  readonly height: number;
}

const resolveTable = (
  table: ElementNode,
  parts: Map<ElementNode, TablePart>,
): void => {
  const rows = rowsOf(table);
  rows.forEach((cells, i) => {
    cells.forEach((cell, j) => {
      const borders = bordersOf(cell);
      // as in CSS's fixed table layout
      const column = cells.length === rows[0]!.length ? rows[0]![j]! : cell;
      parts.set(cell, {
        borders,
        column,
        // the rows share the table's
        height: (table.style.height ?? 0) / rows.length,
      });
      const edges = [
        [cells[j - 1], "Right", "Left"],
        [rows[i - 1]?.[j], "Bottom", "Top"],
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

const edgeChildOf = (
  { style, children }: ElementNode,
  side: "Before" | "After",
): Node | undefined =>
  // cells are side by side
  style.display === "table-row"
    ? undefined
    : side === "Before"
      ? children.find((child) => !isBare(child))
      : children.findLast((child) => !isBare(child));

const breaksIn = (node: ElementNode, side: "Before" | "After"): unknown[] => {
  const child = edgeChildOf(node, side);
  return [
    node.style[`break${side}`],
    ...(child?.type === "block" ? breaksIn(child, side) : []),
  ];
};

// the break before or after a block, to which its first or last child passes on its own
// https://drafts.csswg.org/css-break-3/#break-propagation
const breakOf = (
  node: ElementNode,
  side: "Before" | "After",
): "page" | "avoid" | undefined => {
  if (node.parent && edgeChildOf(node.parent, side) === node) {
    return;
  }
  const breaks = breaksIn(node, side);
  return breaks.includes("page")
    ? "page"
    : breaks.includes("avoid")
      ? "avoid"
      : undefined;
};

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

// whether the margins of its children at the edge are dropped
const trims = (node: ElementNode, side: Side): boolean =>
  !!node.style.marginTrim?.some((edge) => edge === side);

// all the margins in a block with nothing to show
const marginsIn = (node: ElementNode): number[] => [
  marginOf(node.style.marginTop),
  marginOf(node.style.marginBottom),
  ...blocksIn(node).flatMap(marginsIn),
];

// the margins at an edge of a block that collapse with its own and the ones
// outside: those of the children with nothing to show and of the first one
// shown; a page break takes the margins before it
const marginsAt = (
  node: ElementNode,
  side: Side,
  outer: number[] = [],
  atTop = false,
): number[] => {
  const isBroken =
    breakOf(node, side === "Top" ? "Before" : "After") === "page";
  if (isBroken && side === "Bottom") {
    return outer;
  }
  atTop ||= isBroken;
  const margins = [
    ...(isBroken ? [] : outer),
    ...(atTop && node.style.marginBreak === "discard"
      ? []
      : [marginOf(node.style[`margin${side}`])]),
  ];
  if (adjoins(node, side) && !trims(node, side)) {
    const children =
      side === "Top" ? node.children : node.children.toReversed();
    for (const child of children) {
      if (isEmpty(child)) {
        margins.push(...marginsIn(child as ElementNode));
      } else if (!isBare(child)) {
        if (child.type === "block") {
          return marginsAt(child, side, margins, atTop);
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

const within = (
  node: ElementNode | TextNode | undefined,
  ancestor: ElementNode,
): boolean => !!node && (node === ancestor || within(node.parent, ancestor));

// the head of a table as its other pages show it: what is in it, without
// what is there once, the anchors and the links
const repeat = <T extends FlowBox>(box: T, table: ElementNode): T => ({
  ...box,
  children:
    box.type === "block"
      ? box.children.map((child) => repeat(child, table))
      : box.children.filter(
          (child) =>
            child.type !== "anchor" &&
            child.type !== "link" &&
            (!child.node || within(child.node, table)),
        ),
});

// A part of the flow shown on a page.
interface Slice {
  readonly boxes: readonly FlowBox[];
  // `continues`: the box goes on to the next page
  readonly frames: readonly { box: BlockBox; continues: boolean }[];
  // Painters subtract `offsetY` from each box's y.
  readonly offsetY: number;
  // where it shows on the page
  readonly top: number;
  readonly height: number;
  // a table's head, on a page its body continues on
  readonly repeated: boolean;
}

export type Page = readonly Slice[];

// how good a page break is: a page ends at the best it can, and at the last of those
// https://drafts.csswg.org/css-break-3/#unforced-breaks
const PERFECT = 3;
// with fewer than two lines of a paragraph on a page
const SPLIT_LINES = 2;
// against `break-before` or `break-after: avoid`
const AVOIDED = 1;
// between the edge of a block and its content
const LAST_RESORT = 0;
// before what has no height or is beside a marker, which stay with what is before them
const NEVER = -1;

// more than sums of the same lengths differ by, in pt
const ROUNDING = 1e-6;
const fits = (height: number, room: number): boolean =>
  height <= room + ROUNDING;

// A part of the flow, which a page breaks before or after.
interface BreakableBox {
  // painted on the page it is on
  readonly box: FlowBox | undefined;
  top: number;
  bottom: number;
  // of a break before it
  appeal: number;
  breakAfter: boolean;
  // the room a height leaves, which a page may break in
  readonly fill: boolean;
  // of the table whose body it is in
  readonly header: BlockBox | undefined;
  // in reading order, which pages are painted in
  readonly order: number;
}

const hasHeight = (b: BreakableBox): boolean => b.bottom > b.top;

const callsIn = (box?: FlowBox): number =>
  box?.type === "block"
    ? Math.max(0, ...box.children.map(callsIn))
    : (box?.calls ?? 0);

const boxesOf = (breakables: readonly BreakableBox[]): FlowBox[] =>
  breakables
    .toSorted((a, b) => a.order - b.order)
    .flatMap((b) => (b.box ? [b.box] : []));

export const paginate = (
  [root, footnoteArea, ...footnotes]: Flows,
  contentHeight: number,
): readonly Page[] => {
  const contentTop = root.y;
  const breakables: BreakableBox[] = [];
  let order = 0;
  const push = (
    box: FlowBox | undefined,
    top: number,
    bottom: number,
    appeal: number,
    header: BlockBox | undefined,
    fill = false,
  ): void => {
    const isShown = bottom > top;
    breakables.push({
      box,
      top,
      bottom,
      appeal: isShown ? appeal : NEVER,
      breakAfter: false,
      fill,
      header,
      order: order++,
    });
  };
  // whether they show anything
  const collectIn = (
    children: readonly FlowBox[],
    appeal: number,
    header: BlockBox | undefined,
  ): boolean => {
    // a table's head, repeated on the pages its body continues on
    let head: BlockBox | undefined;
    const isLine = (i: number): boolean => children[i]?.type === "line";
    let isShown = false;
    children.forEach((child, i) => {
      const from = breakables.length;
      const line = children[i - 1];
      const own = !isShown
        ? appeal
        : // a paragraph breaks with at least two lines on each side
          !isLine(i) || !isLine(i - 1) || (isLine(i - 2) && isLine(i + 1))
          ? PERFECT
          : SPLIT_LINES;
      collect(child, child.kept ? Math.min(own, AVOIDED) : own, head ?? header);
      isShown ||= breakables.slice(from).some(hasHeight);
      if (line?.type === "line" && line.beside) {
        const bottom = line.y + line.height;
        for (const beside of breakables.slice(from)) {
          if (beside.top < bottom) {
            beside.appeal = NEVER;
          }
        }
        const last = breakables.at(-1)!;
        last.bottom = Math.max(last.bottom, bottom);
      }
      if (
        child.type === "block" &&
        child.node.style.display === "table-header-group"
      ) {
        head = child;
      }
    });
    return isShown;
  };
  const collect = (box: FlowBox, appeal: number, header?: BlockBox): void => {
    const start = breakables.length;
    const block = box.type === "block" ? box.node : undefined;
    const breakBefore = block && breakOf(block, "Before");
    const breakAfter = block && breakOf(block, "After");
    const row = block?.style.display === "table-row";
    // a row keeps together, unless it is taller than a page
    if (box.type !== "block" || (row && fits(box.height, contentHeight))) {
      push(box, box.y, box.y + box.height, appeal, header);
    } else if (row) {
      const inset = (side: "Top" | "Bottom"): number =>
        Math.min(
          ...box.children.map((cell) =>
            cell.type === "block"
              ? insetOf(cell.node, side, cell.borders[side])
              : 0,
          ),
        );
      const rowTop = box.y + inset("Top");
      const rowBottom = box.y + box.height - inset("Bottom");
      if (rowTop > box.y) {
        push(undefined, box.y, rowTop, appeal, header);
        appeal = LAST_RESORT;
      }
      const from = breakables.length;
      const cells = box.children.map((cell) => {
        if (cell.type === "block") {
          collectIn(cell.children, appeal, header);
        }
        return breakables.splice(from);
      });
      // a page breaks where all the cells can, not between what is side by side
      const sorted = cells.flat().sort((a, b) => a.top - b.top);
      const appealIn = (cell: readonly BreakableBox[], top: number): number => {
        const next = cell.find(
          (b) => hasHeight(b) && (b.top >= top || (b.fill && b.bottom > top)),
        );
        return next && next.top >= top ? next.appeal : PERFECT;
      };
      let last = -Infinity;
      const appeals = sorted.map(({ top, bottom }) => {
        if (bottom === top || top - last <= ROUNDING) {
          return NEVER;
        }
        last = top;
        return Math.min(...cells.map((cell) => appealIn(cell, top)));
      });
      // the room above and below the content of all the cells
      const shown = sorted.filter(hasHeight);
      const firstTop = Math.min(rowBottom, ...shown.map((b) => b.top));
      if (firstTop - rowTop > ROUNDING) {
        push(undefined, rowTop, firstTop, appeal, header, true);
      }
      sorted.forEach((breakable, i) => {
        breakable.appeal = appeals[i]!;
        breakable.breakAfter = false;
        breakables.push(breakable);
      });
      const lastBottom = Math.max(firstTop, ...shown.map((b) => b.bottom));
      const hasRoom = rowBottom - lastBottom > ROUNDING;
      if (hasRoom) {
        push(undefined, lastBottom, rowBottom, PERFECT, header, true);
      }
      if (box.y + box.height > rowBottom) {
        push(
          undefined,
          rowBottom,
          box.y + box.height,
          hasRoom ? PERFECT : LAST_RESORT,
          header,
        );
      }
    } else {
      const { node, children } = box;
      const insetTop = insetOf(node, "Top", box.borders.Top);
      const insetBottom = insetOf(node, "Bottom", box.borders.Bottom);
      const end = box.y + box.height - insetBottom;
      // painted with its first part, as a block without children
      let own: FlowBox | undefined = children.length ? undefined : box;
      // its edges stay with its content
      if (insetTop) {
        push(own, box.y, box.y + insetTop, appeal, header);
        own = undefined;
        appeal = LAST_RESORT;
      }
      const isShown = collectIn(children, appeal, header);
      const filled = box.fill != null;
      if (filled) {
        push(own, box.fill, end, isShown ? PERFECT : appeal, header, true);
        own = undefined;
      }
      if (insetBottom) {
        push(
          own,
          end,
          box.y + box.height,
          filled ? PERFECT : isShown ? LAST_RESORT : appeal,
          header,
        );
      } else if (own) {
        push(own, box.y, box.y + box.height, appeal, header);
      }
    }
    if (breakBefore === "page" && start > 0) {
      breakables[start - 1]!.breakAfter = true;
    }
    if (breakAfter === "page" && breakables.length > start) {
      breakables.at(-1)!.breakAfter = true;
    }
  };
  const noteEnds = [0];
  for (const note of footnotes) {
    collect(note, PERFECT);
    noteEnds.push(breakables.length);
  }
  const notes = breakables.splice(0);
  collect(root, PERFECT);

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
  [root, footnoteArea, ...footnotes].forEach(collectFrames);
  const framesIn = (top: number, bottom: number): Slice["frames"] =>
    frames
      .filter((f) => f.y < bottom && f.y + f.height > top)
      .map((box) => ({ box, continues: box.y + box.height > bottom }));
  // a page break alone, which fits on any page and leaves one blank at the end
  const isBreak = (b: BreakableBox): boolean => b.breakAfter && !hasHeight(b);
  // margins at the start of the document and after a page break are kept
  const topOf = (i: number): number => {
    const { top } = breakables[i] ?? { top: Infinity };
    const previous = breakables[i - 1];
    return !previous
      ? contentTop
      : previous.breakAfter
        ? Math.min(previous.bottom, top)
        : top;
  };

  // the notes called on the pages so far, and the first part not on one yet
  let calls = 0;
  let noteFrom = 0;
  const pages: Page[] = [];
  for (let from = 0; from < breakables.length;) {
    const notesTop = notes[noteFrom]?.top ?? 0;
    const heightTo = ({ bottom }: BreakableBox): number =>
      footnoteArea.height + bottom - notesTop;
    let reserved = 0;
    // for a note to start, up to its first break
    const reserve = (from: number, to: number): void => {
      for (let i = from; i < to; i++) {
        if (i > from && notes[i]!.appeal >= PERFECT) {
          break;
        }
        reserved = Math.max(reserved, heightTo(notes[i]!));
      }
    };
    reserve(noteFrom, noteEnds[calls]!);
    const roomWith = ({ box }: BreakableBox): number => {
      const called = callsIn(box);
      if (called > calls) {
        reserve(noteEnds[called - 1]!, noteEnds[called]!);
      }
      return contentHeight - headerHeight - reserved;
    };
    let at = from;
    while (
      at + 1 < breakables.length &&
      !breakables[at]!.breakAfter &&
      !hasHeight(breakables[at]!)
    ) {
      at++;
    }
    // its first with height, what is beside it and what stays with it
    const first = breakables[at]!;
    let besideBottom = first.bottom;
    let keptBottom = first.bottom;
    let isBeside = true;
    while (!breakables[at]!.breakAfter && ++at < breakables.length) {
      const next = breakables[at]!;
      if (hasHeight(next)) {
        if (
          next.appeal >= PERFECT ||
          !fits(next.bottom - first.top, contentHeight)
        ) {
          break;
        }
        keptBottom = Math.max(keptBottom, next.bottom);
        isBeside &&= next.appeal === NEVER;
        if (isBeside) {
          besideBottom = keptBottom;
        }
      }
    }
    // margins push nothing out of the page
    const top = Math.min(
      first.top,
      Math.max(topOf(from), keptBottom - contentHeight),
    );
    // the head of the table the page continues, if it fits with them
    const header =
      first.header &&
      fits(first.header.height + besideBottom - top, contentHeight)
        ? first.header
        : undefined;
    const headerHeight = header?.height ?? 0;
    let room = roomWith(first);
    const isCut = (b: BreakableBox): boolean =>
      b.fill && b.top < top + room && !fits(b.bottom - top, room);
    let end = from + 1;
    while (end < breakables.length && !breakables[end - 1]!.breakAfter) {
      const next = breakables[end]!;
      const roomBefore = room;
      room = roomWith(next);
      // what has no height fits on any page, and what starts at its top is on it
      if (
        hasHeight(next) &&
        next.top - top > ROUNDING &&
        !fits(next.bottom - top, room) &&
        !isCut(next)
      ) {
        room = roomBefore;
        break;
      }
      end++;
    }
    const limit = top + room;
    let cut = limit;
    if (
      breakables.slice(from, end).some(isCut) &&
      !(end < breakables.length && breakables[end]!.top < limit)
    ) {
      // the page ends in the room a height leaves
      while (breakables[end - 1]!.top >= limit) {
        end--;
      }
    } else if (end < breakables.length && !breakables[end - 1]!.breakAfter) {
      // the best break on the page, and the last of those
      let at = end;
      // which has something on it
      let start = from;
      while (
        start < end &&
        (breakables[start]!.fill || !hasHeight(breakables[start]!))
      ) {
        start++;
      }
      for (let i = end - 1; i > start; i--) {
        if (breakables[i]!.appeal > breakables[at]!.appeal) {
          at = i;
        }
      }
      end = at;
      cut = breakables[end]!.top;
    }
    // the rest of the room goes on on the next page, beside what is there
    const rest = breakables
      .slice(from, end)
      .filter((b) => b.fill && b.bottom - cut > ROUNDING);
    if (rest.length) {
      breakables.splice(
        end,
        0,
        ...rest.map((b) => ({ ...b, box: undefined, top: cut })),
      );
      for (const b of rest) {
        b.bottom = cut;
        b.breakAfter = false;
      }
    }
    const shown = breakables.slice(from, end);
    const contentBottom = Math.max(
      top,
      ...shown.filter(hasHeight).map((b) => b.bottom),
    );
    // those only notes call are the last
    calls =
      end < breakables.length
        ? Math.max(calls, ...shown.map((b) => callsIn(b.box)))
        : footnotes.length;
    const pageBottom = top + contentHeight - headerHeight;
    // as many as fit below the content, or one on a page of its own
    let noteEnd = noteFrom;
    while (
      noteEnd < noteEnds[calls]! &&
      (fits(contentBottom + heightTo(notes[noteEnd]!), pageBottom) ||
        (contentBottom === top && noteEnd === noteFrom))
    ) {
      noteEnd++;
    }
    const placed = notes.slice(noteFrom, noteEnd);
    const notesHeight = Math.max(0, ...placed.map(heightTo));
    // a frame shows up to where the next page starts, or what is on this one ends
    const bottom = Math.max(
      Math.min(pageBottom - notesHeight, topOf(end)),
      contentBottom,
    );
    const slices: Slice[] = [];
    if (header) {
      slices.push({
        boxes: [repeat(header, header.node)],
        frames: framesIn(header.y, header.y + header.height),
        offsetY: header.y - contentTop,
        top: contentTop,
        height: headerHeight,
        repeated: true,
      });
    }
    slices.push({
      boxes: boxesOf(shown),
      frames: framesIn(top, bottom),
      offsetY: top - contentTop - headerHeight,
      top: contentTop + headerHeight,
      height: bottom - top,
      repeated: false,
    });
    if (placed.length) {
      const { y, height } = footnoteArea;
      const areaTop = contentTop + contentHeight - notesHeight;
      slices.push(
        {
          boxes: [footnoteArea],
          frames: framesIn(y, y + height),
          offsetY: y - areaTop,
          top: areaTop,
          height,
          repeated: true,
        },
        {
          boxes: boxesOf(placed),
          frames: framesIn(notesTop, notesTop + notesHeight - height),
          offsetY: notesTop - areaTop - height,
          top: areaTop + height,
          height: notesHeight - height,
          repeated: false,
        },
      );
    }
    pages.push(slices);
    from = end;
    noteFrom = noteEnd;
    if (from === breakables.length && noteFrom < notes.length) {
      // a page for the rest of the notes
      push(undefined, root.y, root.y, NEVER, undefined);
    }
  }
  // a page break alone at the end leaves a page blank
  if (breakables.slice(-1).some(isBreak)) {
    pages.push([]);
  }
  return pages;
};
