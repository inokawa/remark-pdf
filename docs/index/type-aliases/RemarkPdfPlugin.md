[**API**](../../API.md)

***

# Type Alias: RemarkPdfPlugin

> **RemarkPdfPlugin** = (`ctx`) => `Promise`\<`NodeBuilders`\>

Defined in: [mdast-util-to-pdf.ts:158](https://github.com/inokawa/remark-pdf/blob/3a62c120bf2e1f0110d54081b9fc76af77a18b93/src/mdast-util-to-pdf.ts#L158)

## Parameters

### ctx

`Readonly`\<\{ `root`: `mdast.Root`; `images`: `Map`\<`string`, `PdfImageData` \| `null`\>; `readImage`: (`data`, `name`) => `Promise`\<`PdfImageData` \| `undefined`\>; \}\>

## Returns

`Promise`\<`NodeBuilders`\>
