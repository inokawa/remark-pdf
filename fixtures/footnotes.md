# Footnotes

This is footnote[^hi].

[^hi]: Here is the footnote definition.

## Footnotes[^heading]

Here is footnotes[^1][^note-2][^bignote].

### Footnotes in Lists

- List item[^3]
  - Nested item[^4]

1. Ordered list[^5]

### Footnotes in Blockquotes

> Blockquote[^6]. Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation.

### Footnotes in Links

Here is a [link[^link]](https://example.com) in the text.

Here is a [link to the footnotes](#footnote-label), whose heading is not printed.

### Complex Nested Footnotes

This is a **bold text[^bold]** and _italic[^italic]_.

### Footnotes with Labels of Any Characters

Here is café[^café] and 注[^注1] and html[^html].

### Footnotes in Tables

| Term        | Meaning           |
| ----------- | ----------------- |
| Cell[^cell] | A call in a cell. |

### Footnotes in Footnotes

Here is a footnote calling another[^outer], and the first one again[^hi].

[^1]: Footnote definition.

[^note-2]: String identifier with dashes.

[^3]: Unordered list.

[^4]: Nested list item.

[^5]: Ordered list.

[^6]: Blockquote.

[^heading]: Heading.

[^link]: Link to [example.com](https://example.com/).

[^bold]: **Bold** text.

[^italic]: _Italic_ text.

[^bignote]: Here’s one with multiple paragraphs and code.

    Indent paragraphs to include them in the footnote.

    ```js
    function add(a, b) {
      return a + b;
    }
    ```

    Add as many paragraphs as you like.

[^café]: Label with an accent.

[^注1]: Label in Japanese.

[^cell]: Table cell.

[^outer]: Calling another[^inner].

[^inner]: Called in a footnote. Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.

[^html]: Html.

    <div>
    a
    </div>
