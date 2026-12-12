# Third-party notices

ClearMap is licensed under the MIT License (see the repository's `LICENSE`). It includes or depends on the following
third-party software.

## elkjs (Eclipse Layout Kernel for JavaScript)

- Used for: the layered layout of dense maps
- Shipped as: `public/vendor/elk.bundled.js`, unmodified, from the npm package `elkjs` 0.12.x
- Source: https://github.com/kieler/elkjs
- License: Eclipse Public License 2.0 (EPL-2.0); full text in `public/vendor/elk.LICENSE.md`

## Claude Agent SDK

- Used for: running the coding agent on your own Claude Code sign-in
- Installed from npm as `@anthropic-ai/claude-agent-sdk`; not redistributed in this repository
- License: see the package's own license terms

## 3d-force-graph (with three.js)

- License: MIT, Copyright (c) Vasco Asturiano; three.js MIT, Copyright (c) the three.js authors
- Shipped as: `public/vendor/3d-force-graph.min.js`, unmodified, from the npm package `3d-force-graph` 1.80.x; full licence in `public/vendor/3d-force-graph.LICENSE`
- Used for: the 3D view with flows; loaded only when the 3D button is pressed

## qrcode (node-qrcode)

- Used for: the pairing QR code of the home-network mode (`--lan`), in the server's log and under the Phone button
- Installed from npm as `qrcode` 1.5.x; not redistributed in this repository
- Source: https://github.com/soldair/node-qrcode
- License: MIT, Copyright (c) 2012 Ryan Day
