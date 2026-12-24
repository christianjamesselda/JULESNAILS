# Testing checklist

Use the public gallery and isolated test responses for the remaining APIs. Disable real writes, mail and notifications.

- [x] Compare the customer landing screen at 320, 350, 360, 375, 390, 393, 414, 430, 600, 667, 760, 768, 820, 1024, 1280, 1366, 1440, 1536 and 1920 CSS pixels.
- [x] Check two published covers, price list, image preview, choose collection and booking field transfer.
- [x] Check navigation, notification and booking sheets, chat open and close, owner prompt and mock pending receipt.
- [x] Check empty and failed gallery states. Verify no customer-facing stock price or review is introduced.
- [x] Check the desktop sidebar and confirm the phone homepage omits the 3D shortcut and headline.
- [x] Exercise the mobile owner bar, More sheet, status filters, search, calendar links, message thread, manual booking form and portfolio with simulated responses.
- [x] Resize the owner view across 760px and check the sidebar restores all eight destinations.
- [ ] Verify the model texture on physical iOS hardware and repeat with reduced motion.
- [ ] Check real Android and iOS keyboards, accessibility zoom, safe areas, gesture navigation and screen readers.
- [ ] Verify gated APIs and appointment lifecycle in isolated staging with mail and push test doubles.
- [ ] Rebuild 3D and chat with restored locked dependencies and complete production-like performance checks.
