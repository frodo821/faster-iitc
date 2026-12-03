# Compatibility with upstream plugins

This fork rewrites IITC's core, but plugins written for upstream
([IITC-CE](https://github.com/IITC-CE/ingress-intel-total-conversion)), the bundled ones and those of third
parties, must keep working. What they see of core is checked at three levels.

| Check                                            | What it pins down                                                                                                                                                                                                | Run                                          |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Boundary specs (`test/boundary/*.spec.js`)       | How the globals, `IITC.*` namespaces, legacy aliases and hooks behave, as upstream has them                                                                                                                      | `npm run test:boundary` (also in `npm test`) |
| Surface snapshots (`test/bundle/surface*.json`)  | What the built userscript puts on `window`, `IITC`, `L` and `window.plugin`: names, kinds, arities, prototype keys, hooks, highlighters, layers of the layer chooser, toolbox buttons, and the errors of booting | `npm run test:bundle`                        |
| Upstream check (`tools/upstream-compat.mjs`)     | That the boundary specs still describe upstream, and that upstream's own plugins run on this build                                                                                                               | `npm run test:upstream`                      |
| Community plugins (`tools/community-compat.mjs`) | That the plugins of [iitc.app/community_plugins](https://iitc.app/community_plugins) do on this build what they do on upstream's                                                                                 | `npm run test:community`                     |

All of them run in CI (`.github/workflows/ci.yml`).

## Boundary specs

The baseline is upstream. Where this fork changes a behaviour on purpose, the spec does not just follow the fork:
it asks `expected(name)` of [`deviations.js`](deviations.js), where each deviation has the upstream value, the
fork's value and the reason. A spec of something only this fork has (the WebGL renderers, say) runs only on the
fork (`if (UPSTREAM) …`).

## Surface snapshots

`tools/boot-surface.mjs` boots the build in jsdom, as the Intel page, and compares what it finds with
`test/bundle/surface.json`; with `--plugins <dir>` it loads every plugin of the directory as well and compares with
`test/bundle/surface-plugins.json`. A difference fails, also an addition: plugins may test for a name. Record the
surface anew (`--update`) only for a change you mean, and say so in the commit.

## Upstream check

`npm run test:upstream` takes upstream's tree at the merge base of `HEAD` and `origin/master` (`--upstream <ref>`
for another ref; CI fetches upstream's master as `upstream/master`) into `build/upstream`, then:

1. runs the boundary specs on upstream's code with `IITC_BOUNDARY_BASELINE=upstream`: each deviation takes its
   upstream value there, so a failure means a spec states the fork's behaviour as upstream's;
2. builds upstream, builds this fork, and loads upstream's plugins on this build: their surface and errors must be
   those of this fork's plugins (`surface-plugins.json`). Upstream's plugins stand in for the plugins of third
   parties, which are written against upstream.

## Community plugins

[`test/community/plugins.txt`](../community/plugins.txt) lists the plugins of
[iitc.app/community_plugins](https://iitc.app/community_plugins), at a commit of
[IITC-CE/Community-plugins](https://github.com/IITC-CE/Community-plugins) that `npm run test:community` fetches into
`build/community`. Upstream's build (at the merge base, as above) and this fork's build each boot with their own
bundled plugins, once without and once with the community plugins, and what the community plugins change, the
surface and the errors alike, must be the same on both. `--each` also runs each plugin alone, to tell which
plugins a difference comes from.

The plugins run in jsdom: some fail there as they would not in a browser (no IndexedDB, no Google Maps API, a
subscription or inventory the page lacks), and some fail on upstream as well (Team bookmarks uses the bookmarks
dialog upstream removed). Those fail the same on both builds, and are not differences. What plugins do once map
data comes, or when their buttons are pressed, is not covered. To take a newer list, update the commit and the
paths in `plugins.txt`.

## When upstream moves

After taking in upstream changes (by hand, then a `git merge -s ours` of the upstream commit, so that the merge
base moves):

- run `npm run test:upstream`: a failing boundary spec means upstream changed a behaviour plugins see; follow it,
  or add a deviation if the fork keeps its own;
- a new global or member upstream added shows in the surface check once it is ported; record it with `--update`.
