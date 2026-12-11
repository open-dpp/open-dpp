# Session recording with rrweb: licence, masking, payload size and playback

Research for [Session recording with rrweb: licence, masking, payload size and playback](https://github.com/open-dpp/open-dpp/issues/1415), part of the map [Wayfinder: Challenge Mode, a research instrument for moderated usability interviews](https://github.com/open-dpp/open-dpp/issues/1413). Researched 2026-12-11. Throwaway branch `research/rrweb-recording-playback`, never merged.

The question: is rrweb fit to record a Challenge Session in the open-dpp client and to play it back in a view for instance admins?

How to read the sources:

- **rrweb.** Links go to the rrweb repository at tag `rrweb@2.4.0` (commit `f992c038f9`, 2026-12-07), the release that was current on the day of research. Version and date facts come from the npm registry (`https://registry.npmjs.org/<package>`).
- **open-dpp.** Every `path:line` refers to `main` at commit `f3d1d90e4` (2026-12-10). Paths are relative to the repository root.
- **Measured** marks a number or an observation from a run made for this report; the appendix describes the method. **Inferred** marks a conclusion drawn from source code that no rrweb document states. Everything else is a statement by the owner of the source cited next to it.

## Answer in brief

**rrweb fits, under conditions.** It is maintained, MIT-licensed, records what a Participant does in the open-dpp client including PrimeVue's teleported overlays, masks at record time, and plays back with marks on the timeline. None of the eight questions fails. Four findings need a decision on a later ticket: images, file names, the player's user interface, and the style rule of a future Content-Security-Policy.

| Question | Finding |
|---|---|
| Version and maintenance | `2.4.0`, published 2026-12-07. Stable `2.0.0` came on 2026-06-01 after four years of alphas; 15 stable releases since, about one every two weeks. Three core maintainers, a commit on the day before research. |
| Licence | MIT for every package. Compatible with AGPL-3.0 and GPL-3.0. The npm packages ship without the licence text, so open-dpp has to carry the notice itself. |
| Teleported overlays | Recorded and replayed. Measured with PrimeVue 4.5.5 Dialog and Select. |
| Canvas, iframes, shadow DOM | Canvas is off by default and its replay weakens the sandbox. Same-origin iframes and open shadow roots are recorded. The client uses none of them except the analytics chart. |
| Images | Recorded as URLs, not as content. open-dpp shows media through `blob:` URLs, which are dead at replay time unless `inlineImages` is on. |
| File inputs | The file's content is never recorded. Its name is, as `C:\fakepath\<name>`, and `maskAllInputs` does not mask it. |
| Masking | Passwords are always masked. Everything else is opt-in: all inputs, inputs by type, text by class or selector, whole elements by class or selector. Masking happens in the browser, before `emit`. |
| Event volume | No figure from the maintainers; their documentation says to measure. Measured on the open-dpp client: 200 kB per full snapshot (33 kB gzipped), and about 110 kB of events per active minute (19 kB gzipped). |
| Batching and compression | rrweb has no transport. It hands each event to `emit`; batching and upload are the application's job. Per-event compression exists (`@rrweb/packer`); the documentation recommends compressing whole batches instead. |
| Playback | `rrweb-player` has a timeline with marks out of the box, but is a Svelte component with English-only labels and its own look. The bare `Replayer` has no controls and leaves the timeline to open-dpp. Marks are ordinary events: recorded by the client, or added to the event list before playback. |
| Content-Security-Policy | open-dpp sets none for the client today. Recording adds no requirement. Playback needs `style-src 'unsafe-inline'` and `img-src data:` on the page that shows the Replay. |
| Alternatives | Forks of rrweb (same model), OpenReplay and PostHog (whole products with their own backend), and screen capture through `getDisplayMedia()` (video, no masking). |

## 1. Version, release cadence and maintenance

**Packages.** rrweb is a monorepo. The guide recommends `@rrweb/record` on recorded pages and `@rrweb/replay` or `rrweb-player` on replay pages, and says that recorder and replayer are usually deployed to different pages ([`guide.md:9-14`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L9-L14)). The original `rrweb` package, which contains both, is deprecated in the documentation: "It still works, but new projects should use `@rrweb/record` and `@rrweb/replay`" ([`guide.md:16`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L16), [`packages/README.md:5`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/README.md#L5)). The npm registry does not flag it as deprecated.

| Package | Role | Latest | Published |
|---|---|---|---|
| `@rrweb/record` | recorder | 2.4.0 | 2026-12-07 |
| `@rrweb/replay` | `Replayer`, no controls | 2.4.0 | 2026-12-07 |
| `rrweb-player` | player user interface on top of `@rrweb/replay` | 2.4.0 | 2026-12-07 |
| `@rrweb/packer` | per-event compression | 2.4.0 | 2026-12-07 |
| `@rrweb/types` | event types | 2.4.0 | 2026-12-07 |
| `rrweb` | record and replay in one, deprecated in the docs | 2.4.0 | 2026-12-07 |

All packages are versioned together.

**Cadence** (npm registry, `time` field of `rrweb`):

- Last 1.x release: `1.1.3` on 2022-04-04.
- `2.0.0-alpha.0` on 2022-07-10, the first of 20 alphas. Between `2.0.0-alpha.18` (2024-12-06) and `2.0.0-alpha.20` (2026-02-03) nothing was published for 14 months.
- `2.0.0` on 2026-06-01. Since then 15 stable versions in 27 weeks: `2.0.0`, `2.0.1`, `2.1.0` to `2.1.7`, `2.2.0` to `2.2.2`, `2.3.1`, `2.4.0`.
- Releases are generated by Changesets; each package has its own changelog ([`CHANGELOG.md:3-7`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/CHANGELOG.md#L3-L7)).

**Maintenance state** (GitHub API, 2026-12-11):

- Repository `rrweb-io/rrweb`: not archived, last push 2026-12-10, 20,545 stars.
- 284 open issues and 173 open pull requests. Since 2026-09-01, 82 pull requests were merged and 17 issues closed.
- Commits per month from December 2025 to November 2026: 1, 1, 11, 3, 0, 27, 14, 2, 4, 26, 10, 37. December 2026 so far: 7. Activity comes in bursts.
- Core team: three people ([`README.md:129-162`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/README.md#L129-L162)). The security policy calls rrweb "a community run project" ([`SECURITY.md:9-10`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/SECURITY.md#L9-L10)).
- One published security advisory, [GHSA-xjgr-f74v-fx5m](https://github.com/rrweb-io/rrweb/security/advisories/GHSA-xjgr-f74v-fx5m) (2026-09-08, medium), in the canvas WebRTC plugin, fixed in 2.1.4.
- npm downloads in the week 2026-12-03 to 2026-12-09: `rrweb` 7.0 million, `@rrweb/record` 2.4 million, `@rrweb/replay` 1.7 million, `rrweb-player` 1.3 million (`https://api.npmjs.org/downloads/point/last-week/<package>`).
- The maintainers now run a hosted backend, rrweb Cloud ([`README.md:10`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/README.md#L10)). The examples in the guide post to `api.rrweb.com` ([`guide.md:136-165`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L136-L165)), and the package `@rrweb/browser-client` sends recordings there by default ([`browser-client/README.md:5`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/browser-client/README.md#L5), [`browser-client/README.md:52`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/browser-client/README.md#L52)). The library itself needs no service. open-dpp would use `@rrweb/record` directly and its own endpoint.

**What changed in 2.x that matters here** ([`rrweb/CHANGELOG.md:3-330`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/CHANGELOG.md#L3-L330)):

- 2.0.0: plugins and the packer moved to their own packages; `maskInputFn` and `maskTextFn` receive the element; password inputs stay masked when their type is switched to text; top-layer `<dialog>` is supported; browser rebuilds must go into a sandboxed iframe.
- 2.2.0 (2026-10-24): annotations, a new event type for captions and timeline markers ([`rrweb/CHANGELOG.md:81`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/CHANGELOG.md#L81)).
- 2.4.0: recording works under `style-src-attr 'none'` again ([`rrweb/CHANGELOG.md:15`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/CHANGELOG.md#L15)).

## 2. Licences

**rrweb.** The repository has one licence file, the MIT licence, copyright "2018 Contributors" ([`LICENSE:1-21`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/LICENSE#L1-L21)). Every package declares `"license": "MIT"`: `rrweb` ([`rrweb/package.json:68`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/package.json#L68)), `@rrweb/record` ([`record/package.json:33`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/record/package.json#L33)), `@rrweb/replay` ([`replay/package.json:32`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/replay/package.json#L32)), `rrweb-player` ([`rrweb-player/package.json:75`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/package.json#L75)), `@rrweb/packer` ([`packer/package.json:32`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/packer/package.json#L32)), `rrweb-snapshot` ([`rrweb-snapshot/package.json:59`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/package.json#L59)), `rrdom` ([`rrdom/package.json:5`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrdom/package.json#L5)), `@rrweb/types` ([`types/package.json:30`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/types/package.json#L30)), `@rrweb/utils` ([`utils/package.json:30`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/utils/package.json#L30)). The npm registry reports MIT for all of them.

Third-party code inside the bundles, by the licence field on npm: `fflate` MIT, `@xstate/fsm` MIT, `mitt` MIT, `base64-arraybuffer` MIT, `postcss` MIT, `svelte` 4 MIT (compiled into `rrweb-player`), `tslib` 0BSD.

**Measured: the npm packages contain no licence file.** The tarballs of `@rrweb/record`, `@rrweb/replay`, `rrweb-player`, `@rrweb/packer`, `rrweb`, `rrweb-snapshot`, `rrdom`, `@rrweb/types` and `@rrweb/utils` at 2.4.0 hold `dist/`, `umd/`, `package.json` and `README.md` only, and the bundles carry no rrweb licence banner. The MIT licence requires that "the above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software" ([`LICENSE:12-13`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/LICENSE#L12-L13)). A build of the open-dpp client that contains rrweb therefore has to carry the notice from another place, for example a third-party notices file. The repository has no such mechanism today: the client's build configuration sets nothing for licences (`apps/client/vite.config.ts:15-17`), and no notices file exists. That gap already applies to Vue and PrimeVue, both MIT.

**What open-dpp declares.** The declarations do not agree with each other:

| Place | Licence |
|---|---|
| `LICENSE:1-2` | GNU Affero General Public License, version 3 |
| `apps/client/LICENSE:1-2` | GNU General Public License, version 3 |
| `packages/api-client/LICENSE:1-2` | GNU General Public License, version 3 |
| `package.json:4` | `LGPL-3.0-only` |
| `apps/main/package.json:6`, `packages/dto/package.json:10`, `packages/api-client/package.json:10` and the other workspace packages | `ISC` |
| GitHub's detection for the repository | AGPL-3.0 |

`apps/client/package.json` has no licence field. The README names no licence.

**Compatibility.** MIT code can be shipped inside all of the above:

- The Free Software Foundation lists the licence, under the name Expat, as "a lax, permissive non-copyleft free software license, compatible with the GNU GPL" ([gnu.org licence list](https://www.gnu.org/licenses/license-list.html#Expat)).
- AGPL-3.0 section 13 permits combining a covered work with a work under GPL-3.0 (`LICENSE:540-559`), and GPL-3.0 section 13 mirrors it (`apps/client/LICENSE:552`). So the answer is the same whether the client counts as AGPL-3.0 or GPL-3.0.
- The only obligation MIT adds is the notice described above.

This is a reading of the licence texts and of the FSF's list, not legal advice. Which licence the client is under is a question for the maintainers; rrweb does not depend on the answer.

## 3. What is captured and what is not

**How it records.** On start the recorder serialises the whole `document` into one full-snapshot event ([`rrweb/src/record/index.ts:344-426`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/index.ts#L344-L426)). After that a `MutationObserver` on the document, with `subtree: true`, turns every batch of DOM changes into one mutation event ([`rrweb/src/record/observer.ts:96-103`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/observer.ts#L96-L103), [`rrweb/src/record/mutation.ts:149-152`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/mutation.ts#L149-L152)). Further observers record mouse movement, mouse and touch interaction, scrolling, viewport size, input values, media playback, style-sheet changes and text selection ([`rrweb/src/record/observer.ts:1318-1350`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/observer.ts#L1318-L1350)). On replay the snapshot is rebuilt inside a sandboxed iframe and the events are applied in time order; no script of the recorded page runs ([`docs/sandbox.md:9-17`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/sandbox.md#L9-L17)).

**Inferred: keystrokes are not events.** The recorder registers no keyboard and no clipboard listener (no `keydown`, `keyup`, `copy` or `paste` anywhere under `packages/rrweb/src/record`). A Replay shows the effect of a key, such as a changed value or a closed dialog, never the key itself.

| Thing | Captured? | Evidence |
|---|---|---|
| **Teleported overlays** (PrimeVue Dialog, Select, menus, toasts) | **Yes.** PrimeVue's `Portal` renders through Vue's `<Teleport>` to `body` by default ([primevue `Portal.vue:6-21`](https://github.com/primefaces/primevue/blob/9e17144e9e37bcdb8343f4b25d6a2bb521e64165/packages/primevue/src/portal/Portal.vue#L6-L21)), and the Dialog is a `<div role="dialog">`, not a native `<dialog>` ([`Dialog.vue:2-5`](https://github.com/primefaces/primevue/blob/9e17144e9e37bcdb8343f4b25d6a2bb521e64165/packages/primevue/src/dialog/Dialog.vue#L2-L5)). The overlay is an ordinary node of the observed document. | **Measured** on the PrimeVue 4.5.5 documentation site: opening a Dialog and a Select overlay each produced one mutation event whose parent is `<body>`, and both overlays were present, with size, in the replay iframe. |
| Native `<dialog>` in the top layer | Yes, since 2.0.0. | [`rrweb/CHANGELOG.md:237`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/CHANGELOG.md#L237), [`rrweb-snapshot/src/snapshot.ts:650-657`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/snapshot.ts#L650-L657) |
| Elements with the `popover` attribute | The node is recorded; its top-layer state is not. Open feature request. | [rrweb #1701](https://github.com/rrweb-io/rrweb/issues/1701). The PrimeVue 4.5.5 overlays measured here carried no `popover` attribute. |
| **Canvas** | **No by default** (`recordCanvas: false`). With it on, drawing calls or image snapshots are recorded. Replaying them needs `UNSAFE_replayCanvas`, which "adds `allow-scripts` to the replay iframe and opts out of rrweb's sandbox script-execution protection". | [`docs/recipes/canvas.md:3`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/canvas.md#L3), [`docs/recipes/canvas.md:36-47`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/canvas.md#L36-L47), [`guide.md:193`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L193), [`guide.md:358`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L358) |
| **Same-origin iframes** | Yes, automatically. The `src` attribute is dropped. | [`rrweb-snapshot/src/snapshot.ts:769-776`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/snapshot.ts#L769-L776), [`rrweb/src/record/index.ts:393-396`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/index.ts#L393-L396) |
| Cross-origin iframes | Only with `recordCrossOriginIframes: true` and rrweb running inside the child page. | [`docs/recipes/cross-origin-iframes.md:1-28`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/cross-origin-iframes.md#L1-L28), [`guide.md:194`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L194) |
| **Shadow DOM** | Open shadow roots yes, including roots attached later and `adoptedStyleSheets`. **Inferred:** closed roots no, because the recorder reads the root through the element's `shadowRoot` accessor, which is `null` for a closed root. | [`rrweb/src/record/shadow-dom-manager.ts:141-166`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/shadow-dom-manager.ts#L141-L166), [`utils/src/index.ts:265-267`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/utils/src/index.ts#L265-L267), [`rrweb/CHANGELOG.md:245`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/CHANGELOG.md#L245) |
| **File inputs** | The content: never. **The name: yes.** The recorder reads `input.value`, which for a file input is `C:\fakepath\<name>`. The list of maskable input types has no `file` entry, so `maskAllInputs` leaves it readable. | [`rrweb/src/record/observer.ts:428-446`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/observer.ts#L428-L446), [`rrweb-snapshot/src/types.ts:32-50`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/types.ts#L32-L50). **Measured:** with `maskAllInputs: true`, choosing `secret-plan.pdf` produced an input event with the text `C:\fakepath\secret-plan.pdf`. Open request to record more: [rrweb #1236](https://github.com/rrweb-io/rrweb/issues/1236). |
| **Images** | As absolute URLs, not as content. The replay fetches them again. With `inlineImages: true` the recorder draws each image to a canvas and stores a data URL; a cross-origin image then needs CORS. The option is "deprecated since 2.0.0", "planned to be superseded by future `captureAssets` asset recording APIs"; that API is not in 2.4.0. | [`rrweb-snapshot/src/snapshot.ts:173-189`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/snapshot.ts#L173-L189), [`rrweb-snapshot/src/snapshot.ts:692-733`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/snapshot.ts#L692-L733), [`guide.md:196`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L196), [`rrweb/src/types.ts:75-79`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/types.ts#L75-L79) |
| `blob:` image URLs | The URL is recorded as is and is dead at replay time. | **Measured:** an `<img src="blob:…">` was recorded with its `blob:` URL; with `inlineImages: true` the same image also got a data URL. |
| **Style sheets** | Rules of readable sheets are inlined into the snapshot (`inlineStylesheet`, default on, also marked deprecated in favour of `captureAssets`). A cross-origin sheet that cannot be read stays a link and is fetched at replay time. | [`rrweb-snapshot/src/snapshot.ts:591-616`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/snapshot.ts#L591-L616), [`rrweb-snapshot/src/utils.ts:126-144`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/utils.ts#L126-L144), [`guide.md:189`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L189) |
| **Fonts** | Not as content. `@font-face` rules are inlined as CSS with absolute URLs, and the font file is fetched at replay time. `collectFonts` (default off) only records fonts created through the `FontFace` constructor. | [`rrweb/src/record/observer.ts:1069-1128`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/observer.ts#L1069-L1128), [`rrweb/src/record/observer.ts:1344-1346`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/observer.ts#L1344-L1346), [`guide.md:197`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L197) |
| Hover | Simulated. The replay has no real pointer, so the rebuilt CSS gets a class in place of `:hover`. | [`docs/recipes/optimize-storage.md:110`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/optimize-storage.md#L110), [`rrweb-snapshot/src/rebuild.ts:66-111`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/rebuild.ts#L66-L111) |
| Console output, network requests | Only through plugins. | [`docs/recipes/console.md:1`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/console.md#L1), [`docs/recipes/network.md:1`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/network.md#L1) |
| Several page loads | Each load starts with a new full snapshot. "Multiple page loads can be chained together into a single recording"; keeping the recording's identity across a reload is the application's job. | [`README.md:36`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/README.md#L36) |

**What this means for the open-dpp client.**

- **Stack.** Vue 3, PrimeVue 4, Tailwind CSS v4 (`apps/client/package.json:35`, `:39`, `:65`; `DESIGN.md:165`). No shadow DOM, no custom elements and no iframes exist in `apps/client/src` (no match for `attachShadow`, `defineCustomElement`, `<iframe`).
- **Canvas.** The only canvas is the chart of the analytics view (`apps/client/src/view/analytics/AnalyticsView.vue:11-14`). With the default settings it replays as an empty box.
- **Images.** The client downloads media as a blob and shows it through `URL.createObjectURL`: media previews (`apps/client/src/components/media/MediaPreview.vue:30-33`, `:69-76`), media fields (`apps/client/src/composables/media-file.ts:28`) and the Data Carrier image (`apps/client/src/composables/data-carrier.ts:92`). Without `inlineImages` all of these are broken images in a Replay. **Inferred:** the same would be true for an image served by the API under the Participant's session, because the admin's browser fetches it at replay time, with the admin's session.
- **Fonts.** The app loads no web font for text (`DESIGN.md:222`). The PrimeIcons font is imported from the bundle (`apps/client/src/main.ts:21`) and built into hashed asset files. A Replay fetches it from the instance at replay time; **inferred:** an icon set whose file name changes with a later release is missing in older Replays.
- **File inputs.** The bulk import uses PrimeVue's `FileUpload` (`apps/client/src/components/bulk-import/steps/UploadTemplateStep.vue:17`). The names of chosen files reach the recording through the input's value, and through any text the component renders.
- **Time.** rrweb stamps events with the `Date.now` function it captured when its module was loaded ([`utils/src/index.ts:306-313`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/utils/src/index.ts#L306-L313), [`rrweb/src/record/index.ts:188`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/index.ts#L188)), and the `Replayer` sorts events by that timestamp ([`rrweb/src/replay/index.ts:355-359`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/replay/index.ts#L355-L359)). **Inferred:** a simulated clock that is read through its own time source leaves the Replay on real time. One that replaced `Date.now` globally before rrweb loads would move the Replay's timeline with it.

## 4. Masking

Masking and blocking run in the recorder, in the Participant's browser. A masked value is replaced before the event reaches `emit`, so it never leaves the page ([`rrweb-snapshot/src/utils.ts:267-296`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/utils.ts#L267-L296)).

| Mechanism | Option, default | Effect | Source |
|---|---|---|---|
| Password inputs | `maskInputOptions: { password: true }`, on | Value replaced by `*`, one per character. Stays masked when the input's type is switched to text, as a "show password" button does. | [`guide.md:184`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L184), [`rrweb/src/record/index.ts:140-162`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/index.ts#L140-L162), [`rrweb-snapshot/src/utils.ts:371-385`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/utils.ts#L371-L385) |
| All inputs | `maskAllInputs`, off | Masks `input`, `textarea` and `select` values of the 16 listed types. Not file inputs (section 3). Checkbox and radio state is still recorded. | [`docs/recipes/privacy.md:331-337`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L331-L337), [`rrweb/src/record/index.ts:140-159`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/index.ts#L140-L159) |
| Inputs by type | `maskInputOptions` | Per type: `text`, `email`, `tel`, `number`, `textarea`, `select` and others. | [`docs/recipes/privacy.md:361-389`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L361-L389) |
| Custom input mask | `maskInputFn(text, element)` | Runs for the types that are switched on; can decide by element, for example by a `data-` attribute. | [`docs/recipes/privacy.md:426-434`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L426-L434) |
| Text by class | `maskTextClass`, `'rr-mask'`, string or RegExp | "All text content of elements with this class name and their children will be masked." | [`docs/recipes/privacy.md:248-254`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L248-L254) |
| Text by selector | `maskTextSelector`, none | Any CSS selector, so also an attribute such as `[data-mask]`. | [`docs/recipes/privacy.md:299-305`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L299-L305) |
| Custom text mask | `maskTextFn(text, element)` | Runs where the class or selector matches. | [`docs/recipes/privacy.md:508-516`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L508-L516) |
| Block an element | `blockClass`, `'rr-block'`, and `blockSelector` | The element is not recorded and replays "as a placeholder with the same dimensions". | [`docs/recipes/privacy.md:72-78`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L72-L78), [`docs/recipes/privacy.md:125-131`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L125-L131), [`rrweb-snapshot/src/snapshot.ts:760-767`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/snapshot.ts#L760-L767) |
| Ignore input events | `ignoreClass`, `'rr-ignore'`, and `ignoreSelector` | The element is recorded, its value changes are not. | [`docs/recipes/privacy.md:157-163`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L157-L163), [`docs/recipes/privacy.md:189-195`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L189-L195) |
| Iframe addresses | `keepIframeSrcFn`, drops all | "By default, iframe `src` attributes are removed for privacy." | [`docs/recipes/privacy.md:685-690`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L685-L690) |

The documentation compares the three ideas in one table: a blocked element is not recorded at all, an ignored one is recorded without its input events, a masked one is recorded with its content replaced ([`docs/recipes/privacy.md:757-765`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L757-L765)).

**Measured** on the open-dpp sign-in view with `maskAllInputs: true`: the typed email address and password appear nowhere in the recording. Every input event carries asterisks of the typed length.

Three limits follow from how masking works:

- **Input masking covers form controls only.** A value that the app also shows as text, for example the label of a chosen option in a PrimeVue Select or a heading that repeats a name, is text and needs `maskTextClass` or `maskTextSelector`.
- **File names** need `blockSelector` or `ignoreSelector` on the file input. **Inferred** from the two code paths: `ignoreSelector` stops the input event ([`rrweb/src/record/observer.ts:422-427`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/observer.ts#L422-L427)), but a later full snapshot still serialises the value ([`rrweb-snapshot/src/snapshot.ts:618-639`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/snapshot.ts#L618-L639)); `blockSelector` covers both.
- **The default is permissive.** Without options, only passwords are masked. The privacy recipe advises the opposite start: "Start with maximum privacy and relax as needed" ([`docs/recipes/privacy.md:1436`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L1436)).

## 5. Event volume, batching and compression

**The maintainers give no figure.** The only statement on size in the rrweb documentation is: "Payload impact depends on your page structure and recording options. Measure this in your own app instead of relying on fixed numbers" ([`docs/recipes/privacy.md:1409-1411`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L1409-L1411)). The storage recipe names what makes recordings large, long lists, complex SVG, script-driven animation and canvas, without numbers ([`docs/recipes/optimize-storage.md:11-20`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/optimize-storage.md#L11-L20)).

**What bounds the event rate** (defaults, from the source):

- Mouse movement: a position at most every 50 ms, sent in one event at most every 500 ms. That is at most 120 events per minute, each with up to 10 positions ([`rrweb/src/record/observer.ts:124-129`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/observer.ts#L124-L129)).
- Scrolling: at most one event per 100 ms and scroll target ([`rrweb/src/record/observer.ts:354`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/observer.ts#L354)).
- Input: one event per `input` and `change` event, deduplicated by value, so one per keystroke. `sampling.input: 'last'` reduces this to one per field ([`rrweb/src/record/observer.ts:472-487`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/observer.ts#L472-L487)).
- DOM changes: one event per `MutationObserver` callback. Its size is the size of the change ([`rrweb/src/record/mutation.ts:149-152`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/mutation.ts#L149-L152)).
- No activity, no events.

**Measured on the open-dpp client** (production build of `main`, Chrome, 1440 × 900, `@rrweb/record` 2.4.0, `maskAllInputs: true`, default sampling; sizes are UTF-8 bytes of the JSON):

| What | Events | JSON | gzip |
|---|---|---|---|
| Full snapshot, sign-in view (141 elements) | 1 | 203.0 kB | 32.7 kB |
| Full snapshot, sign-up view (117 elements) | 1 | 196.8 kB | 30.7 kB |
| 34 seconds of activity: mouse movement, one route change, filling and submitting the sign-in form | 158 | 63.1 kB | 10.6 kB as one batch |
| The same run including its full snapshot | 160 | 260.1 kB | 40.9 kB |

Of the 158 events: 66 mutations (51.6 kB), 56 inputs (5.9 kB), 20 mouse interactions (1.8 kB), 16 mouse movements (3.8 kB). The 26 idle seconds that followed produced no event.

- **The full snapshot is mostly CSS.** 84 % of its bytes are inlined style rules: the client's own style sheet (82.6 kB in the build) and the `<style>` elements PrimeVue injects at run time. The size is therefore nearly the same on every view, and it is paid again at each page load.
- **Typical event sizes:** an input event about 105 bytes, a mouse-movement event about 240 bytes, a mouse interaction about 90 bytes. Mutations: median 159 bytes, 90th percentile 235 bytes.
- **Large events are view changes.** The route change from sign-up to sign-in was one mutation of 27.4 kB (93 added nodes, seven of them PrimeVue `<style>` elements). On the PrimeVue 4.5.5 documentation site, opening a Dialog was one mutation of 14.8 kB and opening a Select overlay one of 10.5 kB.

**Estimate, from these measurements.** The measured rate is 280 events and 112 kB of JSON per active minute, 19 kB gzipped.

- A Challenge Session of one hour comes to about 3 to 7 MB of JSON, or 0.6 to 1.2 MB gzipped, depending on whether the Participant is active half or all of the time, plus 0.2 MB (33 kB gzipped) per page load.
- The basis is narrow. Only the sign-in and sign-up views can be reached without a backend. The back office was not measured. Its data tables and the passport editor change more DOM per step, so expect the upper end or more there.
- For comparison, the only published figure found from a project that builds on rrweb: Sentry's replay SDK, which depends on Sentry's fork of rrweb ([sentry-javascript `packages/replay-internal/package.json`](https://github.com/getsentry/sentry-javascript/blob/develop/packages/replay-internal/package.json)), shows a network upload of 272.51 KB for a short scripted scenario on Sentry's own interface, against 3.84 KB for the SDK without replay ([Sentry documentation, performance overhead](https://docs.sentry.io/product/explore/session-replay/web/performance-overhead/), benchmark of 2023-09-25).

**Batching.** rrweb has none. `record({ emit })` calls `emit` once per event, and the guide says "all you need to do is to store the emitted events in any way you like"; its example collects events in an array and posts them every 10 seconds ([`guide.md:119`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L119), [`guide.md:136-165`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L136-L165)). `checkoutEveryNth` and `checkoutEveryNms` take a new full snapshot at intervals. They exist to keep only the last part of a session, and the guide says "most of the time you do not need to configure this" ([`guide.md:212-216`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L212-L216)).

**Reducing events.** `sampling` switches mouse movement off or slows it, limits scroll and input events, and filters mouse interactions ([`docs/recipes/optimize-storage.md:22-70`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/optimize-storage.md#L22-L70)). `slimDOMOptions` drops scripts, comments and head metadata from the snapshot ([`docs/recipes/privacy.md:591-613`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/privacy.md#L591-L613)). Blocking an element removes its changes.

**Compression.**

- `@rrweb/packer` compresses "each rrweb event separately as it is emitted" with zlib (fflate), and "adds roughly 17KB minified" on the recording side ([`packer/README.md:5`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/packer/README.md#L5), [`packer/src/pack.ts:5-11`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/packer/src/pack.ts#L5-L11)). The replayer needs the matching `unpackFn`; `rrweb-player` always applies it ([`rrweb-player/src/Player.svelte:156-161`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/Player.svelte#L156-L161)). A packed event is an opaque string, so a server can no longer read its type or timestamp.
- The storage recipe advises against relying on it: "Use packFn to compress every event may not get the best result. It's recommended to compress the whole session in the backend" ([`docs/recipes/optimize-storage.md:100-104`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/optimize-storage.md#L100-L104)).
- **Measured:** gzip over a whole batch reduced the incremental events by a factor of 6.
- Not part of rrweb: a browser can gzip a batch itself, and Express's JSON parser inflates compressed request bodies by default ([Express `express.json`, option `inflate`](https://expressjs.com/en/5x/api/express/)). The backend applies no compression middleware today (`apps/main/src/main.ts:59-158`).

**Limits on the open-dpp side.**

- The JSON body limit is 10 MB by default (`packages/env/src/env.ts:152`, `apps/main/src/body-handler.ts:17-19`). A batch of events stays far below it. A full snapshot with inlined images may not: `inlineImages` encodes every image at its natural resolution as PNG unless `dataURLOptions` says otherwise ([rrweb #1918](https://github.com/rrweb-io/rrweb/issues/1918), open; [`guide.md:188`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L188)).
- A last batch sent while the page unloads is limited to 64 KiB if it uses `fetch` with `keepalive` ([MDN, `RequestInit.keepalive`](https://developer.mozilla.org/en-US/docs/Web/API/RequestInit#keepalive)). A full snapshot does not fit into such a request; it has to be sent while the page is alive.

**Bundle size, measured** from the 2.4.0 tarballs (minified UMD build, then gzip):

| Package | Minified | gzip |
|---|---|---|
| `@rrweb/record` | 76 kB | 24 kB |
| `@rrweb/replay` | 279 kB | 87 kB |
| `rrweb-player` (contains the replayer and the unpacker) | 318 kB + 8 kB CSS | 101 kB + 2 kB |
| `@rrweb/packer`, `pack` only | 11 kB | 5 kB |

## 6. Playback

**The two options.** "Since `Replayer` from `@rrweb/replay` only provides a basic UI, you can choose `rrweb-player`, which is based on rrweb's public APIs and provides a feature-rich replayer UI" ([`guide.md:367-369`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L367-L369)). The customisation recipe lists four routes: style `rrweb-player` with CSS, hide its controller and build one's own, inject CSS into the replay, or build a new interface on `Replayer` ([`docs/recipes/customize-replayer.md:5-10`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/customize-replayer.md#L5-L10)).

| | `Replayer` (`@rrweb/replay`) | `rrweb-player` |
|---|---|---|
| What it is | A class that rebuilds the DOM in an iframe and applies events on a timer. | A Svelte 4 component around `Replayer`, compiled into its bundle ([`rrweb-player/README.md:11`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/README.md#L11), [`rrweb-player/package.json:14`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/package.json#L14)). |
| Controls | None: the mouse cursor and the page only. | Play and pause, speed (1, 2, 4, 8), skip inactive, full screen, a timeline with seek, keyboard seeking, captions ([`rrweb-player/src/types.ts:5-68`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/types.ts#L5-L68)). |
| Programmatic control | `play(t)`, `pause(t)`, `destroy()`, `getMetaData()` (start, end, total time), `getCurrentTime()`, `addEvent()`, `on(event, handler)` ([`guide.md:320-339`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L320-L339), [`rrweb/src/replay/index.ts:492-604`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/replay/index.ts#L492-L604)). | The same replayer through `getReplayer()`, plus `goto(t)`, `playRange()`, `setSpeed()`, `toggle()`, `addEventListener()`, `$set({ width, height })` ([`rrweb-player/src/types.ts:71-96`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/types.ts#L71-L96)). |
| Timeline marks | None drawn. The replayer emits `custom-event` and `annotation` when it passes one ([`guide.md:443-459`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L443-L459), [`docs/recipes/annotations.md:47-62`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/annotations.md#L47-L62)). | Drawn from the event list ([`rrweb-player/src/timeline-index.ts:47-70`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/timeline-index.ts#L47-L70)). |
| Inactive time | `skipInactive` is off by default ([`rrweb/src/replay/index.ts:200-201`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/replay/index.ts#L200-L201)). | `skipInactive` is on by default ([`rrweb-player/src/Player.svelte:21`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/Player.svelte#L21)). |
| Labels | None. | Hard-coded English: "skip inactive", "Playback position", "Hide captions", "Timeline marker" ([`rrweb-player/src/Controller.svelte:121`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/Controller.svelte#L121), [`rrweb-player/src/Controller.svelte:479`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/Controller.svelte#L479), [`rrweb-player/src/Controller.svelte:585`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/Controller.svelte#L585), [`rrweb-player/src/Controller.svelte:595`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/Controller.svelte#L595)). No option translates them. |
| Look | The page only. | Its own style sheet; marker colours are options, default `rgb(73, 80, 246)` ([`rrweb-player/src/types.ts:53-67`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/types.ts#L53-L67)). |
| Loading events later | `addEvent()` ([`docs/recipes/pagination.md:7-13`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/pagination.md#L7-L13)). | `addEvent()`. |

Both draw the replay at the recorded viewport size and need a container; `rrweb-player` scales the replay into its `width` and `height` ([`guide.md:417-429`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L417-L429)).

**How marks get onto the timeline.** Two event types carry them, and `rrweb-player` reads both from the list of events it is given:

- **Custom events.** `record.addCustomEvent(tag, payload)` adds an event of type `Custom` with any serialisable payload ([`docs/recipes/custom-event.md:3-14`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/custom-event.md#L3-L14), [`rrweb/src/record/index.ts:653-664`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/index.ts#L653-L664)). The player draws a small tick for each, with the tag as tooltip, in the colour that the `tags` option gives that tag ([`docs/recipes/custom-event.md:27-45`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/custom-event.md#L27-L45), [`rrweb-player/src/Controller.svelte:120-126`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/Controller.svelte#L120-L126), [`rrweb-player/src/Controller.svelte:510-516`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/Controller.svelte#L510-L516)).
- **Annotations**, since 2.2.0. `record.addAnnotation({ type: 'timelineMarker', text })` adds an event of type `Annotation`. The player draws a marker that opens a text panel on hover or focus and seeks to its time on click ([`docs/recipes/annotations.md:30-45`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/annotations.md#L30-L45), [`rrweb-player/src/Controller.svelte:498-509`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/Controller.svelte#L498-L509)). The text is plain text, with line breaks ([`docs/recipes/annotations.md:95-97`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/recipes/annotations.md#L95-L97)). The other annotation type, `caption`, shows a line of text over the replay until the next caption.
- **The position** of a mark is its event's `timestamp` relative to the first and the last event ([`rrweb-player/src/Controller.svelte:105-126`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/Controller.svelte#L105-L126)).
- **Both calls throw before recording has started** ([`rrweb/src/record/index.ts:653-671`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/index.ts#L653-L671)).

**Marks can be added after the fact. Measured:** a `Custom` event (`{ type: 5, data: { tag, payload }, timestamp }`) and an `Annotation` event (`{ type: 8, data: { type: 'timelineMarker', text }, timestamp }`) that were inserted into a stored recording before it was handed to `rrweb-player` appeared as a tick and as an interactive marker. The numbers are the values of the `EventType` enum ([`types/src/index.ts:1-11`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/types/src/index.ts#L1-L11), [`types/src/index.ts:49-64`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/types/src/index.ts#L49-L64)). So a Task completion does not have to be recorded by the client. The backend, or the Replay view, can merge completions into the event list by time.

One caveat follows from that: rrweb's timestamps are the Participant's browser clock ([`rrweb/src/record/index.ts:188`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/index.ts#L188)). A mark stamped by the server is displaced by whatever the two clocks differ.

With the bare `Replayer`, open-dpp computes the same positions itself from `getMetaData()` and the completion times, and draws them with its own components.

## 7. Content-Security-Policy

**open-dpp today.** No policy is set for the client:

- The backend serves the built client from `client/dist` through `ServeStaticModule` (`apps/main/src/app.module.ts:63-69`; the image copies the build there, `Dockerfile:48`). In development it proxies every non-API route to the Vite server (`apps/main/src/main.ts:79-106`). Client and API share one origin.
- The bootstrap registers no header middleware and no `helmet` (`apps/main/src/main.ts:59-158`).
- `apps/client/index.html:1-13` has no policy `<meta>`.
- The example deployment has no proxy in front of the application (`docker-compose.yml:8-19`), and the production guide (`docs/guides/production-setup.md`) gives no policy.
- The only `Content-Security-Policy` in the repository is the sandbox header on SVG downloads (`apps/main/src/media/presentation/media-response.ts:12`, `:19`).

So nothing blocks rrweb today. The question is what an operator's policy, set at a reverse proxy, or a future policy of open-dpp would have to allow.

**Recording** (the Participant's page):

| Need | Directive | Evidence |
|---|---|---|
| The recorder is part of the client bundle. It uses no `eval` and no `new Function`. | `script-src 'self'` | No occurrence in the 2.4.0 bundles. **Measured:** no violation. |
| No inline style needed. Earlier versions set a `style` attribute while comparing styles; fixed in 2.4.0. | none | [`rrweb/CHANGELOG.md:15`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/CHANGELOG.md#L15), [rrweb #816](https://github.com/rrweb-io/rrweb/issues/816) |
| A web worker, **only** when canvas is recorded as image snapshots (`recordCanvas: true` with `sampling.canvas` as a number). It is created from a `blob:` URL. | `worker-src blob:` in that case | [`rrweb/src/record/observers/canvas/canvas-manager.ts:18`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/observers/canvas/canvas-manager.ts#L18), [`rrweb/src/record/observers/canvas/canvas-manager.ts:80-83`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/observers/canvas/canvas-manager.ts#L80-L83), [`rrweb/src/record/observers/canvas/canvas-manager.ts:121-122`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/record/observers/canvas/canvas-manager.ts#L121-L122); open: [rrweb #423](https://github.com/rrweb-io/rrweb/issues/423), [#1699](https://github.com/rrweb-io/rrweb/issues/1699) |
| Upload of the events to open-dpp's own API. | `connect-src 'self'` | Same origin, see above. |

**Measured:** under `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'none'; frame-src 'none'; object-src 'none'` the sign-in view was recorded without any violation caused by rrweb.

The client itself is the stricter customer. **Measured** under `default-src 'self'`, before rrweb was loaded: 72 `style-src-elem` violations, 70 of them from PrimeVue's base component, which injects its styles as `<style>` elements and is configured without a nonce (`apps/client/src/main.ts:80-88`). Under both policies the client also reported one `script-src` violation for `eval` from its schema chunk. A policy for this client needs `style-src 'unsafe-inline'`, or a nonce passed to PrimeVue, with or without rrweb.

**Playback** (the instance admin's page):

- **The replay lives in an iframe without a `src`**, with `sandbox="allow-same-origin"` and nothing else ([`rrweb-snapshot/src/rebuild.ts:777-793`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/rebuild.ts#L777-L793), [`rrweb/src/replay/index.ts:761-770`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/src/replay/index.ts#L761-L770)). Scripts, forms and pop-ups are disabled by the browser ([`docs/sandbox.md:9-15`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/sandbox.md#L9-L15)). Since 2.0.0 a rebuild into an unprotected document is refused ([`docs/adr/0001-require-sandboxed-browser-rebuilds.md:3`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/docs/adr/0001-require-sandboxed-browser-rebuilds.md#L3)).
- **The iframe inherits the policy of the page that holds it.** "Documents loaded from local schemes will inherit a copy of the policies in the source document" ([CSP Level 3, section 7.8](https://www.w3.org/TR/CSP3/#security-inherit-csp)). rrweb has no way to give the replay its own policy ([rrweb #443](https://github.com/rrweb-io/rrweb/issues/443), open since 2020). The Replay view's policy therefore decides what a Replay may load.
- **Recorded styles need `'unsafe-inline'`.** The rebuild creates `<style>` elements with the recorded CSS as text and sets recorded attributes, `style` included, with `setAttribute` ([`rrweb-snapshot/src/rebuild.ts:307`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/rebuild.ts#L307), [`rrweb-snapshot/src/rebuild.ts:448`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/rebuild.ts#L448)). Both are inline styles to a policy ([MDN, `style-src`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/style-src)). rrweb has no nonce option.
- **`rrweb-player` uses inline `style` attributes for its own controls** ([`rrweb-player/src/Controller.svelte:489-494`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/Controller.svelte#L489-L494), [`rrweb-player/src/Controller.svelte:513`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-player/src/Controller.svelte#L513)).
- **A policy inside the recorded page is neutralised**: a recorded `<meta http-equiv="Content-Security-Policy">` gets its content moved to another attribute ([`rrweb-snapshot/src/rebuild.ts:416-424`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb-snapshot/src/rebuild.ts#L416-L424)).

**Measured**, replaying the sign-in recording in `rrweb-player`:

| Policy of the Replay page | Result |
|---|---|
| none | Styled. 29 of 29 style sheets have rules. |
| `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'` | Styled, no violation. |
| `default-src 'self'; object-src 'none'` | Unstyled: 0 of 29 style sheets have rules. Violations: `style-src-elem` and `style-src-attr`, both from the player bundle, and `img-src` for a `data:` image. |

What the Replay view's policy has to allow, then:

- `style-src 'self' 'unsafe-inline'`;
- `img-src 'self' data:`, where `data:` covers the replayer's mouse cursor and inlined images, and `'self'` the images the client loads from its own origin;
- `font-src 'self'` for the icon font;
- nothing for scripts beyond `'self'`, and nothing for frames: the frame without a `src` loaded under `default-src 'self'`;
- `allow-scripts` never, so no `UNSAFE_replayCanvas`.

**Inferred, a point for the Replay view's design:** a recording is input from the Participant's browser. The sandbox stops scripts, but recorded CSS and image URLs are still fetched by the admin's browser, from the instance's origin and with the admin's session. A narrow `img-src` and `font-src` on that view limits where such requests can go.

## 8. Alternatives

| Alternative | What it is | Licence | Fit as a replacement |
|---|---|---|---|
| A fork of rrweb | Sentry maintains one ([getsentry/rrweb](https://github.com/getsentry/rrweb), pushed 2026-12-10). PostHog carries a copy inside [posthog-js](https://github.com/PostHog/posthog-js/tree/main/packages/rrweb); its separate repository [PostHog/posthog-rrweb](https://github.com/PostHog/posthog-rrweb) is archived (last push 2026-05-07). | MIT | Same event model and the same gaps. Worth a look only for a specific fix that upstream lacks. |
| OpenReplay | A self-hosted session-replay product with its own recorder, `@openreplay/tracker` 19.2.0, which does not depend on rrweb. | Tracker MIT; server AGPL-3.0, except the `ee/` directory ([LICENSE](https://github.com/openreplay/openreplay/blob/dev/LICENSE)) | A second system beside open-dpp, with its own backend and player. Not a library to embed in an admin view. |
| PostHog session replay | A product analytics platform whose replay builds on its rrweb copy. | Platform "MIT Expat" outside `ee/` ([LICENSE](https://github.com/PostHog/posthog/blob/master/LICENSE)); `posthog-js` Apache-2.0 and MIT | As OpenReplay: a separate platform. |
| Microsoft Clarity | Its own DOM-mutation recorder, `clarity-js`, with `clarity-decode` and `clarity-visualize` on npm. | MIT ([microsoft/clarity](https://github.com/microsoft/clarity)) | Built for the Clarity service. Whether it can be run against one's own endpoint was not checked. |
| Screen capture | `navigator.mediaDevices.getDisplayMedia()` gives a video stream of a tab, window or screen; `MediaRecorder` turns it into a file. | Web platform | Records pixels, so canvas, images and fonts are exact. No masking. "The user must be prompted for permission every time", and chooses what to share ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia)). The file is video; its size was not measured. Marks need a timeline of one's own over a `<video>` element. |

Because the interviews are moderated, the recording function of the meeting tool is a further fallback outside the codebase. It was not researched.

## 9. Verdict

rrweb is fit to record a Challenge Session and to play it back for instance admins. No requirement of the ticket fails. The conditions:

1. **Packages.** `@rrweb/record` for the Participant, `@rrweb/replay` or `rrweb-player` for the Replay view. Not `rrweb`, which is deprecated in the docs, and not `@rrweb/browser-client`, which targets rrweb Cloud. Both sides are loaded only where needed: 24 kB gzipped for a Participant, about 100 kB gzipped for an admin who opens a Replay.
2. **Licence notice.** The MIT notice of rrweb has to ship with the client build; the npm packages do not bring it.
3. **Masking is a decision, not a default.** Only passwords are masked without options. Whether a usability Replay should show what Participants type is for the recorder's ticket. File names need their own rule.
4. **Images need `inlineImages`, or are accepted as missing.** open-dpp's media and Data Carrier images are `blob:` URLs. `inlineImages` is deprecated without a replacement in 2.4.0, has an open bug report ([rrweb #1218](https://github.com/rrweb-io/rrweb/issues/1218)) and no size cap ([#1918](https://github.com/rrweb-io/rrweb/issues/1918)); it worked in the one case measured here.
5. **No canvas.** The analytics chart replays empty. Recording it would mean scripts in the replay iframe.
6. **Transport is open-dpp's to build.** Batches of events to an own endpoint; the first batch holds a full snapshot of about 200 kB; the page-unload path cannot carry a snapshot. Expect single-digit megabytes of JSON per session hour and a sixth of that gzipped.
7. **Player.** `rrweb-player` gives timeline marks at once and costs English-only labels, a foreign look, and a Svelte runtime in the admin chunk. The bare `Replayer` costs a timeline built with open-dpp's own components and gives translated labels and the design system. Both take marks as events; Task completions can be merged in on the server or in the view.
8. **Policy.** The Replay view needs `style-src 'unsafe-inline'` and `img-src data:`. Recording needs nothing the client does not already need.
9. **Version.** Record and replay with the same pinned version. rrweb releases about every two weeks.

If a condition turns out to be unacceptable, the fallbacks are, in this order: accept the gap (missing images or charts in a Replay), screen capture for pixel fidelity, a separate replay product.

## 10. Not established

- **Volume in the back office.** Only the sign-in and sign-up views were measured, because every other view needs a running backend. The passport editor, data tables and the AI chat were not measured.
- **Browsers.** All measurements ran in Chrome. Safari and Firefox were not tested. rrweb states only that it does not support Internet Explorer 11 and below ([`guide.md:97-99`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/guide.md#L97-L99)).
- **Recording overhead.** CPU and memory cost on the Participant's side were not measured.
- **Old recordings after an upgrade.** No statement was found that a recording made with one 2.x version stays playable in every later one. The changelog shows the maintainers handling old recordings case by case ([`rrweb/CHANGELOG.md:69`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/CHANGELOG.md#L69)).
- **`captureAssets`.** The replacement for `inlineImages` and `inlineStylesheet` is announced in the deprecation notes only; no release date was found.
- **`inlineImages` on open-dpp's real images.** One PNG from a `blob:` URL was measured. SVG images without a size of their own, as the Data Carrier preview uses, were not.
- **Icon font in a Replay.** The measured views drew no PrimeIcons glyph, so its replay was not observed.
- **Closed shadow roots and the `popover` attribute.** Read from source and from an open issue, not tested; the open-dpp client uses neither.
- **rrweb's helper iframe.** When a page's DOM prototypes have been patched by other scripts, the recorder reads clean ones from a temporary iframe ([`rrweb/CHANGELOG.md:19`](https://github.com/rrweb-io/rrweb/blob/rrweb@2.4.0/packages/rrweb/CHANGELOG.md#L19)). That path was not triggered in the run under `frame-src 'none'`.
- **Law.** The licence section reports licence texts and the FSF's list. Consent, retention and data-protection questions about recording Participants are outside this ticket.

## Appendix: how the measurements were made

All runs used Google Chrome, headless, driven by `playwright-core`, with a 1440 × 900 viewport, on 2026-12-11.

**Bundles.** The tarballs of the 2.4.0 packages were downloaded from `registry.npmjs.org`, their file lists read, and their minified UMD builds compressed with `gzip -9`. The bundles were searched for `eval(`, `new Function`, `new Worker` and licence banners.

**The open-dpp client.** `apps/client` was built from `main` at `f3d1d90e4` with `vite build` and served by a small static server on `127.0.0.1` that answers `/config.json` with its own address and every `/api` request with 404. Without a backend the client shows the sign-in view at `/signin` and a notice at `/signup`.

- *Full snapshots:* each view was loaded, the minified UMD build of `@rrweb/record` 2.4.0 was injected, `record({ emit, maskAllInputs: true })` was started, and the full-snapshot event was serialised with `JSON.stringify`. gzip figures are Node's `zlib.gzipSync` at level 6.
- *Scripted run:* starting on `/signup`: mouse movement over the page, a submit, a click on the link to `/signin`, typing an email address and a password at 180 ms per key, a submit, then idle time up to 60 seconds. Events were counted and sized by type. The typed strings were searched for in the serialised recording.
- *File input and `blob:` image:* a file input and an image with a `blob:` URL made from a canvas were added to the page while recording, a file named `secret-plan.pdf` was set on the input, and the events were inspected. Run once with and once without `inlineImages: true`.
- *Recording under a policy:* the same server sent the client's HTML with each of the two policies quoted in section 7. A `securitypolicyviolation` listener collected violations before and after the recorder was started; the recorder was loaded from the server's own origin.
- *Replay under a policy:* a page on the same server loaded `rrweb-player` 2.4.0 (script and style sheet from the same origin), fetched the recording made under the first policy, and jumped to 1.5 seconds. The page was sent with no policy and with each of the two policies in the table. Read from the replay iframe: its `sandbox` attribute, the number of style sheets with rules, and the computed background of the submit button.

**Teleported overlays and marks.** On `https://v4.primevue.org/dialog/` and `https://v4.primevue.org/select/` (PrimeVue 4.5.5, the version line of `apps/client/package.json:35`) the recorder was injected, the first demo was opened, and the mutation event that added the overlay was located and its `parentId` compared with the id of `<body>` in the full snapshot. Two events were then inserted into the recording, a `Custom` event and an `Annotation` of type `timelineMarker`. The result was loaded into `rrweb-player` on the local server and moved to a moment after the overlay opened. Read from the page: whether the overlay exists in the replay iframe and its size, and the markers on the player's timeline.
