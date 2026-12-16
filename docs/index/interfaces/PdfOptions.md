[**API**](../../API.md)

***

# Interface: PdfOptions

Defined in: [mdast-util-to-pdf.ts:232](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L232)

## Properties

### title?

> `optional` **title?**: `string`

Defined in: [mdast-util-to-pdf.ts:236](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L236)

Title of the document.

***

### author?

> `optional` **author?**: `string`

Defined in: [mdast-util-to-pdf.ts:240](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L240)

Author of the document.

***

### lang?

> `optional` **lang?**: `string`

Defined in: [mdast-util-to-pdf.ts:244](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L244)

Language of the document, as a BCP 47 language tag (e.g. `"en"`, `"ja"`).

***

### standards?

> `optional` **standards?**: `PdfStandard`[]

Defined in: [mdast-util-to-pdf.ts:250](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L250)

Standards to declare the document conforms to, one of PDF/A at most.
They require all `fonts` to be custom fonts, and PDF/UA-1 requires `title` and `lang`.
PDF/UA-1 isn't declared, with a warning, for headings that don't start at h1 or skip levels.

***

### fonts?

> `optional` **fonts?**: (`StandardFontType` \| `CustomFont`)[]

Defined in: [mdast-util-to-pdf.ts:256](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L256)

Standard fonts or provided custom fonts.
The first is the default. A character that a font doesn't have is printed in the first of the others that has it.

#### Default

```ts
"Helvetica"
```

***

### size?

> `optional` **size?**: `"A0"` \| `"A1"` \| `"A2"` \| `"A3"` \| `"A4"` \| `"A5"` \| `"A6"` \| `"A7"` \| `"A8"` \| `"A9"` \| `"A10"` \| `"B0"` \| `"B1"` \| `"B2"` \| `"B3"` \| `"B4"` \| `"B5"` \| `"B6"` \| `"B7"` \| `"B8"` \| `"B9"` \| `"B10"` \| `"C0"` \| `"C1"` \| `"C2"` \| `"C3"` \| `"C4"` \| `"C5"` \| `"C6"` \| `"C7"` \| `"C8"` \| `"C9"` \| `"C10"`

Defined in: [mdast-util-to-pdf.ts:262](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L262)

Page size.
https://pdfkit.org/docs/paper_sizes.html

#### Default

```ts
A4
```

***

### margin?

> `optional` **margin?**: `number` \| \{ `top?`: `number`; `left?`: `number`; `bottom?`: `number`; `right?`: `number`; \}

Defined in: [mdast-util-to-pdf.ts:300](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L300)

Page margin.

#### Default

```ts
40
```

***

### orientation?

> `optional` **orientation?**: `"portrait"` \| `"landscape"`

Defined in: [mdast-util-to-pdf.ts:306](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L306)

Page orientation.

#### Default

```ts
"portrait"
```

***

### pageNumbers?

> `optional` **pageNumbers?**: `boolean`

Defined in: [mdast-util-to-pdf.ts:311](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L311)

Print the number of each page at the bottom center, in the default style.

#### Default

```ts
false
```

***

### cover?

> `optional` **cover?**: `boolean`

Defined in: [mdast-util-to-pdf.ts:317](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L317)

Treat the contents before the first thematic break (`---`) as a cover page, followed by a page break.
It has no page number, the next page being page 1, and its headings are not listed in the table of contents.

#### Default

```ts
false
```

***

### toc?

> `optional` **toc?**: `boolean` \| \{ `title?`: `string`; `depth?`: `1` \| `5` \| `2` \| `3` \| `4` \| `6`; \}

Defined in: [mdast-util-to-pdf.ts:323](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L323)

Put a table of contents at the start, or after the cover page, followed by
a page break: the headings down to `depth`, with their page numbers.

#### Default

```ts
false
```

***

### spacing?

> `optional` **spacing?**: `number`

Defined in: [mdast-util-to-pdf.ts:328](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L328)

Spacing after Paragraphs.

#### Default

```ts
undefined
```

***

### thematicBreak?

> `optional` **thematicBreak?**: `ThematicBreakStyle`

Defined in: [mdast-util-to-pdf.ts:335](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L335)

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

Defined in: [mdast-util-to-pdf.ts:339](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L339)

Styles that override the defaults.

#### Type Declaration

##### default?

> `optional` **default?**: `Partial`\<`TextStyle`\>

***

### textStyle?

> `optional` **textStyle?**: `TextStyleMatcher`[]

Defined in: [mdast-util-to-pdf.ts:343](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L343)

An option to find text and apply style (e.g. font to emoji)

***

### image?

> `optional` **image?**: `boolean` \| [`ImageOptions`](ImageOptions.md)

Defined in: [mdast-util-to-pdf.ts:348](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L348)

Embed images of `image` / `imageReference` nodes and of html. `png`, `jpg` and `svg` are supported.
Images are not embedded if not set.

***

### plugins?

> `optional` **plugins?**: [`RemarkPdfPlugin`](../type-aliases/RemarkPdfPlugin.md)[]

Defined in: [mdast-util-to-pdf.ts:352](https://github.com/inokawa/remark-pdf/blob/ed11d50334e2ba7eff06db029c38cce54b94be91/src/mdast-util-to-pdf.ts#L352)

Plugins to customize how mdast nodes are compiled.
