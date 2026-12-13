# ClearMap side panel: UX principles (12.12.2026)

The side panel is an inspector for the selected element plus an AI chat. The owner found it hard to read: two scroll areas one under the other, the verdict, the note, the prompt, the drop zone and two different save buttons all open at once. The rules below come from the sources at the end; each names what we changed.

| # | Principle | What ClearMap does |
|---|---|---|
| 1 | **No scroll inside scroll.** Inline scroll areas inside a scrolling page are an anti-pattern: people miss content and scroll the wrong area (Baymard; nested scrollbars and accessibility). | One scroll area at a time: tabs **Element** and **Chat** share the panel; each scrolls on its own with `overscroll-behavior: contain`. |
| 2 | **An inspector shows the selection, most used first.** Apple's inspector guidance: details of the current selection, simple controls, grouped in disclosure groups. | Sticky head: kind, name, close, verdict. Then description, film, and the rest in sections. |
| 3 | **Progressive disclosure.** Show the most important options first and defer the rest; what is shown first signals importance (NN/g, IxDF). | Data, Notes and files, Links and Problems are collapsible sections; the prompt opens from "+ prompt". |
| 4 | **Tabs for a few long sections, accordions for many short ones** (NN/g tabs vs accordions). | Tabs for element vs chat; accordions inside the element. |
| 5 | **One primary action per view** (Visa, Elastic EUI, Apple HIG, Balsamiq). | One violet button in the notes: **Save**; "Send to Claude" is secondary (outlined). |
| 6 | **A segmented control for a short, mutually exclusive state that applies at once** (Apple HIG segmented controls, ServiceTitan, Telerik: 2 to 5 options). | The verdict is a 4-part segmented control that saves on click; click the lit one to clear it. No separate save. |
| 7 | **AI assistant in a right-hand panel, the selection drives its context** (GitLab AI panel, Copilot patterns, chat plus canvas). | The chat knows the selected element (chip above the box); sending opens the Chat tab, a dot marks new answers while you read the element. |
| 8 | **Dark UI contrast**: at least 4.5:1 for text, avoid pure white on pure black, do not dim secondary text too far (WCAG, Smashing, Apple HIG dark mode). | Text #f4f1ea on #1b1b1b; secondary #9a968c stays above 4.5:1. |
| 11 | **Primary, secondary, quiet** (Visa, Elastic EUI, Balsamiq: one filled button, one outlined, the rest plain; Apple HIG keyboard shortcuts shown where the action is). | The review queue: **Accept** is the only filled button and the biggest, **To fix** is outlined, **Back** and **Next** are plain at the edges; each shows its key (A, F, arrows). |
| 9 | **Performance**: do not redo heavy work on every click. | The layout is cached per set of elements: a selection or a verdict redraws cards only; 3D loads only when its button is pressed. |
| 10 | **Security first**: local only, nothing secret leaves. | Server on 127.0.0.1 with a per-run token, security headers and CSP; uploads capped (12 files, 80 MB, names sanitised); notes capped at 4,000 characters; request texts in the token stats have keys and tokens masked before export. |

## On the phone: swipe review (12.12.2026)

The owner wanted the map on his phone over the home Wi-Fi, deciding what passes with a swipe as in dating apps. The phone
layout and the swipe queue were checked against the pre-delivery checklist of the
[ui-ux-pro-max skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) (MIT, nextlevelbuilder):

