[**API**](../../API.md)

***

# Interface: PdfOptions

Defined in: [mdast-util-to-pdf.ts:271](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L271)

## Properties

### title?

> `optional` **title?**: `string`

Defined in: [mdast-util-to-pdf.ts:275](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L275)

Title of the document.

***

### author?

> `optional` **author?**: `string`

Defined in: [mdast-util-to-pdf.ts:279](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L279)

Author of the document.

***

### lang?

> `optional` **lang?**: `string`

Defined in: [mdast-util-to-pdf.ts:283](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L283)

Language of the document, as a BCP 47 language tag (e.g. `"en"`, `"ja"`).

***

### standards?

> `optional` **standards?**: `PdfStandard`[]

Defined in: [mdast-util-to-pdf.ts:289](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L289)

Standards to declare the document conforms to, one of PDF/A at most.
They require all `fonts` to be custom fonts, and PDF/UA-1 requires `title` and `lang`.
PDF/UA-1 isn't declared, with a warning, for headings that don't start at h1 or skip levels.

***

### fonts?

> `optional` **fonts?**: (`StandardFontType` \| `CustomFont`)[]

Defined in: [mdast-util-to-pdf.ts:294](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L294)

Standard fonts or provided custom fonts.

#### Default

```ts
"Helvetica"
```

***

### size?

> `optional` **size?**: `"A0"` \| `"A1"` \| `"A2"` \| `"A3"` \| `"A4"` \| `"A5"` \| `"A6"` \| `"A7"` \| `"A8"` \| `"A9"` \| `"A10"` \| `"B0"` \| `"B1"` \| `"B2"` \| `"B3"` \| `"B4"` \| `"B5"` \| `"B6"` \| `"B7"` \| `"B8"` \| `"B9"` \| `"B10"` \| `"C0"` \| `"C1"` \| `"C2"` \| `"C3"` \| `"C4"` \| `"C5"` \| `"C6"` \| `"C7"` \| `"C8"` \| `"C9"` \| `"C10"`

Defined in: [mdast-util-to-pdf.ts:300](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L300)

Page size.
https://pdfkit.org/docs/paper_sizes.html

#### Default

```ts
A4
```

***

### margin?

> `optional` **margin?**: `number` \| \{ `top?`: `number`; `left?`: `number`; `bottom?`: `number`; `right?`: `number`; \}

Defined in: [mdast-util-to-pdf.ts:338](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L338)

Page margin.

#### Default

```ts
40
```

***

### orientation?

> `optional` **orientation?**: `"portrait"` \| `"landscape"`

Defined in: [mdast-util-to-pdf.ts:344](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L344)

Page orientation.

#### Default

```ts
"portrait"
```

***

### pageNumbers?

> `optional` **pageNumbers?**: `boolean`

Defined in: [mdast-util-to-pdf.ts:349](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L349)

Print the number of each page at the bottom center, in the default style.

#### Default

```ts
false
```

***

### toc?

> `optional` **toc?**: `boolean` \| \{ `title?`: `string`; `depth?`: `1` \| `5` \| `2` \| `3` \| `4` \| `6`; \}

Defined in: [mdast-util-to-pdf.ts:355](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L355)

Put a table of contents at the start, followed by a page break: the
headings down to `depth`, with their page numbers.

#### Default

```ts
false
```

***

### spacing?

> `optional` **spacing?**: `number`

Defined in: [mdast-util-to-pdf.ts:360](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L360)

Spacing after Paragraphs.

#### Default

```ts
undefined
```

***

### thematicBreak?

> `optional` **thematicBreak?**: `ThematicBreakStyle`

Defined in: [mdast-util-to-pdf.ts:367](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L367)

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

Defined in: [mdast-util-to-pdf.ts:371](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L371)

Styles that override the defaults.

#### Type Declaration

##### default?

> `optional` **default?**: `Partial`\<`TextStyle`\>

***

### textStyle?

> `optional` **textStyle?**: `TextStyleMatcher`[]

Defined in: [mdast-util-to-pdf.ts:375](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L375)

An option to find text and apply style (e.g. font to emoji)

***

### image?

> `optional` **image?**: `boolean` \| [`ImageOptions`](ImageOptions.md)

Defined in: [mdast-util-to-pdf.ts:380](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L380)

Embed images of `image` / `imageReference` nodes and of html. `png`, `jpg` and `svg` are supported.
Images are not embedded if not set.

***

### plugins?

> `optional` **plugins?**: [`RemarkPdfPlugin`](../type-aliases/RemarkPdfPlugin.md)[]

Defined in: [mdast-util-to-pdf.ts:384](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L384)

Plugins to customize how mdast nodes are compiled.
