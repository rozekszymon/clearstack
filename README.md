![ClearStack](assets/banner.png)

# ClearStack

Local tools for working with code, AI agents, Azure resources and 3D animation.

| Tool | What you can do | Get started |
| --- | --- | --- |
| [ClearLOCH](clear-loch/) | Run Codex, Claude Code, Gemini and Copilot side by side. Say a goal and let them discuss, build and test it in rounds, also from your phone. | [Run locally](clear-loch/#run-locally) |
| [ClearMap](clear-map/) | Explore a Git repository in 2D or 3D, vote on cards and review changes on your phone. | [Run locally](clear-map/#quick-start) |
| [ClearMotion](clear-motion/) | Compare motion variants on your own rig, edit joint rotations and export an animated model. | [Run locally](clear-motion/#run-locally) |
| [ClearExplorer](clear-explorer/) | Browse Azure Storage, Cosmos DB, Service Bus and App Service with your Entra ID and Azure roles. | [Install](clear-explorer/#run-it) |

## Early version

ClearStack is public early. Each tool has automated tests, and some parts have not been tried in real use yet:

| Tool | Not tested yet |
| --- | --- |
| ClearLOCH 0.4 | Real Codex and Claude accounts (so far it ran with simulated agents), microphone and speech, a physical phone, status sharing through real GitHub gists, and version 0.4 on Windows and macOS. |
| ClearExplorer | The DevOps and Log Analytics views are newer than version 0.5.0 and have had less use than the rest. Start with `--read-only` on resources that matter. |
| ClearMap | It runs the map command of the repository you open. Open only repositories you trust. |

Read [SECURITY.md](SECURITY.md) before you turn on phone access, whole-computer access or `--lan`. Found a problem? [Open an issue](https://github.com/rozekszymon/clearstack/issues).

## ClearLOCH

In this demo, Codex caches saved routes, Claude tests reconnects and Gemini spots a hard-to-read badge. Attach both screenshots to one message and send it to the whole team. [Set up a team →](clear-loch/#your-first-session)

[![Simulated ClearLOCH session: Codex, Claude and Gemini work on offline route search and a speech bubble shows the latest message](clear-loch/docs/session.png)](clear-loch/)

[Voice and autopilot](clear-loch/#voice-and-autopilot) · [Compare previews](clear-loch/docs/previews.png) · [See the three terminals](clear-loch/docs/terminals.png) · [Review a request](clear-loch/docs/approval.png) · [Mobile layout](clear-loch/docs/phone.png)

## ClearMotion

![ClearMotion compares the original Reach animation with a 30-degree elbow rotation at the same point in the clip](clear-motion/docs/reach-variant.gif)

Open a rigged GLB in the browser to try a change to one joint before exporting the whole animation. In the included desk-arm demo, pause the **Reach** clip halfway through, select **Elbow** and add 30° of rotation. Switch between **Original** and **Variant** to see how far the wrist moves at that same point in the clip.

**Download GLB** saves the model with the edited clip. **Save recipe** keeps the joint, angle, timing and tempo in a JSON file you can reapply to the original model. The ClearMotion skill lets a coding agent prepare the same recipe from a motion request.

[Run the studio](clear-motion/#run-locally) · [Convert FBX with Blender](clear-motion/#fbx-and-unity) · [Use the ClearMotion skill](.agents/skills/clear-motion/SKILL.md)

## ClearMap

![ClearMap tour showing graph links, 3D navigation, card votes and mobile swipe review](clear-map/docs/cards-swipe.gif)

[Changelog](CHANGELOG.md) · [Report a security issue](SECURITY.md) · [MIT license](LICENSE)
