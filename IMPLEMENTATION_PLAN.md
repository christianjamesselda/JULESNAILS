# Implementation plan

The application uses HTML, CSS and JavaScript modules with Cloudflare Pages Functions and Neon PostgreSQL. Reuse existing gallery, calendar, owner and chat components.

1. Baseline audit completed locally on d7b338e.
2. Customer home tokens and design reference applied. Consolidating all shared controls remains open.
3. Phone navigation and secondary sheets implemented locally.
4. Photography, published collection previews and selection implemented locally. Persistent gallery pause and additional motion controls remain open.
5. Future booking work includes guided review, preserving input and guarding repeated submissions.
6. Continue message, notification and booking management QA on real devices.
7. Owner navigation, booking filters and mobile availability layout implemented locally. Check live keyboards and safe areas on physical devices before release.
8. Refine long notes and transactional messages.
9. Review motion, gallery pause and reduced motion.
10. Measure accessibility, image transfer and layout shifts in a representative environment.
11. Review privacy and session handling before any release. Coordinate changes with the owner.
12. Consider the optional offline public fallback separately.
13. Repeat the device matrix and isolated integration tests.
14. Compare screenshots, update the record and review deployment separately.

No automatic deployment. Keep database and authentication changes outside this visual milestone.
