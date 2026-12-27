# DESIGNS.md

The design rules for LendLoop. Every UI change follows them.

**Two rules that always apply:**

1. **Build with shadcn/ui.** Every UI element is a shadcn/ui component, or is composed from shadcn/ui components and their Radix primitives.
2. **Look and feel like Linear.** Calm, dense, keyboard-first, mostly monochrome, with one accent color.

If a design choice isn't covered here, pick whatever Linear would do.

---

## 1. Stack

| Concern       | Choice                                                                 |
| ------------- | ---------------------------------------------------------------------- |
| Components    | shadcn/ui (`new-york` style, CSS variables on), added with `npx shadcn@latest add <component>` |
| Styling       | Tailwind CSS with shadcn's CSS-variable theme tokens                    |
| Icons         | `lucide-react`, 16px (`size-4`), `strokeWidth={1.75}`                   |
| Font          | Inter via `next/font` (`font-feature-settings: "cv11", "ss01"`); Geist Mono for IDs and shortcuts |
| Theming       | `next-themes`, dark first, light supported                              |
| Command menu  | shadcn `Command` (cmdk) in a `CommandDialog`                            |
| Toasts        | shadcn `Sonner`                                                         |
| Forms         | shadcn `Form` + `react-hook-form` + `zod`                               |
| Auth UI       | Clerk components, themed to match the tokens below (`appearance` prop)  |

**Rules**

- Don't use any other component library (no MUI, Chakra, Mantine, Ant).
- Generated components live in `components/ui/` and belong to us. Change the tokens before you change component internals.
- App-specific compositions live in `components/` (for example `tool-row.tsx` and `loan-status-badge.tsx`), built from `components/ui/*`.
- Use theme tokens (`bg-background`, `text-muted-foreground`, `border-border`). Never write a raw hex color or a Tailwind palette color (`bg-zinc-900`) in components.

---

## 2. Linear design principles

1. **Content over chrome.** No gradients, no heavy shadows, no decorative illustrations. Borders are 1px and quiet.
2. **Dense but readable.** Body text is 13–14px. List rows are 36–40px tall. Use the space well, without clutter.
3. **One accent color.** Indigo, for primary actions, focus rings and the selected state only. Everything else is grayscale.
4. **Lists before cards.** Show collections (tools, requests, loans) as rows in a list, not as a grid of cards.
5. **Keyboard-first.** Every main action has a shortcut and appears in the command menu (`⌘K`).
6. **Fast and quiet motion.** 120–200ms ease-out transitions. Nothing bounces, and nothing animates just for decoration.
7. **Status is a small colored dot or icon** plus a text label, never a big colored block.

---

## 3. Design tokens

Set these in `app/globals.css` as shadcn CSS variables.

### Color (dark, the default)

```css
.dark {
  --background: oklch(0.16 0.004 286);      /* app canvas, near-black */
  --foreground: oklch(0.93 0.003 286);
  --card: oklch(0.19 0.004 286);            /* raised surfaces: sidebar, panels */
  --card-foreground: var(--foreground);
  --popover: oklch(0.21 0.005 286);
  --popover-foreground: var(--foreground);
  --muted: oklch(0.23 0.005 286);
  --muted-foreground: oklch(0.65 0.01 286); /* secondary text */
  --accent: oklch(0.24 0.006 286);          /* hover/selected row bg */
  --accent-foreground: var(--foreground);
  --border: oklch(1 0 0 / 8%);
  --input: oklch(1 0 0 / 10%);
  --primary: oklch(0.59 0.15 274);          /* Linear indigo ≈ #5E6AD2 */
  --primary-foreground: oklch(0.99 0 0);
  --ring: oklch(0.59 0.15 274 / 60%);
  --destructive: oklch(0.63 0.2 25);
  --radius: 0.375rem;                        /* 6px */
}
```

### Color (light)

