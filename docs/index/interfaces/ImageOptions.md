[**API**](../../API.md)

***

# Interface: ImageOptions

Defined in: [mdast-util-to-pdf.ts:232](https://github.com/inokawa/remark-pdf/blob/d012fae94083b9f01e2672ff416a16d80979e0d1/src/mdast-util-to-pdf.ts#L232)

## Properties

### load?

> `optional` **load?**: `LoadFn`

Defined in: [mdast-util-to-pdf.ts:237](https://github.com/inokawa/remark-pdf/blob/d012fae94083b9f01e2672ff416a16d80979e0d1/src/mdast-util-to-pdf.ts#L237)

A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.

#### Default

loadWithFetch

***

### toPng?

> `optional` **toPng?**: [`ToPngFn`](../type-aliases/ToPngFn.md)

Defined in: [mdast-util-to-pdf.ts:242](https://github.com/inokawa/remark-pdf/blob/d012fae94083b9f01e2672ff416a16d80979e0d1/src/mdast-util-to-pdf.ts#L242)

A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
On browser, you can use [browserToPng](../variables/browserToPng.md).
