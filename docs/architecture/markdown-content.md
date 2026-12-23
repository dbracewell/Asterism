# Markdown and file-content trust

This guide explains what rendered content may and may not do in Asterism: which
Markdown is supported, why raw HTML is off, which links and resources are allowed,
how math is constrained, how diagrams are drawn, and how file references and
citations are resolved. Read it
before changing `MarkdownViewer`, adding a Markdown plugin or rendering any text that
came from a model, a user or a file.

## The policy

`MarkdownViewer` owns the content policy for main chat messages (including user
messages) and sub-agent replies. Its inputs may include model output, user prompts,
file-derived text and retrieval-derived text. Those inputs do not grant HTML,
network-resource, file or tool capabilities.

The renderer parses CommonMark plus GFM and math, and draws ` ```mermaid `
blocks as diagrams. **Raw HTML is disabled**:
`react-markdown` uses `skipHtml`, and the raw-HTML parser dependency was removed.
There is no raw-HTML mode or caller-supplied plugin/URL-policy override. This is a
clean change to accepted content, not an HTML compatibility layer. Depending on
Markdown parsing context, HTML source is omitted or remains literal text; its
markup/attributes are never installed as DOM elements.

## Content and resource policy

| Input             | Behavior                                                                                                                                                                                  |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Standard Markdown | Headings, paragraphs, emphasis, quotations, lists, inline code and fenced code remain supported.                                                                                          |
| GFM               | Tables, strikethrough, footnotes and disabled task-list checkboxes (named "Done" or "Not done") remain supported.                                                                         |
| Raw HTML          | No user HTML elements, styles, classes, event handlers, forms, frames, scripts, media, metadata or SVG are installed.                                                                     |
| Markdown images   | Always display an omitted-image label with the alt text. No `img`, `src`, `srcset` or network request is produced. The exceptions are a file reference token and a drawn diagram (below). |
| Resource URLs     | All untrusted automatic resources are blocked, including remote, protocol-relative, same-origin, data and blob image URLs.                                                                |
| Links             | Explicit HTTP(S) URLs without credentials, application paths beginning with a single `/`, and document fragments beginning with `#` are allowed.                                          |
| Other URLs        | Script/data/blob/file/FTP/mailto schemes, protocol-relative URLs, backslashes, whitespace/control characters, path-relative links and query-only links are not clickable.                 |
| Code blocks       | Code is literal text, highlighted and copyable. HTML inside code cannot create active elements.                                                                                           |
| Math              | KaTeX generates approved math markup under the fixed settings below.                                                                                                                      |
| Mermaid diagrams  | A closed ` ```mermaid ` fence is drawn under a fixed configuration, sanitized and shown as a `data:image/svg+xml` image. Anything that can't be drawn stays code.                         |

Links are ordinary anchors requiring an explicit click, with `rel="noreferrer
noopener"`. The renderer does not use Next.js link prefetching or automatically
follow content URLs. Blocked links retain their text without an `href`.
The shared URL transform permits only anchor `href` values; no resource attribute
can pass through it. No inline-image loading/approval flow is implemented.
Authorized attachment previews remain separate application components; Markdown
cannot turn an arbitrary endpoint into an authenticated image request.

## File references

[ADR-0039](../adr/0039-inline-file-references-in-markdown.md) defines the single
allowed path from Markdown to a file. **Markdown never carries a fetchable URL.**
It carries an opaque token that the server resolved when the message was saved.

- **Syntax.** A link or image destination that is exactly
  `asterism-file:<lowercase canonical UUID>`. `![label](asterism-file:…)` embeds
  the file; `[label](asterism-file:…)` is an inline chip. Anything else, including
  near-misses with a path, query, fragment, uppercase hex or another scheme in
  front, is not a token and stays blocked by the URL policy above.
- **Authority.** The renderer receives the message's server-resolved reference
  list. A token renders a file only when its ID is in that list and `available`.
  The ID in the text grants nothing.
- **Unavailable.** Foreign, missing, out-of-scope, deleted and over-limit IDs all
  render the same inert "File unavailable" label with no request. Streaming text
  shows an inert pending label until the saved message arrives. Surfaces that
  have no resolved list (study tools, notes) render every token inert.
