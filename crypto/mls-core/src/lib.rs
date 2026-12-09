//! Standalone OpenMLS core (Stage 1).
//!
//! Provides a minimal identity helper and a test proving that two members of an
//! MLS group can exchange an encrypted application message.

use openmls::prelude::*;
use openmls_basic_credential::SignatureKeyPair;
use openmls_rust_crypto::OpenMlsRustCrypto;

use openmls::prelude::tls_codec::Serialize as TlsSerialize;
use std::fmt;

uniffi::setup_scaffolding!();

pub mod client;

pub const CIPHERSUITE: Ciphersuite = Ciphersuite::MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519;

/// Error surfaced across the UniFFI bridge (never panics over FFI).
#[derive(Debug, uniffi::Error)]
pub enum MlsError {
    Failed { message: String },
}

impl MlsError {
    fn new(context: &str, cause: impl fmt::Debug) -> Self {
        MlsError::Failed {
            message: format!("{context}: {cause:?}"),
        }
    }
}

impl fmt::Display for MlsError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            MlsError::Failed { message } => write!(f, "{message}"),
        }
    }
}

impl std::error::Error for MlsError {}

/// One MLS participant: its crypto/storage provider, signing key and credential.
pub struct Identity {
    pub provider: OpenMlsRustCrypto,
    pub signer: SignatureKeyPair,
    pub credential_with_key: CredentialWithKey,
}

impl Identity {
    pub fn new(name: &str) -> Self {
        Self::try_new(name).expect("identity creation failed")
    }

