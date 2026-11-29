# Pickles: Product and Design Brief

> Historical design snapshot, archived on 2026-11-29. Read the [current design](../design.md) and [next-session notes](../../NEXT_SESSION.md) first. Proposals and milestones below reflect the discussion at the time and do not define the current implementation.

This is the current design brief for Pickles, an exploratory personal reading and thinking companion. It replaces the initial ideation brief in this file and consolidates the subsequent discussion. The product direction below guides investigation; the architecture is a working proposal, and unresolved choices are identified explicitly. The [architecture and security design review](design-review-2026-11-29.md) develops the trust boundaries, storage alternatives, failure cases, and proposed validation sequence. Its recommendations remain proposals.

## Current Implementation Milestone

The user chose a smaller first increment: a Chrome extension that saves the current URL, page title, and optional user annotation to a configured GitHub repository using a personal access token. That URL capture path has been tested successfully by the user. Version 0.2 adds full current-branch ChatGPT text extraction, informed by existing open-source exporters; signed-in live compatibility still needs validation. Version 0.3 adds main-content Markdown extraction using the locally bundled Defuddle parser, plus clipboard output without GitHub setup. Articles are sent as Markdown files; ChatGPT and URL-only captures remain JSON. Captures are plaintext; encryption is explicitly deferred. The starter skill described below uses the host agent; no dedicated agent runtime or suggestion engine is implemented. See the [README](../../README.md) for installation, limitations, and validation commands.

The next experiment is the separate [Pickles agent skill](../../skills/pickles/SKILL.md): a local gitignored config, an inbox checkout refreshed with Git, and a persistent profile maintained through interaction. Optional seed interests, occasional aha feedback, conversational signals, and fresh-session context preparation are included with minimal instructions. Discovery is deliberately left open to the hosting agent. There is no enforced computation pipeline or automatic profile publishing.

The distinctive product hypothesis is recursive refinement of taste through worthwhile surprises and user interaction. The skill is a small surface for exploring that hypothesis, not a complete discovery engine. Selective message export remains a possible browser increment. The broader architecture below is a direction for later work, not a prerequisite for capture or skill experiments. GitHub is the chosen first transport, not a permanent storage commitment.

## Purpose

Pickles helps a person carry useful intellectual continuity across reading, notes, and conversations with different AI agents. It preserves selected material and the intentions surrounding it, then offers worthwhile opportunities to return to a question, develop a connection, reconsider an interpretation, or try an experiment.

The central hypothesis is that understanding **what the user is trying to understand, what has already happened, and what has changed** can produce better invitations to think than topic similarity alone.

The first user is the project creator. Usefulness must be established through their actual reading and conversation episodes before generalizing to a broader audience.

## Product Direction

Pickles should:

- Capture selected ChatGPT exchanges, Weixin/WeChat articles, other URLs, and free text with low friction.
- Allow lightweight, intention-related annotations at capture time.
- Work across devices without requiring a dedicated Pickles server.
- Work alongside existing agent harnesses, including Codex and Pi, rather than rebuild general reasoning, browsing, or execution.
- Offer inspirational inputs that the user can choose to develop into a chat or agent session.
- Prepare relevant context for that session while respecting the user's current task, project, and sharing boundaries.
- Learn from explicit corrections and meaningful session outcomes.

Support for a DeepSeek-related harness is also of interest, but the specific harness remains to be identified. Integration mechanisms have not been selected.

## Competitive Reference and Intended Difference

The creator identifies ChatGPT's “See what Work can do” experience as a direct competitor for the moment of choosing a useful next session. Its suggestion format is appealing, and its native integration offers advantages in conversation access and starting work in the corresponding project.

In the creator's experience, acceptance is almost zero: suggestions often miss the underlying intention or repeat work already completed without explaining why it should be revisited. This is a personal observation and a starting point for evaluation, not a general assessment of the product.

Pickles must earn its place through better suggestions and continuity. Cross-agent portability is useful, but does not by itself establish inspirational value.