- **Fetching.** A token is never written into `href` or `src`. Metadata and bytes
  load only through the generated client's scoped chat-file operations
  (`chatFileGetInfo`, `chatFileDownload`) as blobs, so server-side scope still
  governs every byte. No other URL is requested.
- **Active content.** SVG displays only through `<img>` from a `blob:` URL; it is
  never inlined, framed or navigated. HTML files are never rendered. Scoped
  chat-file responses send `X-Content-Type-Options: nosniff`,
  `Content-Security-Policy: sandbox; default-src 'none'` and an attachment
  disposition.
- **Code.** Tokens inside inline code and fenced code remain literal text.

Images and document cards are rendered inline. `InlineFilesProvider` supplies the chat ID
and resolved list for a message; `InlineFilesScope` narrows it to one sub-agent's
output. The URL transform lets only an exact token reach the link/image
components, which render `InlineFile` instead of an anchor or image element.
Resolved images up to 20 MiB load through `chatFileDownload` into a typed
`blob:` URL, display at a bounded size and open a lightbox with Download. Larger
images, mentions and other types render as a chip that opens the same dialog.
Embedded documents and text files render as a card with a plain-text excerpt
from the scoped `chatFileGetPreview` route; excerpts are React text nodes, never
parsed as Markdown or HTML. Unit tests cover the grammar,
scoping and inert states; `e2e/inline-files.spec.ts` checks in a real browser
that only the two scoped routes are requested, that foreign, deleted and
URL-shaped tokens stay inert, and that a script-bearing SVG neither runs nor
loads its external resources.

## Math policy and pipeline

`remark-gfm` and `remark-math` run before `rehype-katex`. Raw source HTML is never
reparsed into an element tree. KaTeX uses `output: "html"`, `trust: false`,
`strict: "error"`, `throwOnError: false`, `maxSize: 20` and `maxExpand: 1000`.
These settings cover inline math, display math and math fences.

`remark-math` reads only dollar signs, but models often write `\( ... \)` and
`\[ ... \]`. `math-delimiters.ts` rewrites those as `$$` math before parsing and
leaves fenced code and inline code alone. The result goes through the same KaTeX
settings.

Untrusted input cannot enable HTML/style/ID/class extensions, hyperlinks or
`includegraphics` through math. Invalid and over-expanding expressions render an
inert error representation rather than throwing through the application. Standard
fractions, roots, sums and display equations remain supported. KaTeX's own generated
spans, SVG paths and inline layout styles are trusted renderer output; they are not
user-supplied HTML. The dependency remains part of the trusted implementation.

