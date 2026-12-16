[**API**](../../API.md)

***

# Interface: ImageOptions

Defined in: [mdast-util-to-pdf.ts:245](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L245)

## Properties

### load?

> `optional` **load?**: `LoadFn`

Defined in: [mdast-util-to-pdf.ts:250](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L250)

A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.

#### Default

loadWithFetch

***

### toPng?

> `optional` **toPng?**: [`ToPngFn`](../type-aliases/ToPngFn.md)

Defined in: [mdast-util-to-pdf.ts:255](https://github.com/inokawa/remark-pdf/blob/59197bd490eeca59fccf522b7006c097f8cef793/src/mdast-util-to-pdf.ts#L255)

A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
On browser, you can use [browserToPng](../variables/browserToPng.md).
