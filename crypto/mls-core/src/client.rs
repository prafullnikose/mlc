//! Stateful MLS client used by the app (Module 5, Stage 3).
//!
//! One `MlsClient` is one device. All conversations (1-to-1 chats and groups) are plain
//! MLS groups identified by a conversation id (`dm:<chatId>` / `grp:<groupId>`), so the
//! same functions serve both. Group state lives in the provider's storage, which can be
//! exported/imported as an opaque blob so sessions survive an app restart.

use std::collections::HashMap;
use std::sync::Mutex;

use openmls::prelude::tls_codec::{Deserialize as TlsDeserialize, Serialize as TlsSerialize};
use openmls::prelude::*;
use openmls_basic_credential::SignatureKeyPair;
use openmls_rust_crypto::OpenMlsRustCrypto;
use openmls_traits::OpenMlsProvider;

use crate::{MlsError, CIPHERSUITE};

fn to_hex(bytes: &[u8]) -> String {
    crate::to_hex(bytes)
}

fn from_hex(s: &str) -> Result<Vec<u8>, MlsError> {
    let s = s.trim();
    if s.len() % 2 != 0 {
        return Err(MlsError::new("invalid hex", "odd length"));
    }
    let val = |c: u8| -> Result<u8, MlsError> {
        match c {
            b'0'..=b'9' => Ok(c - b'0'),
            b'a'..=b'f' => Ok(c - b'a' + 10),
            b'A'..=b'F' => Ok(c - b'A' + 10),
            _ => Err(MlsError::new("invalid hex", "non-hex character")),
        }
    };
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len() / 2);
    for pair in bytes.chunks(2) {
        out.push((val(pair[0])? << 4) | val(pair[1])?);
    }
    Ok(out)
}

fn group_id(conversation_id: &str) -> GroupId {
    GroupId::from_slice(conversation_id.as_bytes())
}

fn group_config() -> MlsGroupCreateConfig {
    MlsGroupCreateConfig::builder()
        .ciphersuite(CIPHERSUITE)
        .use_ratchet_tree_extension(true)
        .build()
}

/// What `MlsClient::add_member` produced.
pub struct AddMemberOutput {
    /// Commits (in order) that every *existing* member must process.
    pub commits: Vec<Vec<u8>>,
    /// Welcome for the new member.
    pub welcome: Vec<u8>,
}

/// Outcome of processing an incoming MLS message.
pub struct Processed {
    pub kind: &'static str,
    pub plaintext: Vec<u8>,
}

pub struct MlsClient {
    provider: OpenMlsRustCrypto,
    signer: SignatureKeyPair,
    credential_with_key: CredentialWithKey,
}

impl MlsClient {
    /// Create (or restore) a device identity. `state` restores previously exported
    /// group state; `key_pair` restores a previously exported signature key pair.
    pub fn new(
        device_id: &str,
        key_pair: Option<&[u8]>,
        state: Option<&[u8]>,
    ) -> Result<Self, MlsError> {
        let provider = OpenMlsRustCrypto::default();
        if let Some(state) = state {
            import_state(&provider, state)?;
        }
        let signer = match key_pair {
            Some(bytes) => SignatureKeyPair::tls_deserialize(&mut &bytes[..])
                .map_err(|e| MlsError::new("restoring signature key pair failed", e))?,
            None => SignatureKeyPair::new(CIPHERSUITE.signature_algorithm())
                .map_err(|e| MlsError::new("signature key pair generation failed", e))?,
        };
        signer
            .store(provider.storage())
            .map_err(|e| MlsError::new("storing signature key pair failed", e))?;
        let credential = BasicCredential::new(device_id.as_bytes().to_vec());
        let credential_with_key = CredentialWithKey {
            credential: credential.into(),
            signature_key: signer.public().into(),
        };
        Ok(Self {
            provider,
            signer,
            credential_with_key,
        })
    }

    pub fn public_key(&self) -> Vec<u8> {
        self.signer.public().to_vec()
    }

    /// Serialized key pair including the private key. Device-local only (SecureStore).
    pub fn key_pair(&self) -> Result<Vec<u8>, MlsError> {
        self.signer
            .tls_serialize_detached()
            .map_err(|e| MlsError::new("serialize key pair failed", e))
    }

    fn load_group(&self, conversation_id: &str) -> Result<Option<MlsGroup>, MlsError> {
        MlsGroup::load(self.provider.storage(), &group_id(conversation_id))
            .map_err(|e| MlsError::new("loading group failed", e))
    }