See the primary [react-markdown security and HTML documentation](https://github.com/remarkjs/react-markdown#security)
and [KaTeX options](https://katex.org/docs/options) for the library boundaries.

## Diagrams

[ADR-0081](../adr/0081-mermaid-diagrams.md) adds mermaid diagrams. The diagram
source is untrusted like any other content, and drawing it grants nothing.

- **Configuration.** `markdownMermaidConfig` in `policy.ts` is frozen and comes
  from `packages/diagram-policy/policy.json`, which canvas exports read too
  ([ADR-0082](../adr/0082-diagrams-in-canvas-exports.md)):
  `securityLevel: "strict"`, `htmlLabels: false`, 20,000 characters, 500 edges
  and an 8 second timeout, plus 200 px label wrapping and opaque edge labels
  (our own `themeCSS`). Its `secure` list also covers the theme, font, CSS and
  label keys, so `%%{init}%%` directives and frontmatter can't change them.
- **Output.** The SVG goes through a separate DOMPurify instance with the SVG
  profile: no `script`, `foreignObject`, `image`, `a` or `use`, no event
  attributes, and `href` only for in-document `#` references. It is shown as an
  `<img>` with a `data:` source, never inlined, so it can't run script, load
  resources or style the page. Generated `data:` images are trusted renderer
  output; a `data:` URL in Markdown source is still blocked.
- **When.** Only a closed fence is drawn, so a streaming diagram stays code.
  Mermaid loads with `import()` when the first diagram is drawn. A parse error,
  limit, timeout or empty result shows the code block with "Couldn't draw this
  diagram".
- **Theme.** Colors come from the current palette, each text color on the
  surface it is contrast-checked against (`diagram-theme.ts`).
- **Actions.** Show code, Expand, Download (SVG, or PNG drawn in the browser) and
  Copy source. The image's accessible name is `accTitle`, or "Diagram: <type>".

`e2e/markdown-diagrams.spec.ts` checks in a real browser, under the production
CSP, that hostile directives, labels, `click` and `style` lines run nothing,
change no page style and request nothing, and covers the toolbar, downloads and
320px scrolling.

## Claim citations

[ADR-0040](../adr/0040-claim-level-citations.md) adds one more opaque token.
A link whose destination is exactly `asterism-cite:` plus one to four
comma-separated 12-hex keys marks its text as a cited claim. The URL transform
passes it only as an anchor `href`; the renderer replaces the anchor with
`CitedClaim` and never writes the token into the DOM. Each key resolves against
the message's server-resolved `citations`. Available markers link to the scoped
file view and preview the saved excerpt as text. Unknown, unavailable and
streaming keys render inert markers. Near-misses and image forms stay blocked.
`e2e/inline-files.spec.ts` checks keyboard focus, the scoped link, that nothing
is fetched, and axe.

## Files, citations, and scope

The current `FileView` renders extracted content in a React text node inside
`pre`, and captions as ordinary React text. It does not render file HTML or run a
second Markdown parser. Adversarial file text remains literal. If another file
surface later adopts rich rendering, it must use this shared policy.

Markdown footnotes and application-path references remain usable. Structured
`RetrievalCitations` remain independent of Markdown, obtain file metadata through
the generated client and current chat scope, and use the existing scoped-file
route. Neither a Markdown link nor a citation label grants file permission;
server-side authorization still governs access. Existing authorized attachment
image components are not controlled by untrusted Markdown source URLs.

## Code typography and syntax palettes

Inline code uses JetBrains Mono, and fenced code sets the same font on `pre`, lets
`code` inherit it and preserves inheritance through highlighted spans. Ordinary
text and the wordmark inherit Schibsted Grotesk. The renderer directly
imports these installed Highlight.js style modules:

| Application theme               | Syntax palette                                      |
| ------------------------------- | --------------------------------------------------- |
| Dracula                         | Dracula                                             |
| One Dark                        | Atom One Dark                                       |
| Catppuccin Latte Mauve, Flowers | Atom One Light                                      |
| Atlas                           | a11y light on the theme `card` surface              |
| Night Atlas                     | a11y dark on the theme `card` surface               |
| Catppuccin Mocha, UCF Knights   | Visual Studio 2015 dark                             |
| Custom theme IDs                | Visual Studio light/dark according to declared type |

The Catppuccin, Flowers and UCF mappings are deliberate related light/dark
adaptations, not exact source-theme syntax reproductions. Custom themes do not
supply executable highlighter styles. This mapping documents identity and type;
syntax token contrast has not been certified for every language/token combination,
except that the a11y palettes keep every token at or above 4.5:1 on Atlas and
Night Atlas cards.
It preserves the literal-code copy path, local horizontal scrolling and existing
Markdown/KaTeX security policy.

## Testing

Unit tests exercise raw overlays/forms/frames/media, dangerous and entity-encoded
URLs, credential-bearing URLs, same-origin/remote/data/blob images, math HTML/link/
image commands, bounded math size/expansion, streamed fragments, GFM, footnotes and
literal copyable code. Browser coverage intercepts every adversarial resource URL
and verifies zero requests while exercising the shared renderer, actual sub-agent
panel, scoped citation component and plain-text file preview with synthetic data.

The [2026-10-18 verification](../reviews/us-31.3-verification-2026-10-18.md) records
the gates run when the policy was adopted and their limits. Wrapping and scrolling of
rich content are layout rules, described in
[frontend](frontend.md#layout-and-scrolling-rules); they work within this policy and
need no HTML.

## Where the code lives

**Code map:** [Chat and streaming](../developer/generated/features.md#chat-and-streaming) in the [developer docs](../developer/README.md) lists the modules, tables, routes and files to read first behind this guide.