```css
:root {
  --background: oklch(0.99 0.001 286);
  --foreground: oklch(0.21 0.006 286);
  --card: oklch(1 0 0);
  --popover: oklch(1 0 0);
  --muted: oklch(0.965 0.002 286);
  --muted-foreground: oklch(0.52 0.012 286);
  --accent: oklch(0.955 0.003 286);
  --border: oklch(0.91 0.004 286);
  --input: oklch(0.89 0.004 286);
  --primary: oklch(0.55 0.16 274);
  --primary-foreground: oklch(0.99 0 0);
  --ring: oklch(0.55 0.16 274 / 50%);
  --destructive: oklch(0.58 0.22 25);
}
```

### Status colors (dots and icons only)

| Status            | Token             | Value (dark)          |
| ----------------- | ----------------- | --------------------- |
| Available         | `--status-green`  | `oklch(0.72 0.15 150)` |
| Pending request   | `--status-amber`  | `oklch(0.80 0.14 80)`  |
| On loan           | `--status-blue`   | `oklch(0.68 0.13 245)` |
| Overdue           | `--status-red`    | `oklch(0.65 0.20 25)`  |
| Returned/Declined | `--status-gray`   | `oklch(0.60 0.01 286)` |
| Trusted Lender    | `--primary`       | the accent             |

### Type scale

| Use                 | Size / line-height | Weight |
| ------------------- | ------------------ | ------ |
| Page title          | 20px / 28px        | 600    |
| Section heading     | 14px / 20px        | 600    |
| Body, rows, inputs  | 13px / 20px        | 400–500 |
| Meta, labels, badges| 12px / 16px        | 500    |
| Marketing hero (public page only) | 40–56px, tight tracking (`-0.02em`) | 600 |

Letter-spacing is `-0.01em` for text of 14px and up.

### Spacing, radius and elevation

- Spacing uses the 4px grid (`gap-1` to `gap-6`). Page padding is `px-6`, row padding `px-3`.
- Radius is 6px for inputs, buttons and rows, and 8px for dialogs and popovers. Never use pill-shaped buttons.
- Elevation is shown by borders. Shadows are allowed only on overlays (`Dialog`, `Popover`, `DropdownMenu`, `CommandDialog`), and only a soft `shadow-lg`.
- Buttons and inputs are 32px tall (`h-8`) by default; compact controls are 28px (`h-7`).

---

## 4. Layout

### Signed-in app shell (Linear style)

```
┌────────────┬──────────────────────────────────────────────┐
│ LendLoop ▾ │  All tools            [Filter ▾]  [+ New] ⌘N │  ← 44px header, border-b
│            ├──────────────────────────────────────────────┤
│ ⌕ Search ⌘K│  ● Cordless drill     Power tools   Good  ›  │  ← 36–40px rows
│            │  ● Hedge trimmer      Garden        Fair  ›  │
│ All tools  │  ◐ Camping stove      Camping       Good  ›  │
│ My listings│                                              │
│ My requests│                                              │
│ Incoming 3 │                                              │
│ ────────── │                                              │
│ Admin      │                                              │
│  All loans │                                              │
│            │                                              │
│ (avatar)   │                                              │
└────────────┴──────────────────────────────────────────────┘
   240px sidebar (shadcn Sidebar, collapsible to icons)
```

- **Sidebar:** shadcn `Sidebar`, with `bg-card` and a right border. Nav items are 28px tall, with a 16px icon and a 13px label. Counts are right-aligned in `text-muted-foreground`. The active item gets `bg-accent`. The Admin section shows only for admins.
- **Header:** page title on the left. View controls (category filter, display options) and the primary action on the right.
- **Detail view:** opens in a shadcn `Sheet` from the right (min 480px wide) so the list stays visible, like Linear's issue peek.

### Public page

- Centered column, max width 960px, with plenty of space around it.
- Hero: the "LendLoop" wordmark, the tagline "Borrow what you need. Lend what you don't.", and one primary button, "Sign in to lend or borrow" (Clerk `SignInButton`).
- Below the hero: a read-only list of available tools (name and category only, never owner details), in the same row style as the app.

---

## 5. Component patterns

