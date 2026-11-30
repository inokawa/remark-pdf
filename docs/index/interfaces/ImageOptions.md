[**API**](../../API.md)

***

# Interface: ImageOptions

Defined in: [mdast-util-to-pdf.ts:184](https://github.com/inokawa/remark-pdf/blob/0d858ce2ac1b765c68e108faac85cda2915c0a04/src/mdast-util-to-pdf.ts#L184)

## Properties

### load?

> `optional` **load?**: `LoadFn`

Defined in: [mdast-util-to-pdf.ts:189](https://github.com/inokawa/remark-pdf/blob/0d858ce2ac1b765c68e108faac85cda2915c0a04/src/mdast-util-to-pdf.ts#L189)

A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.

#### Default

loadWithFetch

***

### toPng?

> `optional` **toPng?**: [`ToPngFn`](../type-aliases/ToPngFn.md)

Defined in: [mdast-util-to-pdf.ts:194](https://github.com/inokawa/remark-pdf/blob/0d858ce2ac1b765c68e108faac85cda2915c0a04/src/mdast-util-to-pdf.ts#L194)

A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
On browser, you can use [browserToPng](../variables/browserToPng.md).
