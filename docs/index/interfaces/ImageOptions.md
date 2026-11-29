[**API**](../../API.md)

***

# Interface: ImageOptions

Defined in: [mdast-util-to-pdf.ts:184](https://github.com/inokawa/remark-pdf/blob/3a62c120bf2e1f0110d54081b9fc76af77a18b93/src/mdast-util-to-pdf.ts#L184)

## Properties

### load?

> `optional` **load?**: `LoadFn`

Defined in: [mdast-util-to-pdf.ts:189](https://github.com/inokawa/remark-pdf/blob/3a62c120bf2e1f0110d54081b9fc76af77a18b93/src/mdast-util-to-pdf.ts#L189)

A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.

#### Default

loadWithFetch

***

### toPng?

> `optional` **toPng?**: [`ToPngFn`](../type-aliases/ToPngFn.md)

Defined in: [mdast-util-to-pdf.ts:194](https://github.com/inokawa/remark-pdf/blob/3a62c120bf2e1f0110d54081b9fc76af77a18b93/src/mdast-util-to-pdf.ts#L194)

A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
On browser, you can use [browserToPng](../variables/browserToPng.md).