| Pattern          | Build with                                                      | Notes |
| ---------------- | --------------------------------------------------------------- | ----- |
| Tool / loan list | `Table` styled flat, or a custom row of `div`s                  | No zebra stripes. `hover:bg-accent`. Whole row clickable. A trailing `›` or `MoreHorizontal` menu |
| Status           | `Badge variant="outline"` + 6px colored dot                     | For example, `● On loan`. Text is always included, never color alone |
| Category filter  | `DropdownMenu` with checkbox items, or `ToggleGroup`             | Active filters show as removable chips in the header |
| Create / edit tool | `Dialog` + `Form`                                             | Fields: name, category (`Select`), condition (`Select`), description (`Textarea`) |
| Borrow request   | `Dialog` + date-range `Calendar` in a `Popover`                 | Disable dates already booked |
| Approve / decline| `Button size="sm"`: primary for Approve, `variant="ghost"` for Decline | Decline and Delete ask for confirmation in an `AlertDialog` |
| Row actions      | `DropdownMenu` on `MoreHorizontal` icon button                  | Destructive items last, shown in `text-destructive` |
| Feedback         | `Sonner` toast, bottom-right                                    | Short past-tense copy: "Request sent", "Marked as returned" |
| Empty states     | Muted 16px icon + one line + one action button                  | No illustrations |
| Loading          | `Skeleton` rows that match the row height                       | No full-page spinners |
| Trusted Lender   | Small `BadgeCheck` icon in `text-primary` + `Tooltip`           | Shown next to the lender's name |
| Automation activity | Meta line on the loan: `Reminder sent · 2 days ago`          | 12px `text-muted-foreground`, relative time, `Tooltip` with the exact timestamp |
| Shortcuts        | `Kbd`-style `<kbd>` in mono, 11px, `bg-muted`, 1px border       | Shown in tooltips and in the command menu |

### Keyboard shortcuts

| Key        | Action                     |
| ---------- | -------------------------- |
| `⌘K` / `Ctrl+K` | Open command menu     |
| `N`        | New listing                |
| `/`        | Focus search               |
| `F`        | Open category filter       |
| `J` / `K`  | Move selection down / up   |
| `Enter`    | Open selected item         |
| `Esc`      | Close sheet / dialog       |

Shortcuts are ignored while focus is in a text input.

---

## 6. Accessibility (not optional)

- Text contrast is at least WCAG AA (4.5:1), in both themes.
- Every interactive element shows a visible focus ring: `focus-visible:ring-2 ring-ring ring-offset-0`.
- Status never relies on color alone; it always has a text label.
- Icon-only buttons have an `aria-label` and a `Tooltip`.
- Respect `prefers-reduced-motion`: turn off transitions beyond opacity.
- Use semantic HTML: `<nav>`, `<main>`, `<header>`, real `<button>` and `<a>` elements.

---

## 7. Copy and tone

- Sentence case everywhere ("My listings", not "My Listings").
- Short and direct. Name the action on the button: "Request to borrow", "Approve", "Mark as returned".
- No exclamation marks and no emoji in the UI.
- Show dates as relative time in lists ("in 3 days", "2 days overdue") and exact dates in detail views.

---

## 8. Do and don't

| Do                                             | Don't                                              |
| ---------------------------------------------- | -------------------------------------------------- |
| Use shadcn components and theme tokens         | Hand-roll a button, input or modal                 |
| Use 1px `border-border` to separate things     | Stack shadows or colored backgrounds for depth     |
| Show collections as dense lists                | Use big image cards in the signed-in app           |
| Use one indigo accent                          | Introduce new brand colors per feature             |
| Add a shortcut and command menu entry for each main action | Ship mouse-only actions                |
| Hide controls the user can't use (non-admin, not the owner) *and* enforce the rule in Convex | Rely on hidden UI as access control |

---

## 9. Checklist for every UI pull request

- [ ] Built only from `components/ui/*` (shadcn) and compositions of them
- [ ] Uses theme tokens only, with no raw colors
- [ ] Looks right in dark and light
- [ ] Has keyboard access, a focus ring and a shortcut where relevant
- [ ] Has empty, loading and error states
- [ ] Rows are 36–40px tall and body text is 13px
- [ ] Copy is sentence case, short, with no emoji
