[**API**](../../API.md)

***

# Interface: PdfOptions

Defined in: [mdast-util-to-pdf.ts:276](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L276)

## Properties

### title?

> `optional` **title?**: `string`

Defined in: [mdast-util-to-pdf.ts:280](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L280)

Title of the document.

***

### author?

> `optional` **author?**: `string`

Defined in: [mdast-util-to-pdf.ts:284](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L284)

Author of the document.

***

### lang?

> `optional` **lang?**: `string`

Defined in: [mdast-util-to-pdf.ts:288](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L288)

Language of the document, as a BCP 47 language tag (e.g. `"en"`, `"ja"`).

***

### standards?

> `optional` **standards?**: `PdfStandard`[]

Defined in: [mdast-util-to-pdf.ts:294](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L294)

Standards to declare the document conforms to, one of PDF/A at most.
They require all `fonts` to be custom fonts, and PDF/UA-1 requires `title` and `lang`.
PDF/UA-1 isn't declared, with a warning, for headings that don't start at h1 or skip levels.

***

### fonts?

> `optional` **fonts?**: (`StandardFontType` \| `CustomFont`)[]

Defined in: [mdast-util-to-pdf.ts:300](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L300)

Standard fonts or provided custom fonts.
The first is the default. A character that a font doesn't have is printed in the first of the others that has it.

#### Default

```ts
"Helvetica"
```

***

### size?

> `optional` **size?**: `"A0"` \| `"A1"` \| `"A2"` \| `"A3"` \| `"A4"` \| `"A5"` \| `"A6"` \| `"A7"` \| `"A8"` \| `"A9"` \| `"A10"` \| `"B0"` \| `"B1"` \| `"B2"` \| `"B3"` \| `"B4"` \| `"B5"` \| `"B6"` \| `"B7"` \| `"B8"` \| `"B9"` \| `"B10"` \| `"C0"` \| `"C1"` \| `"C2"` \| `"C3"` \| `"C4"` \| `"C5"` \| `"C6"` \| `"C7"` \| `"C8"` \| `"C9"` \| `"C10"`

Defined in: [mdast-util-to-pdf.ts:306](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L306)

Page size.
https://pdfkit.org/docs/paper_sizes.html

#### Default

```ts
A4
```

***

### margin?

> `optional` **margin?**: `number` \| \{ `top?`: `number`; `left?`: `number`; `bottom?`: `number`; `right?`: `number`; \}

Defined in: [mdast-util-to-pdf.ts:344](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L344)

Page margin.

#### Default

```ts
40
```

***

### orientation?

> `optional` **orientation?**: `"portrait"` \| `"landscape"`

Defined in: [mdast-util-to-pdf.ts:350](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L350)

Page orientation.

#### Default

```ts
"portrait"
```

***

### pageNumbers?

> `optional` **pageNumbers?**: `boolean`

Defined in: [mdast-util-to-pdf.ts:355](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L355)

Print the number of each page at the bottom center, in the default style.

#### Default

```ts
false
```

***

### cover?

> `optional` **cover?**: `boolean`

Defined in: [mdast-util-to-pdf.ts:361](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L361)

Treat the contents before the first thematic break (`---`) as a cover page, followed by a page break.
It has no page number, the next page being page 1, and its headings are not listed in the table of contents.

#### Default

```ts
false
```

***

### toc?

> `optional` **toc?**: `boolean` \| \{ `title?`: `string`; `depth?`: `1` \| `5` \| `2` \| `3` \| `6` \| `4`; \}

Defined in: [mdast-util-to-pdf.ts:367](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L367)

Put a table of contents at the start, or after the cover page, followed by
a page break: the headings down to `depth`, with their page numbers.

#### Default

```ts
false
```

***

### spacing?

> `optional` **spacing?**: `number`

Defined in: [mdast-util-to-pdf.ts:372](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L372)

Spacing after Paragraphs.

#### Default

```ts
undefined
```

***

### thematicBreak?

> `optional` **thematicBreak?**: `ThematicBreakStyle`

Defined in: [mdast-util-to-pdf.ts:379](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L379)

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

Defined in: [mdast-util-to-pdf.ts:383](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L383)

Styles that override the defaults.

#### Type Declaration

##### default?

> `optional` **default?**: `Partial`\<`TextStyle`\>

***

### textStyle?

> `optional` **textStyle?**: `TextStyleMatcher`[]

Defined in: [mdast-util-to-pdf.ts:387](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L387)

An option to find text and apply style (e.g. font to emoji)

***

### image?

> `optional` **image?**: `boolean` \| [`ImageOptions`](ImageOptions.md)

Defined in: [mdast-util-to-pdf.ts:392](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L392)

Embed images of `image` / `imageReference` nodes and of html. `png`, `jpg` and `svg` are supported.
Images are not embedded if not set.

***

### plugins?

> `optional` **plugins?**: [`RemarkPdfPlugin`](../type-aliases/RemarkPdfPlugin.md)[]

Defined in: [mdast-util-to-pdf.ts:396](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L396)

Plugins to customize how mdast nodes are compiled.
