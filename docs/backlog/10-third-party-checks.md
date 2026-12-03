# Third-party settings to check (owner)

- AI Gateway: confirm that DeepSeek requests really route to providers outside China (`headquarters: ["!CN"]`, see [admin agent](../system/admin-agent.md)).
- CARTO: ask for a basemaps key for production use and set `NEXT_PUBLIC_CARTO_BASEMAPS_KEY`.
- Tally: once open, the Join form loads Google Fonts and Sentry. Pick a system font in the form's design settings if Tally allows it, or name these in `/terms`.
