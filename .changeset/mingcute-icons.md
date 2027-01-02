---
"@open-dpp/client": patch
---

The client draws all its icons from one set, MingCute (Apache-2.0), in place of the PrimeIcons font and Heroicons. The icons are part of the client's own stylesheet: no icon font is loaded and no icon is fetched from another host. They stay visible in forced-colors (high contrast) mode.

The dependencies `primeicons`, `@primeicons/vue` and `@heroicons/vue` are removed. `@primeicons/vue` was not used; with it, `@primeicons/core` and `@primeuix/utils` 0.8, both under the PrimeUI License, leave the lockfile.
