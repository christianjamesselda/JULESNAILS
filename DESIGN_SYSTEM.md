# Jules Nail Studio design system

## Customer home

The approved visual reference is the phone screenshot with a compact Jules wordmark, notification and owner actions, photographic hero, two featured designs and a five-item tab bar. The surrounding phone frame and system status bar belong to the device.

- Keep Playfair Display for the wordmark and editorial headings. Use Manrope for collection names, prices and controls. Reserve Caveat for handwritten notes.
- The phone home surface uses #FFFAFA with white navigation, #352C30 text, #745961 secondary text and #994762 primary actions. Keep the existing semantic status colors.
- Use 16–28px fluid side margins, a 20px hero radius and 15px collection corners. Place the rose booking button near the bottom of the portfolio photograph. Keep the studio name accessible to screen readers.
- Preserve visible focus, 44px primary tap targets, native dialogs and reduced-motion behavior. Keep tab text legible and reserve space for the device inset.
- Shared controls remain in studio.css and styles.css. Customer home overrides live in mobile-home.css. Chat uses its own shadow-root stylesheet.

## Owner studio

Use owner-mobile.css for the phone dashboard. Keep the wordmark, primary action and active destination visible. Use the same navigation controls in the desktop sidebar and the phone tab bar. Show a count and label for each booking filter, with pressed state conveyed by color, border and aria-pressed.
