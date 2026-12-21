# Reconstructing the starting point

The owner asked to continue after work on other branches. The last [signed-off engineering context](../../engineering/BORVAT-Mandate-V1.1-AR.txt) applies to isolated work. The original clean checkout still points at `a6080c0`, the saved state of [draft 39](https://github.com/borvat/borvat-global-marketplace/pull/39). It is an ancestor of `a340188`, the head of [draft 50](https://github.com/borvat/borvat-global-marketplace/pull/50). The latter carries another 41 commits affecting 123 paths. The review therefore used a separate worktree from that draft, keeping the previous checkout and the developer branches intact. The default branch was `02243d5`. A separate read of all 51 branch heads on 21 December still matched the initial inventory.

## How related contributions were handled

The [lineage file](evidence/lineage.json) lists the full object IDs, merge bases, changed path counts and selected file blob comparisons. They are historical comparisons at incorporation. Subsequent commits on this branch evolve the contributions.

| Source | Check | Treatment |
| --- | --- | --- |
| 39, 40, 42, 43, 48, 49 | Direct ancestors of 50 | Started with these changes already present. |
| 41 | 9 of 9 changed files matched the assembly at `0b4b69e` | Kept the check of current asset readiness distinct from recovery of originals. |
| 44 through 47 | Respectively 12 of 16, 27 of 28, 34 of 36 and 2 of 2 match at the same assembly. The last comparison isolates the correction on top of 46. | Successive changes overlap on a shop product view, clip card, repository and tests. The assembled reel test used Node assertions. The later profitability correction was already present. Applying each older diff again would undo later work. |
| [51](https://github.com/borvat/borvat-global-marketplace/pull/51), [52](https://github.com/borvat/borvat-global-marketplace/pull/52), [53](https://github.com/borvat/borvat-global-marketplace/pull/53) | Six Dutch ranking study files, three shipping files and four guarantee files, each based directly on 50 | Applied their distinct paths at `779cbbb`. Two shipping files were reformatted there. Further scoped changes are separate, including proof validation and original Commission images. |
| `design/seller-center-pro-20261220` | 13 paths, including the approved design and test registration wizard, on the older default branch | Brought the full addition into `779cbbb`. Changed only the local server there to serve allowed paths on loopback. Kept the [design](../../design/seller-center-pro-20261220) as a reference. Continued the [functional desk](../../../apps/seller-center) separately. |
| `preview/39-verified-f09cac-20261217` | Reviewed its delta to 39. Compared 22 paths at `b2dc843`, including a new projection test. | Recovered scoped checkout, receipt, seller projection and withdrawal behaviour and strengthened the tenant checks. Omitted hosted preview activation, hosting configuration and unrelated changes. |

The review contains no history rewrite or merge. Work on existing app code can be inspected with `git diff a340188...HEAD -- apps/marketplace`. Review a proposed reversal in a fresh worktree at the previous source point, verify the same fixtures, and keep each diagnostic database separate. The SQL files under `scripts/commerce-integration/*-lab` are disposable test inputs. Do not replay original migrations or downgrade an order journal in place.

## Why the first source check failed

The existing source manifest describes 499 recovered text files. Twenty-five original paths had changed since the saved state. A check of the unmodified integration head found an unexpected hash for `scripts/assign-product-images.ts` first. The revised command audits 38 unassigned catalogue images locally. It cannot issue administrative writes or manufacture asset parity. The TypeScript declaration comparison found 26 added tables, four added views and 37 added functions with no changed or missing pre-existing entries in the integrated generated type map. The later review reflected an existing publication check and the currency column of the sourcing view. A generated type grants no database access.

Each affected original keeps its previous hashes, new hash and reason in the [bounded change record](../source-changes.json). The [recovery manifest](../../source-recovery/manifest.json) and strict controls are independent. At checkpoint `9ed4e69` there were 320 unchanged and 179 reviewed source paths, with one recorded relocation. Sixty-nine original media files remained unresolved. A pass in the current asset or reviewed-source check gives no assurance of byte parity, hosted authorization or readiness for real orders.

## Reading the evidence

[Commands](evidence/commands.json) identifies the working content immediately before each measured command. Dirty source observations are development trials. A clean replay has its own identity and time. The review includes failed controls, incomplete tests and corrections, with related follow-ups identified separately. A pass in one profile cannot overrule an independent failing control. Output fingerprints do not expose private runtime logs.

## Locating original media

The [missing-media list](evidence/media.json) groups 69 names from the immutable recovery manifest. Thirty-eight are product images, eight are category images, two are the hero image and the favicon, and 21 belong to the earlier owner review including one WebM clip. None existed at the expected application path at `1127cba`.

`source-media-history` compared the case-folded file names with 625 distinct historical paths having the same extensions. The input was the non-shallow local history of 51 origin tracking references and that checkout, with 51 distinct tips. It found no filename match. The [local-only comparison](audit-media.py) checks path names without reading any credential file or contacting an external source. The original inventory lacks binary digests. A renamed file can go undetected. The comparison cannot attest ownership, provenance or byte identity of a possible replacement.

A later recovery review would need a provenance-bearing original export for these paths and an independent comparison. Keep approved replacements, current working images and old originals in separate records. The [GitHub workflow observations](evidence/hosted.json) link the two independent checks to drafts 50 and 54. The unchanged historical checks still stop the release.

## Checking the first published review from the previous source point

A second check of remote branch heads after publishing `a4dbc7a` found all 51 prior heads unchanged, including `main`. The only addition was `integration/borvat-seller-journeys-20261220`. The [GitHub run for `a4dbc7a`](https://github.com/borvat/borvat-global-marketplace/actions/runs/50919279223) passed the application and prototype jobs. The foundation job stopped at step 6 before the separate money examples and owner-hold check. The recovery job stopped at step 4. Both stops are preserved in [the workflow record](evidence/hosted.json). The same two steps failed on [the base of this review](https://github.com/borvat/borvat-global-marketplace/actions/runs/50165892519).

The independent local run on the clean published commit covered ten isolated money and pricing examples (`posted-financial-figures`) and nine foundation gate cases (`posted-release-holds`). These tests exercise arithmetic, rounding and the gate's response to example evidence. The separate stage command still returned ineligible (`ready-uploaded-base-gate`). Successful local tests leave both hosted results intact.

For the first recovery rehearsal, a clean Git repository started with only the 370 commits through `a340188`. It did not already contain `a4dbc7a`. A local Git bundle brought in only the next 107 commits. Git verified the prerequisite, checked the objects with `git fsck --full` and resolved the same tree. The independent detached checkout had no changes. Its recorded content digest matched the original worktree at the published commit. In that checkout the service suite repeated 424 cases and the seller centre repeated 43, with zero skipped, cancelled or failed. The current-asset check and the independent review of 499 paths also passed. See the `restored-ready-uploaded-*` and `restored-posted-*` entries in [the command ledger](evidence/commands.json). These are repetitions of previously counted suites.

The V4 archive and Arabic guide were checked against this checkout as well. A Git bundle of the changes requires the history of the recorded base. To open the HTML examples in the separate V4 review archive, extract it and choose a start page. Neither file contains a database or live seller account.
