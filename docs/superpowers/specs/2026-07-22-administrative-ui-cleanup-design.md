# Administrative UI Cleanup

## Goal

Make the entire Gun LMS interface feel restrained, operational, and institutionally designed rather than decorative or AI-generated. Preserve the existing navy/gold sports identity and information architecture.

## Visual direction

- Flat administrative surfaces with thin borders.
- Radius reduced to 6–8px for cards, controls, modals, and empty states.
- Shadows removed from normal cards and buttons; retained only for floating layers such as modals and popovers.
- Decorative gradients, glow effects, emoji illustrations, and excessive blur removed.
- Navy remains the navigation color. Gold remains a small status/accent color, not a decorative fill.
- Existing responsive structure, typography, and accessibility behavior remain unchanged.

## Shared primitives

Update shared primitives so the cleanup applies consistently:

- `Card`: flat surface, 8px radius, border, no shadow.
- `HeroCard`: flat surface with a subtle solid top border; no gradient or elevated shadow.
- `Button`: 6–8px radius, no default shadow or hover glow; state communicated by fill, border, and text.
- `Input`, `Textarea`, `Select`: 6px radius and border-focused states without glow.
- `Modal`: 8px radius, no decorative gold gradient; keep overlay and one functional floating shadow.
- `EmptyState`: compact vertical padding, no emoji, no dashed promotional treatment. Hints remain supported but are removed from instructional call sites.
- `Badge`: slightly less pill-like while retaining compact status semantics.

## Content cleanup

Remove copy that teaches obvious interactions or repeats the interface:

- “Click/Bấm vào …”
- “Chọn … bên trái …”
- “Thêm … để bắt đầu …” when the nearby primary action already makes this clear
- hover instructions and operational tutorials embedded in page subtitles
- redundant generic marketing subtitles such as “quản lý …” when the title and page content already establish context

Keep copy when it communicates:

- business meaning or data scope
- validation errors
- destructive-action consequences
- prerequisites that cannot be inferred from disabled controls
- unsupported/error states
- domain-specific scoring or inventory rules

Empty states use short factual labels, e.g. “Chưa có vận động viên”, “Chưa có kỳ thi”, “Không có kết quả”.

## Scope

Apply to shared primitives plus all renderer pages/components where instructional display copy was found. Do not change domain behavior, routing, data persistence, schemas, or form validation.

## Verification

- Run `pnpm run typecheck`.
- Run `pnpm run build`.
- Use browser MCP on every primary sidebar route.
- Confirm no blank pages or console errors.
- Spot-check modal, empty state, primary/default/danger buttons, form controls, cards, athlete detail, and selection tree/detail screens.
- Search renderer source for remaining visible “Click”, “Bấm”, “để bắt đầu”, “để xem”, and obvious navigation instructions; retain only justified validation/domain messages.
