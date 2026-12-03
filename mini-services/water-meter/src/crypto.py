"""Crypto layer: ECDSA-P256 device signatures + Ed25519 server head signing.

Device side (what the ESP32-S3 DS peripheral / test harness does):
  - private key NEVER leaves the signer (eFuse on hardware, a PEM file only
    for the software test harness, clearly namespaced TEST-*).
  - signature is over canonical(payload) — see canonical.py.

Server side:
  - verify() uses the registered public key from the device registry.
  - the chain head is signed with the server's Ed25519 key
    ("{last_seq}:{last_hash}"), matching the existing Kariega trust infra.
"""

from __future__ import annotations

import base64
import hashlib
import os

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, ed25519, padding
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
from cryptography.exceptions import InvalidSignature


# ── Device keys (ECDSA P-256, matching esp_ds / ATECC608A) ──────────────────

def generate_device_keypair() -> tuple[str, str]:
    """Returns (private_pem, public_pem). Test-harness only — real devices
    generate inside the secure element and never export the private half."""
    priv = ec.generate_private_key(ec.SECP256R1())
    pub = priv.public_key()
    priv_pem = priv.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode()
    pub_pem = pub.public_bytes(
        serialization.Encoding.PEM,
        serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode()
    return priv_pem, pub_pem


def sign_payload(priv_pem: str, payload: dict) -> str:
    """Device-side signature over canonical JSON. Returns base64 DER ECDSA."""
    from canonical import canonical
    priv = serialization.load_pem_private_key(priv_pem.encode(), password=None)
    der = priv.sign(canonical(payload).encode(), ec.ECDSA(hashes.SHA256()))
    return base64.b64encode(der).decode()


def verify_payload(pub_pem: str, payload: dict, sig_b64: str) -> bool:
    """Server-side verification. FAIL CLOSED on any error."""
    from canonical import canonical
    try:
        pub = serialization.load_pem_public_key(pub_pem.encode())
        pub.verify(base64.b64decode(sig_b64), canonical(payload).encode(),
                   ec.ECDSA(hashes.SHA256()))
        return True
    except (InvalidSignature, ValueError, TypeError):
        return False


# ── Server key (Ed25519, chain-head signing — matches Kariega WORM) ─────────

_SERVER_KEY_PATH = os.path.join(os.path.dirname(__file__), "..", "keys", "server-ed25519.pem")


def server_key() -> ed25519.Ed25519PrivateKey:
    path = os.path.abspath(_SERVER_KEY_PATH)
    if os.path.exists(path):
        with open(path, "rb") as f:
            return serialization.load_pem_private_key(f.read(), password=None)
    key = ed25519.Ed25519PrivateKey.generate()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        ))
    os.chmod(path, 0o600)
    return key


def sign_head(seq: int, head_hash: str) -> str:
    """Server signature over '{seq}:{hash}' — liveness + integrity in one."""
    sig = server_key().sign(f"{seq}:{head_hash}".encode())
    return base64.b64encode(sig).decode()


def verify_head(pub_pem: str, seq: int, head_hash: str, sig_b64: str) -> bool:
    try:
        pub = serialization.load_pem_public_key(pub_pem.encode())
        pub.verify(base64.b64decode(sig_b64), f"{seq}:{head_hash}".encode())
        return True
    except (InvalidSignature, ValueError, TypeError):
        return False


def sha256_hex(data: bytes | str) -> str:
    if isinstance(data, str):
        data = data.encode()
    return hashlib.sha256(data).hexdigest()
