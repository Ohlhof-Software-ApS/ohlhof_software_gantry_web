# UI standards (ohlhof software tools)

Every UI built for Frank's tools meets this bar without being asked. Functional is not enough.

## Look and feel
- State-of-the-art, calm, professional tool UI. Reference level: Linear, Vercel dashboard, Raycast.
- Neutral palette (zinc/slate) plus one accent colour; colour carries meaning (status, voice), never decoration.
- Light and dark mode. Default follows the system, a toggle overrides it and is remembered.
- Consistent spacing scale (Tailwind 1/2/3/4/6/8), rounded-lg to rounded-xl, subtle borders, shadows only for elevation (menus, dialogs).
- Clear typographic hierarchy: one page title size, one section size, body text, muted secondary text. Monospace only for ids, paths, argv, code.
- Icons from one set (lucide-react), same size and stroke everywhere.

## Behaviour
- Every async view has a loading state (skeleton, no layout shift), an empty state with a hint what to do, and an error state with a recovery action.
- Errors are dismissible and clear themselves on the next success. Nothing fails silently.
- Visible focus states, keyboard-usable controls, sufficient contrast in both modes.
- Mobile-usable from 375px width: panels become drawers or tabs, touch targets at least 40px.
- Primary actions are obvious; destructive or executing actions (approve, run, merge) are visually distinct and never one accidental click away.

## Code
- Components small and focused; pure logic in src/lib with vitest tests.
- Design tokens (colours, radii) as Tailwind theme variables in src/index.css, not repeated hex values.
