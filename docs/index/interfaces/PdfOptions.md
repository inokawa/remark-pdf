[**API**](../../API.md)

***

# Interface: PdfOptions

Defined in: [mdast-util-to-pdf.ts:336](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L336)

## Properties

### title?

> `optional` **title?**: `string`

Defined in: [mdast-util-to-pdf.ts:340](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L340)

Title of the document.

***

### lang?

> `optional` **lang?**: `string`

Defined in: [mdast-util-to-pdf.ts:344](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L344)

Language of the document, as a BCP 47 language tag (e.g. `"en"`, `"ja"`).

***

### fonts?

> `optional` **fonts?**: (`StandardFontType` \| `CustomFont`)[]

Defined in: [mdast-util-to-pdf.ts:349](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L349)

Standard fonts or provided custom fonts.

#### Default

```ts
"Helvetica"
```

***

### size?

> `optional` **size?**: `"A0"` \| `"A1"` \| `"A2"` \| `"A3"` \| `"A4"` \| `"A5"` \| `"A6"` \| `"A7"` \| `"A8"` \| `"A9"` \| `"A10"` \| `"B0"` \| `"B1"` \| `"B2"` \| `"B3"` \| `"B4"` \| `"B5"` \| `"B6"` \| `"B7"` \| `"B8"` \| `"B9"` \| `"B10"` \| `"C0"` \| `"C1"` \| `"C2"` \| `"C3"` \| `"C4"` \| `"C5"` \| `"C6"` \| `"C7"` \| `"C8"` \| `"C9"` \| `"C10"`

Defined in: [mdast-util-to-pdf.ts:355](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L355)

Page size.
https://pdfkit.org/docs/paper_sizes.html

#### Default

```ts
A4
```

***

### margin?

> `optional` **margin?**: `number` \| \{ `top?`: `number`; `left?`: `number`; `bottom?`: `number`; `right?`: `number`; \}

Defined in: [mdast-util-to-pdf.ts:393](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L393)

Page margin.

#### Default

```ts
40
```

***

### orientation?

> `optional` **orientation?**: `"portrait"` \| `"landscape"`

Defined in: [mdast-util-to-pdf.ts:399](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L399)

Page orientation.

#### Default

```ts
"portrait"
```

***

### pageNumbers?

> `optional` **pageNumbers?**: `boolean`

Defined in: [mdast-util-to-pdf.ts:404](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L404)

Print the number of each page at the bottom center, in the default style.

#### Default

```ts
false
```

***

### toc?

> `optional` **toc?**: `boolean` \| \{ `title?`: `string`; `depth?`: `1` \| `5` \| `2` \| `4` \| `6` \| `3`; \}

Defined in: [mdast-util-to-pdf.ts:410](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L410)

Put a table of contents at the start, followed by a page break: the
headings down to `depth`, with their page numbers.

#### Default

```ts
false
```

***

### spacing?

> `optional` **spacing?**: `number`

Defined in: [mdast-util-to-pdf.ts:415](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L415)

Spacing after Paragraphs.

#### Default

```ts
undefined
```

***

### thematicBreak?

> `optional` **thematicBreak?**: `ThematicBreakStyle`

Defined in: [mdast-util-to-pdf.ts:422](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L422)

How thematic break (`---`) is rendered.
- `"line"`: a horizontal line.
- `"pagebreak"`: a page break.

#### Default

```ts
"pagebreak"
```

***

### styles?

> `optional` **styles?**: `Partial`\<`StyleOption`\> & `object`

Defined in: [mdast-util-to-pdf.ts:426](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L426)

Styles that override the defaults.

#### Type Declaration

##### default?

> `optional` **default?**: `Partial`\<`TextStyle`\>

***

### textStyle?

> `optional` **textStyle?**: `TextStyleMatcher`[]

Defined in: [mdast-util-to-pdf.ts:430](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L430)

An option to find text and apply style (e.g. font to emoji)

***

### image?

> `optional` **image?**: `boolean` \| [`ImageOptions`](ImageOptions.md)

Defined in: [mdast-util-to-pdf.ts:435](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L435)

Embed images of `image` / `imageReference` nodes and of html. `png`, `jpg` and `svg` are supported.
Images are not embedded if not set.

***

### plugins?

> `optional` **plugins?**: [`RemarkPdfPlugin`](../type-aliases/RemarkPdfPlugin.md)[]

Defined in: [mdast-util-to-pdf.ts:439](https://github.com/inokawa/remark-pdf/blob/998a13da57cab9c2559877e37ccdabf58d758b7d/src/mdast-util-to-pdf.ts#L439)

Plugins to customize how mdast nodes are compiled.
