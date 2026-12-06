[**API**](../../API.md)

***

# Interface: PdfOptions

Defined in: [mdast-util-to-pdf.ts:342](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L342)

## Properties

### title?

> `optional` **title?**: `string`

Defined in: [mdast-util-to-pdf.ts:346](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L346)

Title of the document.

***

### lang?

> `optional` **lang?**: `string`

Defined in: [mdast-util-to-pdf.ts:350](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L350)

Language of the document, as a BCP 47 language tag (e.g. `"en"`, `"ja"`).

***

### standards?

> `optional` **standards?**: `PdfStandard`[]

Defined in: [mdast-util-to-pdf.ts:356](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L356)

Standards to declare the document conforms to, one of PDF/A at most.
They require all `fonts` to be custom fonts, and PDF/UA-1 requires `title` and `lang`.
PDF/UA-1 isn't declared, with a warning, for headings that don't start at h1 or skip levels.

***

### fonts?

> `optional` **fonts?**: (`StandardFontType` \| `CustomFont`)[]

Defined in: [mdast-util-to-pdf.ts:361](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L361)

Standard fonts or provided custom fonts.

#### Default

```ts
"Helvetica"
```

***

### size?

> `optional` **size?**: `"A0"` \| `"A1"` \| `"A2"` \| `"A3"` \| `"A4"` \| `"A5"` \| `"A6"` \| `"A7"` \| `"A8"` \| `"A9"` \| `"A10"` \| `"B0"` \| `"B1"` \| `"B2"` \| `"B3"` \| `"B4"` \| `"B5"` \| `"B6"` \| `"B7"` \| `"B8"` \| `"B9"` \| `"B10"` \| `"C0"` \| `"C1"` \| `"C2"` \| `"C3"` \| `"C4"` \| `"C5"` \| `"C6"` \| `"C7"` \| `"C8"` \| `"C9"` \| `"C10"`

Defined in: [mdast-util-to-pdf.ts:367](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L367)

Page size.
https://pdfkit.org/docs/paper_sizes.html

#### Default

```ts
A4
```

***

### margin?

> `optional` **margin?**: `number` \| \{ `top?`: `number`; `left?`: `number`; `bottom?`: `number`; `right?`: `number`; \}

Defined in: [mdast-util-to-pdf.ts:405](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L405)

Page margin.

#### Default

```ts
40
```

***

### orientation?

> `optional` **orientation?**: `"portrait"` \| `"landscape"`

Defined in: [mdast-util-to-pdf.ts:411](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L411)

Page orientation.

#### Default

```ts
"portrait"
```

***

### pageNumbers?

> `optional` **pageNumbers?**: `boolean`

Defined in: [mdast-util-to-pdf.ts:416](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L416)

Print the number of each page at the bottom center, in the default style.

#### Default

```ts
false
```

***

### toc?

> `optional` **toc?**: `boolean` \| \{ `title?`: `string`; `depth?`: `1` \| `5` \| `2` \| `4` \| `6` \| `3`; \}

Defined in: [mdast-util-to-pdf.ts:422](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L422)

Put a table of contents at the start, followed by a page break: the
headings down to `depth`, with their page numbers.

#### Default

```ts
false
```

***

### spacing?

> `optional` **spacing?**: `number`

Defined in: [mdast-util-to-pdf.ts:427](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L427)

Spacing after Paragraphs.

#### Default

```ts
undefined
```

***

### thematicBreak?

> `optional` **thematicBreak?**: `ThematicBreakStyle`

Defined in: [mdast-util-to-pdf.ts:434](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L434)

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

Defined in: [mdast-util-to-pdf.ts:438](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L438)

Styles that override the defaults.

#### Type Declaration

##### default?

> `optional` **default?**: `Partial`\<`TextStyle`\>

***

### textStyle?

> `optional` **textStyle?**: `TextStyleMatcher`[]

Defined in: [mdast-util-to-pdf.ts:442](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L442)

An option to find text and apply style (e.g. font to emoji)

***

### image?

> `optional` **image?**: `boolean` \| [`ImageOptions`](ImageOptions.md)

Defined in: [mdast-util-to-pdf.ts:447](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L447)

Embed images of `image` / `imageReference` nodes and of html. `png`, `jpg` and `svg` are supported.
Images are not embedded if not set.

***

### plugins?

> `optional` **plugins?**: [`RemarkPdfPlugin`](../type-aliases/RemarkPdfPlugin.md)[]

Defined in: [mdast-util-to-pdf.ts:451](https://github.com/inokawa/remark-pdf/blob/868fa85639c9ae7e305f8170560747180201453a/src/mdast-util-to-pdf.ts#L451)

Plugins to customize how mdast nodes are compiled.
