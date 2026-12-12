[**API**](../../API.md)

***

# Type Alias: RemarkPdfPlugin

> **RemarkPdfPlugin** = (`ctx`) => `Promise`\<`NodeBuilders`\>

Defined in: [mdast-util-to-pdf.ts:157](https://github.com/inokawa/remark-pdf/blob/e78f3acac5e80fbf465121f4bbab1a0ff685385d/src/mdast-util-to-pdf.ts#L157)

## Parameters

### ctx

`Readonly`\<\{ `root`: `mdast.Root`; `file`: `VFile`; `images`: `Map`\<`string`, `PdfImageData` \| `null`\>; `readImage`: (`data`, `name`) => `Promise`\<`PdfImageData` \| `undefined`\>; \}\>

## Returns

`Promise`\<`NodeBuilders`\>
