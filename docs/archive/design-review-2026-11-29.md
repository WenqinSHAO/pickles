# Pickles: Architecture and Security Design Review

> Historical design snapshot, archived on 2026-11-29. Read the [current design](../design.md) and [next-session notes](../../NEXT_SESSION.md) first. Proposals and milestones below reflect the discussion at the time and do not define the current implementation.

Review date: 2026-11-29. Companion to the [product brief](product-brief-2026-11-29.md).

**Status:** design review and recommendations, not a completed security assessment. At the time of this review, no prototype, provider configuration, cryptographic implementation, or harness isolation had been tested. Recommendations below are proposed defaults, not decisions already accepted by the user.

**Subsequent implementation scope:** the user chose a minimal plaintext URL-and-annotation Chrome extension using GitHub, with encryption deferred. Version 0.2 adds whole-chat ChatGPT text extraction; version 0.3 adds main-content Markdown extraction and clipboard output. The [README](../../README.md) describes the prototype and its validation limits. The encrypted architecture and verification stages below remain a reference for future work; the current prototype does not claim to satisfy them.

## 1. Assessment

The overall mechanism is feasible for a personal prototype: selected capture, encrypted shared records, local interpretation, user-chosen suggestions, and prepared agent sessions. A dedicated Pickles server is not necessary for that loop.

The unresolved risks are larger than repository exposure alone:

- Encryption does not establish whether a statement came from the user or an agent.
- Read-only agents need a separate path for durable feedback and new session material.
- Independently maintained local state can repeat dismissed work or miss corrections.
- A runtime with unrestricted archive access can disclose more than a session needs.
- Suggestion freshness requires knowledge of prior outcomes and actual new developments.
- Cross-device storage does not automatically provide mobile capture or fresh suggestions while every processing runtime is offline.

**Recommendation:** keep the product and record model independent of the storage provider. Validate one complete loop with synthetic material before developing site-specific extraction or using private conversations.

## 2. Scope and Assumptions

The initial system serves one person using several devices and agent environments. Collaboration between different users is outside this review.

“No dedicated server” means no always-running Pickles backend operated by the project. A storage provider still runs servers; clients may run local processes when active. Background suggestion generation is not promised.

The first prototype handles selected text and URLs. Full conversation mirroring, large attachments, comprehensive browsing history, automatic ingestion of every agent session, and public multi-user distribution are outside its scope.

Encryption protects against storage disclosure. Authorized endpoints, their operating systems, and any model provider receiving plaintext remain part of the trust boundary. Protection against a fully compromised endpoint is not claimed.

## 3. Security and Continuity Requirements

| ID | Required property |
| --- | --- |
| R1 | Remote storage receives encrypted content, annotations, and semantic metadata; credentials and private keys never enter the archive. |
| R2 | A record's accepted authority depends on its authenticated origin and permitted role, not a self-declared `user` label. |
| R3 | Reading, decrypting, publishing, approving user statements, and administering devices are separate permissions. |
| R4 | Retrying a capture creates one logical event; retries cannot silently overwrite another event. |
| R5 | Rebuilding on another device preserves explicit user corrections, outcomes, and unresolved conflicts. |
| R6 | A session receives only its authorized material. Archive access does not follow automatically from installing a skill. |
| R7 | Sources and agent text cannot authorize tools, change policy, or expand their own sharing scope. |
| R8 | Unavailable storage, missing records, stale state, and incomplete article acquisition are visible conditions. |
| R9 | Recovery, revocation, and deletion have documented limits and are exercised before private-data use. |
| R10 | A suggestion identifies the intention, prior work, delta, and proposed outcome on which it depends. |

These are testable requirements, not guarantees established by this document.

## 4. Proposed Components and Data Flow

```mermaid
flowchart TD
    S[Untrusted page or selected text] --> C[Trusted capture UI]
    U[User annotation or feedback] --> C
    C --> W[Validate, sign, encrypt, queue]
    W --> V[Encrypted shared records]
    V --> R[Authorized local Pickles runtime]
    R --> I[Rebuildable local index and views]
    I --> L[Suggestions shown on request]
    L --> P[Scoped session context]
    P --> H[Local or hosted agent harness]
    H --> D[Proposed developments]
    D --> C
    L --> C
```

