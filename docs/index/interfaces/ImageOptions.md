[**API**](../../API.md)

***

# Interface: ImageOptions

Defined in: [mdast-util-to-pdf.ts:192](https://github.com/inokawa/remark-pdf/blob/5a5fac2f4e3b95fb3de9eee34a754b93df338055/src/mdast-util-to-pdf.ts#L192)

## Properties

### load?

> `optional` **load?**: `LoadFn`

Defined in: [mdast-util-to-pdf.ts:197](https://github.com/inokawa/remark-pdf/blob/5a5fac2f4e3b95fb3de9eee34a754b93df338055/src/mdast-util-to-pdf.ts#L197)

A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.

#### Default

loadWithFetch

***

### toPng?

> `optional` **toPng?**: [`ToPngFn`](../type-aliases/ToPngFn.md)

Defined in: [mdast-util-to-pdf.ts:202](https://github.com/inokawa/remark-pdf/blob/5a5fac2f4e3b95fb3de9eee34a754b93df338055/src/mdast-util-to-pdf.ts#L202)

A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
On browser, you can use [browserToPng](../variables/browserToPng.md).
