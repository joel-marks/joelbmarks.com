*An opening line in italics, to show the accent colour.*

This paper is filler. It shows how **bold**, *italic* and [linked](/about/) text sit in a paragraph, along with `inline code` and a footnote.[^1] The lines run on long enough to judge the reading measure, the rhythm of the serif, and how the sheet holds one wide column at every window size.

> A quotation, with *italics* and [a link](/about/), set apart from the argument around it.

## First part

A short paragraph before a list:

1. **One idea.** With a sentence to explain it.
2. **Another idea.** Long enough to wrap onto a second line on most screens, so that the hanging indent can be checked.
3. **A last idea.**

### A smaller point

Unordered lists can nest:

- First item
- Second item
  - Nested item
  - Another nested item
- Third item

#### A fourth-level heading

It does not appear in the contents list.

## Diagram

<figure class="diagram-placeholder">
  <p>Mermaid diagram (Phase 6)</p>
</figure>

## Code

```js
// Greets a reader by name.
export function greet(name = 'reader') {
  const hour = new Date().getHours();
  return `${hour < 12 ? 'Good morning' : 'Hello'}, ${name}`;
}
```

### A long line

```bash
npx example --with "a command long enough that it has to wrap on a narrow screen" --and another-option --and one-more
```

## Table

| Stage | What happens | Who |
|---|---|---|
| Surface | Find what already works | Everyone |
| Govern | Agree the limits | Leadership |
| Review | Check, and start again | Both |

## Tasks

- [x] A finished task
- [ ] An open task

---

## Last part

A closing paragraph, with a second footnote.[^2]

[^1]: A footnote, with a [link](/papers/).
[^2]: Another footnote.
