[**API**](../../API.md)

***

# Type Alias: RemarkPdfPlugin

> **RemarkPdfPlugin** = (`ctx`) => `Promise`\<`NodeBuilders`\>

Defined in: [mdast-util-to-pdf.ts:166](https://github.com/inokawa/remark-pdf/blob/5a5fac2f4e3b95fb3de9eee34a754b93df338055/src/mdast-util-to-pdf.ts#L166)

## Parameters

### ctx

`Readonly`\<\{ `root`: `mdast.Root`; `images`: `Map`\<`string`, `PdfImageData` \| `null`\>; `readImage`: (`data`, `name`) => `Promise`\<`PdfImageData` \| `undefined`\>; \}\>

## Returns

`Promise`\<`NodeBuilders`\>