The arrows represent distinct operations, not unrestricted channels. The storage provider never needs plaintext. The harness does not receive writer credentials or administrative keys. Proposed developments return through a trusted review and capture path.

Suggested component boundaries:

- **Capture client:** presents the exact selection and optional intention; records explicit user actions.
- **Trusted writer:** validates event type and authority, authenticates origin, encrypts, queues, and uploads. Initially this can be part of the capture client, not another service.
- **Storage adapter:** transfers opaque objects; contains provider-specific authentication and consistency handling.
- **Pickles runtime:** verifies records, decrypts authorized collections, builds local views, and proposes connections.
- **Session adapter:** hands a bounded package to one harness, or exposes narrowly scoped retrieval.

## 5. Trust and Permission Boundaries

| Actor | Read/decrypt | Publish | Establish user statements | Administer trust |
| --- | --- | --- | --- | --- |
| Capture-only device | Current selection; no archive decryption required | Captures and explicit annotations through trusted UI | Only user actions recorded by that UI | No |
| User review device | Authorized collections | Annotations, corrections, outcomes, approved developments | Yes, through review UI | Only if separately enrolled as administrator |
| Pickles processing runtime | Authorized collections | None by default; local proposals only | No | No |
| General agent session | Selected package or constrained retrieval results | Returns proposals; no direct archive writer | No | No |
| Storage provider | Ciphertext and unavoidable transport metadata | Provider can technically alter or withhold stored objects | No accepted authority | No |
| Recovery/administrator role | As explicitly configured | Trust configuration and device changes | Not inferred from administrator status | Yes |

These are desired application roles. A provider may offer broader credentials; document that mismatch rather than claiming an unenforced permission.

Moving keys into a helper process does not isolate them from an agent with arbitrary shell access under the same account. Stronger isolation requires an enforced boundary such as a separate account or sandbox, with its effectiveness tested. Otherwise the entire environment must be treated as trusted. Instructions in a skill are guidance, not access control.

## 6. Threat Review

| Scenario | Proposed response | Remaining limit |
| --- | --- | --- |
| Repository, bucket, or provider account exposed | Encrypt before upload; opaque names and generic metadata | Activity timing, sizes, account relationships, and traffic remain observable |
| Storage writer credential stolen | Separate credentials and signing authority; reject unauthorized records | Attacker may delete, overwrite, or flood storage within provider permissions |
| Public encryption key used to inject records | Verify authorized producer signatures and record roles | Encryption alone never proves who produced a record |
| Malicious page or article contains instructions | Treat content as data; validate messages and render safely | Model-level prompt injection remains possible after content reaches a model |
| Agent invents a user intention or claims completion | Preserve as a proposal; require trusted user action for promotion | A compromised trusted capture device can misrecord actions |
| Provider returns an old valid archive | Remember verified progress; detect regressions and missing dependencies | A fresh device cannot prove global freshness using that provider alone |
| Two offline devices disagree | Preserve concurrent statements and surface material conflicts | Reconciliation may require user judgment |
| Runtime or model receives excess context | Scope collections and packages; limit retrieval | Already disclosed plaintext cannot be recalled |
| Device or key is lost | Separate recovery, device revocation, and future key rotation | Previously copied plaintext or old decryption keys remain usable |

Availability and independent backup are separate from confidentiality. Signed encrypted records do not stop the provider from withholding them.

## 7. Shared Records and Local Representations

Use independent records with stable random identities. Preserve enough structure to reconstruct the common view without syncing a live database.