| # | Principle | What ClearMap does |
|---|---|---|
| P1 | **Gesture feedback follows the finger** (MD motion, `gesture-feedback`). | The card moves and tilts 1:1 with the drag, an OK or TO FIX stamp and a green or orange glow grow with the distance, the next card grows underneath. |
| P2 | **Never gesture only** (`gesture-alternative`, WCAG dragging movements). | Big To fix and Accept buttons stay under the card, Back and Next below them; keys A, F and the arrows on a computer. |
| P3 | **Undo quick decisions** (`undo-support`, Apple HIG). | Every verdict shows a toast with Undo for 5 s; it puts the old verdict back and the card back on top. |
| P4 | **Swipe needs an affordance** (`swipe-clarity`). | The first card nudges right and left once; a line under the buttons says what each direction does. |
| P5 | **One gesture per region** (`gesture-conflicts`). | Sideways on the whole card judges; up and down judges nothing: on the picture it moves through the queue, on the text it scrolls. |
| P6 | **Exit faster than entry, springs, reduced motion** (`exit-faster-than-enter`, `spring-physics`, `reduced-motion`). | The card leaves in 0.22 s accelerating, the next arrives in 0.32 s decelerating, a short drag springs home; nothing moves under prefers-reduced-motion. |
| P7 | **Vector icons, not emoji; labels with icons; bottom bar of at most 5** (`bottom-nav-limit`, pro-rules icons). | Map, Swipe, Questions, Tasks, Chat: one SVG family at 1.8 stroke, hidden from screen readers beside their labels, counts as badges. |
| P8 | **Touch targets of 44 px and safe areas** (Apple HIG, `safe-area-awareness`). | Bar buttons 56 px high, panel close and verdict buttons 44 px, padding for the notch and the home bar, 16 px text in fields (no zoom on focus). |
| P9 | **One screen at a time on a phone.** | The element panel and the chat cover the whole screen with a Back to the map; the header scrolls sideways instead of wrapping into half the screen. |
| P10 | **Security first on the home network.** | `--lan` listens on the computer's own LAN address only, pairs a device once by a QR link (an HttpOnly cookie), and answers nothing without it; plain HTTP, said so. |

## First run, errors and activity (13.12.2026)

Compared with the open-source tools around Claude Code (Opcode, CloudCLI, ChatML, amux, Vibe Kanban, ccboard): they
show sessions and diffs, none shows where on the project the agents are working. ClearMap's answer:

| # | Principle | What ClearMap does |
|---|---|---|
| F1 | **Useful in the first minute** (no empty state that only says „configure me”). | No `.clearmap/` map: the automatic map (folders, imports, docs, Claude setup) opens at once; the panel says how to get the project's own map. |
| F2 | **An error says what failed, why and what to do** (NN/g error message guidelines). | A failing map command shows the command, the end of its error and a fix, with Try again; the page stays usable. |
| F3 | **Teach the loop where it happens.** | Before anything is picked, the panel shows the four steps (look, pick, judge, ask) and the keys; steps the page cannot do are left out. |
| F4 | **Show work where it lands, not in a separate list.** | Activity lights the cards sessions and commits touch, green while live; the list of sessions only filters the map. |
| F5 | **Every view has an address.** | `#e=<id>` opens the same card in a tab that shows it; 🔗 copies it. |


## Cards: a calm view of a lot of AI output (13.12.2026)

The project owner on the crowded graph: plain cards, because with many links and the amount AI produces, the easiest and
most approachable way to work wins.

| # | Principle | What ClearMap does |
|---|---|---|
| C1 | **Many views of one thing, one switch** (a segmented control for a short exclusive choice, Apple HIG). | Graph, Cards and 3D share the tabs, search, selection, panel and `#e=` links; none replaces another; `V` steps through them, the browser remembers. |
| C2 | **What needs a person first** (triage lists of Linear and GitHub notifications). | One „Waiting for you” section on top (live work, To fix, errors, changes, attention tags), lighter cards with an amber or red edge; below, inside each kind, waiting for a verdict comes first and accepted cards sink. |
| C3 | **Recognition over recall: show the picture** (NN/g). | A picture or a film's first frame on every card of a kind that has pictures; a letter keeps the grid even where one is missing. |
| C4 | **Do not show everything at once** (progressive disclosure). | 12 cards per kind, then „Show all”; films load only when they scroll into view. |
| C5 | **Phone: one column, thumb-sized rows.** | Rows with the picture on the left, 84 px high, the panel opens over the whole screen with Back. |

## Live work and the chat (13.12.2026)

The project owner: the phone QR at once, live cards in green everywhere, and in the chat what runs now and whether a
new question or order would get in its way.

| # | Principle | What ClearMap does |
|---|---|---|
| L1 | **The next step where you already look** (F3). | With `--lan` the pairing QR sits in the first-run panel on the computer; a click shows it big. |
| L2 | **One meaning, one colour, in every view.** | Green is live work on the graph, the cards, the Activity list and the chat strip, whether Activity is open or not. |
| L3 | **Show system status** (NN/g heuristic 1). | The Chat tab starts with „Now running”: live sessions, their branch and the cards they touch. |
| L4 | **Prevent errors before they happen, and keep the user in control** (NN/g heuristics 5 and 3). | An order that hits what a live session is editing waits for one choice, Wait or Send anyway; Wait keeps the text. Questions only read and pass. |

