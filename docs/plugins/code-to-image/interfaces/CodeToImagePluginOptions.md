[**API**](../../../API.md)

***

# Interface: CodeToImagePluginOptions

Defined in: [plugins/code-to-image/index.ts:9](https://github.com/inokawa/remark-pdf/blob/464eadcc14ea433b26f5442019f6f06e3e469ef5/src/plugins/code-to-image/index.ts#L9)

## Properties

### render

> **render**: (`node`) => `Rendered` \| `Promise`\<Rendered \| null \| undefined\> \| `null` \| `undefined`

Defined in: [plugins/code-to-image/index.ts:16](https://github.com/inokawa/remark-pdf/blob/464eadcc14ea433b26f5442019f6f06e3e469ef5/src/plugins/code-to-image/index.ts#L16)

A function to render a "code" node to image data, such as PNG and SVG.
Images other than PNG, JPEG and SVG are converted with `toPng` of `image` option, like images in the document.
Return the image with its `alt` text for screen readers to read it.
Return `null` to leave the node to other plugins, for example when its language is not the target.

#### Parameters

##### node

`Code`

#### Returns

`Rendered` \| `Promise`\<Rendered \| null \| undefined\> \| `null` \| `undefined`
