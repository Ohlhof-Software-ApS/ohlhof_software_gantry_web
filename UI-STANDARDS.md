# UI standards (ohlhof software tools)

Every UI built for Frank's tools meets this bar without being asked. Functional is not
enough: a tool people avoid using is a broken tool, whatever works under the hood.

## Look and feel
- State-of-the-art, calm, professional tool UI. Reference level: Linear, Vercel dashboard,
  Raycast.
- Neutral palette (zinc/slate) plus one accent colour; colour carries meaning (status,
  voice, warning level), never decoration.
- Light and dark mode. Default follows the system; a toggle cycles system, light, dark and
  is remembered.
- Consistent spacing scale (Tailwind 1/2/3/4/6/8), rounded-lg to rounded-xl, subtle
  borders, shadows only for elevation (menus, dialogs, sheets).
- Clear typographic hierarchy: one page title size, one section size, body, muted
  secondary text. Monospace only for ids, paths, argv, code.
- Icons from one set (lucide-react), same size and stroke everywhere.
- Design tokens (colours, radii) as Tailwind theme variables in src/index.css, never
  repeated hex values or fixed palette classes in components.

## Content
- AI and user text is rendered as markdown: headings, bold, lists, inline code, code
  blocks with copy, links, tables. All HTML is escaped.
- Technical metadata (provenance labels, tool calls, raw ids) is collapsed by default into
  a short human summary ("30 messages, 5 docs", "3 tools used") and expandable.
- Severity matches reality: a problem that was resolved later in the same flow shows as a
  small note, not a warning banner.

## Behaviour
- Every async view has a loading state (skeleton, no layout shift), an empty state with a
  hint what to do, and an error state with a recovery action.
- Errors are dismissible and clear themselves on the next success. Nothing fails silently.
- Visible focus states, keyboard-usable controls, sufficient contrast in both modes.
- Multi-line composers send on Cmd/Ctrl+Enter; Enter adds a line.
- Primary actions are obvious; executing or destructive actions (approve, run, merge,
  write, command) are visually distinct and never one accidental tap away.
- Costs and other numbers that affect Frank's decisions are visible where the decision is
  made, not only in a separate view.

## Mobile (from 375px width)
- App-shell layout: the viewport never scrolls. Exactly one scroll area per screen (the
  main content); headers, the composer and the bottom bar stay fixed.
- No horizontal scrolling anywhere; long content (code, tables, paths) scrolls inside its
  own block or wraps.
- No nested scroll areas that compete for the same gesture.
- Safe-area insets respected (notch, home indicator); the composer keeps visible spacing
  from the screen edge and stays above the on-screen keyboard.
- Side panels become drawers or full-screen tabs reachable from a bottom bar.
- Touch targets at least 40px.
- PWA: a web app manifest with name, icons and theme colour, display mode standalone, so
  the tool can be added to the home screen and runs full-screen.
- Every new view is checked at phone width before it counts as done.

## Code
- Components small and focused; pure logic in src/lib with vitest tests.
- A helper only counts as tested if the component actually uses it.
- No new dependencies without Frank adding them to package.json first.
