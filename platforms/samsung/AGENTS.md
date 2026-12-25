# Samsung (Tizen)

The steps for every TV are in the root [AGENTS.md](../../AGENTS.md); this is what differs here.

## Installing

- Samsung's tools run in a container, so you need Docker or Colima (doctor gives the command).
- The person turns on Developer Mode with **Apps → 1 2 3 4 5**. If their remote has no number buttons, you can press them:
  `npm run tv -- remote samsung --tv <ip> KEY_1 KEY_2 KEY_3 KEY_4 KEY_5` (the TV asks once to allow "Live TV").
- The **Host PC IP** they enter must be this computer's address (doctor says which). On a right-to-left menu language, Left
  and Right are swapped in those boxes.
- Keep the signing certificate in `~/.livetv/samsung/`: Samsung only accepts updates signed by the same one.

App id, never to change: `LiveTVapp1.LiveTV`.
