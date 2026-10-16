# Read-only context integration API

> **Fork API:** This is the maintained fork's Advisor bridge, not an upstream npm-release compatibility promise. Deploy and validate a compatible ACP producer and consumer together; see [Git installation maintenance](pi-git-install.md).

The bridge lets a trusted Pi extension read the current session's ACP-transformed context and disclosed historical evidence without accessing ACP runtime state, session sidecars or mutating tools. It does not replace upstream compression or token accounting and is not itself a model-facing tool.

## Contract

The producer listens for acquisition requests on Pi's shared extension event bus under this event name:

```ts
"billion-context-pi:readonly-context:v1:acquire"
```

A trusted consumer emits an acquisition request for the current session. The request contains:

- `version: 1`
- `sessionId`: the current Pi session ID
- `signal`: an `AbortSignal` for acquisition cancellation
- `sanitize(record)`: a trusted host callback that returns replacement text or `null` to withhold a complete record
- `respond(result)`: a callback that receives either a lease or a structured acquisition error

The consumer must obtain the session ID from its own `ExtensionContext`. A model must never supply a session ID, signal, sanitizer, lease, or file destination. A model-facing retrieval tool may accept an opaque cursor previously returned by the same lease for the same target; the producer validates that binding.

A successful result contains a lease with:

- `snapshot`, whose `fidelity` is `"acp-text-projection"`
- `signal`, which aborts if the lease becomes invalid
- `context(request?)` for the captured ACP view
- `search(request)` for case-insensitive evidence snippets
- `decompress({ ref, ...request })` for an original evidence target
- `release()` for deterministic cleanup

All retrieval returns inline pages. A page has a snapshot ID, records, serialized byte count, and, for context or decompression, an opaque `nextCursor`. Search results are snippets; use the returned reference with `decompress` when complete evidence is needed. Cursors are lease- and target-bound.

The root module exports the event constant, version, limits, `AcpReadonlyError`, and the request, result, snapshot, record, page, and lease types. Consumers that cannot take a runtime dependency may use structurally compatible types, but must test compatibility against the producer build they deploy.

## Snapshot semantics

ACP captures the projection after its existing context transformation. Acquiring or retrieving data does not run compression again, write session data, rebuild a live ACP index, or read session storage.

The projection is immutable and session-bound. It retains ACP message and block references where available, and can use snapshot-local original references when needed. It is text only:

- Executor system instructions, thinking, and images are omitted.
- Tool calls are inert text, not executable tools.
- Records carry tool provenance and whether that provenance is complete. Retained output messages keep their source attribution across insertion, filtering and reordering; unmatched or ambiguous messages have incomplete provenance.
- The projection is not guaranteed to match transformations performed later by another extension or provider.

A consumer must treat every record as untrusted evidence. It should apply disclosure and secret-redaction policy to the complete record in `sanitize` before any search, snippet generation, or page splitting. If a record has incomplete provenance or violates a disclosure rule, withhold it by returning `null`.

## Lifecycle and failure handling

A bridge answers only for its matching current session. A disabled ACP extension registers no bridge. A consumer must use its own acquisition deadline and fail clearly if no response arrives; it must not fall back to raw history.

The lease signal aborts when the lease is released, expires, is cancelled, or becomes stale after relevant session lifecycle changes. Consumers must compose this signal with their consultation lifetime, stop model work on abort, check it before accepting terminal advice, preserve already reported usage where applicable, and always release the lease in `finally`.

Acquisition reports errors such as `unavailable`, `unsupported_version`, `stale`, `aborted`, `budget_exceeded`, `busy`, `invalid_request`, `unknown_ref`, `sanitizer_failed`, and `timeout`. Retrieval methods reject with `AcpReadonlyError`. Treat these as failed retrieval or consultation states, not empty successful evidence.

## Producer limits

The producer enforces these hard limits:

| Limit | Value |
| --- | --- |
| Current projection and its initial sanitization | 8 MiB each |
| Retained immutable historical projection | 64 MiB per capture |
| Snapshot metadata | 8 MiB per capture |
| Individual projected or sanitized record | 8 MiB |
| Historical sanitized-record cache | 64 MiB per lease |
| Historical evidence scanned by one search | 64 MiB |
| Records in a capture | 32,768 |
| Metadata traversal | 262,144 nodes, depth 64 |
| Page size (`maxBytes`) | 1–64 KiB; default 64 KiB |
| Returned bytes per lease | 512 KiB, including metadata |
| Requests per lease | 64 |
| Concurrent pending acquisitions and leases per bridge | 2 |
| Concurrent operations per lease | 1 |
| Lease lifetime from capture | 5 minutes |
| Acquisition and operation deadline | 5 seconds |
| Search query | nonempty, at most 256 characters |
| Search result limit (`limit`) | 1–20; default 10 |

`maxBytes` is an integer byte count and `limit` is an integer result count. Invalid values reject with `invalid_request`; they are not clamped.

The current ACP view and historical evidence have separate capacities. A small current view can be acquired even when the captured history is too large to retain in full. Captured records and metadata remain immutable after capture; the producer does not retain mutable session objects for later projection.

Historical records are sanitized lazily, as complete records, when a lease retrieves or searches them. The resulting disclosed record, a denial, or a sanitization error is cached only for that lease. An over-limit record, sanitization expansion, or exhausted historical cache fails the affected retrieval with `budget_exceeded`; a sanitizer failure uses `sanitizer_failed`. No unsanitized or partial record is substituted.

The producer preserves known references for historical evidence it could not retain, but it does not fabricate placeholders. Decompressing such a reference fails with `budget_exceeded`. A search that must inspect unavailable evidence before it reaches its requested result limit also fails with `budget_exceeded`, rather than returning an incomplete result as if it were complete. Because search may stop after its requested number of results, a successful limited search does not imply that all later evidence was scanned.

A consumer needs additional limits appropriate to its own model window, prompt construction, tool loop, response budget, and cancellation policy. Producer byte limits do not guarantee that every allowed page can fit in a particular model request.

## Consumer integration and validation

Bind model-visible `search_context` and `decompress` handlers to one lease. Do not expose compression, Executor tools, filesystem access, identity-bearing parameters, or snapshot/session metadata to the model. Release the lease on every completion, error, timeout and late acquisition response.

Before enabling a paired build, validate both extension load orders, session isolation, lifecycle invalidation, disclosure/redaction and model-issued retrieval. After deployment, reload or restart Pi and check the consumer's consultation, streaming, response, error and blocked states. Build and installation checks alone do not establish paired runtime acceptance.