A candidate suggestion should explain:

1. **Intention:** Which user question or concern does this serve? Is that intention explicit or inferred?
2. **Continuity:** What has already been explored, decided, rejected, or completed?
3. **Delta:** What new evidence, changed constraint, unresolved consequence, or useful perspective warrants returning?
4. **Outcome:** What could the proposed session help clarify, decide, or test?

Completion does not permanently close a topic. Repetition requires a reason. Pickles should be able to offer fewer suggestions when it lacks a defensible reason to propose one.

## Intended User Experience

### Capture

The user selects an exchange or passage, submits a URL, or writes free text. Pickles offers an optional intention annotation and preserves attribution and enough context to interpret the selection later.

Possible annotation prompts include “understand,” “challenge,” “connect,” “try,” and “keep,” with optional free text. These are examples to test, not an agreed taxonomy. Capture should not require a lengthy classification exercise.

A submitted URL and an acquired article are different states. Pickles should make incomplete capture visible rather than imply it has preserved content it cannot access. Capturing an idea does not establish agreement with it.

### Discover and Choose

Pickles offers invitations on a surface the user deliberately opens. Each invitation explains its relevance, continuity, and reason for returning, with evidence available for inspection. The initial emphasis is on user-chosen sessions; unsolicited interruptions remain an open question.

For example:

> You considered GitHub for encrypted capture, but left feedback synchronization unresolved. Your distinction between user annotations and agent interpretations may simplify that decision. Compare two approaches using a dismissed suggestion as the test case.

This is an illustrative proposal, not a demonstrated capability.

### Continue in an Agent Session

When the user selects an invitation, Pickles prepares a bounded context package: the question, relevant source excerpts, prior reasoning and decisions, unresolved objections, and the proposed outcome. The selected harness conducts the session.

Pickles should support capturing selected developments from that exchange. A session is not automatically permission to ingest every conversation, expose an entire personal archive, or alter unrelated projects.

## Information and Authority

Keep the following categories distinct even when they share storage:

| Category | Meaning | Authority |
| --- | --- | --- |
| Raw ingestions | Captured source material, selections, and available provenance | Evidence of what was captured; not proof that a claim is true |
| User annotations | Explicit reasons for saving, questions, corrections, positions, or decisions | User statements whose context and later revisions must be preserved |
| Agent interpretations | Proposed intentions, connections, summaries, and changes in understanding | Revisable inferences linked to evidence; never silently promoted to user statements |
| Interaction outcomes | Suggestions shown, opened, dismissed, completed, or judged useful | Observations and explicit feedback; their meaning should not be overinterpreted |

An opened suggestion is not necessarily useful. A dismissal is not necessarily disagreement. Repeated assistant suggestions are not independent corroboration. Preserve who said what, whether it was accepted or unresolved, and the difference between source evidence and interpretation.

## Working Architecture

The proposed arrangement has no dedicated Pickles server. An existing storage service supplies encrypted record storage and transport; capture and processing run on user devices or in an authorized agent environment. GitHub was the first candidate, but is not a requirement. Object storage and file services are alternatives; provider choice follows validation of access, authentication, synchronization, portability, and deletion behavior.

### Capture Client

A Chrome extension is the proposed initial browser client for selected ChatGPT content, URLs, and free text. It offers intention annotations, encrypts captures, and writes them to configured remote storage over HTTPS. A smaller capture interface can first validate the mechanism before site-specific extraction is built.

This does not yet solve mobile or WeChat in-app capture. Those entry points need investigation. HTTPS is a transport preference, not a guarantee against network blocking.

### Shared Encrypted Records

Distinguish the archive of raw captures from the small amount of shared state needed for continuity. Avoid using the remote store as a continuously updated database for every intermediate computation. The record model should remain portable across providers.

The working principle is: **synchronize what another device needs to respect the user's choices and explain a suggestion; rebuild disposable computation locally.**

