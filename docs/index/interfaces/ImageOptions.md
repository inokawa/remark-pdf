[**API**](../../API.md)

***

# Interface: ImageOptions

Defined in: [mdast-util-to-pdf.ts:232](https://github.com/inokawa/remark-pdf/blob/e10c2d0a7dc40b7c95af2f86069ffc98de3c2349/src/mdast-util-to-pdf.ts#L232)

## Properties

### load?

> `optional` **load?**: `LoadFn`

Defined in: [mdast-util-to-pdf.ts:237](https://github.com/inokawa/remark-pdf/blob/e10c2d0a7dc40b7c95af2f86069ffc98de3c2349/src/mdast-util-to-pdf.ts#L237)

A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.

#### Default

loadWithFetch

***

### toPng?

> `optional` **toPng?**: [`ToPngFn`](../type-aliases/ToPngFn.md)

Defined in: [mdast-util-to-pdf.ts:242](https://github.com/inokawa/remark-pdf/blob/e10c2d0a7dc40b7c95af2f86069ffc98de3c2349/src/mdast-util-to-pdf.ts#L242)

A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
On browser, you can use [browserToPng](../variables/browserToPng.md).