    pub fn try_new(name: &str) -> Result<Self, MlsError> {
        let provider = OpenMlsRustCrypto::default();
        let credential = BasicCredential::new(name.as_bytes().to_vec());
        let signer = SignatureKeyPair::new(CIPHERSUITE.signature_algorithm())
            .map_err(|e| MlsError::new("signature key pair generation failed", e))?;
        signer
            .store(provider.storage())
            .map_err(|e| MlsError::new("storing signature key pair failed", e))?;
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

    /// Generate a fresh KeyPackage that other members can use to add this identity.
    pub fn key_package(&self) -> KeyPackage {
        self.try_key_package().expect("key package creation failed")
    }

    pub fn try_key_package(&self) -> Result<KeyPackage, MlsError> {
        Ok(KeyPackage::builder()
            .build(
                CIPHERSUITE,
                &self.provider,
                &self.signer,
                self.credential_with_key.clone(),
            )
            .map_err(|e| MlsError::new("key package creation failed", e))?
            .key_package()
            .clone())
    }
}

/// Result of the Alice/Bob round trip, returned to JavaScript.
#[derive(Debug, uniffi::Record)]
pub struct DemoResult {
    pub plaintext: String,
    /// Serialized MLS ciphertext (wire format), hex encoded.
    pub ciphertext_hex: String,
    pub decrypted: String,
}

fn to_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

/// Alice creates a group, adds Bob, encrypts a message; Bob decrypts it.
/// Same flow as the Stage 1 test, exposed to the app through UniFFI.
#[uniffi::export]
pub fn run_alice_bob_demo() -> Result<DemoResult, MlsError> {
    let alice = Identity::try_new("alice")?;
    let bob = Identity::try_new("bob")?;
    let bob_kp = bob.try_key_package()?;

    let group_config = MlsGroupCreateConfig::builder()
        .ciphersuite(CIPHERSUITE)
        .use_ratchet_tree_extension(true)
        .build();
    let mut alice_group = MlsGroup::new(
        &alice.provider,
        &alice.signer,
        &group_config,
        alice.credential_with_key.clone(),
    )
    .map_err(|e| MlsError::new("alice group creation failed", e))?;

    let (_commit, welcome, _group_info) = alice_group
        .add_members(&alice.provider, &alice.signer, core::slice::from_ref(&bob_kp))
        .map_err(|e| MlsError::new("adding bob failed", e))?;
    alice_group
        .merge_pending_commit(&alice.provider)
        .map_err(|e| MlsError::new("alice merge commit failed", e))?;

    let welcome: MlsMessageIn = welcome.into();
    let welcome = match welcome.extract() {
        MlsMessageBodyIn::Welcome(w) => w,
        _ => return Err(MlsError::new("unexpected message", "expected a Welcome")),
    };
    let mut bob_group = StagedWelcome::new_from_welcome(
        &bob.provider,
        group_config.join_config(),
        welcome,
        None,
    )
    .map_err(|e| MlsError::new("bob staged welcome failed", e))?
    .into_group(&bob.provider)
    .map_err(|e| MlsError::new("bob join failed", e))?;

    let plaintext = "Hello Bob, this is a secret MLS message!";
    let ciphertext = alice_group
        .create_message(&alice.provider, &alice.signer, plaintext.as_bytes())
        .map_err(|e| MlsError::new("alice encrypt failed", e))?;
    let wire = ciphertext
        .tls_serialize_detached()
        .map_err(|e| MlsError::new("serialize ciphertext failed", e))?;

    let incoming: MlsMessageIn = ciphertext.into();
    let protocol_message = incoming
        .try_into_protocol_message()
        .map_err(|e| MlsError::new("not a protocol message", e))?;
    let processed = bob_group
        .process_message(&bob.provider, protocol_message)
        .map_err(|e| MlsError::new("bob decrypt failed", e))?;
    let decrypted = match processed.into_content() {
        ProcessedMessageContent::ApplicationMessage(app) => app.into_bytes(),
        _ => {
            return Err(MlsError::new(
                "unexpected message",
                "expected an application message",
            ))
        }
    };

    Ok(DemoResult {
        plaintext: plaintext.to_string(),
        ciphertext_hex: to_hex(&wire),
        decrypted: String::from_utf8(decrypted)
            .map_err(|e| MlsError::new("decrypted bytes not utf-8", e))?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use openmls::prelude::tls_codec::Serialize as _;

    #[test]
    fn alice_bob_encrypt_decrypt() {
        let alice = Identity::new("alice");
        let bob = Identity::new("bob");
        let bob_kp = bob.key_package();

        // Alice creates the group and adds Bob.
        let group_config = MlsGroupCreateConfig::builder()
            .ciphersuite(CIPHERSUITE)
            .use_ratchet_tree_extension(true)
            .build();
        let mut alice_group = MlsGroup::new(
            &alice.provider,
            &alice.signer,
            &group_config,
            alice.credential_with_key.clone(),
        )
        .expect("alice group creation failed");

        let (_commit, welcome, _group_info) = alice_group
            .add_members(&alice.provider, &alice.signer, core::slice::from_ref(&bob_kp))
            .expect("adding bob failed");
        alice_group
            .merge_pending_commit(&alice.provider)
            .expect("alice merge commit failed");

        // Bob joins from the Welcome.
        let welcome: MlsMessageIn = welcome.into();
        let welcome = match welcome.extract() {
            MlsMessageBodyIn::Welcome(w) => w,
            _ => panic!("expected a Welcome message"),
        };
        let mut bob_group = StagedWelcome::new_from_welcome(
            &bob.provider,
            group_config.join_config(),
            welcome,
            None,
        )
        .expect("bob staged welcome failed")
        .into_group(&bob.provider)
        .expect("bob join failed");

        assert_eq!(alice_group.members().count(), 2);
        assert_eq!(bob_group.members().count(), 2);

        // Alice encrypts.
        let plaintext = "Hello Bob, this is a secret MLS message!";
        let ciphertext = alice_group
            .create_message(&alice.provider, &alice.signer, plaintext.as_bytes())
            .expect("alice encrypt failed");
        let wire = ciphertext
            .tls_serialize_detached()
            .expect("serialize ciphertext failed");

        // Ciphertext must not expose the plaintext.
        assert!(
            !wire
                .windows(plaintext.len())
                .any(|w| w == plaintext.as_bytes()),
            "ciphertext contains plaintext bytes"
        );
        assert!(
            !wire.windows(6).any(|w| w == b"secret"),
            "ciphertext leaks a plaintext fragment"
        );

        // Bob decrypts.
        let incoming: MlsMessageIn = ciphertext.into();
        let protocol_message = incoming
            .try_into_protocol_message()
            .expect("not a protocol message");
        let processed = bob_group
            .process_message(&bob.provider, protocol_message)
            .expect("bob decrypt failed");
        let decrypted = match processed.into_content() {
            ProcessedMessageContent::ApplicationMessage(app) => app.into_bytes(),
            _ => panic!("expected an application message"),
        };

        assert_eq!(
            String::from_utf8(decrypted).expect("decrypted bytes not utf-8"),
            plaintext
        );
    }
}
