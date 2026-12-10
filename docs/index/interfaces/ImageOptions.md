[**API**](../../API.md)

***

# Interface: ImageOptions

Defined in: [mdast-util-to-pdf.ts:215](https://github.com/inokawa/remark-pdf/blob/71bac5d199e904872efcac6e0d4bb095c8d247cb/src/mdast-util-to-pdf.ts#L215)

## Properties

### load?

> `optional` **load?**: `LoadFn`

Defined in: [mdast-util-to-pdf.ts:220](https://github.com/inokawa/remark-pdf/blob/71bac5d199e904872efcac6e0d4bb095c8d247cb/src/mdast-util-to-pdf.ts#L220)

A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.

#### Default

loadWithFetch

***

### toPng?

> `optional` **toPng?**: [`ToPngFn`](../type-aliases/ToPngFn.md)

Defined in: [mdast-util-to-pdf.ts:225](https://github.com/inokawa/remark-pdf/blob/71bac5d199e904872efcac6e0d4bb095c8d247cb/src/mdast-util-to-pdf.ts#L225)

A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
On browser, you can use [browserToPng](../variables/browserToPng.md).