    fn require_group(&self, conversation_id: &str) -> Result<MlsGroup, MlsError> {
        self.load_group(conversation_id)?
            .ok_or_else(|| MlsError::new("no MLS session", conversation_id))
    }

    pub fn has_group(&self, conversation_id: &str) -> bool {
        matches!(self.load_group(conversation_id), Ok(Some(_)))
    }

    /// Create the group if this device does not already have it.
    pub fn create_group(&self, conversation_id: &str) -> Result<(), MlsError> {
        if self.has_group(conversation_id) {
            return Ok(());
        }
        MlsGroup::new_with_group_id(
            &self.provider,
            &self.signer,
            &group_config(),
            group_id(conversation_id),
            self.credential_with_key.clone(),
        )
        .map_err(|e| MlsError::new("group creation failed", e))?;
        Ok(())
    }

    pub fn delete_group(&self, conversation_id: &str) -> Result<(), MlsError> {
        if let Some(mut group) = self.load_group(conversation_id)? {
            group
                .delete(self.provider.storage())
                .map_err(|e| MlsError::new("deleting group failed", e))?;
        }
        Ok(())
    }

    pub fn key_package(&self) -> Result<Vec<u8>, MlsError> {
        let bundle = KeyPackage::builder()
            .build(
                CIPHERSUITE,
                &self.provider,
                &self.signer,
                self.credential_with_key.clone(),
            )
            .map_err(|e| MlsError::new("key package creation failed", e))?;
        bundle
            .key_package()
            .tls_serialize_detached()
            .map_err(|e| MlsError::new("serialize key package failed", e))
    }

    /// Add the owner of `key_package` to the group. The key package's signature key must
    /// equal `expected_public_key` (the key the backend registered for that device), so a
    /// relay cannot substitute its own key.
    pub fn add_member(
        &self,
        conversation_id: &str,
        key_package: &[u8],
        expected_public_key: &[u8],
    ) -> Result<AddMemberOutput, MlsError> {
        let mut group = self.require_group(conversation_id)?;

        let kp_in = KeyPackageIn::tls_deserialize(&mut &key_package[..])
            .map_err(|e| MlsError::new("parse key package failed", e))?;
        let kp = kp_in
            .validate(self.provider.crypto(), ProtocolVersion::Mls10)
            .map_err(|e| MlsError::new("invalid key package", e))?;
        let kp_signature_key = kp.leaf_node().signature_key().as_slice().to_vec();
        if kp_signature_key != expected_public_key {
            return Err(MlsError::new(
                "key package rejected",
                "signature key does not match the registered device key",
            ));
        }

        let mut commits = Vec::new();

        // The same device may be re-joining after losing its session: drop its old leaf.
        let stale: Vec<LeafNodeIndex> = group
            .members()
            .filter(|m| m.signature_key == kp_signature_key)
            .map(|m| m.index)
            .collect();
        if !stale.is_empty() {
            let (commit, _welcome, _info) = group
                .remove_members(&self.provider, &self.signer, &stale)
                .map_err(|e| MlsError::new("removing stale member failed", e))?;
            group
                .merge_pending_commit(&self.provider)
                .map_err(|e| MlsError::new("merge remove commit failed", e))?;
            commits.push(
                commit
                    .tls_serialize_detached()
                    .map_err(|e| MlsError::new("serialize commit failed", e))?,
            );
        }

        let (commit, welcome, _info) = group
            .add_members(&self.provider, &self.signer, core::slice::from_ref(&kp))
            .map_err(|e| MlsError::new("adding member failed", e))?;
        group
            .merge_pending_commit(&self.provider)
            .map_err(|e| MlsError::new("merge add commit failed", e))?;
        commits.push(
            commit
                .tls_serialize_detached()
                .map_err(|e| MlsError::new("serialize commit failed", e))?,
        );
        let welcome = welcome
            .tls_serialize_detached()
            .map_err(|e| MlsError::new("serialize welcome failed", e))?;
        Ok(AddMemberOutput { commits, welcome })
    }

