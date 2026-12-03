//! Markdown → sanitized HTML, plus the document outline.
//!
//! Pure functions, no Tauri types: everything here is unit tested.

use std::borrow::Cow;
use std::collections::BTreeMap;
use std::fmt::{self, Write};
use std::sync::{Mutex, OnceLock};

use comrak::adapters::{
    CodefenceMeta, CodefenceRendererAdapter, HeadingAdapter, HeadingMeta,
    SyntaxHighlightMeta, SyntaxHighlighterAdapter,
};
use comrak::html::{escape, write_opening_tag};
use comrak::options::Plugins;
use comrak::{Anchorizer, Options};
use serde::Serialize;
use syntect::html::{css_for_theme_with_class_style, ClassStyle, ClassedHTMLGenerator};
use syntect::parsing::{SyntaxReference, SyntaxSet};
use syntect::util::LinesWithEndings;

const CLASS_STYLE: ClassStyle = ClassStyle::SpacedPrefixed { prefix: "hl-" };

/// Code blocks larger than this are shown unhighlighted: syntect is
/// regex-driven and a multi-megabyte block would stall every keystroke.
const MAX_HIGHLIGHT_BYTES: usize = 200_000;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Heading {
    pub level: u8,
    pub text: String,
    pub id: String,
    /// 1-based source line of the heading.
    pub line: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Rendered {
    pub html: String,
    pub toc: Vec<Heading>,
    pub has_math: bool,
    pub has_mermaid: bool,
}

pub fn render(src: &str) -> Rendered {
    let options = options();
    let headings = Headings::default();
    let mut plugins = Plugins::default();
    plugins.render.codefence_syntax_highlighter = Some(&Highlighter);
    plugins.render.heading_adapter = Some(&headings);
    plugins
        .render
        .codefence_renderers
        .insert("mermaid".to_string(), &Mermaid);

    let raw = comrak::markdown_to_html_with_plugins(src, &options, &plugins);
    let html = sanitizer().clean(&raw).to_string();
    let toc = headings.into_toc();

    Rendered {
        has_math: html.contains("data-math-style"),
        has_mermaid: html.contains("class=\"mermaid-src\""),
        html,
        toc,
    }
}

/// CSS for the `hl-` classes the highlighter emits, light or dark.
/// The theme set is loaded, used and dropped: it is only needed once per theme.
pub fn highlight_css(dark: bool) -> String {
    let themes = syntect::highlighting::ThemeSet::load_defaults();
    let name = if dark { "base16-ocean.dark" } else { "InspiredGitHub" };
    css_for_theme_with_class_style(&themes.themes[name], CLASS_STYLE).unwrap_or_default()
}

fn options() -> Options<'static> {
    let mut o = Options::default();
    let ext = &mut o.extension;
    ext.strikethrough = true;
    ext.table = true;
    ext.autolink = true;
    ext.tasklist = true;
    ext.footnotes = true;
    ext.alerts = true;
    ext.math_dollars = true;
    ext.math_code = true;
    ext.front_matter_delimiter = Some("---".to_string());
    o.parse.tasklist_in_table = true;
    o.render.r#unsafe = true; // raw HTML allowed, then sanitized by ammonia
    o.render.sourcepos = true;
    o.render.tasklist_classes = true;
    o
}

fn sanitizer() -> &'static ammonia::Builder<'static> {
    static SANITIZER: OnceLock<ammonia::Builder<'static>> = OnceLock::new();
    SANITIZER.get_or_init(|| {
        let mut b = ammonia::Builder::default();
        b.add_tags(["input", "section", "picture", "source", "video", "audio"])
            .add_generic_attributes([
                "class",
                "id",
                "dir",
                "align",
                "data-sourcepos",
                "data-math-style",
                "data-footnotes",
                "data-footnote-ref",
                "data-footnote-backref",
                "aria-label",
                "aria-hidden",
            ])
            .add_tag_attributes("input", ["type", "checked", "disabled"])
            .add_tag_attributes("img", ["src", "alt", "title", "width", "height"])
            .add_tag_attributes("source", ["src", "srcset", "type", "media"])
            .add_tag_attributes("video", ["src", "controls", "width", "height", "poster"])
            .add_tag_attributes("audio", ["src", "controls"])
            .add_tag_attributes("th", ["style"])
            .add_tag_attributes("td", ["style"])
            .add_tag_attributes("ol", ["start"]);
        b
    })
}

fn syntax_set() -> &'static SyntaxSet {
    static SET: OnceLock<SyntaxSet> = OnceLock::new();
    SET.get_or_init(SyntaxSet::load_defaults_newlines)
}

