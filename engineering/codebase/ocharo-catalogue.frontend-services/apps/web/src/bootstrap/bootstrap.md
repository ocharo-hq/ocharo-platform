# Bootstrap

_Last updated: 2026-12-23_

The entry, the app root with its session provider and splash, the route table with the session guard, the query client pin, the operator frame (its account menu offers appearance only, no interface language) and the published reader's frame (its Settings offer appearance only, and its mark links nowhere). Both frames are code-split and hold one page per path, so a hash or a query never remounts a page.

- **Session guard**: it replaces the address with Identity's sign-in and holds the navigation while the browser leaves, so the splash stays. A failed sign-in (`signInError`) or a session read nobody answered opens the frame instead, so a misconfigured client never loops.
- **Places**: prices, copy and the print sheet belong to Products and stay out of the sidebar. Releases has its own place there, and stands under More on a phone.
- **Reads**: the query client retries nothing, and each read reports its own failure; there is no global error seam.
- **Theme**: `theme.ts` keeps `light`, `dark` or `system`.