## Calm colour (13.12.2026)

The project owner: colours clash, some too loud. Checked against dark-theme guidance:

| # | Principle | What ClearMap does |
|---|---|---|
| K1 | **Desaturated accents on dark surfaces**: saturated colours vibrate against dark grey and tire the eyes; take a lighter, less saturated shade instead (Material dark theme, Toptal, UX Planet). | One palette of softened hues for green, amber, orange, red, blue and violet; a map's own kind colours are mixed a quarter toward grey. |
| K2 | **Few accents, most of the screen stays dark** (Material). | Header buttons are neutral; only Problems (warning) and live Activity (green) keep a colour. |
| K3 | **One way to say "picked"**. | Tabs and the view switch use the same tint of the accent instead of two different solid fills. |
| K4 | **Colour only where it means something.** | Chips are tints with coloured text, never solid blocks; a card's side edge shows state only (live, To fix, waiting, verdict), its kind is the coloured word on top. |
| K5 | **Contrast stays at WCAG AA** (4.5:1 for text). | The accent behind white button text is #6F62E8 (about 4.7:1). |

## Sources
- Material Design, Dark theme: https://m2.material.io/design/color/dark-theme
- Toptal, Dark UI design principles: https://www.toptal.com/designers/ui/dark-ui-design
- UX Planet, 8 tips for dark theme design: https://uxplanet.org/8-tips-for-dark-theme-design-8dfc2f8f7ab6

- Baymard Institute, "Avoid inline scroll areas": https://baymard.com/blog/inline-scroll-areas
- Sheri Byrne-Haber, "Nested scroll bars are one of the biggest accessibility evils": https://buttondown.com/access-ability/archive/nested-scroll-bars-are-the-one-of-the-biggest
- GitLab issue "Use of nested scrollbars": https://gitlab.com/gitlab-org/gitlab/-/issues/17038
- Apple HIG, Panels: https://developer.apple.com/design/human-interface-guidelines/panels
- Mario Guzmán, Inspector guidelines: https://marioaguzman.github.io/design/inspectorguidelines
- Retool, "Simplifying Retool's Inspector": https://retool.com/blog/simplifying-retools-inspector
- NN/g, Progressive disclosure: https://www.nngroup.com/articles/progressive-disclosure/
- IxDF, Progressive disclosure: https://ixdf.org/literature/topics/progressive-disclosure
- NN/g, Tabs used right: https://www.nngroup.com/articles/tabs-used-right/
- NN/g, Accordions on desktop: https://www.nngroup.com/articles/accordions-on-desktop/
- Linear, "How we redesigned the Linear UI": https://linear.app/blog/how-we-redesigned-the-linear-ui
- Linear changelog, issue view layout: https://linear.app/changelog/2021-06-03-issue-view-layout
- Visa design system, Button usage: https://design.visa.com/components/button/usage/
- Elastic EUI, Button guidelines: https://eui.elastic.co/docs/components/navigation/buttons/guidelines
- Balsamiq, Button design best practices: https://balsamiq.com/blog/button-design-best-practices/
- Apple HIG, Segmented controls: https://developer.apple.com/design/human-interface-guidelines/segmented-controls
- ServiceTitan Anvil, Segmented control: https://anvil.servicetitan.com/web/components/segmented-control
- GitLab handbook, AI panel: https://handbook.gitlab.com/handbook/engineering/architecture/design-documents/ai_panel
- UX Collective, "Where should AI sit in your UI?": https://uxdesign.cc/where-should-ai-sit-in-your-ui-1710a258390e
- Smashing Magazine, Inclusive dark mode: https://smashingmagazine.com/2025/04/inclusive-dark-mode-designing-accessible-dark-themes/
- Apple HIG, Dark mode: https://developer.apple.com/design/human-interface-guidelines/dark-mode
- NN/g, Error message guidelines: https://www.nngroup.com/articles/error-message-guidelines/
- Nimbalyst, Best Claude Code GUI tools 2026 (vendor comparison): https://www.nimbalyst.com/blog/best-claude-code-gui-tools-2026/
- amux, Best Claude Code session managers 2026: https://amux.io/guides/best-claude-code-session-managers-2026/
- Vibe Kanban: https://github.com/BloopAI/vibe-kanban