/// Common info-string names that syntect's default set lacks, mapped to the
/// closest syntax it has.
fn alias(lang: &str) -> &str {
    match lang {
        "ts" | "typescript" | "tsx" | "jsx" | "mjs" | "cjs" => "js",
        "jsonc" | "json5" => "json",
        "sh" | "shell" | "zsh" | "console" | "shellsession" => "bash",
        "vue" | "svelte" | "xml" | "svg" => "html",
        "yml" => "yaml",
        "c++" => "cpp",
        "cs" | "csharp" => "C#",
        "ps1" | "powershell" | "toml" | "ini" | "dotenv" | "env" => "plain",
        other => other,
    }
}

fn find_syntax(lang: &str) -> Option<&'static SyntaxReference> {
    let ss = syntax_set();
    let lang = lang.to_ascii_lowercase();
    let lang = alias(&lang);
    ss.find_syntax_by_token(lang)
        .or_else(|| ss.find_syntax_by_extension(lang))
}

struct Highlighter;

impl SyntaxHighlighterAdapter for Highlighter {
    fn write_highlighted(
        &self,
        output: &mut dyn Write,
        meta: &SyntaxHighlightMeta<'_>,
    ) -> fmt::Result {
        let code = meta.code;
        let syntax = (!meta.lang.is_empty() && code.len() <= MAX_HIGHLIGHT_BYTES)
            .then(|| find_syntax(meta.lang))
            .flatten();
        let Some(syntax) = syntax else {
            return escape(output, code);
        };
        let mut generator =
            ClassedHTMLGenerator::new_with_class_style(syntax, syntax_set(), CLASS_STYLE);
        for line in LinesWithEndings::from(code) {
            if generator
                .parse_html_for_line_which_includes_newline(line)
                .is_err()
            {
                return escape(output, code);
            }
        }
        output.write_str(&generator.finalize())
    }

    fn write_pre_tag(
        &self,
        output: &mut dyn Write,
        _meta: &SyntaxHighlightMeta<'_>,
        attributes: BTreeMap<&str, Cow<'_, str>>,
    ) -> fmt::Result {
        write_opening_tag(output, "pre", attributes)
    }

    fn write_code_tag(
        &self,
        output: &mut dyn Write,
        _meta: &SyntaxHighlightMeta<'_>,
        attributes: BTreeMap<&str, Cow<'_, str>>,
    ) -> fmt::Result {
        write_opening_tag(output, "code", attributes)
    }
}

/// ```` ```mermaid ```` blocks are left as escaped source; the frontend
/// lazy-loads Mermaid and replaces them with diagrams.
struct Mermaid;

impl CodefenceRendererAdapter for Mermaid {
    fn write(&self, output: &mut dyn Write, cf: &CodefenceMeta<'_>) -> fmt::Result {
        output.write_str("<pre class=\"mermaid-src\"")?;
        if let Some(sp) = cf.sourcepos {
            write!(output, " data-sourcepos=\"{sp}\"")?;
        }
        output.write_str(">")?;
        escape(output, cf.code)?;
        output.write_str("</pre>\n")
    }
}

/// Writes headings with GitHub-style ids and records them for the outline.
#[derive(Default)]
struct Headings {
    state: Mutex<(Anchorizer, Vec<Heading>)>,
}

impl Headings {
    fn into_toc(self) -> Vec<Heading> {
        self.state.into_inner().map(|(_, toc)| toc).unwrap_or_default()
    }
}

impl HeadingAdapter for Headings {
    fn enter(&self, output: &mut dyn Write, h: &HeadingMeta) -> fmt::Result {
        let mut state = self.state.lock().map_err(|_| fmt::Error)?;
        let id = state.0.anchorize(&h.content);
        let line = h.sourcepos.map(|sp| sp.start.line).unwrap_or(0);
        write!(output, "<h{} id=\"", h.level)?;
        escape(output, &id)?;
        output.write_str("\"")?;
        if let Some(sp) = h.sourcepos {
            write!(output, " data-sourcepos=\"{sp}\"")?;
        }
        output.write_str(">")?;
        state.1.push(Heading {
            level: h.level,
            text: h.content.clone(),
            id,
            line,
        });
        Ok(())
    }

