use gotipe_core::{Block, BlockContent, Document, Step, TextSpan};
use gotipe_crdt::{CrdtDocument, VersionVector};
use std::error::Error;

fn baseline(text: &str) -> Document {
    let mut paragraph = Block::new_paragraph();
    paragraph.content = BlockContent::RichText(vec![TextSpan {
        text: text.into(),
        marks: vec![],
    }]);
    Document {
        blocks: vec![paragraph],
        version: 0,
    }
}

fn insert(peer: &mut CrdtDocument, offset: usize, text: &str) -> Result<(), Box<dyn Error>> {
    let block_id = peer.to_document().blocks[0].id.clone();
    peer.try_apply_local(&[Step::InsertText {
        block_id,
        offset,
        text: text.into(),
        marks: vec![],
    }])?;
    Ok(())
}

fn paragraph(peer: &CrdtDocument) -> String {
    let doc = peer.to_document();
    assert_eq!(doc.blocks.len(), 1);
    let BlockContent::RichText(spans) = &doc.blocks[0].content else {
        panic!("Expected a paragraph");
    };
    spans.iter().map(|span| span.text.as_str()).collect()
}

fn merge(alice: &mut CrdtDocument, bob: &mut CrdtDocument) -> Result<(), Box<dyn Error>> {
    // Capture both offline states before either replica receives the other's edits.
    let from_alice = alice.encode_update_since(&VersionVector::new());
    let from_bob = bob.encode_update_since(&VersionVector::new());
    alice.apply_remote(&from_bob)?;
    bob.apply_remote(&from_alice)?;
    let merged = alice.encode_snapshot();
    assert_eq!(merged, bob.encode_snapshot());

    // A retry sends exactly the same bytes, with the original operation IDs.
    assert!(alice.apply_remote(&from_bob)?.is_empty());
    assert!(bob.apply_remote(&from_alice)?.is_empty());
    assert_eq!(alice.encode_snapshot(), merged);
    assert_eq!(bob.encode_snapshot(), merged);
    Ok(())
}

fn main() -> Result<(), Box<dyn Error>> {
    let original = "the draft";
    let base = baseline(original);
    let mut alice = CrdtDocument::try_new("alice", &base)?;
    let mut bob = CrdtDocument::try_new("bob", &base)?;
    insert(&mut alice, 0, "Review ")?;
    insert(&mut bob, original.encode_utf16().count(), " by Friday.")?;
    assert_eq!(paragraph(&alice), "Review the draft");
    assert_eq!(paragraph(&bob), "the draft by Friday.");
    println!("Alice offline: {}", paragraph(&alice));
    println!("Bob offline: {}", paragraph(&bob));

    merge(&mut alice, &mut bob)?;
    assert_eq!(paragraph(&alice), "Review the draft by Friday.");
    println!("Alice after retry: {}", paragraph(&alice));
    println!("Bob after retry: {}", paragraph(&bob));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn both_edits_survive_repeated_delivery() -> Result<(), Box<dyn Error>> {
        main()
    }

    #[test]
    fn concurrent_inserts_at_one_offset_keep_each_run_intact() -> Result<(), Box<dyn Error>> {
        let base = baseline("A😀B");
        let mut alice = CrdtDocument::try_new("alice", &base)?;
        let mut bob = CrdtDocument::try_new("bob", &base)?;
        let offset = "A😀".encode_utf16().count();
        insert(&mut alice, offset, "one")?;
        insert(&mut bob, offset, "two")?;
        merge(&mut alice, &mut bob)?;
        let text = paragraph(&alice);
        assert!(text == "A😀onetwoB" || text == "A😀twooneB");
        Ok(())
    }

    #[test]
    fn incompatible_baseline_leaves_the_receiver_unchanged() -> Result<(), Box<dyn Error>> {
        let mut alice = CrdtDocument::try_new("alice", &baseline("the draft"))?;
        let mut bob = CrdtDocument::try_new("bob", &baseline("other draft"))?;
        insert(&mut bob, 0, "Review ")?;
        let before = alice.encode_snapshot();
        let other = bob.encode_update_since(&VersionVector::new());
        assert!(alice.apply_remote(&other).is_err());
        assert_eq!(alice.encode_snapshot(), before);
        Ok(())
    }
}