    /// Join a conversation from a Welcome, replacing any stale local state for it.
    pub fn join_from_welcome(&self, conversation_id: &str, welcome: &[u8]) -> Result<(), MlsError> {
        let message = MlsMessageIn::tls_deserialize(&mut &welcome[..])
            .map_err(|e| MlsError::new("parse welcome failed", e))?;
        let welcome = match message.extract() {
            MlsMessageBodyIn::Welcome(w) => w,
            _ => return Err(MlsError::new("unexpected message", "expected a Welcome")),
        };
        self.delete_group(conversation_id)?;
        let staged = StagedWelcome::new_from_welcome(
            &self.provider,
            group_config().join_config(),
            welcome,
            None,
        )
        .map_err(|e| MlsError::new("staged welcome failed", e))?;
        let group = staged
            .into_group(&self.provider)
            .map_err(|e| MlsError::new("join failed", e))?;
        if group.group_id().as_slice() != conversation_id.as_bytes() {
            let mut group = group;
            let _ = group.delete(self.provider.storage());
            return Err(MlsError::new(
                "welcome rejected",
                "welcome is for a different conversation",
            ));
        }
        Ok(())
    }

    pub fn encrypt(&self, conversation_id: &str, plaintext: &[u8]) -> Result<Vec<u8>, MlsError> {
        let mut group = self.require_group(conversation_id)?;
        let message = group
            .create_message(&self.provider, &self.signer, plaintext)
            .map_err(|e| MlsError::new("encrypt failed", e))?;
        message
            .tls_serialize_detached()
            .map_err(|e| MlsError::new("serialize ciphertext failed", e))
    }

    /// Process an incoming application message or commit.
    pub fn process(&self, conversation_id: &str, message: &[u8]) -> Result<Processed, MlsError> {
        let mut group = self.require_group(conversation_id)?;
        let incoming = MlsMessageIn::tls_deserialize(&mut &message[..])
            .map_err(|e| MlsError::new("parse message failed", e))?;
        let protocol_message = incoming
            .try_into_protocol_message()
            .map_err(|e| MlsError::new("not a protocol message", e))?;
        let processed = group
            .process_message(&self.provider, protocol_message)
            .map_err(|e| MlsError::new("process message failed", e))?;
        match processed.into_content() {
            ProcessedMessageContent::ApplicationMessage(app) => Ok(Processed {
                kind: "application",
                plaintext: app.into_bytes(),
            }),
            ProcessedMessageContent::StagedCommitMessage(staged) => {
                group
                    .merge_staged_commit(&self.provider, *staged)
                    .map_err(|e| MlsError::new("merge commit failed", e))?;
                Ok(Processed {
                    kind: "commit",
                    plaintext: Vec::new(),
                })
            }
            ProcessedMessageContent::OwnPrivateMessage => Ok(Processed {
                kind: "own",
                plaintext: Vec::new(),
            }),
            _ => Ok(Processed {
                kind: "ignored",
                plaintext: Vec::new(),
            }),
        }
    }

    /// Opaque snapshot of all group state and keys (for device-local persistence only).
    pub fn export_state(&self) -> Result<Vec<u8>, MlsError> {
        let values = self
            .provider
            .storage()
            .values
            .read()
            .map_err(|_| MlsError::new("state export failed", "lock poisoned"))?;
        let mut out = Vec::new();
        out.extend_from_slice(&(values.len() as u64).to_be_bytes());
        for (k, v) in values.iter() {
            out.extend_from_slice(&(k.len() as u64).to_be_bytes());
            out.extend_from_slice(&(v.len() as u64).to_be_bytes());
            out.extend_from_slice(k);
            out.extend_from_slice(v);
        }
        Ok(out)
    }
}

fn import_state(provider: &OpenMlsRustCrypto, state: &[u8]) -> Result<(), MlsError> {
    fn take<'a>(buf: &mut &'a [u8], n: usize) -> Result<&'a [u8], MlsError> {
        if buf.len() < n {
            return Err(MlsError::new("state import failed", "truncated"));
        }
        let (head, tail) = buf.split_at(n);
        *buf = tail;
        Ok(head)
    }
    fn take_u64(buf: &mut &[u8]) -> Result<usize, MlsError> {
        let raw: [u8; 8] = take(buf, 8)?.try_into().unwrap();
        Ok(u64::from_be_bytes(raw) as usize)
    }
    let mut buf = state;
    let count = take_u64(&mut buf)?;
    let mut map = HashMap::new();
    for _ in 0..count {
        let k_len = take_u64(&mut buf)?;
        let v_len = take_u64(&mut buf)?;
        let k = take(&mut buf, k_len)?.to_vec();
        let v = take(&mut buf, v_len)?.to_vec();
        map.insert(k, v);
    }
    let mut values = provider
        .storage()
        .values
        .write()
        .map_err(|_| MlsError::new("state import failed", "lock poisoned"))?;
    *values = map;
    Ok(())
}

// ---------------------------------------------------------------------------------
// UniFFI surface: one process-wide client (one device).
// ---------------------------------------------------------------------------------

