# ClearMap side panel: UX principles (12.12.2026)

The side panel is an inspector for the selected element plus an AI chat. Szymon found it hard to read: two scroll areas one under the other, the verdict, the note, the Gemini prompt, the drop zone and two different save buttons all open at once. The rules below come from the sources at the end; each names what we changed.

| # | Principle | What ClearMap does |
|---|---|---|
| 1 | **No scroll inside scroll.** Inline scroll areas inside a scrolling page are an anti-pattern: people miss content and scroll the wrong area (Baymard; nested scrollbars and accessibility). | One scroll area at a time: tabs **Element** and **Chat** share the panel; each scrolls on its own with `overscroll-behavior: contain`. |
| 2 | **An inspector shows the selection, most used first.** Apple's inspector guidance: details of the current selection, simple controls, grouped in disclosure groups. | Sticky head: kind, name, close, verdict. Then description, film, and the rest in sections. |
| 3 | **Progressive disclosure.** Show the most important options first and defer the rest; what is shown first signals importance (NN/g, IxDF). | Data, Notes and files, Links and Problems are collapsible sections; the Gemini prompt opens from "+ Gemini prompt". |
| 4 | **Tabs for a few long sections, accordions for many short ones** (NN/g tabs vs accordions). | Tabs for element vs chat; accordions inside the element. |
| 5 | **One primary action per view** (Visa, Elastic EUI, Apple HIG, Balsamiq). | One violet button in the notes: **Save**; "Send to Claude" is secondary (outlined). |
| 6 | **A segmented control for a short, mutually exclusive state that applies at once** (Apple HIG segmented controls, ServiceTitan, Telerik: 2 to 5 options). | The verdict is a 4-part segmented control that saves on click; click the lit one to clear it. No separate save. |
| 7 | **AI assistant in a right-hand panel, the selection drives its context** (GitLab AI panel, Copilot patterns, chat plus canvas). | The chat knows the selected element (chip above the box); sending opens the Chat tab, a dot marks new answers while you read the element. |
| 8 | **Dark UI contrast**: at least 4.5:1 for text, avoid pure white on pure black, do not dim secondary text too far (WCAG, Smashing, Apple HIG dark mode). | Text #f4f1ea on #1b1b1b; secondary #9a968c stays above 4.5:1. |
| 11 | **Primary, secondary, quiet** (Visa, Elastic EUI, Balsamiq: one filled button, one outlined, the rest plain; Apple HIG keyboard shortcuts shown where the action is). | The review queue: **Accept** is the only filled button and the biggest, **To fix** is outlined, **Back** and **Next** are plain at the edges; each shows its key (A, F, arrows). |
| 9 | **Performance**: do not redo heavy work on every click. | The layout is cached per set of elements: a selection or a verdict redraws cards only; 3D loads only when its button is pressed. |
| 10 | **Security first**: local only, nothing secret leaves. | Server on 127.0.0.1 with a per-run token, security headers and CSP; uploads capped (12 files, 80 MB, names sanitised); notes capped at 4,000 characters; request texts in the token stats have keys and tokens masked before export. |

## On the phone: swipe review (12.12.2026)

Szymon wanted the map on his phone over the home Wi-Fi, deciding what passes with a swipe as in dating apps. The phone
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

## Sources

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
