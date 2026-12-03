---
title: Front matter is hidden
---

# Downmark Showcase

A **fast**, *small* Markdown reader. Visit https://example.com or read the [second page](second.md#details).

![Gradient banner](img/banner.png)

## Text & lists

- [x] GFM task lists
- [ ] Footnotes[^1]
- ~~Strikethrough~~ and `inline code`
  1. Nested ordered
  2. Second item

> A blockquote with a <kbd>⌘</kbd> + <kbd>K</kbd> key.

> [!NOTE]
> GitHub-style alerts render as callouts.

> [!WARNING]
> Careful with this one.

## Table

| Feature | Status | Notes |
|:--------|:------:|------:|
| Tables  | ✅     | aligned |
| Math    | ✅     | KaTeX |
| Mermaid | ✅     | lazy |

## Code

```rust
fn main() {
    let name = "Downmark";
    println!("Hello from {name}!");
}
```

```ts
export const add = (a: number, b: number): number => a + b;
```

```python
def fib(n: int) -> int:
    return n if n < 2 else fib(n - 1) + fib(n - 2)
```

## Math

Inline: $e^{i\pi} + 1 = 0$ and display:

$$
\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

## Diagram

```mermaid
graph LR
  A[Markdown] --> B(Rust: comrak)
  B --> C{Webview}
  C -->|lazy| D[KaTeX]
  C -->|lazy| E[Mermaid]
```

## Details

<details>
<summary>Click to expand</summary>

Hidden content with **formatting**.

</details>

<script>alert("never runs")</script>

[^1]: Footnotes are collected at the bottom.
