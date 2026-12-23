# Presentation

_Last updated: 2026-12-23_

Pages and their parts in SDK components: the brand places (their text is written in English; the pages are not yet routed through the interface messages, which the backlog's Brand localization item does), the shared first-read states, and the frame's sidebar and phone bar.

## Permissions and refusals

- every write needs `brand:edit`; publishing, events and approving a logo also need `brand:approve`, and say so when off
- a refused event command and a refused upload show the server's own sentence; other refusals use Brand's copy
- a picture over 20 megapixels or 8192 pixels a side is told before it is sent, when the browser can read its size
- release and draft history show the newest 50; "Show more" reads older ones, and a newer row starts over

## Unsaved work

- an open place stays mounted when its session expires; with no draft read, it claims nothing is empty
- a place is one page per signed-in identity (person and organization): another one gets a fresh page, so nothing typed
  outlives the person who typed it
- a file chosen after its page closed, or after another person signed in, uploads nothing
- a toast answers one person: another person or organization signing in starts with none
- an account refused access to Brand gets no section, only its placeholder
- Identity and a typed event form hold a navigation; the event form also asks before another event or Close drops it
- a save someone else beat offers both versions; a cancelled or unknown event is kept, to save as a new one
- an untouched event form follows the saved event; what is typed while its save runs stays open
- Publish and an event's Cancel ask first, through the SDK `ConfirmPopover`
- event times are typed and listed in `Asia/Tashkent`, never the browser's zone
- a date-time field keeps refused text while its model is unchanged, so the page passes the model through another value
