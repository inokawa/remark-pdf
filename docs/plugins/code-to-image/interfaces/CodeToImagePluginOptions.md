[**API**](../../../API.md)

***

# Interface: CodeToImagePluginOptions

Defined in: [plugins/code-to-image/index.ts:8](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/plugins/code-to-image/index.ts#L8)

## Properties

### render

> **render**: (`node`) => `Rendered` \| `Promise`\<Rendered \| null \| undefined\> \| `null` \| `undefined`

Defined in: [plugins/code-to-image/index.ts:15](https://github.com/inokawa/remark-pdf/blob/11a6b5b0221a68fde3a6179729e9ee98bcda8eb1/src/plugins/code-to-image/index.ts#L15)

A function to render a "code" node to image data, such as PNG and SVG.
Images other than PNG, JPEG and SVG are converted with `toPng` of `image` option, like images in the document.
Return the image with its `alt` text for screen readers to read it.
Return `null` to leave the node to other plugins, for example when its language is not the target.

#### Parameters

##### node

`Code`

#### Returns

`Rendered` \| `Promise`\<Rendered \| null \| undefined\> \| `null` \| `undefined`
