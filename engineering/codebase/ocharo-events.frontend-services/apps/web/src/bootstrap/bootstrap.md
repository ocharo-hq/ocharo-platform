# Bootstrap

_Last updated: 2026-12-23_

- `main.ts`: the app menu's settings load first, within a bounded wait the static splash in `index.html` covers.
- `AppRoot`: the providers, app feedback and the splash. The splash counts three stages (the shell mounting, the session
  settled, the first place resolved), lifts once and never returns; it stays up while the browser goes to sign in.
- `AppRoot` declares the served device classes, desktop and phone: a 768-1023 px tablet gets the phone's frame, filter
  strip and sheet.
- `EventsRouter`: the lazily loaded places, each with its sidebar section, the session guard and the `/` redirect. A
  failed sign-in's return opens the frame, which offers sign-in again, so a misconfigured client never loops.
- `EventsQueryClient`: one client bound to the session; a read never retries by itself and reports its own failure.
- `AppLayout`: the frame every Ocharo app shares, with Events' sections, account and notices. The account menu lists no
  languages while the interface is English only.