    fn exit(&self, output: &mut dyn Write, h: &HeadingMeta) -> fmt::Result {
        writeln!(output, "</h{}>", h.level)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn html(src: &str) -> String {
        render(src).html
    }

    #[test]
    fn renders_gfm_table() {
        let out = html("| a | b |\n|---|:-:|\n| 1 | 2 |\n");
        assert!(out.contains("<table"), "{out}");
        assert!(out.contains("<td"), "{out}");
    }

    #[test]
    fn renders_strikethrough_and_autolink() {
        let out = html("~~gone~~ see https://example.com\n");
        assert!(out.contains("<del"), "{out}");
        assert!(out.contains("href=\"https://example.com\""), "{out}");
    }

    #[test]
    fn task_list_checkbox_survives_sanitizing() {
        let out = html("- [x] done\n- [ ] todo\n");
        assert!(out.contains("type=\"checkbox\""), "{out}");
        assert!(out.contains("checked"), "{out}");
    }

    #[test]
    fn renders_footnotes() {
        let out = html("Text[^1].\n\n[^1]: The note.\n");
        assert!(out.contains("footnotes"), "{out}");
        assert!(out.contains("The note."), "{out}");
    }

    #[test]
    fn renders_github_alerts() {
        let out = html("> [!NOTE]\n> Heads up.\n");
        assert!(out.contains("markdown-alert-note"), "{out}");
    }

    #[test]
    fn hides_front_matter() {
        let out = html("---\ntitle: Secret\n---\n\n# Body\n");
        assert!(!out.contains("Secret"), "{out}");
        assert!(out.contains("Body"), "{out}");
    }

    #[test]
    fn blocks_carry_sourcepos() {
        let out = html("para one\n\npara two\n");
        assert!(out.contains("<p data-sourcepos=\"1:1-1:8\""), "{out}");
        assert!(out.contains("<p data-sourcepos=\"3:1-3:8\""), "{out}");
    }

    #[test]
    fn builds_toc_with_unique_ids_and_lines() {
        let r = render("# Intro\n\ntext\n\n## Usage *now*\n\n## Usage now\n");
        assert_eq!(
            r.toc,
            vec![
                Heading { level: 1, text: "Intro".into(), id: "intro".into(), line: 1 },
                Heading { level: 2, text: "Usage now".into(), id: "usage-now".into(), line: 5 },
                Heading { level: 2, text: "Usage now".into(), id: "usage-now-1".into(), line: 7 },
            ]
        );
        assert!(r.html.contains("<h1 id=\"intro\" data-sourcepos=\"1:1-1:7\">"), "{}", r.html);
        assert!(r.html.contains("id=\"usage-now-1\""), "{}", r.html);
    }

    #[test]
    fn highlights_code_with_classes() {
        let out = html("```rust\nfn main() {}\n```\n");
        assert!(out.contains("class=\"hl-"), "{out}");
        assert!(out.contains("language-rust"), "{out}");
        assert!(!out.contains("style="), "classes only, no inline colors: {out}");
    }

    #[test]
    fn unknown_language_is_escaped_plain_text() {
        let out = html("```nosuchlang\n<b>x</b>\n```\n");
        assert!(out.contains("&lt;b&gt;x&lt;/b&gt;"), "{out}");
    }

    #[test]
    fn mermaid_is_passed_through_escaped() {
        let r = render("```mermaid\ngraph TD; A-->B\n```\n");
        assert!(r.has_mermaid);
        assert!(r.html.contains("class=\"mermaid-src\""), "{}", r.html);
        assert!(r.html.contains("A--&gt;B"), "{}", r.html);
        assert!(!r.has_math);
    }

    #[test]
    fn math_is_marked_for_katex() {
        let r = render("Inline $a^2$ and\n\n$$\nb^2\n$$\n\n```math\nc^2\n```\n");
        assert!(r.has_math);
        assert!(r.html.matches("data-math-style").count() >= 3, "{}", r.html);
        assert!(!r.has_mermaid);
    }

    #[test]
    fn plain_text_has_no_math_or_mermaid() {
        let r = render("Costs $5 and $10.\n");
        assert!(!r.has_mermaid);
        assert!(!r.html.contains("<script"));
    }

    #[test]
    fn strips_dangerous_html_but_keeps_details() {
        let out = html(
            "<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n<iframe src=\"https://x\"></iframe>\n\n<details><summary>More</summary>\n\nHidden\n\n</details>\n",
        );
        assert!(!out.contains("<script"), "{out}");
        assert!(!out.contains("onerror"), "{out}");
        assert!(!out.contains("<iframe"), "{out}");
        assert!(out.contains("<details>"), "{out}");
        assert!(out.contains("<summary>More</summary>"), "{out}");
    }

    #[test]
    fn keeps_relative_image_paths() {
        let out = html("![logo](img/logo.png)\n");
        assert!(out.contains("src=\"img/logo.png\""), "{out}");
    }

    #[test]
    fn highlight_css_differs_by_theme() {
        let light = highlight_css(false);
        let dark = highlight_css(true);
        assert!(light.contains(".hl-"));
        assert!(dark.contains(".hl-"));
        assert_ne!(light, dark);
    }
}