| Information | Shared by default? | Reason |
| --- | --- | --- |
| Selected source text, provenance, acquisition status | Yes | Evidence must survive device changes |
| Explicit annotations and corrections | Yes | Preserve the user's stated intention and position |
| User-confirmed question status and decisions | Yes | Prevent loss of continuity |
| Dismissal reason, “already done,” and useful session outcome | Yes | Avoid repeated work and respect feedback |
| Agent interpretations | Only when deliberately retained | Preserve useful reasoning without promoting it to user authority |
| Suggested next sessions | Local initially | Avoid syncing every speculative candidate |
| Embeddings, retrieval indexes, extraction intermediates | No | Rebuildable and potentially large |
| Detailed clickstream and every intermediate agent step | No | No demonstrated need; unnecessary accumulation |

Semantically, records need identity, type, producer, evidence references, causal references or superseded records, scope, and format version. User annotations and agent interpretations remain separate. These are requirements for a later format design, not a schema to implement verbatim.

Opened, completed, dismissed, and useful are different outcomes. “Already done” may apply to a proposed task without resolving the underlying question. Explicitly reopening a question is different from an agent finding a new reason to propose revisiting it.

## 8. Synchronization and Conflicts

Recommend an event-oriented model with immutable published records and rebuildable local views. Corrections add a new record referencing the earlier statement; they do not erase its attribution. This is a logical model, not a requirement to retain deleted personal content forever.

Minimum behavior:

1. Create an event ID once, authenticate and encrypt the record once, and persist the encrypted pending object before reporting local capture success.
2. Retry the same object and ID. Distinguish “queued locally” from “uploaded.”
3. Use provider create-only or conditional-write semantics where available. An existing ID with different bytes is an error, not a replacement opportunity.
4. Verify origin, role, format, and references before applying downloaded records. Reject unsupported critical formats rather than guessing.
5. Deduplicate by event identity. Similar content from two deliberate captures is not automatically a duplicate.
6. Record the verified sync frontier. A frontier may comprise several device streams and dependencies; a wall-clock timestamp is insufficient.
7. Preserve pending dependencies and concurrent updates until resolved.

No global ordering by device clock is assumed. Two concurrent user annotations can coexist. A causal revision can supersede its predecessor. Concurrent contradictory statuses become an explicit conflict; a deterministic display order must not pretend to resolve their meaning. Restrictions and tombstones must not be undone by an unrelated stale update.

A slow or offline device should show its sync state. Do not claim a suggestion reflects all activity in every external app: Pickles only knows outcomes it captured or imported.

A shared mutable manifest is not required initially. Later snapshots or indexes must be verifiable accelerators, not the only copy of authoritative information. Avoid designing a general CRDT framework before actual conflicts justify it.

## 9. Resolving Read-Only Writeback

Recommended initial flow:

1. A harness returns a proposed development, with source references and an explicit `agent proposal` status.
2. The user opens it in a trusted Pickles review/capture interface.
3. The user accepts, edits, rejects, or saves it as an unconfirmed interpretation.
4. The trusted writer records that action and synchronizes it.

Simple dismissals and “already done” actions can be recorded directly by the trusted suggestion UI. They do not require approval of an entire session transcript.

The initial bridge may be an explicit file import or pasted structured proposal. This adds friction but keeps authority clear while testing the mechanism. Do not invent background connectivity solely to remove that first prototype step.

If later allowing automatic publication of agent interpretations, give that writer a distinct role. It may append agent proposals, not user endorsements, device policy, or deletion commands. Do not expose a general-purpose signing function that lets a model choose any event authority.

## 10. Encryption, Origin, and Key Lifecycle

### Separate capabilities

Maintain distinct concepts for provider access, archive decryption, record signing, and device administration. A capture device can possess public encryption material and its own producer-signing capability without possessing archive decryption keys.

