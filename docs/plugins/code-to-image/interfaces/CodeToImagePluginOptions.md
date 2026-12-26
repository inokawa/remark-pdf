[**API**](../../../API.md)

***

# Interface: CodeToImagePluginOptions

Defined in: [plugins/code-to-image/index.ts:7](https://github.com/inokawa/remark-pdf/blob/d012fae94083b9f01e2672ff416a16d80979e0d1/src/plugins/code-to-image/index.ts#L7)

## Properties

### render

> **render**: (`node`) => `Rendered` \| `Promise`\<Rendered \| null \| undefined\> \| `null` \| `undefined`

Defined in: [plugins/code-to-image/index.ts:14](https://github.com/inokawa/remark-pdf/blob/d012fae94083b9f01e2672ff416a16d80979e0d1/src/plugins/code-to-image/index.ts#L14)

A function to render a "code" node to image data, such as PNG and SVG.
Images other than PNG, JPEG and SVG are converted with `toPng` of `image` option, like images in the document.
Return the image with its `alt` text for screen readers to read it.
Return `null` to leave the node to other plugins, for example when its language is not the target.

#### Parameters

##### node

`Code`

#### Returns

`Rendered` \| `Promise`\<Rendered \| null \| undefined\> \| `null` \| `undefined`
