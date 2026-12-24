# Phase 6 user experience direction

Reddit is the reference for discovery, reading and the path from a post to a discussion. This direction supersedes any earlier reference to Rattle. Use original typography, navigation, icons, copy and components. Avoid copying Reddit's branding, orange palette, vote rail, mascot or exact layout.

This is a design decision. Implementation remains paused at Phase 5. Existing authentication, onboarding, personalization, consent, isolation and security requirements continue to apply. Resolve any missing product specifications before implementing those flows.

## The first screen

Use **Fieldnote** as a working name pending brand approval. A small folded-page mark and a teal line beside the current destination establish the identity. Use a warm paper canvas, ink text, restrained dividers and a compact, left-aligned reading column. No marketing hero, news ticker, decorative gradient or engagement counters without real data.

At 1440 px, use a 64 px sticky header, 232 px persistent left navigation, 32 px gutter and a central reading column up to 740 px wide. Align search with the feed. Use spare width for a small list of followed topics only when it provides information beyond the sidebar. Leave the margin empty otherwise. Show the first post immediately below a compact feed heading. A reader should see several text headlines before scrolling.

The header holds the wordmark, global search and account menu. The sidebar lists For You, Popular, Latest, Explore, Following and Saved, followed by collapsible categories and topics. Load active taxonomy by stable ID. Respect ordering, inactive parents and renamed labels. Keep the active route visible when the sidebar scrolls.

At 768 to 1023 px, collapse navigation to a labeled drawer. Below 768 px, use a sticky search header and a bottom bar with For You, Explore, Following and Saved. Expose Popular and Latest as named links in Explore and the navigation drawer. Keep account settings in the top avatar menu. Reserve bottom space for the device safe area. At 320 px, preserve readable titles and actions without horizontal page scrolling.

## Visual system

| Token | Light | Dark |
| --- | --- | --- |
| Canvas | #F5F6F3 | #111916 |
| Surface | #FFFFFF | #19231F |
| Primary ink | #182622 | #F0F5F2 |
| Secondary ink | #52635C | #B4C5BC |
| Accent and active link | #006956 | #7DE0BE |
| Divider | #DCE4DF | #34443C |

Use locally bundled Source Sans 3 for interface and feed typography and Source Serif 4 for long-form reading, with system fallbacks. Use 20/26 px semibold feed titles, 16/24 px excerpts, 14/20 px metadata and 18/30 px article bodies. Start from a 4 px spacing scale, 16 px card padding and 12 px corner radius. Use thin borders and minimal shadows. Support System, Light and Dark with persisted selection and no initial theme flash.

## Reading and discovery

| Route | Reader experience |
| --- | --- |
| /for-you | Personalized multi-category ranking. Explain suggestions using real signals such as a followed topic. Use selected interests and a clearly labeled recent-content fallback for cold starts. Never imply that a model ranked fallback results. |
| /popular | Rank eligible posts using actual aggregate activity in a documented window. Suppress unavailable counts and explain empty results. |
| /latest | Reverse publication time with content ID as a stable tie-breaker. |
| /explore | Searchable, dynamic categories and topics with links to Popular and Latest. Provide a clear path to follow a topic. |
| /following | Content from explicitly followed categories and topics. When empty, offer Explore. |
| /saved | Private library in save order. Removing the last item restores an informative empty state. |
| /search | Shareable query and topic filters. Preserve search state when opening a result and returning. |
| /post/[slug] | Full accessible reader, source attribution and related eligible posts. Preserve the previous feed position on back navigation. |
| /settings | Account, interests, personalization choices, privacy and appearance. Respect the existing authentication and onboarding rules. |

Use one semantic article per card. Its first row shows a topic, source, publication time and a real follow action where supported. The title links to the reader. Use the footer for Like and Save with text labels and unambiguous active states. Keep controls separate from the title link. Avoid a full-card click target containing nested buttons.

| Variant | Layout |
| --- | --- |
| Text | Headline and up to three lines of readable excerpt. No placeholder thumbnail. |
| Image | Reserve the true aspect ratio, constrain tall images, preserve meaningful alt text and open the full image on request. |
| Video | Poster, duration when known and keyboard-accessible player. No autoplay. Provide captions when available. |
| Article | Compact excerpt, optional side thumbnail, source and real reading time. For link-only content render only authorized attributes and the original link. |
| Document | Title, type and available size or page count. Offer preview and download only when access and media rights allow them. |

## Next.js and Tailwind architecture

Use a shared App Router discovery layout and Tailwind semantic tokens backed by CSS variables. Keep the shell, first page and public reading views server-renderable. Limit client state to interactive boundaries.

- DiscoveryShell owns GlobalSearch, DesktopSidebar, TopicNavigation, AccountMenu and MobileNavigation.
- FeedPage owns route-specific filters, loading, empty, error and retry states. FeedList owns cursor loading, deduplication and scroll restoration.
- PostCard owns the heading, attribution and ActionBar. Dispatch to TextBody, ImageBody, VideoBody, ArticleBody or DocumentBody using validated CMS metadata.
- FollowButton, LikeButton and SaveButton use authenticated, idempotent mutations. Persist actions across reloads, reconcile optimistic changes with server responses, roll back errors and prevent duplicate submissions. Never display a control whose end-to-end action is unavailable.
- Keep interaction state keyed by viewer and stable content or topic ID. Keep ranking separate from rendering. Future voting, threaded discussion, author posts, communities and moderation can extend the post reader and permission model independently. Do not render inactive placeholders or implement these future features in this scope.

## Data and security boundaries

Use the published CMS read path for all feed variants. Imported items become eligible only through the existing editorial process. Enforce publication time, visibility, deletion state, active source, licensing, attribution and media authorization on every read. Never expose staging, benchmark, research or private draft records through the feed. Do not invent sample articles, personal activity or social proof to fill an empty feed.

Use opaque, server-validated cursors bound to route, viewer scope, filters and ranking snapshot. Include a deterministic ID tie-breaker. Keep subsequent pages stable during reranking, announce new items separately and provide a keyboard-operable Load more fallback. Deduplicate IDs, cancel stale requests and recheck eligibility at retrieval. Restore filters and anchor on return from a post.

Express owns session validation, permissions, user-scoped saved items and recommendation retrieval. Keep secrets and internal FastAPI access server-side. Never share personalized cached responses between viewers. Respect existing consent and onboarding choices. No new tracking is authorized by this brief. Follow DATABASE_ISOLATION.md and the recovered category mapping helper. All automated database and browser tests must target the verified isolated environment.

## Acceptance checks before release

1. Verify all six destinations, search, profile, account settings and authenticated return paths using real published CMS fixtures in isolation.
2. Test every card variant and restricted links. Unpublishing or disabling a source must remove access even from Saved and stale cursors.
3. Check persistent follow, like and save behavior after reload, failed requests, duplicate clicks, logout and account switching.
4. Page through ties and ranking changes without duplicates or lost reading position. Check keyboard loading and focus restoration.
5. Verify 320, 390, 768, 1024 and 1440 px widths, both themes, 200% zoom, reduced motion and screen-reader landmarks. Target WCAG 2.2 AA, visible focus, 44 px touch targets, accessible names and pressed states. Keyboard users must be able to dismiss the menu and drawer and regain focus.