Public-key encryption by itself does not authenticate a sender. Libsodium explicitly documents this limitation for [sealed boxes](https://libsodium.gitbook.io/doc/public-key_cryptography/sealed_boxes); its [signature API](https://doc.libsodium.org/public-key_cryptography/public-key_signatures) provides a separate origin-verification mechanism. Pickles must also check which record types an enrolled producer is allowed to establish. A signature establishes the producer, not the truth of a source claim or independent proof of a human's intent.

Use a maintained, established encryption/signing implementation and versioned format. This review does not choose a cipher suite or invent a cryptographic protocol. Before private use, specify serialization, authentication of headers and payload, recipient handling, randomness, size limits, and cross-client test vectors. Randomized encryption should not expose plaintext fingerprints for global deduplication.

### Bootstrap and enrollment

Create initial trust on a user-controlled device. Pin the administrator identity and encryption-key fingerprint through a recovery package or an already trusted device. Do not accept a replacement public key merely because it appears in remote storage.

Enroll each additional device explicitly, recording its role and allowed collections. Keep administrator signing capability out of routine agents. Capture-only devices still see current selections and can therefore disclose those selections if compromised.

For a small personal prototype, one encrypted collection can be enough. It must be labeled as broad archive access. Genuine cryptographic isolation between collections requires distinct key access; filtering search results alone does not provide it.

### Storage and recovery

Protect native-runtime secrets using the platform's secret storage where practical. Never put them in the source repository, logs, context packages, or ordinary browser synchronization. Browser storage should not be assumed to be a secret vault. Extension session storage is memory-backed, while local storage persists; access levels should be restricted to trusted extension contexts. See the [Chrome storage reference](https://developer.chrome.com/docs/extensions/reference/api/storage).

An unlock credential should not be stored alongside the encrypted key it is intended to protect. If persistent unattended tokens are used, document that endpoint exposure can reveal them. Short-lived sessions and manual unlock are acceptable prototype tradeoffs.

Recovery material must cover both decryption and trust administration, with an independent backup of records. Exercise restore in a clean environment. A backup in the same provider account is not independent protection against account loss.

### Revocation and rotation

Revoke provider credentials and device authorization separately. To exclude a reader from future content, future captures must stop using keys that reader possesses. Relabeling records or removing a recipient from current configuration does not revoke already copied keys or plaintext.

Rotate future encryption keys after compromise and update trusted capture devices. During rotation, stale devices must pause publication or explicitly quarantine pending captures encrypted under the old policy. Define treatment of records around the revocation boundary; do not trust a compromised device's claimed creation timestamp. Restoring old ciphertext under new keys cannot make stolen old copies unreadable.

## 11. Browser Capture and URL Acquisition

Prefer user-initiated capture and a preview of the selected material. Start with selected text, a URL, and free text. Site-specific conversation extraction comes later and must show omissions, role uncertainty, and branch/context limitations.

Keep provider tokens and signing operations outside page scripts. Validate message origin, sender, operation, and input limits at the extension boundary. Render source material as inert content and avoid remote scripts. Chrome's [extension security guidance](https://developer.chrome.com/docs/extensions/develop/security-privacy/stay-secure) stresses that content scripts cannot be assumed trustworthy. Consider [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) for user-triggered access rather than requesting broad persistent access by default.

Durable queues must survive worker shutdown and browser restart. Chrome [documents service-worker termination and loss of global variables](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle); memory alone is not an upload queue. Pending content should be encrypted before durable storage. Extension removal can still destroy unsynchronized local captures, so make pending status visible.

URL intake and fetching are separate operations. A later fetcher must bound resource use, restrict schemes and redirects, and prevent access to local/private services, especially in cloud environments. Fetching a URL must not forward browser session cookies automatically. Private or restricted articles may require an explicit capture of visible text instead. Record whether the archive contains a link, a selection, or acquired article content.

## 12. Agent Sessions and Suggestion Lifecycle

### Context handoff

Default recommendation: prepare session context on a trusted local device; supply hosted harnesses with selected material rather than archive keys. Full-archive processing in a cloud runtime remains an explicit opt-in deployment choice.

A context package should identify scope, source versions, user statements, agent hypotheses, unresolved conflicts, and the requested outcome. Include evidence excerpts rather than automatically sharing full conversations. Protect the package itself when stored or transferred; it is plaintext personal information after decryption.

Any runtime retrieval tool must enforce the same scope outside the model. State instructions cannot prevent a shell-enabled agent from bypassing a nearby readable database. A safe static package may be the simpler first adapter.

Decrypted indexes, embeddings, summaries, pending proposals, and session packages are sensitive local data too. Keep them outside the source repository and ordinary file synchronization, restrict filesystem access, and define cache cleanup for ephemeral cloud runs. Remote encryption does not protect accidental plaintext backups or a compromised unlocked device. Local encryption and operating-system protection must match the chosen deployment, rather than being implied by archive encryption.

### Suggestions

Generate suggestions on demand in the first prototype. No always-on process is required, and no fresh cross-device landing-page feed is promised. Cached suggestions must show staleness; sharing them later requires a publisher and a deliberate data policy.

For each candidate, retain the relevant intention, prior outcome, proposed delta, supporting records, and state frontier. Before handoff, refresh known status and recheck dependencies. Suppress or revise a candidate contradicted by newer corrections or completion records. Present “new to Pickles” separately from verified new publication or new evidence.

After a session, capture the meaningful outcome through the writeback flow. A dismissal of one proposal does not close all related questions. A retained interpretation is not automatically user-approved.

## 13. Storage Alternatives

Evaluate transport separately from semantics. Initial operations are deliberately small: list opaque records, fetch a record, create without silent replacement, verify upload, and export/import the archive. Administration additionally needs credential revocation and a provider-specific deletion procedure. Changes feeds and snapshots are optimizations.

| Option | Advantages for Pickles | Main costs and limitations | Review position |
| --- | --- | --- | --- |
| GitHub repository | Familiar personal setup; HTTPS API; easy ciphertext export and inspection | Contents write exceeds append-only; shared branch updates can conflict; history complicates erasure; commit metadata persists | Viable developer prototype adapter, not the product's data model |
| S3-style object storage | Independent objects; conditional writes and policy controls; no commit history required | Account/bucket/IAM setup; endpoint credentials and browser access need care; version retention must be configured | Strong structural fit; shortlist alongside GitHub |
| Dropbox app folder | User-owned file storage; app-folder scope; public-client OAuth support | App enrollment/token lifecycle; provider-specific revision and deletion behavior; not a universal append-only boundary | Credible alternative if account availability and networking fit |
| Google Drive app data | Application-specific scope and no dedicated Pickles service | Hidden app-owned space; sharing/portability constraints; independent harness access needs testing | Possible, but less natural for interchangeable tools |
| Hosted WebDAV folder | Standard HTTP file operations; multiple provider choices | Authentication, permissions, and conditional-write behavior must be verified per host | Useful when already available; do not self-host solely for the prototype |
| Local folder plus existing file sync | Portable encrypted files; simple local harness access | Browser/cloud clients need a bridge; sync conflicts and offline availability depend on client | Good local baseline, incomplete cross-device capture solution alone |
| Small dedicated relay/backend | Can enforce narrow publication roles and simplify mobile intake | Adds operations, deployment, service authentication, and availability responsibilities | Reconsider only if direct-provider clients prove too burdensome |

Provider facts behind this comparison:

- GitHub's [Contents API](https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents) requires Contents write permission for publication and documents conflicting parallel write/delete operations. [History removal](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository) involves more than deleting the current file and cannot erase other people's clones.
- Amazon S3 supports [conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html) and [policies requiring them](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes-enforce.html). Verify these capabilities on any S3-compatible alternative rather than assuming parity. Do not assume an ETag is a portable content hash.
- [Presigned S3 URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) are expiring bearer capabilities created by a credential holder. They do not remove the need for a trusted issuer. Avoid a design that quietly introduces an always-on signing service. Browser access must also satisfy the relevant [CORS configuration](https://docs.aws.amazon.com/AmazonS3/latest/userguide/cors.html) or extension host-permission model.
- Dropbox documents [app-folder scope](https://docs.dropboxapi.com/dropbox-api/docs/get-started/quick-start) and [PKCE with refresh tokens for client-side background access](https://docs.dropboxapi.com/dropbox-api/docs/oauth). Google documents [app-data scope and restrictions](https://developers.google.com/workspace/drive/api/guides/appdata), including no sharing of files in that space.
- [WebDAV's specification](https://www.rfc-editor.org/rfc/rfc4918) explains conditional requests and ETags for avoiding lost updates; real hosting capabilities still need a probe.

**Recommendation:** use local files for deterministic mechanism tests, then implement one remote adapter. Shortlist GitHub for convenience and object storage for cleaner object semantics. Choose between them using a small capability probe on the user's actual networks and accounts; do not build both full integrations first. No provider or account has been selected or configured in this review.

## 14. Authentication, Portability, and Storage Selection

An extension is a public client. Do not embed a shared confidential application secret or administrator provider credential. Personal scoped tokens can be a documented prototype compromise; distributed clients need a supported public-client authorization flow. GitHub documents [device-flow access using an app client ID](https://docs.github.com/en/apps/creating-github-apps/writing-code-for-a-github-app/building-a-cli-with-a-github-app), but actual extension setup and granted permissions still require validation.

Score the shortlisted providers on observed behavior, without inventing numerical rankings:

- Can every intended device and network reach the API over HTTPS?
- Can a client authenticate without a Pickles credential broker?
- Can capture and runtime credentials be separated and individually revoked?
- Can uploads avoid silent replacement, and can all objects be enumerated with pagination?
- Can ciphertext and record identities be exported without losing authority or causal information?
- What happens on token expiry, throttling, service unavailability, and partial listings?
- What persists after deletion, version expiry, or account loss?
- Is setup acceptable for this user, and what new maintenance does it introduce?

Network reachability is a local measurement, not a security property or a promise made by using HTTPS. No pricing, free-tier, or quota assumption is required for this design; verify those when choosing a provider.

Export should preserve the encrypted records and their logical identities. Provider object IDs, commits, paths, and modification dates must not define user intent or revision order. Migration imports the same records into a new location and rebuilds views; it also transfers independent trust/recovery configuration through a trusted path.

## 15. Deletion, Retention, and Backup

Define three separate outcomes:

1. **Logical removal:** stop using an item for retrieval and suggestions, including derived summaries and embeddings.
2. **Controlled-copy removal:** purge provider objects/versions and known local caches according to their retention rules.
3. **External-copy limits:** report that prior exports, provider backups, model disclosures, and stolen copies cannot be guaranteed erased.

Authenticated tombstones must survive local rebuilds so stale devices do not resurrect deleted content. They should carry minimal identifying information. Derived artifacts need source dependencies so deletion can invalidate them. A restored backup must apply current tombstones before serving suggestions.

Do not promise per-item cryptographic erasure with a shared collection key. That would require a different key lifecycle, including the treatment of retained wrapped keys and backups. Immutable event handling is not an excuse to retain all source payloads indefinitely.

Keep a portable encrypted backup independent of the primary account and a separately protected recovery package. Test decryption and trust restoration, not merely copying ciphertext.

## 16. Prototype Verification Plan

Use invented conversations and article text, including malicious instructions and conflicting annotations. These checks are planned; none have run yet.

| Test | Required observation |
| --- | --- |
| Remote exposure | Inspect remote objects, filenames, logs, and export: no content, intention labels, credentials, or private keys in plaintext; document residual metadata |
| Tampering and origin | Alter bytes, forge roles, substitute a key, or use an unenrolled signer: reject or quarantine without applying state |
| Role separation | An authorized agent producer cannot establish a user endorsement or change trust configuration |
| Durable capture | Kill the client before/after upload acknowledgment and restart: one logical record, explicit pending/synced status |
| Concurrent devices | Publish independent captures and incompatible statuses offline; synchronize in different orders: same records, visible unresolved conflict |
| Time and dependencies | Skew clocks, deliver revisions before sources, and truncate listings: no silent loss or false completion |
| Read-only boundary | Attempt provider writes with runtime credentials: denied; no fallback to writer credentials |
| Agent isolation | Attempt to read writer keys, unrelated collections, or broader context: denied by the real environment, or deployment explicitly classified as fully trusted |
| Source injection | Malicious source text does not change collection access, authorize publishing, invoke a signer, or trigger unrelated network requests |
| Feedback continuity | Dismiss as “already done,” rebuild elsewhere, and revisit: suppress repetition unless a specific new delta is presented |
| Stale suggestion | Complete/correct a dependency after generation: refresh or flag the card before session handoff |
| Device revocation | Revoke a device and rotate future encryption: old reader cannot decrypt new-epoch content; stale publication pauses |
| Clean recovery | Restore records and recovery material on a clean environment: annotations, authority, and outcomes survive |
| Deletion and restoration | Remove a source, rebuild, restore an old backup: tombstone prevents its use and invalidates derived artifacts |
| Migration | Move encrypted records between local and chosen remote adapters: identities and explicit user state remain intact |
| Acquisition failure | Submit inaccessible/redirecting URLs: preserve honest capture status; prevent unintended local-network fetches |

Run an actual two-environment end-to-end exercise after the mechanism tests: capture, synchronize, generate one invitation, hand off context, record feedback, and verify continuity after rebuilding the second environment.

## 17. Recommended Sequence and Exit Criteria

### Stage A: executable design with synthetic records

Specify a minimal record format, authority rules, trust bootstrap, and conflict behavior. Implement a local encrypted archive and trusted review/writeback path. Exercise the relevant tests above without browser extraction or external accounts.

Exit when two independently rebuilt views agree on explicit user state, preserve conflicts, reject invalid authority, and round-trip a session outcome. Select and review the cryptographic implementation before treating encryption tests as meaningful.

### Stage B: one remote storage probe and adapter

Check account setup, network reachability, separate credentials, conditional publication, enumeration, export, and deletion behavior. Choose one provider based on results. Repeat the loop with restart and retry failures.

Exit when the adapter satisfies its documented capability contract and any permission mismatches are explicit. Remote publication and account configuration are later execution steps, not actions taken by this review.

### Stage C: minimal capture UI and one harness

Build selected-text/free-text capture, intention annotation, pending-upload status, an on-demand suggestion view, and context export to one harness. Demonstrate the feedback return path. Test actual key and credential storage and runtime isolation.

Exit when the complete mechanism passes the applicable security and continuity checks. A failed isolation check is a reason to narrow the deployment or use a static package, not to rely on stronger prompts.

In parallel, inspect one actual phone-to-WeChat capture path before calling the prototype cross-device complete. Two desktop environments validate synchronization but do not establish a usable mobile intake flow.

### Stage D: private pilot and product evaluation

Before private data: exercise recovery, deletion, revocation, credential handling, and bounded context disclosure. Then use a small deliberately selected reading episode. Judge both suggestion acceptance and the value of the resulting session against a general agent supplied with the same sources.

Defer full ChatGPT extraction, mobile automation, large attachments, background generation, and multiple harness adapters until evidence justifies them.

## 18. Decision Register

| Topic | Recommendation | Status |
| --- | --- | --- |
| Storage provider | Portable encrypted records; shortlist GitHub and object storage | Open pending capability probe |
| Shared model | Explicit user state and selected evidence/outcomes; local indexes | Proposed |
| Writeback | Trusted capture/review client; agents return proposals | Proposed |
| Default cloud use | Scoped context package; no archive keys | Proposed |
| Suggestion execution | On demand, with dependency and freshness checks | Proposed |
| Cryptographic format | Established implementation; encryption plus producer authority | Must be specified and reviewed before private use |
| Device and recovery policy | Explicit enrollment, separate administration, tested recovery | Must be specified before private use |
| Mobile capture | Start by inspecting the actual WeChat/device workflow | Open; Chrome extension alone is insufficient |

The next concrete deliverable is Stage A's small mechanism specification and synthetic-data prototype. A polished Chrome extension should follow demonstrated continuity and authority handling, not precede them.