static CLIENT: Mutex<Option<MlsClient>> = Mutex::new(None);

fn with_client<T>(f: impl FnOnce(&MlsClient) -> Result<T, MlsError>) -> Result<T, MlsError> {
    let guard = CLIENT
        .lock()
        .map_err(|_| MlsError::new("mls client unavailable", "lock poisoned"))?;
    let client = guard
        .as_ref()
        .ok_or_else(|| MlsError::new("mls client unavailable", "mls_init was not called"))?;
    f(client)
}

#[derive(Debug, uniffi::Record)]
pub struct IdentityKeys {
    pub public_key_hex: String,
    /// Serialized key pair including the private key. Must never leave the device.
    pub key_pair_hex: String,
}

#[derive(Debug, uniffi::Record)]
pub struct AddMemberResult {
    /// Commits, in order, for every existing member to process.
    pub commits_hex: Vec<String>,
    /// Welcome for the new member.
    pub welcome_hex: String,
}

#[derive(Debug, uniffi::Record)]
pub struct ProcessedResult {
    /// "application", "commit", "own" or "ignored".
    pub kind: String,
    pub plaintext: String,
}

/// Initialise this device. First launch: pass no keys and a fresh key pair is generated.
/// Later launches: pass the stored keys (and the last exported state) to restore.
#[uniffi::export]
pub fn mls_init(
    device_id: String,
    key_pair_hex: Option<String>,
    state_hex: Option<String>,
) -> Result<IdentityKeys, MlsError> {
    let key_pair = key_pair_hex.as_deref().map(from_hex).transpose()?;
    let state = state_hex.as_deref().map(from_hex).transpose()?;
    let client = MlsClient::new(&device_id, key_pair.as_deref(), state.as_deref())?;
    let keys = IdentityKeys {
        public_key_hex: to_hex(&client.public_key()),
        key_pair_hex: to_hex(&client.key_pair()?),
    };
    let mut guard = CLIENT
        .lock()
        .map_err(|_| MlsError::new("mls client unavailable", "lock poisoned"))?;
    *guard = Some(client);
    Ok(keys)
}

#[uniffi::export]
pub fn mls_export_state() -> Result<String, MlsError> {
    with_client(|c| Ok(to_hex(&c.export_state()?)))
}

#[uniffi::export]
pub fn mls_create_key_package() -> Result<String, MlsError> {
    with_client(|c| Ok(to_hex(&c.key_package()?)))
}

#[uniffi::export]
pub fn mls_create_group(conversation_id: String) -> Result<(), MlsError> {
    with_client(|c| c.create_group(&conversation_id))
}

#[uniffi::export]
pub fn mls_has_group(conversation_id: String) -> bool {
    with_client(|c| Ok(c.has_group(&conversation_id))).unwrap_or(false)
}

#[uniffi::export]
pub fn mls_delete_group(conversation_id: String) -> Result<(), MlsError> {
    with_client(|c| c.delete_group(&conversation_id))
}

#[uniffi::export]
pub fn mls_add_member(
    conversation_id: String,
    key_package_hex: String,
    expected_public_key_hex: String,
) -> Result<AddMemberResult, MlsError> {
    let key_package = from_hex(&key_package_hex)?;
    let expected = from_hex(&expected_public_key_hex)?;
    with_client(|c| {
        let out = c.add_member(&conversation_id, &key_package, &expected)?;
        Ok(AddMemberResult {
            commits_hex: out.commits.iter().map(|b| to_hex(b)).collect(),
            welcome_hex: to_hex(&out.welcome),
        })
    })
}

#[uniffi::export]
pub fn mls_join_from_welcome(conversation_id: String, welcome_hex: String) -> Result<(), MlsError> {
    let welcome = from_hex(&welcome_hex)?;
    with_client(|c| c.join_from_welcome(&conversation_id, &welcome))
}

/// Encrypt a UTF-8 payload; returns the MLS ciphertext (hex). This is all the server sees.
#[uniffi::export]
pub fn mls_encrypt(conversation_id: String, plaintext: String) -> Result<String, MlsError> {
    with_client(|c| Ok(to_hex(&c.encrypt(&conversation_id, plaintext.as_bytes())?)))
}

