[**API**](../../API.md)

***

# Interface: ImageOptions

Defined in: [mdast-util-to-pdf.ts:220](https://github.com/inokawa/remark-pdf/blob/464eadcc14ea433b26f5442019f6f06e3e469ef5/src/mdast-util-to-pdf.ts#L220)

## Properties

### load?

> `optional` **load?**: `LoadFn`

Defined in: [mdast-util-to-pdf.ts:225](https://github.com/inokawa/remark-pdf/blob/464eadcc14ea433b26f5442019f6f06e3e469ef5/src/mdast-util-to-pdf.ts#L225)

A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.

#### Default

loadWithFetch

***

### toPng?

> `optional` **toPng?**: [`ToPngFn`](../type-aliases/ToPngFn.md)

Defined in: [mdast-util-to-pdf.ts:230](https://github.com/inokawa/remark-pdf/blob/464eadcc14ea433b26f5442019f6f06e3e469ef5/src/mdast-util-to-pdf.ts#L230)

A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
On browser, you can use [browserToPng](../variables/browserToPng.md).
