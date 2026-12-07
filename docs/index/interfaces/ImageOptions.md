[**API**](../../API.md)

***

# Interface: ImageOptions

Defined in: [mdast-util-to-pdf.ts:207](https://github.com/inokawa/remark-pdf/blob/0aa9abd6b8d96735e779c808e7e52bba3dea81f8/src/mdast-util-to-pdf.ts#L207)

## Properties

### load?

> `optional` **load?**: `LoadFn`

Defined in: [mdast-util-to-pdf.ts:212](https://github.com/inokawa/remark-pdf/blob/0aa9abd6b8d96735e779c808e7e52bba3dea81f8/src/mdast-util-to-pdf.ts#L212)

A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.

#### Default

loadWithFetch

***

### toPng?

> `optional` **toPng?**: [`ToPngFn`](../type-aliases/ToPngFn.md)

Defined in: [mdast-util-to-pdf.ts:217](https://github.com/inokawa/remark-pdf/blob/0aa9abd6b8d96735e779c808e7e52bba3dea81f8/src/mdast-util-to-pdf.ts#L217)

A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
On browser, you can use [browserToPng](../variables/browserToPng.md).
