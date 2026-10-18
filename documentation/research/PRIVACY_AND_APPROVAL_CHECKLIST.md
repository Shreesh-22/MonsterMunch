# Research/privacy decisions required before real collection

No IRB, institutional security, provider or student-research approval is claimed. These are decisions for
the responsible research team and institution, not approvals granted by this implementation.

- [ ] Are names/nicknames permitted, optional, or prohibited? Review both existing browser saves and new exports.
- [ ] Must data be anonymous or coded? A stable session identifier permits linkage and is not necessarily anonymous.
- [ ] Is Supabase an approved provider for this study/population and its intended region/contract?
- [ ] Is university-managed infrastructure required instead?
- [ ] Who may access identifiable records, and who may access only coded gameplay data? Approve role membership.
- [ ] What consent, assent, school/guardian authorization and withdrawal procedures apply?
- [ ] What retention period applies to local saves, downloads, database rows, logs and backups?
- [ ] How are records deleted or withdrawn across local browsers, exports and future centralized storage?
- [ ] May game records link to Qualtrics? Who controls and can reidentify any linking key?
- [ ] Are centralized uploads permitted? Which exact fields, endpoint, study version and activation controls?
- [ ] Which institutional security controls apply: approved devices, encryption, MFA, access logs, region,
  breach response, vendor review, subprocessors and researcher account lifecycle?

No extra personal fields were added. Nickname collection can be disabled by build configuration. Identity
is separate in canonical exports and excluded by default; existing legacy nicknames remain on the browser.
Browser localStorage and downloads are unencrypted by this application. A local utility is not authentication;
anyone controlling the origin/profile can read local saves. Use synthetic records until local collection as
well as central collection has the required approval. Do not assume a localhost run is exempt from study rules.

The audit found an existing Google Fonts request. The local code now serves the same fonts from the game's
own origin, with original licenses. This fix is not deployed; the current production code is unchanged.
Hosting still necessarily receives ordinary page/asset requests. This work adds no analytics or student-data
transmission and does not claim to remove provider-level access logs outside the game.

## Qualtrics readiness

No active runtime Qualtrics integration was found. Legacy telemetry includes an unused survey-response type;
that does not mean surveys and game sessions are connected. No Qualtrics questions, configuration or records
were accessed or changed, and no data was transmitted there.

A future approved design may issue a coded server-side linking token and store the token/session association
in a restricted table. Qualtrics Embedded Data or an approved redirect could carry that token. Avoid names
in URLs and avoid treating an exposed game UUID as survey authentication. Research approval must resolve
consent, cross-system reidentification, access separation, token lifecycle, retention and withdrawal before
implementing a link. Survey responses are outside this game's current schema and ingestion scope.
