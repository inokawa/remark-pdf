[**API**](../../API.md)

***

# Interface: PdfOptions

Defined in: [mdast-util-to-pdf.ts:285](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L285)

## Properties

### title?

> `optional` **title?**: `string`

Defined in: [mdast-util-to-pdf.ts:289](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L289)

Title of the document.

***

### author?

> `optional` **author?**: `string`

Defined in: [mdast-util-to-pdf.ts:293](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L293)

Author of the document.

***

### lang?

> `optional` **lang?**: `string`

Defined in: [mdast-util-to-pdf.ts:297](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L297)

Language of the document, as a BCP 47 language tag (e.g. `"en"`, `"ja"`).

***

### standards?

> `optional` **standards?**: `PdfStandard`[]

Defined in: [mdast-util-to-pdf.ts:303](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L303)

Standards to declare the document conforms to, one of PDF/A at most.
They require all `fonts` to be custom fonts, and PDF/UA-1 requires `title` and `lang`.
PDF/UA-1 isn't declared, with a warning, for headings that don't start at h1 or skip levels.

***

### fonts?

> `optional` **fonts?**: (`StandardFontType` \| `CustomFont`)[]

Defined in: [mdast-util-to-pdf.ts:309](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L309)

Standard fonts or provided custom fonts.
The first is the default. A character that a font doesn't have is printed in the first of the others that has it.

#### Default

```ts
"Helvetica"
```

***

### size?

> `optional` **size?**: `"A0"` \| `"A1"` \| `"A2"` \| `"A3"` \| `"A4"` \| `"A5"` \| `"A6"` \| `"A7"` \| `"A8"` \| `"A9"` \| `"A10"` \| `"B0"` \| `"B1"` \| `"B2"` \| `"B3"` \| `"B4"` \| `"B5"` \| `"B6"` \| `"B7"` \| `"B8"` \| `"B9"` \| `"B10"` \| `"C0"` \| `"C1"` \| `"C2"` \| `"C3"` \| `"C4"` \| `"C5"` \| `"C6"` \| `"C7"` \| `"C8"` \| `"C9"` \| `"C10"`

Defined in: [mdast-util-to-pdf.ts:315](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L315)

Page size.
https://pdfkit.org/docs/paper_sizes.html

#### Default

```ts
A4
```

***

### margin?

> `optional` **margin?**: `number` \| \{ `top?`: `number`; `left?`: `number`; `bottom?`: `number`; `right?`: `number`; \}

Defined in: [mdast-util-to-pdf.ts:353](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L353)

Page margin.

#### Default

```ts
40
```

***

### orientation?

> `optional` **orientation?**: `"portrait"` \| `"landscape"`

Defined in: [mdast-util-to-pdf.ts:359](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L359)

Page orientation.

#### Default

```ts
"portrait"
```

***

### pageNumbers?

> `optional` **pageNumbers?**: `boolean`

Defined in: [mdast-util-to-pdf.ts:364](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L364)

Print the number of each page at the bottom center, in the default style.

#### Default

```ts
false
```

***

### toc?

> `optional` **toc?**: `boolean` \| \{ `title?`: `string`; `depth?`: `1` \| `5` \| `2` \| `3` \| `4` \| `6`; \}

Defined in: [mdast-util-to-pdf.ts:370](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L370)

Put a table of contents at the start, followed by a page break: the
headings down to `depth`, with their page numbers.

#### Default

```ts
false
```

***

### spacing?

> `optional` **spacing?**: `number`

Defined in: [mdast-util-to-pdf.ts:375](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L375)

Spacing after Paragraphs.

#### Default

```ts
undefined
```

***

### thematicBreak?

> `optional` **thematicBreak?**: `ThematicBreakStyle`

Defined in: [mdast-util-to-pdf.ts:382](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L382)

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

Defined in: [mdast-util-to-pdf.ts:386](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L386)

Styles that override the defaults.

#### Type Declaration

##### default?

> `optional` **default?**: `Partial`\<`TextStyle`\>

***

### textStyle?

> `optional` **textStyle?**: `TextStyleMatcher`[]

Defined in: [mdast-util-to-pdf.ts:390](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L390)

An option to find text and apply style (e.g. font to emoji)

***

### image?

> `optional` **image?**: `boolean` \| [`ImageOptions`](ImageOptions.md)

Defined in: [mdast-util-to-pdf.ts:395](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L395)

Embed images of `image` / `imageReference` nodes and of html. `png`, `jpg` and `svg` are supported.
Images are not embedded if not set.

***

### plugins?

> `optional` **plugins?**: [`RemarkPdfPlugin`](../type-aliases/RemarkPdfPlugin.md)[]

Defined in: [mdast-util-to-pdf.ts:399](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L399)

Plugins to customize how mdast nodes are compiled.
