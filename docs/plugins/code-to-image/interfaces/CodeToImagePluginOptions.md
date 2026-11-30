[**API**](../../../API.md)

***

# Interface: CodeToImagePluginOptions

Defined in: [plugins/code-to-image/index.ts:8](https://github.com/inokawa/remark-pdf/blob/0d858ce2ac1b765c68e108faac85cda2915c0a04/src/plugins/code-to-image/index.ts#L8)

## Properties

### render

> **render**: (`node`) => `ImageSource` \| `Promise`\<ImageSource \| null \| undefined\> \| `null` \| `undefined`

Defined in: [plugins/code-to-image/index.ts:14](https://github.com/inokawa/remark-pdf/blob/0d858ce2ac1b765c68e108faac85cda2915c0a04/src/plugins/code-to-image/index.ts#L14)

A function to render a "code" node to image data, such as PNG and SVG.
Images other than PNG, JPEG and SVG are converted with `toPng` of `image` option, like images in the document.
Return `null` to leave the node to other plugins, for example when its language is not the target.

#### Parameters

##### node

`Code`

#### Returns

`ImageSource` \| `Promise`\<ImageSource \| null \| undefined\> \| `null` \| `undefined`
