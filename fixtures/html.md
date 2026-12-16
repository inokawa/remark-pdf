# HTML

<h1>Heading 1</h1>
<h2>Heading <b>2</b></h2>

## Markdown <i>heading</i>

Go to [markdown heading](#markdown-heading).

<div align="CENTER"><p style="text-align: inherit">centered <u>underline</u></p></div>

<p align="justify">Justified lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua, <a href="https://github.com/inokawa/remark-pdf">linked ut enim ad minim veniam</a>, quis nostrud <u>exercitation ullamco laboris</u> nisi ut aliquip ex ea commodo consequat.<br>Not justified before a break.</p>

<p style="text-align: justify">Supercalifragilisticexpialidocious-Supercalifragilisticexpialidocious-Supercalifragilisticexpialidocious end.</p>

<div>
<span>Multiline <b>block</b></span> with <u>inline</u>.
</div>

<!--comment-->

<table>
  <tr><td style="color: red">a</td><td align="right">b</td></tr>
  <tr><td>c</td><td>d</td></tr>
</table>

Inline <b>bold</b>, <span><b>nested</b> span</span>, x<sup>2</sup>, H<sub>2</sub>O and e<sup>x<sub>i</sub></sup>.

Break<br>line and <a href="https://github.com/inokawa/remark-pdf">link</a>.

Whitespace<b> inside </b>tags.

Self-closing <span/>non-void</span> tag.

**Strong <i>italic</i>** and [link <b>bold</b>](https://github.com/inokawa/remark-pdf).

Unclosed <b>tag and stray </i> tag.

Mixed <b>with **<i>markdown</i>**</b> content.

> <div>quoted html</div>

- <div>listed html</div>
- item <b>bold</b>

| <b>a</b> | b |
| -------- | - |
| c        | <i>d</i><br>e |

<p align="center">
  <img src="logo.png">
</p>

Sized <img src="a.png" width="40"> <img src="a.png" height="20"> <img src="a.png" width="60" height="20"> <img src="a.png" width="160px"> <img src="a.png" width="50%"> <img src="a.png" width="-10"> <img src="a.png" width=" 10.9%"> <img src="a.png" height="50%"> <img src="a.png" width="0"> <img src="a.png" width="40" height="0"> <img src="a.png" width="40" height="5" style="width: 60pt; width: x; height: auto">.

<img src="a.png" width="0">

Not loaded <img alt="alt text">, linked <a href="https://github.com/inokawa/remark-pdf"><img src="a.png" width="40"></a>.

<div align="center">

**Markdown** inside a centered block

</div>

Press <kbd>Ctrl</kbd> + <kbd>C</kbd>, <ins>inserted</ins>, <s>struck</s>, <strike>strike</strike>, <code>code</code>, <mark>marked</mark> &amp; <small>small</small>.

<pre><code>code in pre
  indented</code></pre>

<ol start="3">
  <li>three</li>
  <ol><li>nested</li></ol>
  <li>four</li>
</ol>

Styled <span style="color: red">red</span>, <span style="font-weight: 700 !important">bold</span>, <span style="font-style: italic">italic</span>, <span style="text-decoration: underline line-through">decorated</span> and <span style="font-family: unknown; font-size: x; letter-spacing: x; display: x; color: rgb(1 2 3 / x); background-color: hsl(x, y, z)">not styled</span>.

<div style="text-align: right; background-color: yellow; padding: 50px; margin-bottom: 80px">right on yellow</div>

<table>
  <caption><b>Caption</b></caption>
  <thead><tr><th>head</th></tr></thead>
  <tr><td>row</td></tr>
  <tr><td>row</td></tr>
</table>

<table>
  <tr><th>header</th><td>cell</td></tr>
  <tr><th>header</th><td>cell</td></tr>
</table>

<table>
  <tr><td><table><tr><td>nested</td></tr></table></td><td>after nested</td></tr>
</table>

<p style="font-size: 150%; letter-spacing: 2pt; text-align: right">large and <u>spaced</u><span style="font-size: 0">hidden</span>, <span style="font-size: 0.5em; font-family: Georgia, 'Courier New'">small in Courier</span>, x<sup>2</sup></p>

<p style="border: 2px solid rgb(1, 200, 3); border-left: thick double currentColor; padding: 0.5em">bordered</p>

<table style="border: 1px solid red">
  <tr><td>bordered</td><td>outside</td></tr>
  <tr><td>c</td><td>d</td></tr>
</table>

<table style="border: 3px solid red; width: 200px; margin-left: auto">
  <tr><th style="border: 1px solid blue; width: 30%">a</th><td style="border: 1px solid blue">b</td></tr>
  <tr><th style="border: 1px solid blue">c</th><td style="border: 2pt solid green">d</td></tr>
</table>

<table>
  <tr><td style="width: 50%">no</td><td style="width: 50%">room</td><td>left</td></tr>
  <tr><td style="height: 40pt; vertical-align: middle; background-color: #eee">middle</td><td style="vertical-align: bottom">bottom</td><td>top</td></tr>
</table>

<a id="anchor"></a>Anchor, [link to it](#anchor) and <span class="constructor">class</span>.

<details>
<summary>Summary</summary>

Content of details

</details>

<details><summary>Summary</summary>Content of details</details>

<center>centered</center>
<center>centered</center>

Picture <a href="https://github.com/inokawa/remark-pdf"><picture><source srcset="dark.png"><img src="a.png" width="40"></picture></a> in a link.

<script>alert("hidden")</script>

<style>p { color: red; }</style>

<svg><g><text>hidden svg</text></g></svg>

<custom-element>custom content</custom-element>

<p>On <span style="background-color: yellow">a background, <sup>one <span style="background-color: rgb(0 255 255 / 0.5)">on another</span></sup></span></p>

<ul><li>disc</li><li style="color: red">red disc</li></ul>

<p align="center" style="text-align: x; padding: 5constructor">centered</p>

<table>
  <tr>a cell <b>alone</b><td>cell</td></tr>
</table>

<div style="padding: 0 1000px"><img src="a.png" width="50%" height="20"></div>

<h3 style="margin-left: 2em; margin-top: 0.5in; padding: 5mm 0 0 1cm">lengths</h3>

<p>Shown<span style="display: none">hidden</span>, <span style="display: block">a block</span> <span style="display: x">inline</span></p>

<div style="display: inline">Inline</div> <div style="display: inline; background-color: yellow">blocks, <sup>one <span style="background-color: rgb(0 255 255 / 0.5)">on another</span></sup></div>

<div style="display: none">

# Hidden heading

</div>

<img src="a.png" width="40" style="display: block; margin: 8px auto">
<a href="https://github.com/inokawa/remark-pdf"><img src="a.png" width="40" style="display: block; margin-left: auto"></a>

<ul style="list-style: none"><li>no marker</li><li style="list-style-type: disc; color: red">a red disc</li></ul>
<ul style="list-style-type: decimal"><li>one</li><li style="display: block">not an item</li><li>two<ul><li>a disc</li></ul></li></ul>

<div style="display: table; width: 50%; border: 1px solid"><div style="display: table-row">bare <b>cell</b><div style="display: table-cell; border-left: 1px solid">cell</div></div></div>

<p style="white-space: pre">kept   spaces
	and <span style="white-space: normal">not   these
here</span></p>

<p>Code <code style="white-space: pre">a   b</code>   and x<sup style="vertical-align: baseline">small</sup><span style="vertical-align: super">super</span><span style="vertical-align: sub">sub</span><sup style="font-size: 1em">large</sup></p>

<div style="width: 200px; padding: 10px; border: 2px solid; margin: 10px auto">content box</div>
<div style="width: 50%; height: 60px; margin-left: auto; background-color: #eee">as high as given</div>

<div style="display: table-row"> a cell alone <div style="display: table-row">a row in it</div></div>
<div style="width: 0"><img src="a.png" width="30" style="width: 50%"></div>
<div style="height: 10px">overflowing<div style="break-after: page">its height</div></div>
<div>below the height</div>

<p>Boxes <code style="background-color: #eee; padding: 2px 4px; border: 1px solid #999">code</code>, <span style="background-color: yellow; border: 2px solid green; padding: 0 10px; margin: 0 1em">on lines that break, as lorem ipsum dolor sit amet consectetur does, with <b style="border-bottom: 2pt solid red; padding: 0 5pt">another box</b> in it, up to its end</span> and <a href="https://github.com/inokawa/remark-pdf" style="padding: 2pt 8pt; border: 1pt solid blue">link</a>. Sign <span style="border-bottom: 1px solid; padding: 0 60px"></span>.</p>

Image <img src="a.png" width="30" style="border: 2pt solid red; padding: 4pt; margin: 6pt; background-color: yellow"> in a box, <img src="a.png" width="30" style="vertical-align: middle"> in the <span style="vertical-align: middle; font-size: 2em">middle</span>, <img src="a.png" width="30" style="vertical-align: top"> at the <span style="vertical-align: top; font-size: 0.5em">top</span> and <img src="a.png" width="30" style="vertical-align: bottom"> at the <span style="vertical-align: bottom; font-size: 0.5em">bottom</span>.

<table>
  <tr style="height: 40pt"><td>high</td><td style="vertical-align: middle">row</td></tr>
</table>
<table style="height: 60pt"><tr><td>rows</td></tr><tr><td>as high</td></tr></table>

<h2 style="break-after: auto">Heading</h2>
<div style="page-break-after: always; margin-bottom: 20px; background-color: #eee"><p>Before a page break</p></div>
<div style="break-after: page"></div>
<p>After a blank page</p>
<img src="a.png" width="30" style="display: block; break-after: page">
<div style="break-after: page">At the end of a page</div>
<p style="margin-bottom: 60pt">Before a heading</p>
<h2 style="page-break-before: always">Heading on a new page</h2>

<div class="unfinished
