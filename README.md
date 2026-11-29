# Urban Nova Stays

The direct-booking website for Urban Nova Stays: 10 luxury flats and 1 studio. Guests browse the residences, check live availability, register, pay through Razorpay and get a confirmation, all on this site.

**Current phase: 0, planning (for review).**

- [`docs/PLAN.md`](docs/PLAN.md): stack, recommended changes to the brief, architecture, folder structure, booking engine, photo pipeline, security, performance, tests, phases
- [`docs/MOTION_SPEC.md`](docs/MOTION_SPEC.md): the scroll experience chapter by chapter, in the full, lite and static tiers
- [`prisma/schema.prisma`](prisma/schema.prisma): the data model
- [`prisma/sql/booking_integrity.sql`](prisma/sql/booking_integrity.sql): the database rules that make double-booking impossible

The full README (setup, env vars, adding photos, changing rates, going live with Razorpay, switching the WhatsApp provider) is written in Phase 9.
