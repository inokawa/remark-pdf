[**API**](../../API.md)

***

# Interface: ImageOptions

Defined in: [mdast-util-to-pdf.ts:214](https://github.com/inokawa/remark-pdf/blob/cdff5df730a1bf8f837e53d1c3996ec4c48583fa/src/mdast-util-to-pdf.ts#L214)

## Properties

### load?

> `optional` **load?**: `LoadFn`

Defined in: [mdast-util-to-pdf.ts:219](https://github.com/inokawa/remark-pdf/blob/cdff5df730a1bf8f837e53d1c3996ec4c48583fa/src/mdast-util-to-pdf.ts#L219)

A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.

#### Default

loadWithFetch

***

### toPng?

> `optional` **toPng?**: [`ToPngFn`](../type-aliases/ToPngFn.md)

Defined in: [mdast-util-to-pdf.ts:224](https://github.com/inokawa/remark-pdf/blob/cdff5df730a1bf8f837e53d1c3996ec4c48583fa/src/mdast-util-to-pdf.ts#L224)

A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
On browser, you can use [browserToPng](../variables/browserToPng.md).
