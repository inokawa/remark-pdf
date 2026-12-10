[**API**](../../API.md)

***

# Type Alias: RemarkPdfPlugin

> **RemarkPdfPlugin** = (`ctx`) => `Promise`\<`NodeBuilders`\>

Defined in: [mdast-util-to-pdf.ts:188](https://github.com/inokawa/remark-pdf/blob/cdff5df730a1bf8f837e53d1c3996ec4c48583fa/src/mdast-util-to-pdf.ts#L188)

## Parameters

### ctx

`Readonly`\<\{ `root`: `mdast.Root`; `images`: `Map`\<`string`, `PdfImageData` \| `null`\>; `readImage`: (`data`, `name`) => `Promise`\<`PdfImageData` \| `undefined`\>; \}\>

## Returns

`Promise`\<`NodeBuilders`\>
