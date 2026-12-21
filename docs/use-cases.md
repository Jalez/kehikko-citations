# What Citations is for

These journeys follow the README and the existing developer and user guides.
Keep each ID stable. Each tag in [the feature](../behaviour/citations.feature)
selects one scenario. Run `bun test` as in CI. Step definitions live beside
their fixtures, so the scenarios use the same setup and teardown as regression tests.

- **UC-CITATIONS-1** I see the full bibliography.
- **UC-CITATIONS-2** I narrow references to a part.
- **UC-CITATIONS-3** I keep an open reference while narrowing.
- **UC-CITATIONS-4** I switch projects after choosing another document.
- **UC-CITATIONS-5** I learn why no documents appear.
- **UC-CITATIONS-6** I recover from an unavailable server.
- **UC-CITATIONS-7** I retain filters per canvas.
- **UC-CITATIONS-8** I filter for uncited entries.
- **UC-CITATIONS-9** I search from the footer.
- **UC-CITATIONS-10** I follow the document provider.
- **UC-CITATIONS-11** I sort references by publication year.
- **UC-CITATIONS-12** An agent checks citation counts and broken keys.
- **UC-CITATIONS-13** An agent locates a malformed bibliography entry.
