[**API**](../../API.md)

***

# Type Alias: RemarkPdfPlugin

> **RemarkPdfPlugin** = (`ctx`) => `Promise`\<`NodeBuilders`\>

Defined in: [mdast-util-to-pdf.ts:204](https://github.com/inokawa/remark-pdf/blob/891b47a2c2747eaadd550f664e9f523b52aa9533/src/mdast-util-to-pdf.ts#L204)

## Parameters

### ctx

`Readonly`\<\{ `root`: `mdast.Root`; `file`: `VFile`; `warn`: `WarnFn`; `images`: `Map`\<`string`, `PdfImageData` \| `null`\>; `readImage`: (`data`, `name`) => `Promise`\<`PdfImageData` \| `undefined`\>; \}\>

## Returns

`Promise`\<`NodeBuilders`\>
