# Merge two offline edits in Rust with GoTipe CRDT

Alice adds “Review” to the start of a paragraph. Bob adds a deadline at the end. Both go online, exchange their edits and receive the same messages twice. Does the deadline appear twice?

## Run the example

Use Rust and Cargo. From a fresh checkout, run these commands from the repository root.

```sh
cd rust
cargo run --locked --quiet
cargo test --locked
```

Cargo needs access to crates.io on the first build unless you already have the dependencies cached. With a populated cache, add `--offline` to both Cargo commands. The program itself runs entirely in memory. It uses [gotipe-core](https://crates.io/crates/gotipe-core/0.1.0) and [gotipe-crdt](https://crates.io/crates/gotipe-crdt/0.1.0), both pinned to 0.1.0.

```text
Alice offline: Review the draft
Bob offline: the draft by Friday.
Alice after retry: Review the draft by Friday.
Bob after retry: Review the draft by Friday.
```

## Why the deadline appears once

[The program](src/main.rs) creates one paragraph, including its block ID, and gives that same baseline to two replicas with distinct peer IDs. It captures each update before either side sees the other edit. A retry sends the original operation IDs again. Both calls to `apply_remote` on retry must return zero steps, and the two document snapshots must stay byte-for-byte identical.

In [version 0.1.0](https://docs.rs/gotipe-crdt/0.1.0/gotipe_crdt/doc/struct.CrdtDocument.html#method.encode_update_since), `encode_update_since` sends the full replication state. We use `encode_snapshot` only to compare the rendered documents. This example simulates delivery and leaves network transport and persistence to the host. See the [Node example](../README.md) for a save and restore.

The three tests cover replay, simultaneous inserts just after an emoji at the same UTF-16 offset, and rejection of an incompatible baseline.

[Report a different result on GitHub](https://github.com/veniameen/gotipe/issues/new?template=example_result.yml&title=Rust%20CRDT%20merge) with the command, Rust version and first differing line from this sample. The issue is public. Omit private documents, credentials, file paths and real sync payloads. Use [private reporting](https://github.com/veniameen/gotipe/security/advisories/new) for vulnerabilities.

The GoTipe team prepared this example with AI assistance and tested it with Rust 1.93.0.
