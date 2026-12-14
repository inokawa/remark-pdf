[**API**](../../API.md)

***

# Interface: ImageOptions

Defined in: [mdast-util-to-pdf.ts:198](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L198)

## Properties

### load?

> `optional` **load?**: `LoadFn`

Defined in: [mdast-util-to-pdf.ts:203](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L203)

A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.

#### Default

loadWithFetch

***

### toPng?

> `optional` **toPng?**: [`ToPngFn`](../type-aliases/ToPngFn.md)

Defined in: [mdast-util-to-pdf.ts:208](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/mdast-util-to-pdf.ts#L208)

A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
On browser, you can use [browserToPng](../variables/browserToPng.md).