Likely shared information includes captures, explicit annotations and corrections, important question or decision status, and meaningful interaction outcomes. Only selected agent interpretations may need sharing. Exact retention and synchronization policies remain undecided.

If all raw captures reside in remote storage, it still serves as the archive. Source volume and attachment policy must therefore remain part of the storage discussion.

### Agent Runtime

An authorized Pickles runtime receives scoped read and decryption capability and maintains its own retrieval indexes and useful representations. These may include digests, embeddings, and relationships, but no database or representation is prescribed. The design review recommends preparing bounded context on a trusted local device for hosted agents by default; granting archive decryption to a cloud runtime remains a separate explicit choice.

Local indexes should be rebuildable. User corrections and accepted developments cannot depend solely on disposable local state if they must survive across devices.

The initial proposal gives agents read-only archive access. A capture client or another explicitly authorized writer must persist essential feedback and new session material. The design review proposes routing agent developments through a trusted user review/capture interface. This resolves the flow conceptually but still needs a concrete specification and test; agents must not establish user endorsements themselves.

The location of the suggestion surface, how suggestions reach it, and how a chosen session opens in the appropriate harness or project also remain open.

## Privacy and Trust

Encryption primarily protects content against exposure of remote storage, including a GitHub repository. Authorized environments that decrypt material are trusted with plaintext; confidential computation is outside the current proposal.

Storage credentials and decryption capability have different roles. Public-key capture, where a capture device can encrypt without reading the archive, is a candidate approach rather than a finalized cryptographic design.

Decide separately which material a runtime may decrypt and which material a session may pass to a hosted model. Read-only archive access does not limit plaintext disclosure. Filenames and storage activity can expose metadata even when payloads are encrypted. Encryption alone does not authenticate the producer or establish whether an interpretation came from the user; record authority needs separate verification.

Key recovery, device enrollment, revocation, deletion, and provider retention of older records require explicit policies before relying on this archive for personal information. Git history is one example of such retention. Raw personal material belongs in the configured private archive, not this source repository.

## Representation Principles

Earlier Shiye, Tilusion, and Jian Lai experiments showed that source coverage and structured records do not establish integrated understanding. Graph maintenance also imposed costs without consistently demonstrating user value.

Pickles should allocate attention selectively, use structure for specific demonstrated purposes, preserve evidence links, and allow interpretations to change. Summaries and relationships should support reasoning without replacing the underlying sources or forcing a comprehensive theory of the user.

## Validation and Priorities

The next step combines a bounded architecture validation with product investigation, not broad implementation. Follow the design review’s proposed sequence: synthetic local mechanism, one remote adapter, minimal capture and one harness, then a private pilot after the applicable security and recovery checks. Product investigation should:

1. Reconstruct one real reading-and-conversation episode, including intentions, prior work, and later developments.
2. Examine previously rejected suggestions to distinguish failures of intention, continuity, delta, or proposed outcome.
3. Manually prepare a few evidence-backed invitations and session context packages.
4. Test whether a chosen session advances a question, interpretation, decision, or experiment beyond what a general agent with the same sources could already provide.
5. Use the findings to identify the minimum capture, shared state, and harness integration needed for a small cross-device prototype.

Acceptance rate is one signal. Also assess usefulness after acceptance, fidelity to the user's position, explanation quality, correction handling, attention cost, processing cost, and maintenance burden. No numerical targets have been agreed.

## Decisions Still Open

- What is the smallest useful unit of intention: an annotation, an active question, or a developing line of thought?
- Which agent interpretations should persist across devices, and when do they need user confirmation?
- What records prevent repeated or stale suggestions without accumulating every intermediate event?
- How should the proposed trusted review/writeback path work in the first harness and capture interface?
- Which storage provider satisfies the actual device, network, credential, and deletion requirements?
- Where should suggestions appear, and how should context transfer into a selected harness and project?
- What mobile capture path is practical, especially for WeChat articles?
- What source volume, attachment policy, and privacy boundaries are acceptable?
- What real evidence would justify building Pickles beyond the initial experiment?
