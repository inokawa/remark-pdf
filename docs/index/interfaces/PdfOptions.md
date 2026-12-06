[**API**](../../API.md)

***

# Interface: PdfOptions

Defined in: [mdast-util-to-pdf.ts:326](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L326)

## Properties

### title?

> `optional` **title?**: `string`

Defined in: [mdast-util-to-pdf.ts:330](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L330)

Title of the document.

***

### lang?

> `optional` **lang?**: `string`

Defined in: [mdast-util-to-pdf.ts:334](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L334)

Language of the document, as a BCP 47 language tag (e.g. `"en"`, `"ja"`).

***

### fonts?

> `optional` **fonts?**: (`StandardFontType` \| `CustomFont`)[]

Defined in: [mdast-util-to-pdf.ts:339](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L339)

Standard fonts or provided custom fonts.

#### Default

```ts
"Helvetica"
```

***

### size?

> `optional` **size?**: `"A0"` \| `"A1"` \| `"A2"` \| `"A3"` \| `"A4"` \| `"A5"` \| `"A6"` \| `"A7"` \| `"A8"` \| `"A9"` \| `"A10"` \| `"B0"` \| `"B1"` \| `"B2"` \| `"B3"` \| `"B4"` \| `"B5"` \| `"B6"` \| `"B7"` \| `"B8"` \| `"B9"` \| `"B10"` \| `"C0"` \| `"C1"` \| `"C2"` \| `"C3"` \| `"C4"` \| `"C5"` \| `"C6"` \| `"C7"` \| `"C8"` \| `"C9"` \| `"C10"`

Defined in: [mdast-util-to-pdf.ts:345](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L345)

Page size.
https://pdfkit.org/docs/paper_sizes.html

#### Default

```ts
A4
```

***

### margin?

> `optional` **margin?**: `number` \| \{ `top?`: `number`; `left?`: `number`; `bottom?`: `number`; `right?`: `number`; \}

Defined in: [mdast-util-to-pdf.ts:383](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L383)

Page margin.

#### Default

```ts
40
```

***

### orientation?

> `optional` **orientation?**: `"portrait"` \| `"landscape"`

Defined in: [mdast-util-to-pdf.ts:389](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L389)

Page orientation.

#### Default

```ts
"portrait"
```

***

### spacing?

> `optional` **spacing?**: `number`

Defined in: [mdast-util-to-pdf.ts:394](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L394)

Spacing after Paragraphs.

#### Default

```ts
undefined
```

***

### thematicBreak?

> `optional` **thematicBreak?**: `ThematicBreakStyle`

Defined in: [mdast-util-to-pdf.ts:401](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L401)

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

Defined in: [mdast-util-to-pdf.ts:405](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L405)

Styles that override the defaults.

#### Type Declaration

##### default?

> `optional` **default?**: `Partial`\<`TextStyle`\>

***

### textStyle?

> `optional` **textStyle?**: `TextStyleMatcher`[]

Defined in: [mdast-util-to-pdf.ts:409](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L409)

An option to find text and apply style (e.g. font to emoji)

***

### image?

> `optional` **image?**: `boolean` \| [`ImageOptions`](ImageOptions.md)

Defined in: [mdast-util-to-pdf.ts:414](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L414)

Embed images of `image` / `imageReference` nodes and of html. `png`, `jpg` and `svg` are supported.
Images are not embedded if not set.

***

### plugins?

> `optional` **plugins?**: [`RemarkPdfPlugin`](../type-aliases/RemarkPdfPlugin.md)[]

Defined in: [mdast-util-to-pdf.ts:418](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L418)

Plugins to customize how mdast nodes are compiled.
