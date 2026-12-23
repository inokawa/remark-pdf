[**API**](../../API.md)

***

# Interface: ImageOptions

Defined in: [mdast-util-to-pdf.ts:244](https://github.com/inokawa/remark-pdf/blob/effdf31585e9fc267f9bf327c32e2924bc1c68d0/src/mdast-util-to-pdf.ts#L244)

## Properties

### load?

> `optional` **load?**: `LoadFn`

Defined in: [mdast-util-to-pdf.ts:249](https://github.com/inokawa/remark-pdf/blob/effdf31585e9fc267f9bf327c32e2924bc1c68d0/src/mdast-util-to-pdf.ts#L249)

A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.

#### Default

loadWithFetch

***

### toPng?

> `optional` **toPng?**: [`ToPngFn`](../type-aliases/ToPngFn.md)

Defined in: [mdast-util-to-pdf.ts:254](https://github.com/inokawa/remark-pdf/blob/effdf31585e9fc267f9bf327c32e2924bc1c68d0/src/mdast-util-to-pdf.ts#L254)

A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
On browser, you can use [browserToPng](../variables/browserToPng.md).
