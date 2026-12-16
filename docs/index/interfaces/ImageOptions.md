[**API**](../../API.md)

***

# Interface: ImageOptions

Defined in: [mdast-util-to-pdf.ts:201](https://github.com/inokawa/remark-pdf/blob/f2c61a651703ee6f23bba2ea5b941f30e35d8989/src/mdast-util-to-pdf.ts#L201)

## Properties

### load?

> `optional` **load?**: `LoadFn`

Defined in: [mdast-util-to-pdf.ts:206](https://github.com/inokawa/remark-pdf/blob/f2c61a651703ee6f23bba2ea5b941f30e35d8989/src/mdast-util-to-pdf.ts#L206)

A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.

#### Default

loadWithFetch

***

### toPng?

> `optional` **toPng?**: [`ToPngFn`](../type-aliases/ToPngFn.md)

Defined in: [mdast-util-to-pdf.ts:211](https://github.com/inokawa/remark-pdf/blob/f2c61a651703ee6f23bba2ea5b941f30e35d8989/src/mdast-util-to-pdf.ts#L211)

A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
On browser, you can use [browserToPng](../variables/browserToPng.md).