#[uniffi::export]
pub fn mls_process_incoming(
    conversation_id: String,
    message_hex: String,
) -> Result<ProcessedResult, MlsError> {
    let message = from_hex(&message_hex)?;
    with_client(|c| {
        let out = c.process(&conversation_id, &message)?;
        Ok(ProcessedResult {
            kind: out.kind.to_string(),
            plaintext: String::from_utf8(out.plaintext)
                .map_err(|e| MlsError::new("decrypted bytes not utf-8", e))?,
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn contains(haystack: &[u8], needle: &[u8]) -> bool {
        haystack.windows(needle.len()).any(|w| w == needle)
    }

    /// Host adds `joiner` to `conv` and brings every other member up to date.
    fn add(host: &MlsClient, others: &[&MlsClient], joiner: &MlsClient, conv: &str) {
        let kp = joiner.key_package().unwrap();
        let out = host.add_member(conv, &kp, &joiner.public_key()).unwrap();
        for member in others {
            for commit in &out.commits {
                let r = member.process(conv, commit).unwrap();
                assert_eq!(r.kind, "commit");
            }
        }
        joiner.join_from_welcome(conv, &out.welcome).unwrap();
    }

    fn send(from: &MlsClient, to: &[&MlsClient], conv: &str, text: &str) {
        let wire = from.encrypt(conv, text.as_bytes()).unwrap();
        assert!(!contains(&wire, text.as_bytes()), "ciphertext leaks plaintext");
        assert!(!contains(&wire, b"secret"), "ciphertext leaks a fragment");
        for peer in to {
            let r = peer.process(conv, &wire).unwrap();
            assert_eq!(r.kind, "application");
            assert_eq!(String::from_utf8(r.plaintext).unwrap(), text);
        }
    }

    #[test]
    fn one_to_one_session() {
        let alice = MlsClient::new("alice-device", None, None).unwrap();
        let bob = MlsClient::new("bob-device", None, None).unwrap();
        let conv = "dm:chat-1";

        alice.create_group(conv).unwrap();
        add(&alice, &[], &bob, conv);

        send(&alice, &[&bob], conv, "Hello Bob, this is a secret message!");
        send(&bob, &[&alice], conv, "Hi Alice, a secret reply!");
    }

    #[test]
    fn three_member_group() {
        let alice = MlsClient::new("alice-device", None, None).unwrap();
        let bob = MlsClient::new("bob-device", None, None).unwrap();
        let carol = MlsClient::new("carol-device", None, None).unwrap();
        let conv = "grp:group-1";

        alice.create_group(conv).unwrap();
        add(&alice, &[], &bob, conv);
        // Carol joins later: Bob must process the commit to stay in sync.
        add(&alice, &[&bob], &carol, conv);

        send(&alice, &[&bob, &carol], conv, "A secret for the whole group");
        send(&bob, &[&alice, &carol], conv, "Bob's secret group message");
        send(&carol, &[&alice, &bob], conv, "Carol's secret group message");
    }

    #[test]
    fn rejects_key_package_with_unexpected_key() {
        let alice = MlsClient::new("alice-device", None, None).unwrap();
        let bob = MlsClient::new("bob-device", None, None).unwrap();
        let mallory = MlsClient::new("mallory-device", None, None).unwrap();
        alice.create_group("dm:x").unwrap();
        let kp = bob.key_package().unwrap();
        assert!(alice.add_member("dm:x", &kp, &mallory.public_key()).is_err());
    }

    #[test]
    fn state_survives_export_and_import() {
        let alice = MlsClient::new("alice-device", None, None).unwrap();
        let bob = MlsClient::new("bob-device", None, None).unwrap();
        let conv = "dm:chat-2";
        alice.create_group(conv).unwrap();
        add(&alice, &[], &bob, conv);

        let state = bob.export_state().unwrap();
        let bob2 = MlsClient::new(
            "bob-device",
            Some(&bob.key_pair().unwrap()),
            Some(&state),
        )
        .unwrap();
        assert!(bob2.has_group(conv));
        send(&alice, &[&bob2], conv, "after a restart, still a secret");
    }

    #[test]
    fn member_that_lost_state_can_rejoin() {
        let alice = MlsClient::new("alice-device", None, None).unwrap();
        let bob = MlsClient::new("bob-device", None, None).unwrap();
        let carol = MlsClient::new("carol-device", None, None).unwrap();
        let conv = "grp:group-2";
        alice.create_group(conv).unwrap();
        add(&alice, &[], &bob, conv);
        add(&alice, &[&bob], &carol, conv);

        // Carol loses her state but keeps her identity key and re-joins via Alice.
        let carol2 = MlsClient::new(
            "carol-device",
            Some(&carol.key_pair().unwrap()),
            None,
        )
        .unwrap();
        add(&alice, &[&bob], &carol2, conv);
        send(&bob, &[&alice, &carol2], conv, "welcome back, a secret");
    }
}
