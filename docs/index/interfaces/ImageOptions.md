[**API**](../../API.md)

***

# Interface: ImageOptions

Defined in: [mdast-util-to-pdf.ts:197](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L197)

## Properties

### load?

> `optional` **load?**: `LoadFn`

Defined in: [mdast-util-to-pdf.ts:202](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L202)

A function to resolve image data from url. `file` is the processed file, which can be used to resolve relative urls.

#### Default

loadWithFetch

***

### toPng?

> `optional` **toPng?**: [`ToPngFn`](../type-aliases/ToPngFn.md)

Defined in: [mdast-util-to-pdf.ts:207](https://github.com/inokawa/remark-pdf/blob/174977208adcf1ab12f194a47eae56549bb9e6d2/src/mdast-util-to-pdf.ts#L207)

A function to convert images to PNG. Required to embed images other than PNG, JPEG and SVG, such as GIF and WebP.
On browser, you can use [browserToPng](../variables/browserToPng.md).
